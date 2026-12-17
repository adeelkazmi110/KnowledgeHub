-- CreateEnum
CREATE TYPE "ChunkingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "DocumentContent" ADD COLUMN     "chunkCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "chunkOverlap" INTEGER,
ADD COLUMN     "chunkSize" INTEGER,
ADD COLUMN     "chunkedAt" TIMESTAMP(3),
ADD COLUMN     "chunkingError" TEXT,
ADD COLUMN     "chunkingStatus" "ChunkingStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "chunkingStrategy" TEXT,
ADD COLUMN     "tokenizer" TEXT;

-- CreateTable
CREATE TABLE "DocumentChunk" (
    "id" TEXT NOT NULL,
    "documentContentId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL,
    "startChar" INTEGER NOT NULL,
    "endChar" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentChunk_createdAt_idx" ON "DocumentChunk"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentChunk_documentContentId_chunkIndex_key" ON "DocumentChunk"("documentContentId", "chunkIndex");

-- AddForeignKey
ALTER TABLE "DocumentChunk" ADD CONSTRAINT "DocumentChunk_documentContentId_fkey" FOREIGN KEY ("documentContentId") REFERENCES "DocumentContent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
