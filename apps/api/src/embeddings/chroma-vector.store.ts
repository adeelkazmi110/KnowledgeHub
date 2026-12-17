import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChromaClient, type Collection, type Metadata } from 'chromadb';
import { EmbeddingProvider } from './embedding-provider.js';
import {
  type EmbeddingVectorRecord,
  type VectorSearchResult,
  VectorStoreConfigurationError,
} from './vector-store.js';
import { VectorStore } from './vector-store.js';

const DEFAULT_CHROMA_URL = 'http://localhost:8000';
const DEFAULT_COLLECTION = 'knowledgehub_nomic_embed_text_v1_5';
const CHROMA_WRITE_BATCH_SIZE = 100;
const CHROMA_READ_BATCH_SIZE = 1000;

type StoredVectorMetadata = {
  documentId: string;
  embeddingModel: string;
  embeddingDimensions: number;
};

@Injectable()
export class ChromaVectorStore extends VectorStore {
  private readonly client: ChromaClient;
  private readonly collectionName: string;
  private collectionPromise?: Promise<Collection>;

  constructor(
    configService: ConfigService,
    private readonly embeddingProvider: EmbeddingProvider,
  ) {
    super();
    const chromaUrl =
      configService.get<string>('CHROMA_URL') ?? DEFAULT_CHROMA_URL;
    let url: URL;
    try {
      url = new URL(chromaUrl);
    } catch {
      throw new Error('CHROMA_URL must be a valid URL');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('CHROMA_URL must use HTTP or HTTPS');
    }
    this.client = new ChromaClient({
      host: url.hostname,
      port: url.port
        ? Number(url.port)
        : url.protocol === 'https:'
          ? 443
          : 8000,
      ssl: url.protocol === 'https:',
    });

    this.collectionName =
      configService.get<string>('CHROMA_COLLECTION') ?? DEFAULT_COLLECTION;
    const modelName = this.embeddingProvider.model
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!this.collectionName.toLowerCase().includes(modelName)) {
      throw new VectorStoreConfigurationError(
        'CHROMA_COLLECTION must include the configured embedding model and version',
      );
    }
  }

  async upsert(records: EmbeddingVectorRecord[]): Promise<void> {
    if (records.length === 0) {
      return;
    }

    const dimensions = records[0].embedding.length;
    if (
      dimensions === 0 ||
      records.some((record) => record.embedding.length !== dimensions)
    ) {
      throw new Error('Embedding vectors have inconsistent dimensions');
    }

    const collection = await this.getCollection();
    await this.assertCompatibleCollection(collection, dimensions);

    for (
      let offset = 0;
      offset < records.length;
      offset += CHROMA_WRITE_BATCH_SIZE
    ) {
      const batch = records.slice(offset, offset + CHROMA_WRITE_BATCH_SIZE);
      await collection.upsert({
        ids: batch.map((record) => record.id),
        embeddings: batch.map((record) => record.embedding),
        documents: batch.map((record) => record.content),
        metadatas: batch.map(
          (record): Metadata => ({
            documentId: record.documentId,
            documentContentId: record.documentContentId,
            chunkIndex: record.chunkIndex,
            embeddingModel: this.embeddingProvider.model,
            embeddingDimensions: dimensions,
          }),
        ),
      });
    }

    await collection.modify({
      metadata: {
        ...collection.metadata,
        embeddingModel: this.embeddingProvider.model,
        embeddingDimensions: dimensions,
      },
    });
  }

  async query(
    embedding: number[],
    topK: number,
    documentId?: string,
  ): Promise<VectorSearchResult[]> {
    if (
      embedding.length === 0 ||
      !embedding.every((value) => Number.isFinite(value))
    ) {
      throw new VectorStoreConfigurationError(
        'The query embedding is invalid.',
      );
    }

    const collectionLookupStart = process.hrtime.bigint();
    const collection = await this.getCollection();
    const chromaCollectionLookupMs =
      Number(process.hrtime.bigint() - collectionLookupStart) / 1_000_000;

    const compatibilityStart = process.hrtime.bigint();
    await this.assertCompatibleCollection(collection, embedding.length);
    const chromaCompatibilityCheckMs =
      Number(process.hrtime.bigint() - compatibilityStart) / 1_000_000;

    const vectorQueryStart = process.hrtime.bigint();
    const result = await collection.query<StoredVectorMetadata>({
      queryEmbeddings: [embedding],
      nResults: topK,
      ...(documentId ? { where: { documentId } } : {}),
      include: ['metadatas', 'documents', 'distances'],
    });
    const chromaVectorQueryMs =
      Number(process.hrtime.bigint() - vectorQueryStart) / 1_000_000;
    const ids = result.ids[0] ?? [];
    const distances = result.distances[0] ?? [];

    const searchResults = ids.map((id, index) => {
      const distance = distances[index];
      if (typeof distance !== 'number' || !Number.isFinite(distance)) {
        throw new Error('Chroma returned an invalid cosine distance');
      }
      return { id, distance };
    }) as VectorSearchResult[] & {
      ragTimings?: {
        chromaCollectionLookupMs: number;
        chromaCompatibilityCheckMs: number;
        chromaVectorQueryMs: number;
      };
    };
    Object.defineProperty(searchResults, 'ragTimings', {
      value: {
        chromaCollectionLookupMs,
        chromaCompatibilityCheckMs,
        chromaVectorQueryMs,
      },
      enumerable: false,
    });
    return searchResults;
  }

  async removeObsolete(documentId: string, currentIds: string[]): Promise<void> {
    const collection = await this.getCollection();
    const currentIdSet = new Set(currentIds);
    const obsoleteIds: string[] = [];
    let offset = 0;

    while (true) {
      const result = await collection.get<StoredVectorMetadata>({
        where: { documentId },
        limit: CHROMA_READ_BATCH_SIZE,
        offset,
        include: ['metadatas'],
      });
      obsoleteIds.push(
        ...result.ids.filter((id) => !currentIdSet.has(id)),
      );
      if (result.ids.length < CHROMA_READ_BATCH_SIZE) {
        break;
      }
      offset += result.ids.length;
    }

    for (
      let offset = 0;
      offset < obsoleteIds.length;
      offset += CHROMA_WRITE_BATCH_SIZE
    ) {
      await collection.delete({
        ids: obsoleteIds.slice(offset, offset + CHROMA_WRITE_BATCH_SIZE),
      });
    }
  }

  async checkHealth(): Promise<void> {
    await this.client.heartbeat();
  }

  private async getCollection(): Promise<Collection> {
    if (!this.collectionPromise) {
      this.collectionPromise = this.createCollection();
    }

    try {
      return await this.collectionPromise;
    } catch (error) {
      this.collectionPromise = undefined;
      throw error;
    }
  }

  private async createCollection(): Promise<Collection> {
    await this.client.heartbeat();
    const collection = await this.client.getOrCreateCollection({
      name: this.collectionName,
      configuration: { hnsw: { space: 'cosine' } },
      metadata: { embeddingModel: this.embeddingProvider.model },
      embeddingFunction: null,
    });

    if (collection.configuration.hnsw?.space !== 'cosine') {
      throw new VectorStoreConfigurationError(
        'Chroma collection must use cosine distance',
      );
    }
    if (
      collection.metadata?.embeddingModel !== undefined &&
      collection.metadata.embeddingModel !== this.embeddingProvider.model
    ) {
      throw new VectorStoreConfigurationError(
        'Chroma collection uses a different embedding model',
      );
    }

    const count = await collection.count();
    if (count > 0) {
      const sample = await collection.peek({ limit: 1 });
      const metadata = sample.metadatas[0];
      if (
        !metadata ||
        metadata.embeddingModel !== this.embeddingProvider.model ||
        typeof metadata.embeddingDimensions !== 'number'
      ) {
        throw new VectorStoreConfigurationError(
          'Chroma collection contains vectors without compatible model metadata',
        );
      }
      if (
        typeof collection.metadata?.embeddingDimensions === 'number' &&
        collection.metadata.embeddingDimensions !== metadata.embeddingDimensions
      ) {
        throw new VectorStoreConfigurationError(
          'Chroma collection contains incompatible dimensions',
        );
      }
      const incompatible = await collection.get<StoredVectorMetadata>({
        where: {
          $or: [
            { embeddingModel: { $ne: this.embeddingProvider.model } },
            { embeddingDimensions: { $ne: metadata.embeddingDimensions } },
          ],
        },
        limit: 1,
        include: ['metadatas'],
      });
      if (incompatible.ids.length > 0) {
        throw new VectorStoreConfigurationError(
          'Chroma collection contains incompatible vectors',
        );
      }
    } else {
      await collection.modify({
        metadata: {
          ...collection.metadata,
          embeddingModel: this.embeddingProvider.model,
        },
      });
    }

    return collection;
  }

  private async assertCompatibleCollection(
    collection: Collection,
    dimensions: number,
  ): Promise<void> {
    const configuredDimensions = collection.metadata?.embeddingDimensions;
    if (
      typeof configuredDimensions === 'number' &&
      configuredDimensions !== dimensions
    ) {
      throw new VectorStoreConfigurationError(
        'Chroma collection contains incompatible dimensions',
      );
    }

    const count = await collection.count();
    if (count === 0) {
      return;
    }
    const sample = await collection.peek({ limit: 1 });
    const metadata = sample.metadatas[0];
    if (
      !metadata ||
      metadata.embeddingModel !== this.embeddingProvider.model ||
      metadata.embeddingDimensions !== dimensions
    ) {
      throw new VectorStoreConfigurationError(
        'Chroma collection contains incompatible vectors',
      );
    }
    const incompatible = await collection.get<StoredVectorMetadata>({
      where: {
        $or: [
          { embeddingModel: { $ne: this.embeddingProvider.model } },
          { embeddingDimensions: { $ne: dimensions } },
        ],
      },
      limit: 1,
      include: ['metadatas'],
    });
    if (incompatible.ids.length > 0) {
      throw new VectorStoreConfigurationError(
        'Chroma collection contains incompatible vectors',
      );
    }
  }
}
