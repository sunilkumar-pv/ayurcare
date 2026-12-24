-- AlterTable
ALTER TABLE "user" ADD COLUMN     "branchId" UUID,
ADD COLUMN     "createdBy" UUID,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedBy" UUID,
ADD COLUMN     "isSystem" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "updatedBy" UUID;

-- A deleted user's email can be used again, so it is unique only among users that aren't deleted.
DROP INDEX "user_email_key";
CREATE UNIQUE INDEX "user_email_key" ON "user"("email") WHERE ("deletedAt" IS NULL);
