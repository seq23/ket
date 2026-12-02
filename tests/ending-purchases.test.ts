import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { getPlatformProxy } from 'wrangler';
import { ENDING_PRODUCTS, ENDING_PURCHASE_LIMIT, freeAccess } from '../src/billing/products';
import { buyEnding } from '../src/billing/purchase';
import { handleRequest } from '../worker';

const fixtures = [ENDING_PRODUCTS[0], ENDING_PRODUCTS[3], ENDING_PRODUCTS[6], ENDING_PRODUCTS[9]];
const [first, second, third, fourth] = fixtures;
const origin = 'http://localhost:8787';
type Environment = Parameters<typeof handleRequest>[1];
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Environment>>>;
let registry: string;

before(async () => {
  registry = await mkdtemp(join(tmpdir(), 'ket-worker-test-'));
  process.env.CLOUDFLARE_DEV_REGISTRY_PATH = registry;
  process.env.WRANGLER_LOG_PATH = join(registry, 'wrangler.log');
  proxy = await getPlatformProxy<Environment>({ persist: false, remoteBindings: false, envFiles: [] });
  const migration = await readFile('worker/migrations/0001_pending_checkout.sql', 'utf8');
  await proxy.env.PURCHASES.prepare(migration).run();
  const objectName = `${first.item.id}.mp4`;
  await proxy.env.MEDIA.put(objectName, await readFile(`assets/placeholder-media/${objectName}`));
});

after(async () => {
  await proxy?.dispose();
  if (registry) await rm(registry, { recursive: true, force: true });
});

function fixture() {
  const token = crypto.randomUUID();
  let storeAvailable = true;
  const receipts: Record<string, object[]> = {};
  const provider: typeof fetch = async (input) => {
    assert.match(String(input), /^https:\/\/api\.revenuecat\.com\/v1\/subscribers\/ket_[a-f0-9]{64}$/);
    if (!storeAvailable) throw new Error('provider timed out');
    return Response.json({ subscriber: { non_subscriptions: receipts, subscriptions: {}, entitlements: {} } });
  };
  const env: Environment = { ...proxy.env, KET_ACCESS_SECRET: 'in-memory-fixture-signing-key-only', REVENUECAT_API_KEY: 'fixture' };
  const send = (path: string, body?: object, credential: string = token, headers?: Record<string, string>) => handleRequest(new Request(new URL(path, origin), {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${credential}`, ...headers },
    body: body ? JSON.stringify(body) : undefined,
  }), env, provider);
  const pay = (product: typeof first, isSandbox = true) => {
    receipts[product.productId] = [{ is_sandbox: isSandbox, store: 'app_store', purchase_date: '2026-11-29T20:30:00Z' }];
  };
  return { send, pay, outage: () => { storeAvailable = false; } };
}

const requestEnding = (product: typeof first) => ({ ending: product.item.id });

test('rejects forged ownership and unsigned media, and a verified grant only opens its own ending', async () => {
  const { send, pay } = fixture();
  const attempt = { ...requestEnding(first), paid: true, receipt: 'made-up', endings: [first.item.id] };
  assert.equal((await send('/v1/media', attempt)).status, 403);
  assert.equal((await send(first.item.mediaPath)).status, 403);
  assert.equal((await send(first.item.mediaPath.replace('/media/', '/'))).status, 404);
  pay(first, false);
  assert.equal((await send('/v1/media', attempt)).status, 403);
  pay(first);
  const { appUserId } = await (await send('/v1/customer')).json<{ appUserId: string }>();
  assert.equal((await send('/v1/media', { ...attempt, appUserId }, appUserId)).status, 401);
  const granted = await send('/v1/media', requestEnding(first));
  assert.equal(granted.status, 200);
  const { url } = await granted.json<{ url: string }>();
  const signed = new URL(url);
  assert.equal((await send(`${second.item.mediaPath}${signed.search}`)).status, 403);
  const clip = await send(url, undefined, '', { Range: 'bytes=0-63' });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get('cache-control'), 'no-store');
  assert.match(clip.headers.get('content-type') ?? '', /^video\/mp4/);
  assert.equal((await clip.arrayBuffer()).byteLength, 64);
});

test('rejects a fourth purchase using store history across series', async () => {
  const { send, pay } = fixture();
  for (const ending of fixtures.slice(0, ENDING_PURCHASE_LIMIT - 1)) pay(ending);
  const thirdCheckout = await send('/v1/reserve', { ...requestEnding(third), count: 0 });
  assert.equal(thirdCheckout.status, 200);
  pay(third);
  const fourthCheckout = await send('/v1/reserve', { ...requestEnding(fourth), count: 0 });
  assert.equal(fourthCheckout.status, 409);
  assert.equal((await fourthCheckout.json<{ error: string }>()).error, 'ineligible');
  assert.equal((await send('/v1/media', requestEnding(fourth))).status, 403);
});

test('keeps one checkout per customer and retries only the same ending while its receipt is pending', async () => {
  const { send, pay } = fixture();
  const [left, right] = await Promise.all([first, second].map((entry) => send('/v1/reserve', requestEnding(entry))));
  assert.deepEqual([left.status, right.status].sort(), [200, 409]);
  const approved = left.ok ? first : second;
  const blocked = left.ok ? second : first;
  const response = left.ok ? left : right;
  const { reservation } = await response.json<{ reservation: string }>();
  const retry = await send('/v1/reserve', requestEnding(approved));
  assert.equal((await retry.json<{ reservation: string }>()).reservation, reservation);
  await send('/v1/cancel', { ...requestEnding(approved), reservation: crypto.randomUUID() });
  assert.equal((await send('/v1/reserve', requestEnding(blocked))).status, 409);
  pay(approved);
  assert.equal((await send('/v1/reserve', requestEnding(blocked))).status, 200);
});

test('fails closed during a receipt outage and never opens the store without checkout approval', async () => {
  const { send, pay, outage } = fixture();
  pay(first);
  outage();
  assert.equal((await send('/v1/access')).status, 503);
  assert.equal((await send('/v1/media', requestEnding(first))).status, 503);
  let storeCalls = 0;
  const dependencies = {
    reserve: async () => {
      const response = await send('/v1/reserve', requestEnding(second));
      if (!response.ok) throw new Error('Store unavailable');
      return response.json<{ reservation: string }>();
    },
    order: async () => { storeCalls++; return 'submitted' as const; },
    cancel: async () => {},
    access: async () => freeAccess,
  };
  await assert.rejects(buyEnding(second.item.id, dependencies), /Store unavailable/);
  assert.equal(storeCalls, 0);
  const pending = await buyEnding(second.item.id, { ...dependencies, reserve: async () => ({ reservation: 'fixture' }) });
  assert.equal(pending.outcome, 'checking');
  assert.equal(storeCalls, 1);
});

test('refuses the preview switch for native exports and release profiles', () => {
  const common = { ...process.env, KET_WEB_PREVIEW: '1', EXPO_PUBLIC_KET_PREVIEW: '1' };
  const invoke = (platform: string, env: NodeJS.ProcessEnv) => spawnSync(process.execPath, [
    '-e', "process.argv.splice(2, 0, 'export', '--platform'); require('./app.config.js')({ config: { plugins: [] } });",
    'expo', platform,
  ], { env, encoding: 'utf8', timeout: 5_000 });
  const config = invoke('web', { ...common, KET_RELEASE_BUILD: '1' });
  assert.equal(config.status, 1);
  assert.match(config.stderr, /restricted to the local review web export/);
  const native = invoke('ios', common);
  assert.equal(native.status, 1);
  assert.match(native.stderr, /restricted to the local review web export/);
  assert.equal(invoke('web', common).status, 0);
});
