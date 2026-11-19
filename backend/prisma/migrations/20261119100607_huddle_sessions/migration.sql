-- CreateTable
CREATE TABLE "huddle_sessions" (
    "id" SERIAL NOT NULL,
    "slack_user_id" TEXT NOT NULL,
    "channel_id" TEXT NOT NULL,
    "call_id" TEXT,
    "joined_at" TIMESTAMPTZ(6) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "left_at" TIMESTAMPTZ(6),

    CONSTRAINT "huddle_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "huddle_sessions_slack_user_id_joined_at_idx" ON "huddle_sessions"("slack_user_id", "joined_at");

-- CreateIndex
CREATE INDEX "huddle_sessions_joined_at_idx" ON "huddle_sessions"("joined_at");

-- CreateIndex
CREATE INDEX "huddle_sessions_channel_id_left_at_idx" ON "huddle_sessions"("channel_id", "left_at");
