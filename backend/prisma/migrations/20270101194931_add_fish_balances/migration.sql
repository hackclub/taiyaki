-- CreateTable
CREATE TABLE "fish_balances" (
    "slack_user_id" TEXT NOT NULL,
    "fish" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fish_balances_pkey" PRIMARY KEY ("slack_user_id")
);
