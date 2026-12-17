import { ApiProperty } from '@nestjs/swagger';

export class EmbeddingDependencyHealthDto {
  @ApiProperty({ enum: ['ok', 'unavailable'] })
  status: 'ok' | 'unavailable';
}

export class EmbeddingHealthResponseDto {
  @ApiProperty({ enum: ['ok', 'degraded'] })
  status: 'ok' | 'degraded';

  @ApiProperty({ type: EmbeddingDependencyHealthDto })
  ollama: EmbeddingDependencyHealthDto;

  @ApiProperty({ type: EmbeddingDependencyHealthDto })
  chroma: EmbeddingDependencyHealthDto;
}
