import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { SearchModule } from '../search/search.module.js';
import { RagController } from './rag.controller.js';
import { RagAnswerService } from './rag-answer.service.js';
import { RagContextService } from './rag-context.service.js';

@Module({
  imports: [ChatModule, SearchModule, DocumentsModule],
  controllers: [RagController],
  providers: [RagContextService, RagAnswerService],
  exports: [RagContextService, RagAnswerService],
})
export class RagModule {}
