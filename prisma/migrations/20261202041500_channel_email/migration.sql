-- AlterTable
ALTER TABLE "Channel" ADD COLUMN     "emailById" TEXT,
ADD COLUMN     "emailKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Channel_emailKey_key" ON "Channel"("emailKey");
