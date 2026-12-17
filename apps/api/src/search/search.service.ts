import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  EmbeddingDimensionMismatchError,
  EmbeddingModelUnavailableError,
  EmbeddingProviderUnavailableError,
} from '../embeddings/embedding-errors.js';
import { EmbeddingProvider } from '../embeddings/embedding-provider.js';
import {
  VectorStore,
  VectorStoreConfigurationError,
  type VectorSearchResult,
} from '../embeddings/vector-store.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SearchDocumentsDto } from './dto/search-documents.dto.js';

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingProvider: EmbeddingProvider,
    private readonly vectorStore: VectorStore,
  ) {}

  async search(dto: SearchDocumentsDto) {
    if (dto.documentId) {
      let documentExists: boolean;
      try {
        documentExists = Boolean(
          await this.prisma.document.findUnique({
            where: { id: dto.documentId },
            select: { id: true },
          }),
        );
      } catch (error) {
        this.logger.error(
          'Could not verify the search document filter',
          error instanceof Error ? error.stack : undefined,
        );
        throw new InternalServerErrorException(
          'Search could not be completed.',
        );
      }

      if (!documentExists) {
        throw new NotFoundException('Document not found');
      }
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await this.embeddingProvider.embedQuery(dto.query);
    } catch (error) {
      if (error instanceof EmbeddingDimensionMismatchError) {
        throw new UnprocessableEntityException(
          'The configured embedding dimensions are incompatible with the model.',
        );
      }
      if (
        error instanceof EmbeddingProviderUnavailableError ||
        error instanceof EmbeddingModelUnavailableError
      ) {
        throw new ServiceUnavailableException(
          'The query embedding service is unavailable. Please try again.',
        );
      }
      this.logger.error(
        'Query embedding generation failed',
        error instanceof Error ? error.stack : undefined,
      );
      throw new ServiceUnavailableException(
        'The query embedding service is unavailable. Please try again.',
      );
    }

    let vectorResults: VectorSearchResult[];
    try {
      vectorResults = await this.vectorStore.query(
        queryEmbedding,
        dto.topK,
        dto.documentId,
      );
    } catch (error) {
      if (error instanceof VectorStoreConfigurationError) {
        throw new UnprocessableEntityException(
          'The configured embedding model or vector collection is incompatible.',
        );
      }
      this.logger.error(
        'Chroma semantic search failed',
        error instanceof Error ? error.stack : undefined,
      );
      throw new ServiceUnavailableException(
        'Semantic search is temporarily unavailable. Please try again.',
      );
    }

    if (vectorResults.length === 0) {
      return {
        query: dto.query,
        model: this.embeddingProvider.model,
        totalResults: 0,
        results: [],
      };
    }

    let chunks;
    try {
      chunks = await this.prisma.documentChunk.findMany({
        where: {
          id: { in: vectorResults.map((result) => result.id) },
          ...(dto.documentId
            ? {
                documentContent: {
                  is: { documentId: dto.documentId },
                },
              }
            : {}),
        },
        select: {
          id: true,
          chunkIndex: true,
          content: true,
          documentContent: {
            select: {
              document: { select: { id: true, title: true } },
            },
          },
        },
      });
    } catch (error) {
      this.logger.error(
        'Could not retrieve semantic search source records',
        error instanceof Error ? error.stack : undefined,
      );
      throw new ServiceUnavailableException(
        'Search source records are temporarily unavailable. Please try again.',
      );
    }

    const chunksById = new Map(chunks.map((chunk) => [chunk.id, chunk]));
    const results = vectorResults.flatMap(({ id, distance }) => {
      const chunk = chunksById.get(id);
      if (!chunk) {
        return [];
      }
      return [{
        documentId: chunk.documentContent.document.id,
        documentTitle: chunk.documentContent.document.title,
        chunkId: chunk.id,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        distance,
      }];
    });

    return {
      query: dto.query,
      model: this.embeddingProvider.model,
      totalResults: results.length,
      results,
    };
  }
}
