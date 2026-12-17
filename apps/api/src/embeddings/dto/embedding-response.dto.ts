import { ApiProperty } from '@nestjs/swagger';

export class EmbeddingResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document identifier.' })
  documentId: string;

  @ApiProperty({
    enum: ['COMPLETED'],
    description: 'Embedding lifecycle status.',
  })
  embeddingStatus: 'COMPLETED';

  @ApiProperty({ example: 'nomic-embed-text:v1.5' })
  embeddingModel: string;

  @ApiProperty({ example: 768, minimum: 1 })
  embeddingDimensions: number;

  @ApiProperty({ minimum: 1, description: 'Number of embedded chunks.' })
  embeddingCount: number;

  @ApiProperty({ format: 'date-time' })
  embeddedAt: Date;
}
