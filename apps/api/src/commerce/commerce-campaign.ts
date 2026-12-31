import { ConflictException } from "@nestjs/common";

export function activeCampaigns(now = new Date()) {
  return {
    campaignOffers: {
      where: {
        enabled: true,
        campaign: {
          enabled: true,
          type: "LIMITED_SALE",
          startsAt: { lte: now },
          endsAt: { gt: now },
        },
      },
      include: { campaign: { select: { name: true, endsAt: true } } },
      take: 1,
    },
  } as const;
}

type Offer = {
  id: string;
  priceCents: number;
  minimum: number;
  maximum: number;
  quota: number;
  used: number;
  campaign: { name: string; endsAt: Date };
};

export function applyCampaign<
  T extends {
    salePriceCents: number;
    marketPriceCents: number | null;
    stock: number;
    campaignOffers?: Offer[];
  },
>(sku: T) {
  const offer = sku.campaignOffers?.[0];
  if (!offer) return { ...sku, promotion: null };
  const remaining = Math.max(0, Math.min(sku.stock, offer.quota - offer.used));
  return {
    ...sku,
    salePriceCents: offer.priceCents,
    marketPriceCents: sku.salePriceCents,
    stock: remaining < offer.minimum ? 0 : remaining,
    promotion: {
      name: offer.campaign.name,
      endsAt: offer.campaign.endsAt,
      remaining,
      minimum: offer.minimum,
      maximum: offer.maximum,
      type: "LIMITED_SALE" as const,
    },
  };
}

export function checkCampaignQuantity(offer: Offer, quantity: number) {
  if (quantity > offer.quota - offer.used)
    throw new ConflictException("该规格活动库存不足");
  if (quantity < offer.minimum || quantity > offer.maximum)
    throw new ConflictException(
      `该规格每单限购 ${offer.minimum} 至 ${offer.maximum} 件`,
    );
}
