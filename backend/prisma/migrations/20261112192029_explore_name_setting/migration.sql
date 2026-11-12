-- CreateEnum
CREATE TYPE "ExploreName" AS ENUM ('display', 'real', 'anonymous');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "explore_name" "ExploreName" NOT NULL DEFAULT 'display';
