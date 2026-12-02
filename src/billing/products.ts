import { SERIES } from '../catalog';

export const ENDING_PRICE_CENTS = 99;
export const ENDING_PURCHASE_LIMIT = 3;
export const ENDING_PRICE_USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
  .format(ENDING_PRICE_CENTS / 100);

export const ENDING_PRODUCTS = SERIES.flatMap((series) => series.endings.map((item) => ({
  item, productId: `ket_${item.id.replaceAll('-', '_')}`,
})));

export type Access = { endings: string[]; planExpiresAt: string | null };
export const freeAccess: Access = { endings: [], planExpiresAt: null };

export function ownsEnding(access: Access, id: string) {
  return !!access.planExpiresAt || access.endings.includes(id);
}
