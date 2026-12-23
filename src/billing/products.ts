import { FREE_EPISODES, SERIES } from '../catalog';

export const ENDING_PRICE_CENTS = 99;
// Her ruling 22 Dec 2026: the limit counts per series, never across the app.
export const ENDING_PURCHASE_LIMIT = 3;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const priceUSD = (cents: number) => usd.format(cents / 100);
export const ENDING_PRICE_USD = priceUSD(ENDING_PRICE_CENTS);
/** What the viewer really paid for endings, shown beside the plan credit. */
export const endingsSpent = (endings: readonly string[]) => priceUSD(endings.length * ENDING_PRICE_CENTS);
export const PLAN_ENTITLEMENT = 'ket_plan';
export const PLAN_CREDIT_CENTS = 300;
export const PLAN_CREDIT_OFFER = 'ending-credit';
export const PLANS = {
  monthly: { id: 'ket_plan_monthly', android: 'ket_plan_monthly:monthly', cents: 499, period: 'P1M', term: 'month' },
  yearly: { id: 'ket_plan_yearly', android: 'ket_plan_yearly:yearly', cents: 3999, period: 'P1Y', term: 'year' },
} as const;
export type Plan = keyof typeof PLANS;
export const PLAN_FIRST_MONTH_CENTS = PLANS.monthly.cents - PLAN_CREDIT_CENTS;
export const isPlan = (value: string): value is Plan => value === 'monthly' || value === 'yearly';
export const planFromProduct = (value: unknown) => (Object.keys(PLANS) as Plan[])
  .find((plan) => value === PLANS[plan].id || value === PLANS[plan].android);

export const ENDING_PRODUCTS = SERIES.flatMap((series) => series.endings.map((item) => ({
  item, seriesId: series.id, productId: `ket_${item.id.replaceAll('-', '_')}`,
})));
const endingSeries = new Map(ENDING_PRODUCTS.map(({ item, seriesId }) => [item.id, seriesId]));
export const endingsOwnedIn = (endings: readonly string[], seriesId: string) =>
  endings.filter((id) => endingSeries.get(id) === seriesId).length;
export const seriesEndingsCapped = (endings: readonly string[], seriesId: string) =>
  endingsOwnedIn(endings, seriesId) >= ENDING_PURCHASE_LIMIT;
/** Keeps the earliest purchases of each series up to the per-series limit. */
export function limitEndingsPerSeries(dated: readonly { id: string; date: number }[]) {
  const kept: string[] = [];
  for (const { id } of [...dated].sort((a, b) => a.date - b.date || a.id.localeCompare(b.id))) {
    if (!seriesEndingsCapped(kept, endingSeries.get(id) ?? '')) kept.push(id);
  }
  return kept;
}
/** True once any one series has all of its limited endings bought. */
export const anySeriesCapped = (endings: readonly string[]) =>
  SERIES.some(({ id }) => seriesEndingsCapped(endings, id));

export const PROTECTED_EPISODES = SERIES.flatMap(({ episodes }) => episodes.slice(FREE_EPISODES));
export type Access = {
  endings: string[];
  plan: { kind: Plan; expiresAt: string; renewsAt: string | null } | null;
  creditEligible: boolean;
};
export const freeAccess: Access = { endings: [], plan: null, creditEligible: false };

export function hasPlan(access: Access | null, now = Date.now()) {
  return !!access?.plan && Date.parse(access.plan.expiresAt) > now;
}

export function ownsEnding(access: Access, id: string) {
  return hasPlan(access) || access.endings.includes(id);
}
