-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "joe_credited_hours" DOUBLE PRECISION,
ADD COLUMN     "joe_deflate_hours" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "reviewer_approved_hours" DOUBLE PRECISION,
ADD COLUMN     "tier2_note" TEXT,
ADD COLUMN     "tier2_reviewed_at" TIMESTAMP(3),
ADD COLUMN     "tier2_reviewed_by_id" INTEGER;
