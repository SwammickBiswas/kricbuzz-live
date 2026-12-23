-- AlterTable
ALTER TABLE "users" ADD COLUMN     "clerkBlocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "clerkVersion" BIGINT NOT NULL DEFAULT 0;
