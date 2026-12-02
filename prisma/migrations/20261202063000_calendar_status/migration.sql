-- AlterTable
ALTER TABLE "User" ADD COLUMN     "calendarCheckedAt" TIMESTAMP(3),
ADD COLUMN     "calendarStatus" BOOLEAN NOT NULL DEFAULT false;
