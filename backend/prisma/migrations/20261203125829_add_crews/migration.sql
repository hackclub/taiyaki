-- CreateTable
CREATE TABLE "crews" (
    "crew_id" SERIAL NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "tier" VARCHAR(20) NOT NULL,
    "invite_code" VARCHAR(16) NOT NULL,
    "matched" BOOLEAN NOT NULL DEFAULT false,
    "formed_at" TIMESTAMP(3),
    "slack_channel_id" TEXT,
    "last_checkin_at" TIMESTAMP(3),
    "result_posted_at" TIMESTAMP(3),
    "made_it_posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crews_pkey" PRIMARY KEY ("crew_id")
);

-- CreateTable
CREATE TABLE "crew_members" (
    "id" SERIAL NOT NULL,
    "crew_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMP(3),
    "left_reason" VARCHAR(20),
    "last_nudged_at" TIMESTAMP(3),
    "discount_given_at" TIMESTAMP(3),
    "discount_given_by_id" INTEGER,

    CONSTRAINT "crew_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crew_queue_entries" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "tier" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crew_queue_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crews_invite_code_key" ON "crews"("invite_code");

-- CreateIndex
CREATE INDEX "crews_tier_idx" ON "crews"("tier");

-- CreateIndex
CREATE INDEX "crew_members_crew_id_idx" ON "crew_members"("crew_id");

-- CreateIndex
CREATE INDEX "crew_members_user_id_idx" ON "crew_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "crew_queue_entries_user_id_key" ON "crew_queue_entries"("user_id");

-- CreateIndex
CREATE INDEX "crew_queue_entries_tier_idx" ON "crew_queue_entries"("tier");

-- AddForeignKey
ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_crew_id_fkey" FOREIGN KEY ("crew_id") REFERENCES "crews"("crew_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crew_queue_entries" ADD CONSTRAINT "crew_queue_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
