import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/dto/api-error-response.dto.js';
import { SearchDocumentsDto } from './dto/search-documents.dto.js';
import { SearchResponseDto } from './dto/search-response.dto.js';
import { SearchService } from './search.service.js';

@Controller('search')
@ApiTags('Search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Post()
  @ApiOperation({
    summary: 'Search embedded document chunks by semantic similarity',
    description:
      'Embeds the query with the configured model and returns nearest document chunks ordered by cosine distance. Lower distance means a closer match.',
  })
  @ApiBody({
    type: SearchDocumentsDto,
    examples: {
      semanticSearch: {
        summary: 'Search all indexed documents',
        value: {
          query: 'How does NestJS organize application components?',
          topK: 5,
        },
      },
      documentFilter: {
        summary: 'Search within one document',
        value: {
          query: 'module organization',
          topK: 3,
          documentId: 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Semantic search completed; results can be empty.',
    type: SearchResponseDto,
    schema: {
      example: {
        query: 'How does NestJS organize application components?',
        model: 'nomic-embed-text:v1.5',
        totalResults: 1,
        results: [
          {
            documentId: 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8',
            documentTitle: 'NestJS Architecture',
            chunkId: '30c77dc3-c3d5-40c0-959f-5bd1a61cc256',
            chunkIndex: 0,
            content:
              'NestJS organizes application components using modules...',
            distance: 0.18,
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Request validation failed.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'The requested document filter does not exist.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 422,
    description: 'The configured embedding model or vector dimensions conflict.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Ollama or ChromaDB is unavailable.',
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: 500,
    description: 'The source records could not be read.',
    type: ApiErrorResponseDto,
  })
  search(@Body() dto: SearchDocumentsDto) {
    return this.searchService.search(dto);
  }
}
