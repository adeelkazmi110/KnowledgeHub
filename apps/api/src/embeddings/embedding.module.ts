import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ChromaVectorStore } from './chroma-vector.store.js';
import { EmbeddingHealthController } from './embedding-health.controller.js';
import { EmbeddingProvider } from './embedding-provider.js';
import { EmbeddingService } from './embedding.service.js';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider.js';
import { VectorStore } from './vector-store.js';

@Module({
  imports: [PrismaModule],
  controllers: [EmbeddingHealthController],
  providers: [
    EmbeddingService,
    { provide: EmbeddingProvider, useClass: OllamaEmbeddingProvider },
    { provide: VectorStore, useClass: ChromaVectorStore },
  ],
  exports: [EmbeddingService, EmbeddingProvider, VectorStore],
})
export class EmbeddingModule {}
