import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { DocumentStorageService } from './services/document-storage.service.js';
import { DocumentExtractionService } from './services/document-extraction.service.js';
import { DocumentIngestionService } from './services/document-ingestion.service.js';
import { DocumentChunkingService } from './services/document-chunking.service.js';
import { TokenCounterService } from './services/token-counter.service.js';
import { EmbeddingModule } from '../embeddings/embedding.module.js';

@Module({
  imports: [PrismaModule, EmbeddingModule],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    DocumentStorageService,
    DocumentExtractionService,
    DocumentIngestionService,
    DocumentChunkingService,
    TokenCounterService,
  ],
  exports: [
    DocumentsService,
    DocumentIngestionService,
    DocumentChunkingService,
    TokenCounterService,
  ],
})
export class DocumentsModule {}
