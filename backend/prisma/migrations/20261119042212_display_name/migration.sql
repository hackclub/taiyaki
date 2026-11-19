-- AlterTable
ALTER TABLE "users" DROP COLUMN "explore_name",
ADD COLUMN     "display_name" TEXT;

-- DropEnum
DROP TYPE "ExploreName";

