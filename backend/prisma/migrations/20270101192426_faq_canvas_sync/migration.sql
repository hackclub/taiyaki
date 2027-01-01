-- CreateTable
CREATE TABLE "faq_canvas_sync" (
    "id" TEXT NOT NULL DEFAULT 'faq',
    "site_text" TEXT NOT NULL,
    "canvas_text" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "faq_canvas_sync_pkey" PRIMARY KEY ("id")
);
