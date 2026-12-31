/** Public contract: never spread database SKU rows (cost/ERP/private fields). */
export function publicSku(sku: {
  id: string;
  specification: string | null;
  image: string | null;
  salePriceCents: number;
  marketPriceCents: number | null;
  stock: number;
  enabled: boolean;
  promotion?: ReturnType<typeof import("./commerce-campaign").applyCampaign>["promotion"];
}) {
  return {
    ...(sku.promotion ? { promotion: sku.promotion } : {}),
    id: sku.id,
    specification: sku.specification,
    image: sku.image,
    salePriceCents: sku.salePriceCents,
    marketPriceCents: sku.marketPriceCents,
    stock: Math.max(0, sku.stock),
    enabled: sku.enabled,
  };
}
