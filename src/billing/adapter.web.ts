// Copied from: keepmyproof src/billing/revenuecat.web.ts @ 7155163239fc8872fa91679a73322c10267f6557
import { ENDING_PRICE_USD, ENDING_PRODUCTS, PLAN_FIRST_MONTH_CENTS, PLANS, PROTECTED_EPISODES,
  anySeriesCapped, freeAccess, hasPlan, limitEndingsPerSeries, ownsEnding, priceUSD, seriesEndingsCapped, type Access, type Plan } from './products';
import { buyPlan, type Billing, type PlanQuote } from './purchase';

const key = 'ket.preview.endings';
const planKey = 'ket.preview.plan';
function access(): Access {
  const stored = JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown;
  const endings = limitEndingsPerSeries(ENDING_PRODUCTS.filter(({ item }) => Array.isArray(stored) && stored.includes(item.id))
    .map(({ item }, date) => ({ id: item.id, date })));
  const purchased = JSON.parse(window.localStorage.getItem(planKey) ?? 'null') as Access['plan'];
  return { endings, plan: purchased && hasPlan({ ...freeAccess, plan: purchased }) ? purchased : null,
    creditEligible: anySeriesCapped(endings) && purchased?.kind !== 'monthly' };
}
function deny(): never { throw new Error('STORE_UNAVAILABLE'); }

function quotePlan(plan: Plan): PlanQuote {
  const latest = access();
  if (hasPlan(latest)) deny();
  const credit = plan === 'monthly' && latest.creditEligible;
  const renewalPrice = priceUSD(PLANS[plan].cents);
  return { plan, credit, price: credit ? priceUSD(PLAN_FIRST_MONTH_CENTS) : renewalPrice, renewalPrice };
}

export const billing: Billing = process.env.EXPO_PUBLIC_KET_PREVIEW === '1' ? {
  async access() { return access(); },
  async quote(id) {
    if (!ENDING_PRODUCTS.some(({ item }) => item.id === id)) deny();
    return { price: ENDING_PRICE_USD };
  },
  async buy(id, quote) {
    const { endings } = access();
    const seriesId = ENDING_PRODUCTS.find(({ item }) => item.id === id)?.seriesId ?? '';
    if (hasPlan(access()) || seriesEndingsCapped(endings, seriesId) || endings.includes(id) || quote.price !== ENDING_PRICE_USD ||
      !ENDING_PRODUCTS.some(({ item }) => item.id === id)) deny();
    window.localStorage.setItem(key, JSON.stringify([...endings, id]));
    return { outcome: 'verified', access: access() };
  },
  async media(id) {
    const latest = access();
    const ending = ENDING_PRODUCTS.find(({ item }) => item.id === id);
    if (ending && ownsEnding(latest, id)) return ending.item.mediaPath;
    const episode = PROTECTED_EPISODES.find((item) => item.id === id);
    if (episode && hasPlan(latest)) return episode.mediaPath;
    return deny();
  },
  // Review exports serve public placeholder files, so the preview ad unlocks without calling the Worker.
  async startAd() { return 'preview'; },
  async unlock(id, proof) {
    const episode = PROTECTED_EPISODES.find((item) => item.id === id);
    const token = 'cleared' in proof ? proof.cleared : proof.ticket;
    if (!episode || token !== 'preview') return deny();
    return { source: episode.mediaPath, cleared: 'preview' };
  },
  async quotePlan(plan) { return quotePlan(plan); },
  async buyPlan(quote) {
    return buyPlan(quote, quotePlan(quote.plan), {
      reserve: async () => ({ reservation: 'preview' }),
      order: async () => {
        const days = quote.plan === 'monthly' ? 30 : 365;
        const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        window.localStorage.setItem(planKey, JSON.stringify({ kind: quote.plan, expiresAt, renewsAt: expiresAt }));
        return 'submitted';
      },
      cancel: async () => {},
      access: async () => access(),
    });
  },
  async restore() { return access(); },
  async manage() {
    const { plan } = access();
    if (!plan) return deny();
    window.localStorage.setItem(planKey, JSON.stringify({ ...plan, renewsAt: null }));
    return access();
  },
  observe() { return () => {}; },
  async reminder() { return 'unavailable'; },
} : {
  async access() { return freeAccess; }, async quote() { return deny(); }, async buy() { return deny(); }, async media() { return deny(); },
  async startAd() { return deny(); }, async unlock() { return deny(); },
  async quotePlan() { return deny(); }, async buyPlan() { return deny(); }, async restore() { return deny(); }, async manage() { return deny(); },
  observe() { return () => {}; }, async reminder() { return 'inactive'; },
};
