import { FileValidator } from '@nestjs/common';
import type { Express } from 'express';
import { extname } from 'node:path';

export const MAX_DOCUMENT_FILE_SIZE = 10 * 1024 * 1024;

export type DocumentFileExtension = '.pdf' | '.docx' | '.txt';

export interface DocumentFileInfo {
  extension: DocumentFileExtension;
  mimeType: string;
}

export function getDocumentFileInfo(
  file: Pick<Express.Multer.File, 'buffer' | 'originalname'>,
): DocumentFileInfo | undefined {
  const buffer = file.buffer;
  if (!Buffer.isBuffer(buffer)) {
    return undefined;
  }

  const extension = extname(file.originalname).toLowerCase();

  if (
    extension === '.pdf' &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return { extension, mimeType: 'application/pdf' };
  }

  if (extension === '.docx' && isDocxArchive(buffer)) {
    return {
      extension,
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (extension === '.txt' && isPlainText(buffer)) {
    return { extension, mimeType: 'text/plain' };
  }

  return undefined;
}

export class DocumentFileValidator extends FileValidator<
  Record<string, never>,
  Express.Multer.File
> {
  constructor() {
    super({});
  }

  isValid(file?: Express.Multer.File): boolean {
    return file !== undefined && getDocumentFileInfo(file) !== undefined;
  }

  buildErrorMessage(): string {
    return 'Only valid PDF, DOCX, and plain-text files are allowed';
  }
}

export function decodePlainText(buffer: Buffer): string {
  const encoding =
    buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe
      ? 'utf-16le'
      : buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';

  return new TextDecoder(encoding, { fatal: true }).decode(buffer);
}

function isPlainText(buffer: Buffer): boolean {
  try {
    const text = decodePlainText(buffer);
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text);
  } catch {
    return false;
  }
}

function isDocxArchive(buffer: Buffer): boolean {
  if (buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) {
    return false;
  }

  const minEndOffset = Math.max(0, buffer.length - 22 - 0xffff);
  let endOffset = -1;

  for (let offset = buffer.length - 22; offset >= minEndOffset; offset -= 1) {
    if (
      buffer.readUInt32LE(offset) === 0x06054b50 &&
      offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length
    ) {
      endOffset = offset;
      break;
    }
  }

  if (
    endOffset < 0 ||
    buffer.readUInt16LE(endOffset + 4) !== 0 ||
    buffer.readUInt16LE(endOffset + 6) !== 0 ||
    buffer.readUInt16LE(endOffset + 8) !== buffer.readUInt16LE(endOffset + 10)
  ) {
    return false;
  }

  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const directorySize = buffer.readUInt32LE(endOffset + 12);
  const directoryOffset = buffer.readUInt32LE(endOffset + 16);
  const directoryEnd = directoryOffset + directorySize;

  if (directoryEnd > endOffset) {
    return false;
  }

  let hasContentTypes = false;
  let hasDocumentXml = false;
  let offset = directoryOffset;

  for (let entry = 0; entry < entryCount; entry += 1) {
    if (
      offset + 46 > directoryEnd ||
      buffer.readUInt32LE(offset) !== 0x02014b50
    ) {
      return false;
    }

    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const fileNameEnd = offset + 46 + fileNameLength;

    if (fileNameEnd + extraLength + commentLength > directoryEnd) {
      return false;
    }

    const fileName = buffer.toString('utf8', offset + 46, fileNameEnd);
    hasContentTypes ||= fileName === '[Content_Types].xml';
    hasDocumentXml ||= fileName === 'word/document.xml';
    offset = fileNameEnd + extraLength + commentLength;
  }

  return hasContentTypes && hasDocumentXml;
}
