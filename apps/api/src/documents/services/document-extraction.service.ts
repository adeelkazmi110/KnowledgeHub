import { Injectable } from '@nestjs/common';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  decodePlainText,
  getDocumentFileInfo,
} from '../validators/document-file.validator.js';

export class DocumentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = DocumentExtractionError.name;
  }
}

export interface ExtractedDocument {
  extractedText: string;
  pageCount: number | null;
  wordCount: number;
}

@Injectable()
export class DocumentExtractionService {
  async extract(
    buffer: Buffer,
    mimeType: string,
    storageKey: string,
  ): Promise<ExtractedDocument> {
    const fileInfo = getDocumentFileInfo({
      buffer,
      originalname: storageKey,
    });

    if (!fileInfo || fileInfo.mimeType !== mimeType) {
      throw new DocumentExtractionError(
        'The stored file is invalid or does not match its document format.',
      );
    }

    let extractedText: string;
    let pageCount: number | null = null;

    switch (fileInfo.extension) {
      case '.pdf': {
        let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;
        try {
          pdf = await getDocumentProxy(new Uint8Array(buffer));
          const result = await extractText(pdf, { mergePages: false });
          pageCount = result.totalPages;
          extractedText = result.text.join('\n\n');
        } catch {
          throw new DocumentExtractionError(
            'The PDF could not be read. Upload a valid, unencrypted PDF.',
          );
        } finally {
          await pdf?.loadingTask.destroy();
        }

        if (!normalizeExtractedText(extractedText)) {
          throw new DocumentExtractionError(
            'The PDF contains no extractable text. Scanned documents are not supported yet.',
          );
        }
        break;
      }
      case '.docx':
        try {
          const result = await mammoth.extractRawText({ buffer });
          extractedText = result.value;
        } catch {
          throw new DocumentExtractionError(
            'The DOCX file could not be read. Upload a valid DOCX document.',
          );
        }
        break;
      case '.txt':
        try {
          extractedText = decodePlainText(buffer);
        } catch {
          throw new DocumentExtractionError(
            'The text file uses an unsupported or invalid character encoding.',
          );
        }
        break;
      default:
        throw new DocumentExtractionError(
          'This document format is not supported.',
        );
    }

    extractedText = normalizeExtractedText(extractedText);
    return {
      extractedText,
      pageCount,
      wordCount: countWords(extractedText),
    };
  }
}

function normalizeExtractedText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/gu, '\n')
    .replace(/\0/gu, '')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/gu, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
