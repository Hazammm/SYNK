-- CreateEnum
CREATE TYPE "CardOrder" AS ENUM ('MANUAL', 'PRIORITY');

-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "cardOrder" "CardOrder" NOT NULL DEFAULT 'MANUAL';
