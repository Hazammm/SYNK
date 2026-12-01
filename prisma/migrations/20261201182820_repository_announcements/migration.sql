-- AlterTable
ALTER TABLE "Repository" ADD COLUMN     "announceById" TEXT,
ADD COLUMN     "announceChannelId" TEXT;

-- AddForeignKey
ALTER TABLE "Repository" ADD CONSTRAINT "Repository_announceChannelId_fkey" FOREIGN KEY ("announceChannelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repository" ADD CONSTRAINT "Repository_announceById_fkey" FOREIGN KEY ("announceById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
