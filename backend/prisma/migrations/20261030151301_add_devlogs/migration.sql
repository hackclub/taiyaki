-- CreateTable
CREATE TABLE "devlogs" (
    "devlog_id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "media_url" TEXT,
    "hackatime_hours" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "devlogs_pkey" PRIMARY KEY ("devlog_id")
);

-- CreateIndex
CREATE INDEX "devlogs_project_id_created_at_idx" ON "devlogs"("project_id", "created_at");

-- AddForeignKey
ALTER TABLE "devlogs" ADD CONSTRAINT "devlogs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("project_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devlogs" ADD CONSTRAINT "devlogs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
