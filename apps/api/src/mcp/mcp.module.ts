import { Module } from '@nestjs/common';
import { McpModule as NestMcpModule } from '@nestjs/mcp';
import { KnowledgeHubToolsModule } from './knowledge-hub-tools.module.js';

@Module({
  imports: [
    NestMcpModule.forRoot({
      name: 'KnowledgeHub',
      version: '1.0.0',
      instructions:
        'Use these read-only tools to inspect documents, retrieve source excerpts, and answer questions grounded in indexed document content.',
      include: [KnowledgeHubToolsModule],
      path: 'mcp',
      http: {
        legacy: 'stateless',
        responseMode: 'json',
        allowedOrigins: ['localhost', '127.0.0.1', '[::1]'],
        allowedHosts: ['localhost', '127.0.0.1', '[::1]'],
      },
    }),
    KnowledgeHubToolsModule,
  ],
})
export class McpModule {}
