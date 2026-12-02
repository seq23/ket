// Copied from: keepmyproof src/billing/revenuecat.ts @ 7155163239fc8872fa91679a73322c10267f6557
// Copied from: keepmyproof src/billing/provider.ts @ 7155163239fc8872fa91679a73322c10267f6557
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import Purchases, { type PurchasesStoreProduct } from 'react-native-purchases';
import { ENDING_PRICE_CENTS, ENDING_PRODUCTS, type Access } from './products';
import { buyEnding, type Billing, type Quote } from './purchase';

const identityKey = 'ket.billing.credential';
const origin = process.env.EXPO_PUBLIC_KET_BILLING_URL;
const key = process.env.EXPO_PUBLIC_KET_REVENUECAT_TEST_KEY;
let credentialPromise: Promise<string> | undefined;
let configured: Promise<void> | undefined;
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
    if (!__DEV__ || !key?.startsWith('test_')) throw new Error('STORE_UNAVAILABLE');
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

async function order(product: PurchasesStoreProduct) {
  try {
    await Purchases.purchaseStoreProduct(product);
    return 'submitted' as const;
  } catch (error) {
    if ((error as { userCancelled?: boolean } | null)?.userCancelled === true) return 'cancelled' as const;
    throw error;
  }
}

const access = () => call<Access>('/v1/access');
export const billing: Billing = {
  access,
  async quote(id) { return { price: (await endingProduct(id)).priceString }; },
  async buy(id, quote) {
    const product = await recheckQuote(id, quote);
    return buyEnding(id, {
      reserve: (ending) => call('/v1/reserve', { ending }),
      order: () => order(product),
      cancel: (ending, reservation) => call('/v1/cancel', { ending, reservation }),
      access,
    });
  },
  async media(id) {
    return (await call<{ url: string }>('/v1/media', { ending: id })).url;
  },
};
