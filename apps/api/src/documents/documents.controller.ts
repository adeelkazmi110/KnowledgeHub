import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Express } from 'express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/dto/api-error-response.dto.js';
import { DocumentsService } from './documents.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { QueryDocumentsDto } from './dto/query-documents.dto.js';
import { UploadDocumentDto } from './dto/upload-document.dto.js';
import { UpdateDocumentDto } from './dto/update-document.dto.js';
import {
  DocumentContentResponseDto,
  DocumentChunkingResponseDto,
  DocumentChunkingResultResponseDto,
  DocumentListResponseDto,
  DocumentProcessingResponseDto,
  DocumentResponseDto,
} from './dto/document-response.dto.js';
import { DocumentIngestionService } from './services/document-ingestion.service.js';
import { DocumentChunkingService } from './services/document-chunking.service.js';
import { QueryChunksDto } from './dto/query-chunks.dto.js';
import { EmbeddingService } from '../embeddings/embedding.service.js';
import { EmbeddingResponseDto } from '../embeddings/dto/embedding-response.dto.js';
import {
  DocumentFileValidator,
  MAX_DOCUMENT_FILE_SIZE,
} from './validators/document-file.validator.js';

@Controller('documents')
@ApiTags('Documents')
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly documentIngestion: DocumentIngestionService,
    private readonly documentChunking: DocumentChunkingService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a document record without a file' })
  @ApiBody({ type: CreateDocumentDto })
  @ApiResponse({
    status: 201,
    description: 'Document record created.',
    type: DocumentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Request validation failed.',
    type: ApiErrorResponseDto,
  })
  create(@Body() createDocumentDto: CreateDocumentDto) {
    return this.documentsService.create(createDocumentDto);
  }

  @Post('upload')
  @ApiOperation({ summary: 'Upload a document file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'Upload one PDF, DOCX, or plain-text file (maximum 10 MiB).',
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Document file to upload.',
        },
        title: {
          type: 'string',
          description: 'Optional document title.',
        },
        description: {
          type: 'string',
          description: 'Optional document description.',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'File stored and document metadata created.',
    type: DocumentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'The file is missing or invalid, or the form fields are invalid.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 413,
    description: 'The uploaded file exceeds the 10 MiB size limit.',
    type: ApiErrorResponseDto,
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_DOCUMENT_FILE_SIZE,
        files: 1,
      },
    }),
  )
  upload(
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_DOCUMENT_FILE_SIZE }),
          new DocumentFileValidator(),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body() uploadDocumentDto: UploadDocumentDto,
  ) {
    return this.documentsService.upload(file, uploadDocumentDto);
  }

  @Get()
  @ApiOperation({ summary: 'List documents with pagination and search' })
  @ApiQuery({
    name: 'page',
    required: false,
    schema: { type: 'integer', minimum: 1, default: 1 },
    description: '1-based page number.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    description: 'Number of documents per page (maximum 100).',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    schema: { type: 'string', maxLength: 100 },
    description:
      'Case-insensitive substring search in document title and description.',
  })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    schema: {
      type: 'string',
      enum: ['title', 'createdAt', 'updatedAt'],
      default: 'createdAt',
    },
    description: 'Field used to sort the results.',
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
    description: 'Sort direction.',
  })
  @ApiResponse({
    status: 200,
    description: 'A page of documents and pagination metadata.',
    type: DocumentListResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'A query parameter is invalid.',
    type: ApiErrorResponseDto,
  })
  findAll(@Query() query: QueryDocumentsDto) {
    return this.documentsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document metadata by ID' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Document metadata.',
    type: DocumentResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  @Post(':id/process')
  @ApiOperation({ summary: 'Extract text from an uploaded document' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 201,
    description: 'Document processed; returns processing summary.',
    type: DocumentProcessingResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'The ID is not a UUID or no uploaded file is available for this document.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Document is processing or cannot be processed in its state.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'The file could not be processed or has no extractable text.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 500,
    description: 'Document processing failed due to an internal error.',
    type: ApiErrorResponseDto,
  })
  process(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.documentIngestion.process(id);
  }

  @Get(':id/content')
  @ApiOperation({ summary: 'Retrieve extracted document content' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Extracted text and extraction metadata.',
    type: DocumentContentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'The ID is not a UUID.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Extracted content is not available yet.',
    type: ApiErrorResponseDto,
  })
  content(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.documentIngestion.getContent(id);
  }

  @Post(':id/chunk')
  @ApiOperation({ summary: 'Chunk successfully extracted document text' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 201,
    description: 'Document text chunked and chunks replaced.',
    type: DocumentChunkingResultResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'The ID is not a UUID.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Successfully extracted text is unavailable or chunking is already in progress.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Extracted document text is empty.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 500,
    description: 'Chunking failed; existing chunks are preserved.',
    type: ApiErrorResponseDto,
  })
  chunk(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.documentChunking.chunk(id);
  }

  @Get(':id/chunks')
  @ApiOperation({ summary: 'Retrieve generated document chunks' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    schema: { type: 'integer', minimum: 1, default: 1 },
    description: '1-based page number.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    description: 'Number of chunks per page (maximum 100).',
  })
  @ApiResponse({
    status: 200,
    description: 'Chunking status, configuration, and a page of chunks.',
    type: DocumentChunkingResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'The ID or pagination query is invalid.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Successfully extracted document text is not available.',
    type: ApiErrorResponseDto,
  })
  chunks(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: QueryChunksDto,
  ) {
    return this.documentChunking.getChunks(id, query.page, query.limit);
  }

  @Post(':id/embed')
  @ApiOperation({ summary: 'Generate and persist document chunk embeddings' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 201,
    description: 'Document chunks embedded and indexed in ChromaDB.',
    type: EmbeddingResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'The ID is not a UUID.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Document content is unavailable or an embedding is in progress.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'Document has no chunks to embed.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Ollama or its configured embedding model is unavailable.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 500,
    description: 'Embedding or vector storage failed.',
    type: ApiErrorResponseDto,
  })
  embed(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.embeddingService.embedDocument(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update document title or description' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiBody({ type: UpdateDocumentDto })
  @ApiResponse({
    status: 200,
    description: 'Updated document metadata.',
    type: DocumentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'The ID or request body is invalid, or no fields were provided.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateDocumentDto: UpdateDocumentDto,
  ) {
    if (
      updateDocumentDto.title === undefined &&
      updateDocumentDto.description === undefined
    ) {
      throw new BadRequestException('At least one field must be provided');
    }

    return this.documentsService.update(id, updateDocumentDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a document and its stored file' })
  @ApiParam({
    name: 'id',
    description: 'Document UUID.',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 204,
    description: 'Document deleted; no response body.',
  })
  @ApiResponse({
    status: 400,
    description: 'The ID is not a UUID.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Document not found.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 500,
    description:
      'The document was deleted, but its stored file could not be removed.',
    type: ApiErrorResponseDto,
  })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.documentsService.remove(id);
  }
}
