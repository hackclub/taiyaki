-- CreateTable
CREATE TABLE "jam_entries" (
    "entry_id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(6),
    "airtable_rec_id" TEXT,
    "airtable_synced_at" TIMESTAMPTZ(6),

    CONSTRAINT "jam_entries_pkey" PRIMARY KEY ("entry_id")
);

-- CreateTable
CREATE TABLE "jam_votes" (
    "vote_id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "voter_id" INTEGER NOT NULL,
    "fun" SMALLINT NOT NULL,
    "art" SMALLINT NOT NULL,
    "theme" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "jam_votes_pkey" PRIMARY KEY ("vote_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "jam_entries_project_id_key" ON "jam_entries"("project_id");

-- CreateIndex
CREATE INDEX "jam_entries_user_id_idx" ON "jam_entries"("user_id");

-- CreateIndex
CREATE INDEX "jam_votes_voter_id_idx" ON "jam_votes"("voter_id");

-- CreateIndex
CREATE UNIQUE INDEX "jam_votes_entry_id_voter_id_key" ON "jam_votes"("entry_id", "voter_id");

-- AddForeignKey
ALTER TABLE "jam_entries" ADD CONSTRAINT "jam_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("project_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jam_entries" ADD CONSTRAINT "jam_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jam_votes" ADD CONSTRAINT "jam_votes_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "jam_entries"("entry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jam_votes" ADD CONSTRAINT "jam_votes_voter_id_fkey" FOREIGN KEY ("voter_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
