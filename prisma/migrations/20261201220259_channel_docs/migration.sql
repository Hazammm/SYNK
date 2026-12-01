-- CreateTable
CREATE TABLE "ChannelDoc" (
    "channelId" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "pinnedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelDoc_pkey" PRIMARY KEY ("channelId","docId")
);

-- AddForeignKey
ALTER TABLE "ChannelDoc" ADD CONSTRAINT "ChannelDoc_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelDoc" ADD CONSTRAINT "ChannelDoc_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Doc"("id") ON DELETE CASCADE ON UPDATE CASCADE;
