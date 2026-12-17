import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import { RagModule } from '../rag/rag.module.js';
import { SearchModule } from '../search/search.module.js';
import { KnowledgeHubTools } from './knowledge-hub.tools.js';

@Module({
  imports: [DocumentsModule, SearchModule, RagModule],
  providers: [KnowledgeHubTools],
})
export class KnowledgeHubToolsModule {}
