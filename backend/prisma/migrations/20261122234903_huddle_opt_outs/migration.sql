-- CreateTable
CREATE TABLE "huddle_opt_outs" (
    "slack_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "huddle_opt_outs_pkey" PRIMARY KEY ("slack_user_id")
);
