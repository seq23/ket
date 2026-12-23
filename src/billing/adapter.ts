// Copied from: keepmyproof src/billing/revenuecat.ts @ 7155163239fc8872fa91679a73322c10267f6557
// Copied from: keepmyproof src/billing/provider.ts @ 7155163239fc8872fa91679a73322c10267f6557
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Linking, Platform } from 'react-native';
import Purchases, { RECURRENCE_MODE, type PurchasesStoreProduct } from 'react-native-purchases';
import { ENDING_PRICE_CENTS, ENDING_PRODUCTS, PLANS, PLAN_CREDIT_OFFER, PLAN_FIRST_MONTH_CENTS,
  hasPlan, type Access, type Plan } from './products';
import { buyEnding, buyPlan, type Billing, type PlanQuote, type Quote } from './purchase';
import { renewalReminder } from './notifications';

const identityKey = 'ket.billing.credential';
const origin = process.env.EXPO_PUBLIC_KET_BILLING_URL;
const key = process.env.EXPO_PUBLIC_KET_REVENUECAT_TEST_KEY;
let credentialPromise: Promise<string> | undefined;
let configured: Promise<void> | undefined;
const storeEnabled = __DEV__ && !!key?.startsWith('test_');
const products = new Map<string, PurchasesStoreProduct>();

function credential() {
  credentialPromise ??= (async () => {
    const saved = await SecureStore.getItemAsync(identityKey);
    if (saved) return saved;
    const value = randomUUID();
    await SecureStore.setItemAsync(identityKey, value);
    return value;
  })().catch((error: unknown) => {
    credentialPromise = undefined;
    throw error;
  });
  return credentialPromise;
}

async function call<T>(path: string, body?: object): Promise<T> {
  if (!origin) throw new Error('STORE_UNAVAILABLE');
  const base = new URL(origin);
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1', '10.0.2.2'].includes(base.hostname)) {
    throw new Error('STORE_UNAVAILABLE');
  }
  const token = await credential();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(new URL(path, base).href, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(detail?.error === 'pending_purchase' ? 'pending_purchase' : 'STORE_UNAVAILABLE');
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function configure() {
  configured ??= (async () => {
    if (!storeEnabled || !key) throw new Error('STORE_UNAVAILABLE');
    const { appUserId } = await call<{ appUserId: string }>('/v1/customer');
    Purchases.configure({
      apiKey: key, appUserID: appUserId, diagnosticsEnabled: false, automaticDeviceIdentifierCollectionEnabled: false,
      ...(Platform.OS === 'ios' ? { storeKitVersion: Purchases.STOREKIT_VERSION.STOREKIT_2 } : {}),
    });
  })().catch((error: unknown) => {
    configured = undefined;
    throw error;
  });
  return configured;
}

async function endingProduct(id: string) {
  const productId = ENDING_PRODUCTS.find(({ item }) => item.id === id)?.productId;
  if (!productId) throw new Error('STORE_UNAVAILABLE');
  await configure();
  const entries = await Purchases.getProducts([productId], Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
  const product = entries.find(({ identifier }) => identifier === productId);
  if (!product || !product.priceString || !Number.isFinite(product.price) || product.price <= 0 ||
    (product.currencyCode === 'USD' && Math.round(product.price * 100) !== ENDING_PRICE_CENTS)) {
    throw new Error('STORE_UNAVAILABLE');
  }
  products.set(id, product);
  return product;
}

async function recheckQuote(id: string, quote: Quote) {
  const quoted = products.get(id);
  const product = await endingProduct(id);
  if (quoted?.priceString !== quote.price || product.priceString !== quote.price) throw new Error('PRICE_CHANGED');
  return product;
}

async function order(purchase: () => Promise<unknown>) {
  try {
    await purchase();
    return 'submitted' as const;
  } catch (error) {
    if ((error as { userCancelled?: boolean } | null)?.userCancelled === true) return 'cancelled' as const;
    throw error;
  }
}

const access = () => call<Access>('/v1/access');

async function planTerms(plan: Plan): Promise<{ quote: PlanQuote; purchase: () => Promise<unknown> }> {
  const latest = await access();
  if (hasPlan(latest)) throw new Error('STORE_UNAVAILABLE');
  await configure();
  const definition = PLANS[plan];
  const expected: string[] = [definition.id, definition.android];
  const product = (await Purchases.getProducts(expected, Purchases.PRODUCT_CATEGORY.SUBSCRIPTION))
    .find(({ identifier }) => expected.includes(identifier));
  if (!product || !product.priceString || !Number.isFinite(product.price) || product.price <= 0 ||
    (product.currencyCode === 'USD' && Math.round(product.price * 100) !== definition.cents)) {
    throw new Error('STORE_UNAVAILABLE');
  }
  const credit = plan === 'monthly' && latest.creditEligible;
  const quote: PlanQuote = { plan, credit, price: product.priceString, renewalPrice: product.priceString };
  if (product.subscriptionOptions?.length) {
    const option = product.subscriptionOptions.find((entry) => !entry.isPrepaid &&
      (credit ? !entry.isBasePlan && entry.id.endsWith(`:${PLAN_CREDIT_OFFER}`) : entry.isBasePlan));
    const initial = option?.pricingPhases[0];
    const renewal = option?.fullPricePhase;
    if (!option || !initial || !renewal || !initial.price.formatted || renewal.price.formatted !== product.priceString ||
      renewal.recurrenceMode !== RECURRENCE_MODE.INFINITE_RECURRING ||
      renewal.billingPeriod.iso8601 !== definition.period || (credit && (option.pricingPhases.length !== 2 ||
        initial.billingCycleCount !== 1 || initial.billingPeriod.iso8601 !== definition.period ||
        initial.price.amountMicros <= 0 || initial.price.amountMicros >= renewal.price.amountMicros ||
        (initial.price.currencyCode === 'USD' && initial.price.amountMicros !== PLAN_FIRST_MONTH_CENTS * 10_000)))) {
      throw new Error(credit ? 'CREDIT_UNAVAILABLE' : 'STORE_UNAVAILABLE');
    }
    return { quote: { ...quote, price: initial.price.formatted }, purchase: () => Purchases.purchaseSubscriptionOption(option) };
  }
  if (credit) {
    const discount = product.discounts?.find(({ identifier }) => identifier === PLAN_CREDIT_OFFER);
    if (Platform.OS !== 'ios' || !discount?.priceString || discount.cycles !== 1 || discount.period !== definition.period ||
      discount.price <= 0 || discount.price >= product.price ||
      (product.currencyCode === 'USD' && Math.round(discount.price * 100) !== PLAN_FIRST_MONTH_CENTS)) throw new Error('CREDIT_UNAVAILABLE');
    const offer = await Purchases.getPromotionalOffer(product, discount).catch(() => undefined);
    if (!offer) throw new Error('CREDIT_UNAVAILABLE');
    return { quote: { ...quote, price: discount.priceString }, purchase: () => Purchases.purchaseDiscountedProduct(product, offer) };
  }
  if (product.subscriptionPeriod !== definition.period || product.introPrice) throw new Error('STORE_UNAVAILABLE');
  return { quote, purchase: () => Purchases.purchaseStoreProduct(product) };
}

export const billing: Billing = {
  access,
  async quote(id) { return { price: (await endingProduct(id)).priceString }; },
  async buy(id, quote) {
    const product = await recheckQuote(id, quote);
    return buyEnding(id, {
      reserve: (ending) => call('/v1/reserve', { ending }),
      order: () => order(() => Purchases.purchaseStoreProduct(product)),
      cancel: (ending, reservation) => call('/v1/cancel', { ending, reservation }),
      access,
    });
  },
  async media(id) {
    const item = ENDING_PRODUCTS.some(({ item }) => item.id === id) ? { ending: id } : { episode: id };
    return (await call<{ url: string }>('/v1/media', item)).url;
  },
  async startAd(id) { return (await call<{ ticket: string }>('/v1/ad-start', { episode: id })).ticket; },
  async unlock(id, proof) {
    const result = await call<{ url: string; cleared: string }>('/v1/media', { episode: id, ...('cleared' in proof ? proof : { ad: proof }) });
    return { source: result.url, cleared: result.cleared };
  },
  async quotePlan(plan) { return (await planTerms(plan)).quote; },
  async buyPlan(quote) {
    const current = await planTerms(quote.plan);
    return buyPlan(quote, current.quote, {
      reserve: () => call('/v1/reserve', { plan: quote.plan, credit: quote.credit }),
      order: () => order(current.purchase),
      cancel: (reservation) => call('/v1/cancel', { plan: quote.plan, reservation }),
      access,
    });
  },
  async restore() {
    await configure();
    await Purchases.restorePurchases();
    return access();
  },
  async manage() {
    if (Platform.OS === 'ios') {
      try {
        await configure();
        await Purchases.showManageSubscriptions();
      } catch {
        await Linking.openURL('https://apps.apple.com/account/subscriptions');
      }
    } else {
      await Linking.openURL('https://play.google.com/store/account/subscriptions');
    }
    return access();
  },
  observe(onChange) {
    if (!storeEnabled) return () => {};
    let disposed = false;
    void configure().then(() => {
      if (!disposed) Purchases.addCustomerInfoUpdateListener(onChange);
    }).catch(() => {});
    return () => {
      disposed = true;
      Purchases.removeCustomerInfoUpdateListener(onChange);
    };
  },
  reminder: renewalReminder,
};
