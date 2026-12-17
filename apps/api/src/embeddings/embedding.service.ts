import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  EmbeddingModelUnavailableError,
  EmbeddingProviderUnavailableError,
} from './embedding-errors.js';
import {
  EmbeddingProvider,
} from './embedding-provider.js';
import { VectorStore } from './vector-store.js';

const DEFAULT_BATCH_SIZE = 16;
const GENERIC_EMBEDDING_FAILURE =
  'Embedding operation failed. Please try again.';
const VECTOR_STORE_FAILURE =
  'Vector storage is unavailable or incompatible. Please check the vector store configuration.';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly batchSize: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingProvider: EmbeddingProvider,
    private readonly vectorStore: VectorStore,
    configService: ConfigService,
  ) {
    this.batchSize = this.readPositiveInteger(
      configService.get<string>('EMBEDDING_BATCH_SIZE'),
      DEFAULT_BATCH_SIZE,
      'EMBEDDING_BATCH_SIZE',
    );
  }

  async embedDocument(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        status: true,
        content: {
          select: {
            id: true,
            chunkingStatus: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status !== 'READY' || !document.content) {
      throw new ConflictException(
        'Successfully extracted document content is not available',
      );
    }
    if (document.content.chunkingStatus !== 'COMPLETED') {
      throw new ConflictException('Document chunks are not ready for embedding');
    }

    const chunks = await this.prisma.documentChunk.findMany({
      where: { documentContentId: document.content.id },
      orderBy: { chunkIndex: 'asc' },
      select: {
        id: true,
        documentContentId: true,
        chunkIndex: true,
        content: true,
      },
    });
    if (chunks.length === 0) {
      throw new UnprocessableEntityException(
        'Document has no chunks to embed',
      );
    }

    const claim = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "DocumentContent"
      SET "embeddingStatus" = 'PROCESSING', "embeddingError" = NULL
      WHERE "id" = ${document.content.id}
        AND "chunkingStatus" = 'COMPLETED'
        AND "embeddingStatus" <> 'PROCESSING'
      RETURNING "id"
    `;
    if (claim.length !== 1) {
      throw new ConflictException(
        'Document is already being embedded or its chunks changed',
      );
    }

    try {
      const vectors = await this.generateEmbeddings(
        chunks.map((chunk) => chunk.content),
      );
      const records = chunks.map((chunk, index) => ({
        id: chunk.id,
        documentId: document.id,
        documentContentId: chunk.documentContentId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        embedding: vectors[index],
      }));

      try {
        await this.vectorStore.upsert(records);
        await this.vectorStore.removeObsolete(
          document.id,
          records.map((record) => record.id),
        );
      } catch (error) {
        throw new VectorStoreOperationError(
          error instanceof Error ? { cause: error } : undefined,
        );
      }

      const embeddedAt = new Date();
      const dimensions = vectors[0].length;
      await this.prisma.$executeRaw`
        UPDATE "DocumentContent"
        SET "embeddingStatus" = 'COMPLETED',
            "embeddingError" = NULL,
            "embeddingModel" = ${this.embeddingProvider.model},
            "embeddingDimensions" = ${dimensions},
            "embeddingCount" = ${records.length},
            "embeddedAt" = ${embeddedAt}
        WHERE "id" = ${document.content.id}
      `;

      return {
        documentId: document.id,
        embeddingStatus: 'COMPLETED' as const,
        embeddingModel: this.embeddingProvider.model,
        embeddingDimensions: dimensions,
        embeddingCount: records.length,
        embeddedAt,
      };
    } catch (error) {
      const failureMessage = this.safeFailureMessage(error);
      try {
        await this.prisma.$executeRaw`
          UPDATE "DocumentContent"
          SET "embeddingStatus" = 'FAILED',
              "embeddingError" = ${failureMessage}
          WHERE "id" = ${document.content.id}
        `;
      } catch (statusError) {
        this.logger.error(
          `Could not persist failed embedding status for document ${documentId}`,
          statusError instanceof Error ? statusError.stack : undefined,
        );
        throw new InternalServerErrorException(GENERIC_EMBEDDING_FAILURE);
      }

      this.logger.error(
        `Document embedding failed for document ${documentId}`,
        error instanceof VectorStoreOperationError &&
          error.cause instanceof Error
          ? error.cause.stack
          : error instanceof Error
            ? error.stack
            : undefined,
      );

      if (
        error instanceof EmbeddingProviderUnavailableError ||
        error instanceof EmbeddingModelUnavailableError
      ) {
        throw new ServiceUnavailableException(failureMessage);
      }
      if (error instanceof VectorStoreOperationError) {
        throw new InternalServerErrorException(failureMessage);
      }
      throw new InternalServerErrorException(GENERIC_EMBEDDING_FAILURE);
    }
  }

  private async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    let dimensions: number | undefined;

    for (let offset = 0; offset < texts.length; offset += this.batchSize) {
      const batch = texts.slice(offset, offset + this.batchSize);
      const batchVectors = await this.embeddingProvider.embed(batch);
      if (batchVectors.length !== batch.length) {
        throw new Error('Embedding provider returned an unexpected vector count');
      }

      for (const vector of batchVectors) {
        if (
          vector.length === 0 ||
          !vector.every((value) => Number.isFinite(value))
        ) {
          throw new Error('Embedding provider returned an invalid vector');
        }
        dimensions ??= vector.length;
        if (vector.length !== dimensions) {
          throw new Error('Embedding provider returned inconsistent dimensions');
        }
      }
      vectors.push(...batchVectors);
    }

    return vectors;
  }

  private safeFailureMessage(error: unknown): string {
    if (
      error instanceof EmbeddingProviderUnavailableError ||
      error instanceof EmbeddingModelUnavailableError
    ) {
      return error.message;
    }
    if (error instanceof VectorStoreOperationError) {
      return VECTOR_STORE_FAILURE;
    }
    return GENERIC_EMBEDDING_FAILURE;
  }

  private readPositiveInteger(
    configuredValue: string | undefined,
    fallback: number,
    name: string,
  ): number {
    const value =
      configuredValue === undefined ? fallback : Number(configuredValue);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${name} must be a positive integer`);
    }
    return value;
  }
}

export class VectorStoreOperationError extends Error {
  constructor(options?: ErrorOptions) {
    super(VECTOR_STORE_FAILURE, options);
    this.name = VectorStoreOperationError.name;
  }
}
