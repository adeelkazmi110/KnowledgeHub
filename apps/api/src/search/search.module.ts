import { Module } from '@nestjs/common';
import { EmbeddingModule } from '../embeddings/embedding.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

@Module({
  imports: [EmbeddingModule, PrismaModule],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
