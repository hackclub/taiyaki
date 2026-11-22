-- CreateTable
CREATE TABLE "huddle_lock_ins" (
    "id" SERIAL NOT NULL,
    "channel_id" TEXT NOT NULL,
    "call_id" TEXT NOT NULL,
    "slack_user_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "asked_at" TIMESTAMPTZ(6) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6),
    "check_sent_at" TIMESTAMPTZ(6),
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "huddle_lock_ins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "huddle_lock_ins_channel_id_last_seen_at_idx" ON "huddle_lock_ins"("channel_id", "last_seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "huddle_lock_ins_call_id_slack_user_id_key" ON "huddle_lock_ins"("call_id", "slack_user_id");
