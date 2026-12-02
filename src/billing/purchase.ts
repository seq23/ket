import type { Access } from './products';

export type Quote = { price: string };
export type PurchaseResult = { outcome: 'cancelled' } | { outcome: 'verified' | 'checking'; access: Access };
export interface Billing {
  access(): Promise<Access>;
  quote(id: string): Promise<Quote>;
  buy(id: string, quote: Quote): Promise<PurchaseResult>;
  media(id: string): Promise<string>;
}

export async function buyEnding(id: string, dependencies: {
  reserve: (id: string) => Promise<{ reservation: string }>;
  order: () => Promise<'submitted' | 'cancelled'>;
  cancel: (id: string, reservation: string) => Promise<void>;
  access: () => Promise<Access>;
}): Promise<PurchaseResult> {
  const { reservation } = await dependencies.reserve(id);
  if (await dependencies.order() === 'cancelled') {
    await dependencies.cancel(id, reservation);
    return { outcome: 'cancelled' };
  }
  const access = await dependencies.access();
  return { outcome: access.endings.includes(id) ? 'verified' : 'checking', access };
}
