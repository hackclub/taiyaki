-- AlterEnum
BEGIN;
CREATE TYPE "TransactionKind_new" AS ENUM ('ShopItem', 'AdminAdjustment');
ALTER TABLE "public"."transactions" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "transactions" ALTER COLUMN "kind" TYPE "TransactionKind_new" USING ("kind"::text::"TransactionKind_new");
ALTER TYPE "TransactionKind" RENAME TO "TransactionKind_old";
ALTER TYPE "TransactionKind_new" RENAME TO "TransactionKind";
DROP TYPE "public"."TransactionKind_old";
ALTER TABLE "transactions" ALTER COLUMN "kind" SET DEFAULT 'ShopItem';
COMMIT;

-- DropForeignKey
ALTER TABLE "pinned_events" DROP CONSTRAINT "pinned_events_event_id_fkey";

-- DropForeignKey
ALTER TABLE "pinned_events" DROP CONSTRAINT "pinned_events_user_id_fkey";

-- DropForeignKey
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_event_id_fkey";

-- DropIndex
DROP INDEX "transactions_event_id_idx";

-- DropIndex
DROP INDEX "transactions_user_id_event_id_kind_key";

-- AlterTable
ALTER TABLE "announcements" DROP COLUMN "event_slugs";

-- AlterTable
ALTER TABLE "transactions" DROP COLUMN "event_id";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "ticket_qualify_email_sent_at";

-- DropTable
DROP TABLE "events";

-- DropTable
DROP TABLE "pinned_events";
