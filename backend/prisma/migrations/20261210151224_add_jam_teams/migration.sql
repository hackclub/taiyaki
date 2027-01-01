-- CreateTable
CREATE TABLE "jam_team_members" (
    "member_id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "project_id" INTEGER NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(6),

    CONSTRAINT "jam_team_members_pkey" PRIMARY KEY ("member_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "jam_team_members_project_id_key" ON "jam_team_members"("project_id");

-- CreateIndex
CREATE INDEX "jam_team_members_user_id_idx" ON "jam_team_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "jam_team_members_entry_id_user_id_key" ON "jam_team_members"("entry_id", "user_id");

-- AddForeignKey
ALTER TABLE "jam_team_members" ADD CONSTRAINT "jam_team_members_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "jam_entries"("entry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jam_team_members" ADD CONSTRAINT "jam_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jam_team_members" ADD CONSTRAINT "jam_team_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("project_id") ON DELETE CASCADE ON UPDATE CASCADE;
