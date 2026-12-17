import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { EmbeddingProvider } from './embedding-provider.js';
import { EmbeddingHealthResponseDto } from './dto/embedding-health-response.dto.js';
import { VectorStore } from './vector-store.js';

@Controller('health')
@ApiTags('Health')
export class EmbeddingHealthController {
  constructor(
    private readonly embeddingProvider: EmbeddingProvider,
    private readonly vectorStore: VectorStore,
  ) {}

  @Get('dependencies')
  @ApiOperation({ summary: 'Check Ollama and ChromaDB connectivity' })
  @ApiResponse({
    status: 200,
    description: 'Dependency health without exposing internal configuration.',
    type: EmbeddingHealthResponseDto,
  })
  async check() {
    const [ollamaResult, chromaResult] = await Promise.allSettled([
      this.embeddingProvider.checkHealth(),
      this.vectorStore.checkHealth(),
    ]);
    const ollama = ollamaResult.status === 'fulfilled' ? 'ok' : 'unavailable';
    const chroma = chromaResult.status === 'fulfilled' ? 'ok' : 'unavailable';

    return {
      status: ollama === 'ok' && chroma === 'ok' ? 'ok' : 'degraded',
      ollama: { status: ollama },
      chroma: { status: chroma },
    } as const;
  }
}
