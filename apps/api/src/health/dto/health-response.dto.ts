import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ example: 'ok' })
  status: string;

  @ApiProperty({ example: 'KnowledgeHub API' })
  service: string;

  @ApiProperty({ format: 'date-time' })
  timestamp: string;
}
