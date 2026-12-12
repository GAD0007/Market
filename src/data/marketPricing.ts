export const MARKET_PRODUCT_PRICES: Record<string, number> = {
  'rice-5kg': 11500, 'honey-beans-mudu': 8200, 'yellow-garri': 3800, 'benue-yam': 7500,
  'tomatoes-basket': 4800, 'pepper-mix': 4200, 'ripe-plantain': 5000, 'fresh-beef': 6800,
  'whole-chicken': 8500, 'fresh-catfish': 5400, 'farm-eggs': 5600, 'palm-oil': 3900,
  'groundnut-oil': 5800, 'crayfish-spices': 3400,
};

export const DISTRICT_SERVICE_CHARGES: Record<string, number> = {
  'apo-gudu': 2500, lokogoma: 3500, garki: 4500, 'asokoro-guzape': 5500,
  wuse: 6500, 'utako-jabi': 7500, maitama: 8500, lugbe: 9500,
  gwarinpa: 10500, kubwa: 12500,
};

// Update these values when your final bus delivery rates are confirmed.
export const BUS_DELIVERY_CHARGES: Record<string, number> = {
  'apo-gudu': 1500, lokogoma: 2500, garki: 3500, 'asokoro-guzape': 4500,
  wuse: 5500, 'utako-jabi': 6500, maitama: 7500, lugbe: 8500,
  gwarinpa: 9500, kubwa: 10500,
};

export type DeliveryMethod = 'bike' | 'bus';

export const DELIVERY_CHARGES: Record<DeliveryMethod, Record<string, number>> = {
  bike: DISTRICT_SERVICE_CHARGES,
  bus: BUS_DELIVERY_CHARGES,
};
