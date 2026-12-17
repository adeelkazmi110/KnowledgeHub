import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { DocumentChunkingService } from './services/document-chunking.service.js';
import { DocumentIngestionService } from './services/document-ingestion.service.js';
import { EmbeddingService } from '../embeddings/embedding.service.js';

describe('DocumentsController', () => {
  let app: INestApplication;
  const documentsService = {
    create: vi.fn(),
    upload: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const documentIngestion = {
    process: vi.fn(),
    getContent: vi.fn(),
  };
  const documentChunking = {
    chunk: vi.fn(),
    getChunks: vi.fn(),
  };
  const embeddingService = {
    embedDocument: vi.fn(),
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DocumentsController],
      providers: [
        { provide: DocumentsService, useValue: documentsService },
        { provide: DocumentIngestionService, useValue: documentIngestion },
        { provide: DocumentChunkingService, useValue: documentChunking },
        { provide: EmbeddingService, useValue: embeddingService },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /documents/upload', () => {
    it('uploads a validated file and returns document metadata', async () => {
      const document = {
        id: 'document-id',
        title: 'Report',
        description: '',
        originalFileName: 'report.pdf',
        mimeType: 'application/pdf',
        fileSize: 8,
        status: 'UPLOADED',
      };
      documentsService.upload.mockResolvedValue(document);

      await request(app.getHttpServer())
        .post('/documents/upload')
        .attach('file', Buffer.from('%PDF-1.7'), {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        })
        .expect(201)
        .expect(document);

      expect(documentsService.upload).toHaveBeenCalledWith(
        expect.objectContaining({ originalname: 'report.pdf' }),
        expect.any(Object),
      );
    });

    it('rejects a missing file', async () => {
      await request(app.getHttpServer())
        .post('/documents/upload')
        .field('title', 'Report')
        .expect(400);

      expect(documentsService.upload).not.toHaveBeenCalled();
    });

    it('rejects a file with content that does not match its extension', async () => {
      await request(app.getHttpServer())
        .post('/documents/upload')
        .attach('file', Buffer.from('not a PDF'), {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);

      expect(documentsService.upload).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /documents/:id', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';
    const updatedDocument = {
      id,
      title: 'Updated title',
      description: 'Updated description',
    };

    it('updates and returns a document', async () => {
      documentsService.update.mockResolvedValue(updatedDocument);

      await request(app.getHttpServer())
        .patch(`/documents/${id}`)
        .send({ title: 'Updated title' })
        .expect(200)
        .expect(updatedDocument);

      expect(documentsService.update).toHaveBeenCalledWith(id, {
        title: 'Updated title',
      });
    });

    it('rejects an invalid UUID', async () => {
      await request(app.getHttpServer())
        .patch('/documents/not-a-uuid')
        .send({ title: 'Updated title' })
        .expect(400);

      expect(documentsService.update).not.toHaveBeenCalled();
    });

    it.each([
      [{}, 'empty payload'],
      [{ title: 'No' }, 'short title'],
      [{ title: 123 }, 'non-string title'],
      [{ description: '' }, 'empty description'],
      [{ description: null }, 'null description'],
      [{ unexpected: 'value' }, 'unexpected property'],
    ])('rejects an invalid update (%s)', async (payload) => {
      await request(app.getHttpServer())
        .patch(`/documents/${id}`)
        .send(payload)
        .expect(400);

      expect(documentsService.update).not.toHaveBeenCalled();
    });

    it('returns 404 when the document does not exist', async () => {
      documentsService.update.mockRejectedValue(
        new NotFoundException('Document not found'),
      );

      await request(app.getHttpServer())
        .patch(`/documents/${id}`)
        .send({ description: 'Updated description' })
        .expect(404);
    });
  });

  describe('POST /documents/:id/process', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';

    it('processes a document', async () => {
      const result = {
        documentId: id,
        status: 'READY',
        pageCount: 2,
        wordCount: 10,
        extractedAt: '2026-01-01T00:00:00.000Z',
      };
      documentIngestion.process.mockResolvedValue(result);

      await request(app.getHttpServer())
        .post(`/documents/${id}/process`)
        .expect(201)
        .expect(result);

      expect(documentIngestion.process).toHaveBeenCalledWith(id);
    });

    it('rejects an invalid UUID', async () => {
      await request(app.getHttpServer())
        .post('/documents/not-a-uuid/process')
        .expect(400);

      expect(documentIngestion.process).not.toHaveBeenCalled();
    });
  });

  describe('GET /documents/:id/content', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';

    it('returns extracted content', async () => {
      const content = {
        documentId: id,
        extractedText: 'Extracted text',
        pageCount: 1,
        wordCount: 2,
        extractedAt: '2026-01-01T00:00:00.000Z',
      };
      documentIngestion.getContent.mockResolvedValue(content);

      await request(app.getHttpServer())
        .get(`/documents/${id}/content`)
        .expect(200)
        .expect(content);

      expect(documentIngestion.getContent).toHaveBeenCalledWith(id);
    });
  });

  describe('document chunking endpoints', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';

    it('chunks extracted text', async () => {
      const result = {
        documentId: id,
        chunkingStatus: 'COMPLETED',
        chunkCount: 1,
        chunkSize: 500,
        chunkOverlap: 75,
        tokenizer: 'js-tiktoken/cl100k_base',
        chunkingStrategy: 'recursive-paragraph-sentence-word',
        chunkedAt: '2026-01-01T00:00:00.000Z',
      };
      documentChunking.chunk.mockResolvedValue(result);

      await request(app.getHttpServer())
        .post(`/documents/${id}/chunk`)
        .expect(201)
        .expect(result);

      expect(documentChunking.chunk).toHaveBeenCalledWith(id);
    });

    it('rejects an invalid chunking UUID', async () => {
      await request(app.getHttpServer())
        .post('/documents/not-a-uuid/chunk')
        .expect(400);

      expect(documentChunking.chunk).not.toHaveBeenCalled();
    });

    it('retrieves chunks with validated pagination', async () => {
      const result = {
        documentId: id,
        chunkingStatus: 'COMPLETED',
        chunkCount: 1,
        chunkingConfiguration: {
          chunkSize: 500,
          chunkOverlap: 75,
          tokenizer: 'js-tiktoken/cl100k_base',
          chunkingStrategy: 'recursive-paragraph-sentence-word',
        },
        chunks: [],
        meta: {
          page: 2,
          limit: 10,
          total: 15,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        },
      };
      documentChunking.getChunks.mockResolvedValue(result);

      await request(app.getHttpServer())
        .get(`/documents/${id}/chunks?page=2&limit=10`)
        .expect(200)
        .expect(result);

      expect(documentChunking.getChunks).toHaveBeenCalledWith(id, 2, 10);
    });

    it('rejects invalid chunk pagination', async () => {
      await request(app.getHttpServer())
        .get(`/documents/${id}/chunks?page=0`)
        .expect(400);

      expect(documentChunking.getChunks).not.toHaveBeenCalled();
    });
  });

  describe('document embedding endpoint', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';

    it('embeds chunks for a valid document UUID', async () => {
      const result = {
        documentId: id,
        embeddingStatus: 'COMPLETED',
        embeddingModel: 'nomic-embed-text:v1.5',
        embeddingDimensions: 768,
        embeddingCount: 2,
        embeddedAt: '2026-01-01T00:00:00.000Z',
      };
      embeddingService.embedDocument.mockResolvedValue(result);

      await request(app.getHttpServer())
        .post(`/documents/${id}/embed`)
        .expect(201)
        .expect(result);

      expect(embeddingService.embedDocument).toHaveBeenCalledWith(id);
    });

    it('rejects an invalid embedding UUID', async () => {
      await request(app.getHttpServer())
        .post('/documents/not-a-uuid/embed')
        .expect(400);

      expect(embeddingService.embedDocument).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /documents/:id', () => {
    const id = 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8';

    it('deletes a document with no content response', async () => {
      documentsService.remove.mockResolvedValue({ id });

      await request(app.getHttpServer()).delete(`/documents/${id}`).expect(204);

      expect(documentsService.remove).toHaveBeenCalledWith(id);
    });

    it('rejects an invalid UUID', async () => {
      await request(app.getHttpServer())
        .delete('/documents/not-a-uuid')
        .expect(400);

      expect(documentsService.remove).not.toHaveBeenCalled();
    });

    it('returns 404 when the document does not exist', async () => {
      documentsService.remove.mockRejectedValue(
        new NotFoundException('Document not found'),
      );

      await request(app.getHttpServer()).delete(`/documents/${id}`).expect(404);
    });
  });
});
