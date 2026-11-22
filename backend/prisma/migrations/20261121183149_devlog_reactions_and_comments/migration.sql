-- CreateTable
CREATE TABLE "devlog_reactions" (
    "devlog_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devlog_reactions_pkey" PRIMARY KEY ("devlog_id","user_id","kind")
);

-- CreateTable
CREATE TABLE "devlog_comments" (
    "comment_id" SERIAL NOT NULL,
    "devlog_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" INTEGER,

    CONSTRAINT "devlog_comments_pkey" PRIMARY KEY ("comment_id")
);

-- CreateIndex
CREATE INDEX "devlog_reactions_user_id_idx" ON "devlog_reactions"("user_id");

-- CreateIndex
CREATE INDEX "devlog_comments_devlog_id_created_at_idx" ON "devlog_comments"("devlog_id", "created_at");

-- CreateIndex
CREATE INDEX "devlog_comments_user_id_idx" ON "devlog_comments"("user_id");

-- AddForeignKey
ALTER TABLE "devlog_reactions" ADD CONSTRAINT "devlog_reactions_devlog_id_fkey" FOREIGN KEY ("devlog_id") REFERENCES "devlogs"("devlog_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devlog_reactions" ADD CONSTRAINT "devlog_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devlog_comments" ADD CONSTRAINT "devlog_comments_devlog_id_fkey" FOREIGN KEY ("devlog_id") REFERENCES "devlogs"("devlog_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devlog_comments" ADD CONSTRAINT "devlog_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
