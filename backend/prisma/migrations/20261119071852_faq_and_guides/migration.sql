-- CreateTable
CREATE TABLE "faq_items" (
    "faq_item_id" SERIAL NOT NULL,
    "question" VARCHAR(300) NOT NULL,
    "answer" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_items_pkey" PRIMARY KEY ("faq_item_id")
);

-- CreateTable
CREATE TABLE "guides" (
    "guide_id" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "summary" VARCHAR(500),
    "body" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guides_pkey" PRIMARY KEY ("guide_id")
);

-- CreateIndex
CREATE INDEX "faq_items_is_active_sort_order_idx" ON "faq_items"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "guides_is_active_sort_order_idx" ON "guides"("is_active", "sort_order");
