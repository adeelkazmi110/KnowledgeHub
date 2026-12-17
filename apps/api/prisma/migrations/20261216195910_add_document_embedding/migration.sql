-- CreateEnum
CREATE TYPE "EmbeddingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "DocumentContent" ADD COLUMN     "embeddedAt" TIMESTAMP(3),
ADD COLUMN     "embeddingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "embeddingDimensions" INTEGER,
ADD COLUMN     "embeddingError" TEXT,
ADD COLUMN     "embeddingModel" TEXT,
ADD COLUMN     "embeddingStatus" "EmbeddingStatus" NOT NULL DEFAULT 'PENDING';
