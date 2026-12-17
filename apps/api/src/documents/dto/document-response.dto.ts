import { ApiProperty } from '@nestjs/swagger';

export class DocumentResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document identifier.' })
  id: string;

  @ApiProperty({ description: 'Document title.' })
  title: string;

  @ApiProperty({ description: 'Document description.' })
  description: string;

  @ApiProperty({ nullable: true, description: 'Original uploaded filename.' })
  originalFileName: string | null;

  @ApiProperty({ nullable: true, description: 'Detected MIME type.' })
  mimeType: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Uploaded file size in bytes.',
  })
  fileSize: number | null;

  @ApiProperty({
    enum: ['METADATA_ONLY', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED'],
    description: 'Current document processing status.',
  })
  status: string;

  @ApiProperty({ format: 'date-time', description: 'Creation timestamp.' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time', description: 'Last update timestamp.' })
  updatedAt: Date;
}

export class DocumentListMetaResponseDto {
  @ApiProperty({ minimum: 1, description: 'Current 1-based page.' })
  page: number;

  @ApiProperty({ minimum: 1, maximum: 100, description: 'Page size.' })
  limit: number;

  @ApiProperty({ minimum: 0, description: 'Number of matching documents.' })
  total: number;

  @ApiProperty({ minimum: 0, description: 'Number of available pages.' })
  totalPages: number;

  @ApiProperty({ description: 'Whether another page follows.' })
  hasNextPage: boolean;

  @ApiProperty({ description: 'Whether a previous page exists.' })
  hasPreviousPage: boolean;
}

export class DocumentListResponseDto {
  @ApiProperty({ type: [DocumentResponseDto] })
  data: DocumentResponseDto[];

  @ApiProperty({ type: DocumentListMetaResponseDto })
  meta: DocumentListMetaResponseDto;
}

export class DocumentProcessingResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Processed document ID.' })
  documentId: string;

  @ApiProperty({ enum: ['READY'], description: 'Processing result status.' })
  status: 'READY';

  @ApiProperty({
    nullable: true,
    description: 'Page count, or null when the format does not provide it.',
  })
  pageCount: number | null;

  @ApiProperty({ minimum: 0, description: 'Number of extracted words.' })
  wordCount: number;

  @ApiProperty({ format: 'date-time', description: 'Extraction timestamp.' })
  extractedAt: Date;
}

export class DocumentContentResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document ID.' })
  documentId: string;

  @ApiProperty({ description: 'Extracted and normalized plain text.' })
  extractedText: string;

  @ApiProperty({
    nullable: true,
    description: 'Page count, or null when the format does not provide it.',
  })
  pageCount: number | null;

  @ApiProperty({ minimum: 0, description: 'Number of extracted words.' })
  wordCount: number;

  @ApiProperty({ format: 'date-time', description: 'Extraction timestamp.' })
  extractedAt: Date;
}

export class DocumentChunkingConfigurationResponseDto {
  @ApiProperty({
    nullable: true,
    description: 'Maximum target size of a chunk in tokens.',
  })
  chunkSize: number | null;

  @ApiProperty({
    nullable: true,
    description: 'Maximum token overlap between consecutive chunks.',
  })
  chunkOverlap: number | null;

  @ApiProperty({
    nullable: true,
    description: 'Tokenizer implementation and encoding.',
  })
  tokenizer: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Chunk splitting strategy used.',
  })
  chunkingStrategy: string | null;
}

export class DocumentChunkResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Chunk identifier.' })
  id: string;

  @ApiProperty({ minimum: 0, description: 'Zero-based chunk index.' })
  chunkIndex: number;

  @ApiProperty({ description: 'Chunk text.' })
  content: string;

  @ApiProperty({ minimum: 0, description: 'Token count for this chunk.' })
  tokenCount: number;

  @ApiProperty({
    minimum: 0,
    description: 'Inclusive UTF-16 code-unit offset in extracted text.',
  })
  startChar: number;

  @ApiProperty({
    minimum: 0,
    description: 'Exclusive UTF-16 code-unit offset in extracted text.',
  })
  endChar: number;

  @ApiProperty({ format: 'date-time', description: 'Chunk creation timestamp.' })
  createdAt: Date;
}

export class DocumentChunksMetaResponseDto {
  @ApiProperty({ minimum: 1, description: 'Current 1-based page.' })
  page: number;

  @ApiProperty({ minimum: 1, maximum: 100, description: 'Page size.' })
  limit: number;

  @ApiProperty({ minimum: 0, description: 'Number of available chunks.' })
  total: number;

  @ApiProperty({ minimum: 0, description: 'Number of available pages.' })
  totalPages: number;

  @ApiProperty({ description: 'Whether another page follows.' })
  hasNextPage: boolean;

  @ApiProperty({ description: 'Whether a previous page exists.' })
  hasPreviousPage: boolean;
}

export class DocumentChunkingResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document identifier.' })
  documentId: string;

  @ApiProperty({
    enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
    description: 'Current chunking status.',
  })
  chunkingStatus: string;

  @ApiProperty({ minimum: 0, description: 'Total number of generated chunks.' })
  chunkCount: number;

  @ApiProperty({
    type: DocumentChunkingConfigurationResponseDto,
    description: 'Chunking configuration used for the last chunking operation.',
  })
  chunkingConfiguration: DocumentChunkingConfigurationResponseDto;

  @ApiProperty({ type: [DocumentChunkResponseDto] })
  chunks: DocumentChunkResponseDto[];

  @ApiProperty({ type: DocumentChunksMetaResponseDto })
  meta: DocumentChunksMetaResponseDto;
}

export class DocumentChunkingResultResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document identifier.' })
  documentId: string;

  @ApiProperty({ enum: ['COMPLETED'], description: 'Chunking result status.' })
  chunkingStatus: 'COMPLETED';

  @ApiProperty({ minimum: 0, description: 'Total number of generated chunks.' })
  chunkCount: number;

  @ApiProperty({ minimum: 1, description: 'Chunk size in tokens.' })
  chunkSize: number;

  @ApiProperty({ minimum: 0, description: 'Overlap in tokens.' })
  chunkOverlap: number;

  @ApiProperty({ description: 'Tokenizer implementation and encoding.' })
  tokenizer: string;

  @ApiProperty({ description: 'Chunk splitting strategy used.' })
  chunkingStrategy: string;

  @ApiProperty({ format: 'date-time', description: 'Chunking timestamp.' })
  chunkedAt: Date;
}
