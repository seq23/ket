import { hasPlan, type Access, type Plan } from './products';
import type { Locale } from '../catalog';
import type { AdProof, AdUnlock } from '../ad-flow';

export type Quote = { price: string };
export type PlanQuote = Quote & { plan: Plan; renewalPrice: string; credit: boolean };
export type ReminderStatus = 'scheduled' | 'unavailable' | 'inactive';
export type PurchaseResult = { outcome: 'cancelled' } | { outcome: 'verified' | 'checking'; access: Access };
export interface Billing {
  access(): Promise<Access>;
  quote(id: string): Promise<Quote>;
  buy(id: string, quote: Quote): Promise<PurchaseResult>;
  media(id: string): Promise<string>;
  startAd(id: string): Promise<string>;
  unlock(id: string, proof: AdProof): Promise<AdUnlock>;
  quotePlan(plan: Plan): Promise<PlanQuote>;
  buyPlan(quote: PlanQuote): Promise<PurchaseResult>;
  restore(): Promise<Access>;
  manage(): Promise<Access>;
  observe(onChange: () => void): () => void;
  reminder(access: Access, locale: Locale, requestPermission?: boolean): Promise<ReminderStatus>;
}

type Checkout = {
  reserve: () => Promise<{ reservation: string }>;
  order: () => Promise<'submitted' | 'cancelled'>;
  cancel: (reservation: string) => Promise<void>;
  access: () => Promise<Access>;
};

async function checkout(dependencies: Checkout, isVerified: (access: Access) => boolean): Promise<PurchaseResult> {
  const { reservation } = await dependencies.reserve();
  if (await dependencies.order() === 'cancelled') {
    await dependencies.cancel(reservation);
    return { outcome: 'cancelled' };
  }
  const access = await dependencies.access();
  return { outcome: isVerified(access) ? 'verified' : 'checking', access };
}

export function buyEnding(id: string, dependencies: Omit<Checkout, 'reserve' | 'cancel'> & {
  reserve: (id: string) => ReturnType<Checkout['reserve']>;
  cancel: (id: string, reservation: string) => Promise<void>;
}) {
  return checkout({ ...dependencies, reserve: () => dependencies.reserve(id), cancel: (key) => dependencies.cancel(id, key) },
    (access) => access.endings.includes(id));
}

export function buyPlan(quote: PlanQuote, current: PlanQuote, dependencies: Checkout) {
  if (quote.plan !== current.plan || quote.price !== current.price ||
    quote.renewalPrice !== current.renewalPrice || quote.credit !== current.credit) throw new Error('PRICE_CHANGED');
  return checkout(dependencies, (access) => hasPlan(access) && access.plan?.kind === quote.plan);
}
