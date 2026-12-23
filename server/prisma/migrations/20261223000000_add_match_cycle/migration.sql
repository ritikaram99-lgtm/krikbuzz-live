-- DropIndex
DROP INDEX "Prediction_matchId_innings_over_idx";

-- DropIndex
DROP INDEX "Prediction_matchId_userId_innings_over_key";

-- AlterTable
ALTER TABLE "Ball" ADD COLUMN     "cycle" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "cycle" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Prediction" ADD COLUMN     "cycle" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "Ball_matchId_cycle_innings_over_idx" ON "Ball"("matchId", "cycle", "innings", "over");

-- CreateIndex
CREATE INDEX "Prediction_matchId_cycle_innings_over_idx" ON "Prediction"("matchId", "cycle", "innings", "over");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_matchId_cycle_userId_innings_over_key" ON "Prediction"("matchId", "cycle", "userId", "innings", "over");
