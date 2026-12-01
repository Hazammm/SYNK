-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "legalHold" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "messageRetentionDays" INTEGER;
