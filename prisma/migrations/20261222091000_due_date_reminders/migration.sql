-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'TICKET_DUE';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "detail" TEXT,
ADD COLUMN     "onceKey" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "notifyDueDates" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_onceKey_key" ON "Notification"("onceKey");

-- CreateIndex
CREATE INDEX "Ticket_dueDate_idx" ON "Ticket"("dueDate");
