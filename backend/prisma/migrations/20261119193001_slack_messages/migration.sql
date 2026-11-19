-- CreateTable
CREATE TABLE "slack_messages" (
    "channel_id" TEXT NOT NULL,
    "ts" TEXT NOT NULL,
    "slack_user_id" TEXT NOT NULL,
    "posted_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "slack_messages_pkey" PRIMARY KEY ("channel_id","ts")
);

-- CreateIndex
CREATE INDEX "slack_messages_channel_id_posted_at_idx" ON "slack_messages"("channel_id", "posted_at");

-- CreateIndex
CREATE INDEX "slack_messages_slack_user_id_posted_at_idx" ON "slack_messages"("slack_user_id", "posted_at");
