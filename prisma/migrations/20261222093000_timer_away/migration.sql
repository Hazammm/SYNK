-- CreateEnum
CREATE TYPE "TimerAway" AS ENUM ('OFF', 'ALERT', 'PAUSE');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'TIMER_AWAY';

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "timerAway" "TimerAway" NOT NULL DEFAULT 'ALERT';
