import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Express } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DocumentsService } from './documents.service.js';
import { DocumentStorageService } from './services/document-storage.service.js';

describe('DocumentsService', () => {
  let service: DocumentsService;
  const documentModel = {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const documentStorage = {
    store: vi.fn(),
    delete: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        {
          provide: PrismaService,
          useValue: { document: documentModel },
        },
        {
          provide: DocumentStorageService,
          useValue: documentStorage,
        },
      ],
    }).compile();

    service = module.get<DocumentsService>(DocumentsService);
  });

  describe('update', () => {
    it('updates a document through Prisma', async () => {
      const document = { id: 'document-id', title: 'Updated title' };
      documentModel.update.mockResolvedValue(document);

      await expect(
        service.update('document-id', { title: 'Updated title' }),
      ).resolves.toBe(document);
      expect(documentModel.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'document-id' },
          data: { title: 'Updated title' },
        }),
      );
    });

    it('converts Prisma missing-record errors to 404', async () => {
      documentModel.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.update('missing-id', { title: 'Updated title' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('upload', () => {
    const file = {
      originalname: 'report.pdf',
      mimetype: 'application/octet-stream',
      size: 8,
      buffer: Buffer.from('%PDF-1.7'),
    } as Express.Multer.File;

    it('stores the file and creates a safe document record', async () => {
      const document = { id: 'document-id', title: 'report' };
      documentStorage.store.mockResolvedValue(
        'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8.pdf',
      );
      documentModel.create.mockResolvedValue(document);

      await expect(service.upload(file, {})).resolves.toBe(document);
      expect(documentStorage.store).toHaveBeenCalledWith(file.buffer, '.pdf');
      expect(documentModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'report',
            description: '',
            originalFileName: 'report.pdf',
            mimeType: 'application/pdf',
            fileSize: 8,
            status: 'UPLOADED',
          }),
        }),
      );
    });

    it('removes the stored file if document creation fails', async () => {
      const error = new Error('Database operation failed');
      documentStorage.store.mockResolvedValue(
        'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8.pdf',
      );
      documentModel.create.mockRejectedValue(error);

      await expect(service.upload(file, {})).rejects.toBe(error);
      expect(documentStorage.delete).toHaveBeenCalledWith(
        'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8.pdf',
      );
    });
  });

  describe('remove', () => {
    it('deletes a document through Prisma', async () => {
      const deletedDocument = {
        id: 'document-id',
        storageKey: 'a51a37f1-8f33-4cd7-8f43-e6804c8ed1c8.pdf',
      };
      documentModel.delete.mockResolvedValue(deletedDocument);

      await expect(service.remove('document-id')).resolves.toEqual({
        id: 'document-id',
      });
      expect(documentModel.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'document-id' } }),
      );
      expect(documentStorage.delete).toHaveBeenCalledWith(
        deletedDocument.storageKey,
      );
    });

    it('converts Prisma missing-record errors to 404', async () => {
      documentModel.findUnique.mockResolvedValue({
        id: 'missing-id',
        storageKey: null,
      });
      documentModel.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      );

      await expect(service.remove('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
