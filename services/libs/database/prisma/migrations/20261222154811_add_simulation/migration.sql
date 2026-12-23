-- AlterTable
ALTER TABLE "Over"
ADD COLUMN IF NOT EXISTS "predictionClosesAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "Simulation" (
    "matchId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STOPPED',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ballMs" INTEGER NOT NULL DEFAULT 3000,
    "windowMs" INTEGER NOT NULL DEFAULT 15000,
    "inningsMs" INTEGER NOT NULL DEFAULT 30000,
    "breakMs" INTEGER NOT NULL DEFAULT 60000,
    "repeat" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Simulation_pkey" PRIMARY KEY ("matchId")
);

-- CreateIndex
CREATE INDEX "Simulation_status_nextAt_idx" ON "Simulation"("status", "nextAt");

-- AddForeignKey
ALTER TABLE "Simulation" ADD CONSTRAINT "Simulation_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
