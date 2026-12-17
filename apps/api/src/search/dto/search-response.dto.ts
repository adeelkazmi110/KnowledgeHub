import { ApiProperty } from '@nestjs/swagger';

export class SearchResultDto {
  @ApiProperty({ format: 'uuid', description: 'Source document identifier.' })
  documentId: string;

  @ApiProperty({ description: 'Source document title.' })
  documentTitle: string;

  @ApiProperty({ format: 'uuid', description: 'Source chunk identifier.' })
  chunkId: string;

  @ApiProperty({ minimum: 0, description: 'Zero-based source chunk index.' })
  chunkIndex: number;

  @ApiProperty({ description: 'Chunk text retrieved from PostgreSQL.' })
  content: string;

  @ApiProperty({
    description:
      'Cosine distance from the query vector; lower values indicate closer matches.',
    minimum: 0,
  })
  distance: number;
}

export class SearchResponseDto {
  @ApiProperty({ description: 'The original search query.' })
  query: string;

  @ApiProperty({ description: 'Embedding model used for the query.' })
  model: string;

  @ApiProperty({ minimum: 0, description: 'Number of returned results.' })
  totalResults: number;

  @ApiProperty({ type: [SearchResultDto] })
  results: SearchResultDto[];
}
