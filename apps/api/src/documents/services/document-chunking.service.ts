import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TokenCounterService } from './token-counter.service.js';

const DEFAULT_CHUNK_SIZE = 500;
const DEFAULT_CHUNK_OVERLAP = 75;
const CHUNKING_STRATEGY = 'recursive-paragraph-sentence-word';
const CHUNKING_FAILURE =
  'Document chunking failed due to an internal error. Please try again.';

type ChunkRange = {
  start: number;
  end: number;
  boundaryRank: number;
};

type DocumentChunkResult = {
  content: string;
  tokenCount: number;
  startChar: number;
  endChar: number;
};

@Injectable()
export class DocumentChunkingService {
  private readonly logger = new Logger(DocumentChunkingService.name);
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenCounter: TokenCounterService,
    configService: ConfigService,
  ) {
    this.chunkSize = this.readPositiveInteger(
      configService.get<string>('DOCUMENT_CHUNK_SIZE'),
      DEFAULT_CHUNK_SIZE,
      'DOCUMENT_CHUNK_SIZE',
    );
    this.chunkOverlap = this.readNonNegativeInteger(
      configService.get<string>('DOCUMENT_CHUNK_OVERLAP'),
      DEFAULT_CHUNK_OVERLAP,
      'DOCUMENT_CHUNK_OVERLAP',
    );

    if (this.chunkOverlap >= this.chunkSize) {
      throw new Error(
        'DOCUMENT_CHUNK_OVERLAP must be smaller than DOCUMENT_CHUNK_SIZE',
      );
    }
  }

  async chunk(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        status: true,
        content: {
          select: {
            id: true,
            extractedText: true,
            chunkingStatus: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status !== 'READY' || !document.content) {
      throw new ConflictException(
        'Successfully extracted document content is not available',
      );
    }
    if (!document.content.extractedText.trim()) {
      throw new UnprocessableEntityException(
        'Document content is empty and cannot be chunked',
      );
    }
    if (document.content.chunkingStatus === 'PROCESSING') {
      throw new ConflictException('Document is already being chunked');
    }

    const claim = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "DocumentContent"
      SET "chunkingStatus" = 'PROCESSING', "chunkingError" = NULL
      WHERE "id" = ${document.content.id}
        AND "chunkingStatus" <> 'PROCESSING'
        AND "embeddingStatus" <> 'PROCESSING'
      RETURNING "id"
    `;
    if (claim.length !== 1) {
      throw new ConflictException(
        'Document is already being chunked or embedded',
      );
    }

    const contentId = document.content.id;
    try {
      const chunks = this.createChunks(document.content.extractedText);
      const chunkedAt = new Date();

      await this.prisma.$transaction(async (transaction) => {
        await transaction.documentChunk.deleteMany({
          where: { documentContentId: contentId },
        });

        if (chunks.length > 0) {
          await transaction.documentChunk.createMany({
            data: chunks.map((chunk, chunkIndex) => ({
              documentContentId: contentId,
              chunkIndex,
              ...chunk,
            })),
          });
        }

        await transaction.documentContent.update({
          where: { id: contentId },
          data: {
            chunkingStatus: 'COMPLETED',
            chunkingError: null,
            chunkCount: chunks.length,
            chunkSize: this.chunkSize,
            chunkOverlap: this.chunkOverlap,
            tokenizer: this.tokenCounter.identifier,
            chunkingStrategy: CHUNKING_STRATEGY,
            chunkedAt,
          },
        });
        await transaction.$executeRaw`
          UPDATE "DocumentContent"
          SET "embeddingStatus" = 'PENDING',
              "embeddingError" = NULL,
              "embeddingModel" = NULL,
              "embeddingDimensions" = NULL,
              "embeddingCount" = 0,
              "embeddedAt" = NULL
          WHERE "id" = ${contentId}
        `;
      });

      return {
        documentId: document.id,
        chunkingStatus: 'COMPLETED' as const,
        chunkCount: chunks.length,
        chunkSize: this.chunkSize,
        chunkOverlap: this.chunkOverlap,
        tokenizer: this.tokenCounter.identifier,
        chunkingStrategy: CHUNKING_STRATEGY,
        chunkedAt,
      };
    } catch (error) {
      try {
        await this.prisma.documentContent.update({
          where: { id: contentId },
          data: {
            chunkingStatus: 'FAILED',
            chunkingError: CHUNKING_FAILURE,
          },
        });
      } catch (statusError) {
        this.logger.error(
          `Could not persist failed chunking status for document ${documentId}`,
          statusError instanceof Error ? statusError.stack : undefined,
        );
        throw new InternalServerErrorException(CHUNKING_FAILURE);
      }

      this.logger.error(
        `Document chunking failed for document ${documentId}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(CHUNKING_FAILURE);
    }
  }

  async getChunks(documentId: string, page: number, limit: number) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        status: true,
        content: {
          select: {
            chunkingStatus: true,
            chunkCount: true,
            chunkSize: true,
            chunkOverlap: true,
            tokenizer: true,
            chunkingStrategy: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }
    if (document.status !== 'READY' || !document.content) {
      throw new ConflictException(
        'Successfully extracted document content is not available',
      );
    }

    const where = { documentContent: { documentId } };
    const [chunks, total] = await Promise.all([
      this.prisma.documentChunk.findMany({
        where,
        orderBy: { chunkIndex: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          chunkIndex: true,
          content: true,
          tokenCount: true,
          startChar: true,
          endChar: true,
          createdAt: true,
        },
      }),
      this.prisma.documentChunk.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      documentId: document.id,
      chunkingStatus: document.content.chunkingStatus,
      chunkCount: document.content.chunkCount,
      chunkingConfiguration: {
        chunkSize: document.content.chunkSize,
        chunkOverlap: document.content.chunkOverlap,
        tokenizer: document.content.tokenizer,
        chunkingStrategy: document.content.chunkingStrategy,
      },
      chunks,
      meta: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  }

  private createChunks(text: string): DocumentChunkResult[] {
    const atoms = this.splitIntoAtoms(text, 0, text.length, 0, 3);
    const chunks: DocumentChunkResult[] = [];
    let atomIndex = 0;

    while (atomIndex < atoms.length) {
      const startAtomIndex = atomIndex;
      const start = atoms[startAtomIndex].start;
      let endAtomIndex = startAtomIndex;

      while (endAtomIndex < atoms.length) {
        const candidateEnd = atoms[endAtomIndex].end;
        const tokenCount = this.tokenCounter.count(
          text.slice(start, candidateEnd),
        );
        if (tokenCount > this.chunkSize && endAtomIndex > startAtomIndex) {
          break;
        }
        endAtomIndex += 1;
        if (tokenCount > this.chunkSize) {
          break;
        }
      }

      const end = atoms[endAtomIndex - 1].end;
      chunks.push({
        content: text.slice(start, end),
        tokenCount: this.tokenCounter.count(text.slice(start, end)),
        startChar: start,
        endChar: end,
      });

      if (endAtomIndex >= atoms.length) {
        break;
      }

      atomIndex = this.findOverlapStart(
        text,
        atoms,
        startAtomIndex,
        endAtomIndex,
        end,
      );
    }

    return chunks;
  }

  private splitIntoAtoms(
    text: string,
    start: number,
    end: number,
    level: number,
    endBoundaryRank: number,
  ): ChunkRange[] {
    if (start >= end) {
      return [];
    }

    const atomTarget = this.chunkOverlap || this.chunkSize;
    if (this.tokenCounter.count(text.slice(start, end)) <= atomTarget) {
      return [{ start, end, boundaryRank: endBoundaryRank }];
    }

    const patterns = [
      /\n[ \t]*\n+/g,
      /[.!?。！？]+["'”’)\]]*\s+/gu,
      /\s+/gu,
    ];

    for (
      let boundaryRank = level;
      boundaryRank < patterns.length;
      boundaryRank++
    ) {
      const ranges = this.splitAtPattern(
        text,
        start,
        end,
        patterns[boundaryRank],
        boundaryRank,
        endBoundaryRank,
      );
      if (ranges.length > 1) {
        return ranges.flatMap((range) =>
          this.splitIntoAtoms(
            text,
            range.start,
            range.end,
            boundaryRank + 1,
            range.boundaryRank,
          ),
        );
      }
    }

    const ranges: ChunkRange[] = [];
    let offset = start;
    let atomStart = start;
    for (const character of text.slice(start, end)) {
      const nextOffset = offset + character.length;
      let tokenCount = this.tokenCounter.count(text.slice(atomStart, nextOffset));
      if (tokenCount > atomTarget && offset > atomStart) {
        ranges.push({ start: atomStart, end: offset, boundaryRank: 3 });
        atomStart = offset;
        tokenCount = this.tokenCounter.count(text.slice(atomStart, nextOffset));
      }
      if (tokenCount > atomTarget) {
        ranges.push({
          start: atomStart,
          end: nextOffset,
          boundaryRank: nextOffset === end ? endBoundaryRank : 3,
        });
        atomStart = nextOffset;
      }
      offset = nextOffset;
    }
    if (atomStart < end) {
      ranges.push({ start: atomStart, end, boundaryRank: endBoundaryRank });
    }
    return ranges;
  }

  private splitAtPattern(
    text: string,
    start: number,
    end: number,
    pattern: RegExp,
    boundaryRank: number,
    endBoundaryRank: number,
  ): ChunkRange[] {
    const ranges: ChunkRange[] = [];
    let rangeStart = start;
    let atomStart = start;
    const atomTarget = this.chunkOverlap || this.chunkSize;
    const section = text.slice(start, end);

    for (const match of section.matchAll(pattern)) {
      if (match.index === undefined) {
        continue;
      }
      const rangeEnd = start + match.index + match[0].length;
      if (rangeEnd > rangeStart && rangeEnd < end) {
        if (
          this.tokenCounter.count(text.slice(atomStart, rangeEnd)) >
            atomTarget &&
          atomStart < rangeStart
        ) {
          ranges.push({
            start: atomStart,
            end: rangeStart,
            boundaryRank,
          });
          atomStart = rangeStart;
        }
        rangeStart = rangeEnd;
      }
    }

    if (atomStart < end) {
      ranges.push({
        start: atomStart,
        end,
        boundaryRank: endBoundaryRank,
      });
    }
    return ranges;
  }

  private findOverlapStart(
    text: string,
    atoms: ChunkRange[],
    startAtomIndex: number,
    endAtomIndex: number,
    end: number,
  ): number {
    if (this.chunkOverlap === 0) {
      return endAtomIndex;
    }

    let selectedAtomIndex = endAtomIndex;
    let selectedTokenCount = 0;
    let selectedBoundaryRank = Number.POSITIVE_INFINITY;

    for (
      let candidateAtomIndex = startAtomIndex + 1;
      candidateAtomIndex < endAtomIndex;
      candidateAtomIndex += 1
    ) {
      const candidateStart = atoms[candidateAtomIndex].start;
      const tokenCount = this.tokenCounter.count(text.slice(candidateStart, end));
      const boundaryRank = atoms[candidateAtomIndex - 1].boundaryRank;
      if (
        tokenCount > 0 &&
        tokenCount <= this.chunkOverlap &&
        (tokenCount > selectedTokenCount ||
          (tokenCount === selectedTokenCount &&
            boundaryRank < selectedBoundaryRank))
      ) {
        selectedAtomIndex = candidateAtomIndex;
        selectedTokenCount = tokenCount;
        selectedBoundaryRank = boundaryRank;
      }
    }

    return selectedAtomIndex;
  }

  private readPositiveInteger(
    configuredValue: string | undefined,
    fallback: number,
    name: string,
  ): number {
    const value =
      configuredValue === undefined ? fallback : Number(configuredValue);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${name} must be a positive integer`);
    }
    return value;
  }

  private readNonNegativeInteger(
    configuredValue: string | undefined,
    fallback: number,
    name: string,
  ): number {
    const value =
      configuredValue === undefined ? fallback : Number(configuredValue);
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(`${name} must be a non-negative integer`);
    }
    return value;
  }
}
