import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { basename, extname } from 'node:path';
import type { Express } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { QueryDocumentsDto } from './dto/query-documents.dto.js';
import type { DocumentSortField } from './dto/query-documents.dto.js';
import { UploadDocumentDto } from './dto/upload-document.dto.js';
import { UpdateDocumentDto } from './dto/update-document.dto.js';
import { DocumentStorageService } from './services/document-storage.service.js';
import { getDocumentFileInfo } from './validators/document-file.validator.js';

const SAFE_DOCUMENT_SELECT = {
  id: true,
  title: true,
  description: true,
  originalFileName: true,
  mimeType: true,
  fileSize: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentSelect;

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documentStorage: DocumentStorageService,
  ) {}

  create(createDocumentDto: CreateDocumentDto) {
    return this.prisma.document.create({
      data: {
        title: createDocumentDto.title,
        description: createDocumentDto.description,
      },
      select: SAFE_DOCUMENT_SELECT,
    });
  }

  async findAll(query: QueryDocumentsDto) {
    const where: Prisma.DocumentWhereInput = query.search
      ? {
          OR: [
            {
              title: {
                contains: query.search,
                mode: 'insensitive',
              },
            },
            {
              description: {
                contains: query.search,
                mode: 'insensitive',
              },
            },
          ],
        }
      : {};

    const sortFields: Record<
      DocumentSortField,
      Prisma.DocumentOrderByWithRelationInput
    > = {
      title: { title: query.sortOrder },
      createdAt: { createdAt: query.sortOrder },
      updatedAt: { updatedAt: query.sortOrder },
    };

    const [data, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [sortFields[query.sortBy], { id: 'asc' }],
        select: SAFE_DOCUMENT_SELECT,
      }),
      this.prisma.document.count({ where }),
    ]);

    const totalPages = Math.ceil(total / query.limit);

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  }

  async findOne(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: SAFE_DOCUMENT_SELECT,
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    return document;
  }

  async upload(file: Express.Multer.File, uploadDocumentDto: UploadDocumentDto) {
    const fileInfo = getDocumentFileInfo(file);
    if (!fileInfo) {
      throw new BadRequestException(
        'Only valid PDF, DOCX, and plain-text files are allowed',
      );
    }

    const storageKey = await this.documentStorage.store(
      file.buffer,
      fileInfo.extension,
    );
    const safeOriginalName = basename(file.originalname.replace(/\\/g, '/'));
    const originalExtension = extname(safeOriginalName);
    const title =
      uploadDocumentDto.title?.trim() ||
      basename(safeOriginalName, originalExtension);

    try {
      return await this.prisma.document.create({
        data: {
          title,
          description: uploadDocumentDto.description ?? '',
          originalFileName: file.originalname,
          storageKey,
          mimeType: fileInfo.mimeType,
          fileSize: file.size,
          status: 'UPLOADED',
        },
        select: SAFE_DOCUMENT_SELECT,
      });
    } catch (error) {
      try {
        await this.documentStorage.delete(storageKey);
      } catch (cleanupError) {
        this.logger.error(
          `Failed to remove uploaded file ${storageKey} after document creation failed`,
          cleanupError instanceof Error ? cleanupError.stack : undefined,
        );
      }

      throw error;
    }
  }

  async update(id: string, updateDocumentDto: UpdateDocumentDto) {
    try {
      return await this.prisma.document.update({
        where: { id },
        data: updateDocumentDto,
        select: SAFE_DOCUMENT_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Document not found');
      }

      throw error;
    }
  }

  async remove(id: string) {
    let deletedDocument: Prisma.DocumentModel;
    try {
      deletedDocument = await this.prisma.document.delete({
        where: { id },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Document not found');
      }

      throw error;
    }

    const { storageKey, ...publicDocument } = deletedDocument;
    if (storageKey) {
      try {
        await this.documentStorage.delete(storageKey);
      } catch (error) {
        this.logger.error(
          `Document ${id} was deleted, but stored file cleanup failed`,
          error instanceof Error ? error.stack : undefined,
        );
        throw new InternalServerErrorException(
          'Document was deleted, but its file could not be removed',
        );
      }
    }

    return publicDocument;
  }
}
