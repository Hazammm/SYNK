-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'CHAT_KEYWORD';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "alertKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[];
