import {
  BadRequestException,
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import * as z from 'zod';
import { DocumentChunkingService } from '../documents/services/document-chunking.service.js';
import { DocumentIngestionService } from '../documents/services/document-ingestion.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { RagAnswerService } from '../rag/rag-answer.service.js';
import { RagContextService } from '../rag/rag-context.service.js';
import { SearchService } from '../search/search.service.js';

const looseOutputSchema = z.object({}).passthrough();
const uuidSchema = z.uuid();
const querySchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .describe('Natural-language text to search or use as a question.');

function safeToolError(error: unknown): never {
  if (error instanceof HttpException) {
    switch (error.getStatus()) {
      case 400:
        throw new BadRequestException(
          'The request arguments could not be completed.',
        );
      case 404:
        throw new NotFoundException('The requested document was not found.');
      case 409:
        throw new ConflictException(
          'The requested document is not available in the required state.',
        );
      case 422:
        throw new UnprocessableEntityException(
          'The requested operation could not be completed with the configured services.',
        );
      case 502:
        throw new BadGatewayException(
          'A downstream service returned an invalid response.',
        );
      case 504:
        throw new GatewayTimeoutException(
          'A downstream service timed out.',
        );
      case 503:
        throw new ServiceUnavailableException(
          'The requested service is temporarily unavailable.',
        );
      case 500:
        throw new InternalServerErrorException(
          'The requested operation could not be completed.',
        );
    }
  }

  throw new ServiceUnavailableException(
    'The request could not be completed. Please try again.',
  );
}

@Injectable()
export class KnowledgeHubTools {
  constructor(
    private readonly documents: DocumentsService,
    private readonly documentIngestion: DocumentIngestionService,
    private readonly documentChunking: DocumentChunkingService,
    private readonly search: SearchService,
    private readonly ragContext: RagContextService,
    private readonly ragAnswer: RagAnswerService,
  ) {}

  @Tool({
    name: 'list_documents',
    description:
      'List KnowledgeHub documents with pagination, substring search, and sorting.',
    inputSchema: z.object({
      page: z
        .number()
        .int()
        .min(1)
        .max(1000000)
        .default(1)
        .describe('One-based page number.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(20)
        .describe('Number of documents to return per page, from 1 to 100.'),
      search: z
        .string()
        .trim()
        .max(100)
        .optional()
        .describe(
          'Optional case-insensitive substring search for titles and descriptions.',
        ),
      sortBy: z
        .enum(['title', 'createdAt', 'updatedAt'])
        .default('createdAt')
        .describe('Document field to sort by.'),
      sortOrder: z
        .enum(['asc', 'desc'])
        .default('desc')
        .describe('Ascending or descending sort direction.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async listDocuments(input: {
    page?: number;
    limit?: number;
    search?: string;
    sortBy?: 'title' | 'createdAt' | 'updatedAt';
    sortOrder?: 'asc' | 'desc';
  }) {
    try {
      return await this.documents.findAll({
        page: input.page ?? 1,
        limit: input.limit ?? 20,
        search: input.search || undefined,
        sortBy: input.sortBy ?? 'createdAt',
        sortOrder: input.sortOrder ?? 'desc',
      });
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'get_document',
    description: 'Get metadata for one document by its UUID.',
    inputSchema: z.object({
      id: uuidSchema.describe('The document UUID.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async getDocument(input: { id: string }) {
    try {
      return await this.documents.findOne(input.id);
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'get_document_content',
    description: 'Get the extracted text and extraction metadata for a document.',
    inputSchema: z.object({
      id: uuidSchema.describe('The document UUID.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async getDocumentContent(input: { id: string }) {
    try {
      return await this.documentIngestion.getContent(input.id);
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'list_document_chunks',
    description:
      'List a document UUID’s stored chunks with pagination and chunk metadata.',
    inputSchema: z.object({
      documentId: uuidSchema.describe('The document UUID.'),
      page: z
        .number()
        .int()
        .min(1)
        .max(1000000)
        .default(1)
        .describe('One-based page number.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(20)
        .describe('Number of chunks to return per page, from 1 to 100.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async listDocumentChunks(input: {
    documentId: string;
    page?: number;
    limit?: number;
  }) {
    try {
      return await this.documentChunking.getChunks(
        input.documentId,
        input.page ?? 1,
        input.limit ?? 20,
      );
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'semantic_search',
    description:
      'Search indexed document chunks semantically, optionally restricted to one document.',
    inputSchema: z.object({
      query: querySchema,
      topK: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(5)
        .describe('Maximum number of matching chunks, from 1 to 20.'),
      documentId: uuidSchema
        .optional()
        .describe('Optional document UUID used to restrict the search.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async semanticSearch(input: {
    query: string;
    topK?: number;
    documentId?: string;
  }) {
    try {
      return await this.search.search({
        query: input.query,
        topK: input.topK ?? 5,
        documentId: input.documentId,
      });
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'get_rag_context',
    description:
      'Retrieve and assemble token-bounded document context with stable source citations.',
    inputSchema: z.object({
      query: querySchema,
      topK: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(4)
        .describe('Maximum number of chunks to retrieve, from 1 to 20.'),
      maxContextTokens: z
        .number()
        .int()
        .min(256)
        .max(8000)
        .default(1200)
        .describe('Maximum formatted context size in tokens.'),
      documentId: uuidSchema
        .optional()
        .describe('Optional document UUID used to restrict retrieval.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async getRagContext(input: {
    query: string;
    topK?: number;
    maxContextTokens?: number;
    documentId?: string;
  }) {
    try {
      return await this.ragContext.assemble({
        query: input.query,
        topK: input.topK ?? 4,
        maxContextTokens: input.maxContextTokens ?? 1200,
        documentId: input.documentId,
      });
    } catch (error) {
      return safeToolError(error);
    }
  }

  @Tool({
    name: 'ask_documents',
    description:
      'Answer a natural-language question using retrieved documents and validated source citations.',
    inputSchema: z.object({
      query: querySchema,
      topK: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(4)
        .describe('Maximum number of chunks to retrieve, from 1 to 20.'),
      maxContextTokens: z
        .number()
        .int()
        .min(256)
        .max(8000)
        .default(1200)
        .describe('Maximum formatted context size in tokens.'),
      documentId: uuidSchema
        .optional()
        .describe('Optional document UUID used to restrict retrieval.'),
    }),
    outputSchema: looseOutputSchema,
    annotations: { readOnlyHint: true },
  })
  async askDocuments(input: {
    query: string;
    topK?: number;
    maxContextTokens?: number;
    documentId?: string;
  }) {
    try {
      return await this.ragAnswer.answer({
        query: input.query,
        topK: input.topK ?? 4,
        maxContextTokens: input.maxContextTokens ?? 1200,
        documentId: input.documentId,
      });
    } catch (error) {
      return safeToolError(error);
    }
  }
}
