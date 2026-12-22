-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dueCalendarAskedAt" TIMESTAMP(3),
ADD COLUMN     "dueCalendarId" TEXT,
ADD COLUMN     "dueCalendarSyncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "DueDateEvent" (
    "userId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sent" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "DueDateEvent_pkey" PRIMARY KEY ("userId","ticketId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DueDateEvent_eventId_key" ON "DueDateEvent"("eventId");

-- AddForeignKey
ALTER TABLE "DueDateEvent" ADD CONSTRAINT "DueDateEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
