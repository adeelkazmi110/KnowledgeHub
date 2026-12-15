import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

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

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DocumentsController],
      providers: [{ provide: DocumentsService, useValue: documentsService }],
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
