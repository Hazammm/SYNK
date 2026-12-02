-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "scimTokenById" TEXT,
ADD COLUMN     "scimTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_scimTokenHash_key" ON "Workspace"("scimTokenHash");
