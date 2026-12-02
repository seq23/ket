// Copied from: keepmyproof src/billing/revenuecat.web.ts @ 7155163239fc8872fa91679a73322c10267f6557
import { ENDING_PRICE_USD, ENDING_PRODUCTS, ENDING_PURCHASE_LIMIT, freeAccess, type Access } from './products';
import type { Billing } from './purchase';

const key = 'ket.preview.endings';
function access(): Access {
  const stored = JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown;
  const endings = ENDING_PRODUCTS.filter(({ item }) => Array.isArray(stored) && stored.includes(item.id))
    .map(({ item }) => item.id).slice(0, ENDING_PURCHASE_LIMIT);
  return { ...freeAccess, endings };
}
function deny(): never { throw new Error('STORE_UNAVAILABLE'); }

export const billing: Billing = process.env.EXPO_PUBLIC_KET_PREVIEW === '1' ? {
  async access() { return access(); },
  async quote(id) {
    if (!ENDING_PRODUCTS.some(({ item }) => item.id === id)) deny();
    return { price: ENDING_PRICE_USD };
  },
  async buy(id, quote) {
    const { endings } = access();
    if (endings.length >= ENDING_PURCHASE_LIMIT || endings.includes(id) || quote.price !== ENDING_PRICE_USD ||
      !ENDING_PRODUCTS.some(({ item }) => item.id === id)) deny();
    window.localStorage.setItem(key, JSON.stringify([...endings, id]));
    return { outcome: 'verified', access: access() };
  },
  async media(id) {
    const entry = ENDING_PRODUCTS.find(({ item }) => item.id === id);
    if (!entry || !access().endings.includes(id)) return deny();
    return entry.item.mediaPath;
  },
} : { async access() { return freeAccess; }, async quote() { return deny(); }, async buy() { return deny(); }, async media() { return deny(); } };
