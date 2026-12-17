import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { DocumentFileExtension } from '../validators/document-file.validator.js';

const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx|txt)$/;

@Injectable()
export class DocumentStorageService {
  private readonly uploadDirectory: string;

  constructor(configService: ConfigService) {
    const configuredDirectory =
      configService.get<string>('UPLOAD_DIR') || './uploads/documents';
    this.uploadDirectory = resolve(process.cwd(), configuredDirectory);
  }

  async store(
    buffer: Buffer,
    extension: DocumentFileExtension,
  ): Promise<string> {
    await mkdir(this.uploadDirectory, { recursive: true });

    const storageKey = `${randomUUID()}${extension}`;
    const filePath = this.resolveStoragePath(storageKey);

    await writeFile(filePath, buffer, { flag: 'wx', mode: 0o600 });

    return storageKey;
  }

  async delete(storageKey: string): Promise<void> {
    const filePath = this.resolveStoragePath(storageKey);

    try {
      await unlink(filePath);
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return;
      }

      throw error;
    }
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveStoragePath(storageKey));
  }

  private resolveStoragePath(storageKey: string): string {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new Error('Invalid document storage key');
    }

    const filePath = resolve(this.uploadDirectory, storageKey);
    if (dirname(filePath) !== this.uploadDirectory) {
      throw new Error('Invalid document storage key');
    }

    return filePath;
  }
}
