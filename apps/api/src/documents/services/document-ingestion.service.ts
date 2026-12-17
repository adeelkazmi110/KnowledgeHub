import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  DocumentExtractionError,
  DocumentExtractionService,
} from './document-extraction.service.js';
import { DocumentStorageService } from './document-storage.service.js';

const PROCESSING_FAILURE =
  'Document processing failed due to an internal error. Please try again.';

@Injectable()
export class DocumentIngestionService {
  private readonly logger = new Logger(DocumentIngestionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documentStorage: DocumentStorageService,
    private readonly documentExtraction: DocumentExtractionService,
  ) {}

  async process(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        storageKey: true,
        mimeType: true,
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status === 'READY') {
      return this.getProcessingInfo(id);
    }
    if (document.status === 'PROCESSING') {
      throw new ConflictException('Document is already being processed');
    }
    if (!document.storageKey || document.status === 'METADATA_ONLY') {
      throw new BadRequestException(
        'No uploaded file is available for this document',
      );
    }
    if (document.status !== 'UPLOADED' && document.status !== 'FAILED') {
      throw new ConflictException(
        'Document cannot be processed in its current state',
      );
    }

    const claim = await this.prisma.document.updateMany({
      where: {
        id,
        status: document.status,
        storageKey: document.storageKey,
      },
      data: {
        status: 'PROCESSING',
        processingError: null,
      },
    });

    if (claim.count === 0) {
      return this.resolveConcurrentRequest(id);
    }

    try {
      const buffer = await this.documentStorage.read(document.storageKey);
      const extracted = await this.documentExtraction.extract(
        buffer,
        document.mimeType ?? '',
        document.storageKey,
      );
      const content = await this.prisma.$transaction(async (transaction) => {
        const savedContent = await transaction.documentContent.upsert({
          where: { documentId: id },
          create: {
            documentId: id,
            extractedText: extracted.extractedText,
            pageCount: extracted.pageCount,
            wordCount: extracted.wordCount,
          },
          update: {
            extractedText: extracted.extractedText,
            pageCount: extracted.pageCount,
            wordCount: extracted.wordCount,
            extractedAt: new Date(),
            chunkingStatus: 'PENDING',
            chunkingError: null,
            chunkCount: 0,
            chunkSize: null,
            chunkOverlap: null,
            tokenizer: null,
            chunkingStrategy: null,
            chunkedAt: null,
          },
          select: {
            id: true,
            documentId: true,
            pageCount: true,
            wordCount: true,
            extractedAt: true,
          },
        });
        await transaction.documentChunk.deleteMany({
          where: { documentContentId: savedContent.id },
        });
        await transaction.$executeRaw`
          UPDATE "DocumentContent"
          SET "embeddingStatus" = 'PENDING',
              "embeddingError" = NULL,
              "embeddingModel" = NULL,
              "embeddingDimensions" = NULL,
              "embeddingCount" = 0,
              "embeddedAt" = NULL
          WHERE "id" = ${savedContent.id}
        `;

        const updated = await transaction.document.updateMany({
          where: { id, status: 'PROCESSING' },
          data: { status: 'READY', processingError: null },
        });
        if (updated.count !== 1) {
          throw new Error('Document processing state changed unexpectedly');
        }

        return savedContent;
      });

      return {
        documentId: content.documentId,
        status: 'READY' as const,
        pageCount: content.pageCount,
        wordCount: content.wordCount,
        extractedAt: content.extractedAt,
      };
    } catch (error) {
      const processingError =
        error instanceof DocumentExtractionError
          ? error.message
          : PROCESSING_FAILURE;

      try {
        await this.prisma.document.updateMany({
          where: { id, status: 'PROCESSING' },
          data: { status: 'FAILED', processingError },
        });
      } catch (statusError) {
        this.logger.error(
          `Could not persist failed processing status for document ${id}`,
          statusError instanceof Error ? statusError.stack : undefined,
        );
        throw new InternalServerErrorException(PROCESSING_FAILURE);
      }

      if (error instanceof DocumentExtractionError) {
        throw new UnprocessableEntityException(error.message);
      }

      this.logger.error(
        `Document processing failed for document ${id}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(PROCESSING_FAILURE);
    }
  }

  async getContent(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: {
        status: true,
        content: {
          select: {
            documentId: true,
            extractedText: true,
            pageCount: true,
            wordCount: true,
            extractedAt: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status !== 'READY' || !document.content) {
      throw new ConflictException('Document content is not available yet');
    }

    return document.content;
  }

  private async getProcessingInfo(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: {
        status: true,
        content: {
          select: {
            documentId: true,
            pageCount: true,
            wordCount: true,
            extractedAt: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status !== 'READY' || !document.content) {
      throw new InternalServerErrorException(
        'Document processing information is unavailable',
      );
    }

    return {
      ...document.content,
      status: 'READY' as const,
    };
  }

  private async resolveConcurrentRequest(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: { status: true },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status === 'READY') {
      return this.getProcessingInfo(id);
    }
    if (document.status === 'PROCESSING') {
      throw new ConflictException('Document is already being processed');
    }

    throw new ConflictException(
      'Document state changed before processing could start',
    );
  }
}
