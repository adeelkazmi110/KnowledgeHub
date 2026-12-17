import { ApiProperty } from '@nestjs/swagger';
import { RagContextSourceDto } from './rag-context-response.dto.js';

export class RagAnswerMetadataDto {
  @ApiProperty({ description: 'Chat model that generated the answer.' })
  model: string;

  @ApiProperty({
    minimum: 0,
    description: 'Chunks returned by semantic retrieval.',
  })
  retrievedChunks: number;

  @ApiProperty({
    minimum: 0,
    description: 'Chunks included in the prepared context.',
  })
  includedChunks: number;

  @ApiProperty({
    minimum: 0,
    description: 'Token count of the complete prepared context.',
  })
  contextTokens: number;
}

export class RagAskResponseDto {
  @ApiProperty({ description: 'The original request query.' })
  query: string;

  @ApiProperty({
    description:
      'Answer grounded in retrieved documents, or a no-relevant-context notice.',
  })
  answer: string;

  @ApiProperty({
    type: [RagContextSourceDto],
    description: 'Only source records cited by the returned answer.',
  })
  sources: RagContextSourceDto[];

  @ApiProperty({ type: RagAnswerMetadataDto })
  metadata: RagAnswerMetadataDto;
}
