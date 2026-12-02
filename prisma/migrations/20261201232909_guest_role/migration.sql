-- AlterEnum
ALTER TYPE "WorkspaceRole" ADD VALUE 'GUEST';

-- AlterTable
ALTER TABLE "Invite" ADD COLUMN     "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
