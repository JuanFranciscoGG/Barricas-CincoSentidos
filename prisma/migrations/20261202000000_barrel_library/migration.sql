-- Barrel library ("Conocé tu barrica"): cooperages, commercial models, variants,
-- inventory aliases, documentary sources and narrative chapters, plus the
-- optional link from each physical Barrel to them.
-- Non-destructive: only CREATE TABLE / ADD COLUMN (all new Barrel columns are
-- nullable or have a default). No existing row or column is changed.
-- Rollback: DROP the six new tables and the nine new "Barrel" columns.
-- AlterTable
ALTER TABLE "Barrel" ADD COLUMN     "barrelModelId" TEXT,
ADD COLUMN     "barrelVariantId" TEXT,
ADD COLUMN     "cooperageId" TEXT,
ADD COLUMN     "identificationNote" TEXT,
ADD COLUMN     "identificationSource" TEXT,
ADD COLUMN     "identificationStatus" TEXT NOT NULL DEFAULT 'unidentified',
ADD COLUMN     "inventoryName" TEXT,
ADD COLUMN     "manufactureYear" INTEGER,
ADD COLUMN     "manufactureYearConfirmed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Cooperage" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "country" TEXT,
    "location" TEXT,
    "productionSites" TEXT,
    "foundedYear" INTEGER,
    "foundedNote" TEXT,
    "website" TEXT,
    "matchTokens" TEXT,
    "woodSourcing" TEXT,
    "seasoning" TEXT,
    "techniques" TEXT,
    "innovations" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "internalNotes" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cooperage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarrelModel" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "cooperageId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'model',
    "familyId" TEXT,
    "name" TEXT NOT NULL,
    "line" TEXT,
    "oakSpecies" TEXT,
    "oakOrigin" TEXT,
    "grain" TEXT,
    "seasoning" TEXT,
    "toast" TEXT,
    "capacities" TEXT,
    "agingGuidance" TEXT,
    "recommendedWines" TEXT,
    "recommendedVarieties" TEXT,
    "sensoryGoals" TEXT,
    "period" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "internalNotes" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarrelModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarrelModelVariant" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "toastCode" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "internalNotes" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarrelModelVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarrelAlias" (
    "id" TEXT NOT NULL,
    "labelKey" TEXT NOT NULL,
    "example" TEXT,
    "cooperageId" TEXT,
    "modelId" TEXT,
    "variantId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "codesNote" TEXT,
    "internalNotes" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarrelAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeSource" (
    "id" TEXT NOT NULL,
    "cooperageId" TEXT,
    "modelId" TEXT,
    "variantId" TEXT,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publisher" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'official',
    "language" TEXT,
    "supports" TEXT,
    "accessedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarrelKnowledgeChapter" (
    "id" TEXT NOT NULL,
    "cooperageId" TEXT,
    "modelId" TEXT,
    "variantId" TEXT,
    "chapter" TEXT NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarrelKnowledgeChapter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cooperage_slug_key" ON "Cooperage"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "BarrelModel_slug_key" ON "BarrelModel"("slug");

-- CreateIndex
CREATE INDEX "BarrelModel_cooperageId_idx" ON "BarrelModel"("cooperageId");

-- CreateIndex
CREATE INDEX "BarrelModel_familyId_idx" ON "BarrelModel"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "BarrelModelVariant_slug_key" ON "BarrelModelVariant"("slug");

-- CreateIndex
CREATE INDEX "BarrelModelVariant_modelId_idx" ON "BarrelModelVariant"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "BarrelAlias_labelKey_key" ON "BarrelAlias"("labelKey");

-- CreateIndex
CREATE INDEX "BarrelAlias_cooperageId_idx" ON "BarrelAlias"("cooperageId");

-- CreateIndex
CREATE INDEX "BarrelAlias_modelId_idx" ON "BarrelAlias"("modelId");

-- CreateIndex
CREATE INDEX "KnowledgeSource_cooperageId_idx" ON "KnowledgeSource"("cooperageId");

-- CreateIndex
CREATE INDEX "KnowledgeSource_modelId_idx" ON "KnowledgeSource"("modelId");

-- CreateIndex
CREATE INDEX "KnowledgeSource_variantId_idx" ON "KnowledgeSource"("variantId");

-- CreateIndex
CREATE INDEX "BarrelKnowledgeChapter_cooperageId_idx" ON "BarrelKnowledgeChapter"("cooperageId");

-- CreateIndex
CREATE INDEX "BarrelKnowledgeChapter_modelId_idx" ON "BarrelKnowledgeChapter"("modelId");

-- CreateIndex
CREATE INDEX "BarrelKnowledgeChapter_variantId_idx" ON "BarrelKnowledgeChapter"("variantId");

-- AddForeignKey
ALTER TABLE "Barrel" ADD CONSTRAINT "Barrel_cooperageId_fkey" FOREIGN KEY ("cooperageId") REFERENCES "Cooperage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barrel" ADD CONSTRAINT "Barrel_barrelModelId_fkey" FOREIGN KEY ("barrelModelId") REFERENCES "BarrelModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barrel" ADD CONSTRAINT "Barrel_barrelVariantId_fkey" FOREIGN KEY ("barrelVariantId") REFERENCES "BarrelModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelModel" ADD CONSTRAINT "BarrelModel_cooperageId_fkey" FOREIGN KEY ("cooperageId") REFERENCES "Cooperage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelModel" ADD CONSTRAINT "BarrelModel_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "BarrelModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelModelVariant" ADD CONSTRAINT "BarrelModelVariant_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "BarrelModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelAlias" ADD CONSTRAINT "BarrelAlias_cooperageId_fkey" FOREIGN KEY ("cooperageId") REFERENCES "Cooperage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelAlias" ADD CONSTRAINT "BarrelAlias_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "BarrelModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelAlias" ADD CONSTRAINT "BarrelAlias_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "BarrelModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_cooperageId_fkey" FOREIGN KEY ("cooperageId") REFERENCES "Cooperage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "BarrelModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "BarrelModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelKnowledgeChapter" ADD CONSTRAINT "BarrelKnowledgeChapter_cooperageId_fkey" FOREIGN KEY ("cooperageId") REFERENCES "Cooperage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelKnowledgeChapter" ADD CONSTRAINT "BarrelKnowledgeChapter_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "BarrelModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarrelKnowledgeChapter" ADD CONSTRAINT "BarrelKnowledgeChapter_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "BarrelModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Same security baseline as 20261130000000_lock_down_data_api for the new tables:
-- RLS on with no policies, and no privileges for Supabase's anon/authenticated roles.
DO $$
DECLARE
  t text;
  has_roles boolean := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
BEGIN
  FOREACH t IN ARRAY ARRAY['Cooperage','BarrelModel','BarrelModelVariant','BarrelAlias','KnowledgeSource','BarrelKnowledgeChapter'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', current_schema(), t);
    IF has_roles THEN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon, authenticated', current_schema(), t);
    END IF;
  END LOOP;
END $$;
