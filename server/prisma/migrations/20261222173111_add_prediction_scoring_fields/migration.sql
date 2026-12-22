-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('PENDING', 'SCORED');

-- AlterTable
ALTER TABLE "Prediction" ADD COLUMN     "actualBucket" TEXT,
ADD COLUMN     "actualRuns" INTEGER,
ADD COLUMN     "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scoredAt" TIMESTAMP(3),
ADD COLUMN     "status" "PredictionStatus" NOT NULL DEFAULT 'PENDING';

-- CreateIndex
CREATE INDEX "Prediction_userId_status_idx" ON "Prediction"("userId", "status");
