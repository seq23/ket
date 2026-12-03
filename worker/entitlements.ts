import { ENDING_PRODUCTS, ENDING_PURCHASE_LIMIT, PLAN_ENTITLEMENT, planFromProduct, type Access } from '../src/billing/products';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid purchase status');
  return value as Record<string, unknown>;
}

function sandboxPurchase(receipt: Record<string, unknown>) {
  return receipt.is_sandbox === true && ['app_store', 'play_store', 'test_store'].includes(String(receipt.store)) && !receipt.refunded_at;
}

export async function verifiedAccess(appUserId: string, apiKey: string, now: number, request = fetch): Promise<Access> {
  const response = await request(`https://api.revenuecat.com/v1/subscribers/${appUserId}`, {
    headers: { Authorization: `Bearer ${apiKey}` }, redirect: 'error', signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error('Purchase status unavailable');
  const subscriber = record(record(await response.json()).subscriber);
  const purchases = record(subscriber.non_subscriptions);
  const entitlements = record(subscriber.entitlements);
  const subscriptions = record(subscriber.subscriptions);

  const endings = ENDING_PRODUCTS.flatMap(({ item, productId }) => {
    const receipts = purchases[productId];
    if (receipts === undefined) return [];
    if (!Array.isArray(receipts)) throw new Error('Invalid ending purchases');
    const paidDates = receipts.map(record).filter(sandboxPurchase).map(({ purchase_date }) => {
      const date = typeof purchase_date === 'string' ? Date.parse(purchase_date) : NaN;
      if (!Number.isFinite(date)) throw new Error('Invalid purchase date');
      return date;
    });
    return paidDates.length ? [{ id: item.id, date: Math.min(...paidDates) }] : [];
  }).sort((left, right) => left.date - right.date || left.id.localeCompare(right.id))
    .slice(0, ENDING_PURCHASE_LIMIT).map(({ id }) => id);

  const entitlement = entitlements[PLAN_ENTITLEMENT] === undefined ? null : record(entitlements[PLAN_ENTITLEMENT]);
  const identifier = entitlement?.product_identifier;
  const kind = planFromProduct(identifier);
  const receipt = typeof identifier === 'string' && subscriptions[identifier] ? record(subscriptions[identifier]) : null;
  const expiry = Math.min(Date.parse(String(entitlement?.expires_date)), Date.parse(String(receipt?.expires_date)));
  let plan: Access['plan'] = null;
  if (kind && receipt && sandboxPurchase(receipt) && expiry > now) {
    const expiresAt = new Date(expiry).toISOString();
    const renewsAt = receipt.unsubscribe_detected_at || receipt.billing_issues_detected_at || receipt.auto_resume_date
      ? null : expiresAt;
    plan = { kind, expiresAt, renewsAt };
  }
  const usedMonthly = Object.entries(subscriptions).some(([id, purchase]) =>
    planFromProduct(id) === 'monthly' && sandboxPurchase(record(purchase)));
  return { endings, plan, creditEligible: endings.length >= ENDING_PURCHASE_LIMIT && !usedMonthly };
}
