import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthModule } from './health/health.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { SearchModule } from './search/search.module.js';
import { RagModule } from './rag/rag.module.js';
import { McpModule } from './mcp/mcp.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HealthModule,
    DocumentsModule,
    SearchModule,
    RagModule,
    McpModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
