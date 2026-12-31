-- AlterTable
ALTER TABLE "CommerceOrderItem" ADD COLUMN     "campaignOfferId" UUID;

-- CreateTable
CREATE TABLE "CommerceCampaign" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'LIMITED_SALE',
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceCampaignSku" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "skuId" UUID NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "quota" INTEGER NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "minimum" INTEGER NOT NULL,
    "maximum" INTEGER NOT NULL,

    CONSTRAINT "CommerceCampaignSku_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommerceCampaign_enabled_startsAt_endsAt_idx" ON "CommerceCampaign"("enabled", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "CommerceCampaignSku_skuId_idx" ON "CommerceCampaignSku"("skuId");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceCampaignSku_campaignId_skuId_key" ON "CommerceCampaignSku"("campaignId", "skuId");

-- AddForeignKey
ALTER TABLE "CommerceCampaignSku" ADD CONSTRAINT "CommerceCampaignSku_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CommerceCampaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceCampaignSku" ADD CONSTRAINT "CommerceCampaignSku_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "CommerceSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrderItem" ADD CONSTRAINT "CommerceOrderItem_campaignOfferId_fkey" FOREIGN KEY ("campaignOfferId") REFERENCES "CommerceCampaignSku"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CommerceCampaign" ADD CONSTRAINT "campaign_window" CHECK ("endsAt" > "startsAt");
ALTER TABLE "CommerceCampaignSku" ADD CONSTRAINT "campaign_limits"
  CHECK ("priceCents" > 0 AND "minimum" >= 1 AND "maximum" BETWEEN "minimum" AND 99
    AND "quota" >= "minimum" AND "used" BETWEEN 0 AND "quota");
