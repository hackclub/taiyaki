-- CreateTable
CREATE TABLE "one_off_posts" (
    "key" TEXT NOT NULL,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "one_off_posts_pkey" PRIMARY KEY ("key")
);
