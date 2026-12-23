import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { getPlatformProxy } from 'wrangler';
import { ENDING_PRODUCTS, ENDING_PURCHASE_LIMIT, PLAN_ENTITLEMENT, PLANS, PROTECTED_EPISODES, freeAccess, type Access } from '../src/billing/products';
import { buyEnding, buyPlan, type PlanQuote } from '../src/billing/purchase';
import { reminderDate } from '../src/billing/reminders';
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
  const protectedName = `${PROTECTED_EPISODES[0].id}.mp4`;
  await proxy.env.MEDIA.put(protectedName, await readFile(`assets/placeholder-media/${protectedName}`));
});

after(async () => {
  await proxy?.dispose();
  if (registry) await rm(registry, { recursive: true, force: true });
});

function fixture(mode?: string) {
  const token = crypto.randomUUID();
  let storeAvailable = true;
  const receipts: Record<string, object[]> = {};
  const subscriptions: Record<string, object> = {};
  const entitlements: Record<string, object> = {};
  const provider: typeof fetch = async (input) => {
    assert.match(String(input), /^https:\/\/api\.revenuecat\.com\/v1\/subscribers\/ket_[a-f0-9]{64}$/);
    if (!storeAvailable) throw new Error('provider timed out');
    return Response.json({ subscriber: { non_subscriptions: receipts, subscriptions, entitlements } });
  };
  const env: Environment = { ...proxy.env, KET_ACCESS_SECRET: 'in-memory-fixture-signing-key-only', REVENUECAT_API_KEY: 'fixture',
    ...(mode ? { KET_RECEIPT_MODE: mode as 'sandbox' } : {}) };
  const send = (path: string, body?: object, credential: string = token, headers?: Record<string, string>) => handleRequest(new Request(new URL(path, origin), {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${credential}`, ...headers },
    body: body ? JSON.stringify(body) : undefined,
  }), env, provider);
  const pay = (product: typeof first, isSandbox = true) => {
    receipts[product.productId] = [{ is_sandbox: isSandbox, store: 'app_store', purchase_date: '2026-11-29T20:30:00Z' }];
  };
  const subscribe = (overrides: object = {}, product = PLANS.monthly.id) => {
    const expires = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    subscriptions[product] = { expires_date: expires, is_sandbox: true, store: 'app_store', ...overrides };
    entitlements[PLAN_ENTITLEMENT] = { expires_date: expires, product_identifier: product };
    return expires;
  };
  return { send, pay, subscribe, outage: () => { storeAvailable = false; } };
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

test('the three-ending limit counts per series: a full series blocks only itself', async () => {
  const { send, pay } = fixture();
  const seriesId = ENDING_PRODUCTS[0].seriesId;
  const inSeries = ENDING_PRODUCTS.filter((product) => product.seriesId === seriesId);
  assert.equal(inSeries.length, ENDING_PURCHASE_LIMIT);
  for (const ending of inSeries) pay(ending);
  const again = await send('/v1/reserve', { ...requestEnding(inSeries[0]), count: 0 });
  assert.equal(again.status, 409);
  assert.equal((await again.json<{ error: string }>()).error, 'ineligible');
  for (const other of [second, third, fourth]) {
    assert.notEqual(other.seriesId, seriesId);
    const reserved = await send('/v1/reserve', { ...requestEnding(other), count: 0 });
    assert.equal(reserved.status, 200);
    await send('/v1/cancel', { ending: other.item.id, reservation: (await reserved.json<{ reservation: string }>()).reservation });
  }
  const access = await (await send('/v1/access')).json<Access>();
  assert.equal(access.endings.length, ENDING_PURCHASE_LIMIT);
  assert.equal(access.creditEligible, true);
});

test('endings spread across different series never use up the plan credit or block a purchase', async () => {
  const { send, pay } = fixture();
  for (const ending of fixtures.slice(0, 3)) pay(ending);
  const access = await (await send('/v1/access')).json<Access>();
  assert.equal(access.endings.length, 3);
  assert.equal(access.creditEligible, false);
  assert.equal((await send('/v1/reserve', { ...requestEnding(fourth), count: 0 })).status, 200);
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

test('protected plan media requires matching active sandbox subscription and keeps cancelled access through expiry', async () => {
  const { send, subscribe, outage } = fixture();
  const episode = PROTECTED_EPISODES[0];
  const demand = { episode: episode.id, plan: 'monthly', active: true };
  assert.equal((await send('/v1/media', demand)).status, 403);
  subscribe({ is_sandbox: false });
  assert.equal((await send('/v1/media', demand)).status, 403);
  subscribe({ expires_date: new Date(Date.now() - 60_000).toISOString() });
  assert.equal((await send('/v1/media', demand)).status, 403);
  const expires = subscribe();
  const access = await (await send('/v1/access')).json<Access>();
  assert.deepEqual(access.plan, { kind: 'monthly', expiresAt: expires, renewsAt: expires });
  const grant = await send('/v1/media', demand);
  assert.equal(grant.status, 200);
  const { url } = await grant.json<{ url: string }>();
  assert.equal((await send(url, undefined, '', { Range: 'bytes=0-63' })).status, 206);
  assert.equal((await send('/v1/media', requestEnding(fourth))).status, 200);
  const cancelled = subscribe({ unsubscribe_detected_at: new Date().toISOString() });
  assert.deepEqual((await (await send('/v1/access')).json<Access>()).plan,
    { kind: 'monthly', expiresAt: cancelled, renewsAt: null });
  outage();
  assert.equal((await send('/v1/media', demand)).status, 503);
});

test('a client-reported interstitial dismissal cannot grant an episode or an ending', async () => {
  const { send } = fixture();
  const claim = { adShown: true, adClosed: true, verifiedReward: true };
  const episode = PROTECTED_EPISODES[0];
  assert.equal((await send('/v1/media', { episode: episode.id, ...claim })).status, 403);
  assert.equal((await send(episode.mediaPath)).status, 403);
  assert.equal((await send('/v1/media', { ...requestEnding(first), ...claim })).status, 403);
});

async function adTicket(send: ReturnType<typeof fixture>['send'], episode: string) {
  const response = await send('/v1/ad-start', { episode });
  assert.equal(response.status, 200);
  return (await response.json<{ ticket: string }>()).ticket;
}

async function later<T>(milliseconds: number, run: () => Promise<T>) {
  const real = Date.now;
  Date.now = () => real() + milliseconds;
  try { return await run(); } finally { Date.now = real; }
}

test('a free viewer gets episode 7 after one shown or closed ad, and a ticket is needed', async () => {
  const { send } = fixture();
  const episode = PROTECTED_EPISODES[0];
  for (const outcome of ['shown', 'closed']) {
    const ticket = await adTicket(send, episode.id);
    const opened = await later(2_000, () => send('/v1/media', { episode: episode.id, ad: { ticket, outcome } }));
    assert.equal(opened.status, 200);
    const { url } = await opened.json<{ url: string }>();
    assert.equal((await send(url, undefined, '', { Range: 'bytes=0-63' })).status, 206);
  }
  assert.equal((await send('/v1/media', { episode: episode.id, ad: { outcome: 'closed' } })).status, 403);
  assert.equal((await send('/v1/media', { episode: episode.id, ad: { ticket: 'not-a-ticket', outcome: 'closed' } })).status, 403);
});

test('an ad ticket is refused for another customer, another episode, a bad outcome, a rushed claim or an old ticket', async () => {
  const { send } = fixture();
  const other = fixture();
  const [episode, otherEpisode] = PROTECTED_EPISODES;
  const ticket = await adTicket(send, episode.id);
  const claim = (body: object, who = send, milliseconds = 2_000) => later(milliseconds, async () => (await who('/v1/media', body)).status);
  assert.equal(await claim({ episode: episode.id, ad: { ticket, outcome: 'closed' } }, other.send), 403);
  assert.equal(await claim({ episode: otherEpisode.id, ad: { ticket, outcome: 'closed' } }), 403);
  assert.equal(await claim({ episode: episode.id, ad: { ticket, outcome: 'rewarded' } }), 403);
  assert.equal(await claim({ episode: episode.id, ad: { ticket, outcome: 'closed' } }, send, 0), 403);
  assert.equal(await claim({ episode: episode.id, ad: { ticket, outcome: 'closed' } }, send, 11 * 60_000), 403);
  assert.equal(await claim({ episode: episode.id, ad: { ticket, outcome: 'closed' } }), 200);
  const forged = `${Date.now() - 5_000}.${'0'.repeat(64)}`;
  assert.equal(await claim({ episode: episode.id, ad: { ticket: forged, outcome: 'closed' } }), 403);
  assert.equal((await send('/v1/ad-start', { episode: 'no-such-episode' })).status, 404);
  assert.equal((await send('/v1/ad-start', requestEnding(first))).status, 404);
});

test('no ad available still unlocks the episode, and an ad never opens a paid ending', async () => {
  const { send } = fixture();
  const episode = PROTECTED_EPISODES[0];
  const ticket = await adTicket(send, episode.id);
  assert.equal((await send('/v1/media', { episode: episode.id, ad: { ticket, outcome: 'unavailable' } })).status, 200);
  const endingTicket = await adTicket(send, episode.id);
  assert.equal((await send('/v1/media', { ...requestEnding(first), ad: { ticket: endingTicket, outcome: 'unavailable' } })).status, 403);
});

test('a rewatch plays without a second ad, only for that customer and that episode', async () => {
  const { send } = fixture();
  const other = fixture();
  const [episode, otherEpisode] = PROTECTED_EPISODES;
  const ticket = await adTicket(send, episode.id);
  const watched = await later(2_000, () => send('/v1/media', { episode: episode.id, ad: { ticket, outcome: 'closed' } }));
  const { cleared } = await watched.json<{ cleared: string }>();
  assert.match(cleared, /^[a-f0-9]{64}$/);
  assert.equal((await send('/v1/media', { episode: episode.id })).status, 403);
  const rewatch = await send('/v1/media', { episode: episode.id, cleared });
  assert.equal(rewatch.status, 200);
  const { url } = await rewatch.json<{ url: string }>();
  assert.equal((await send(url, undefined, '', { Range: 'bytes=0-63' })).status, 206);
  assert.equal((await send('/v1/media', { episode: otherEpisode.id, cleared })).status, 403);
  assert.equal((await other.send('/v1/media', { episode: episode.id, cleared })).status, 403);
  assert.equal((await send('/v1/media', { episode: episode.id, cleared: '0'.repeat(64) })).status, 403);
  assert.equal((await send('/v1/media', { ...requestEnding(first), cleared })).status, 403);
});

test('an outage while checking a plan refuses the ad unlock instead of opening the episode', async () => {
  const { send, outage } = fixture();
  const episode = PROTECTED_EPISODES[0];
  const ticket = await adTicket(send, episode.id);
  outage();
  assert.equal((await later(2_000, () => send('/v1/media', { episode: episode.id, ad: { ticket, outcome: 'closed' } }))).status, 503);
});

test('live receipt mode counts only real store receipts, sandbox mode only test receipts, and an unknown value stays sandbox', async () => {
  const owned = async (mode: string | undefined, isSandbox: boolean) => {
    const { send, pay } = fixture(mode);
    pay(first, isSandbox);
    return (await (await send('/v1/access')).json<Access>()).endings.length;
  };
  assert.equal(await owned(undefined, true), 1);
  assert.equal(await owned(undefined, false), 0);
  assert.equal(await owned('sandbox', false), 0);
  assert.equal(await owned('live', false), 1);
  assert.equal(await owned('live', true), 0);
  assert.equal(await owned('LIVE ', false), 0);
  assert.equal(await owned('production', false), 0);
});

test('credit uses verified ending history and only one subscription checkout can open', async () => {
  const { send, pay, subscribe } = fixture();
  const credit = { plan: 'monthly', credit: true, count: 3 };
  assert.equal((await send('/v1/reserve', credit)).status, 409);
  for (const ending of ENDING_PRODUCTS.slice(0, ENDING_PURCHASE_LIMIT)) pay(ending);
  assert.equal((await send('/v1/reserve', { ...credit, credit: false })).status, 409);
  const concurrent = await Promise.all([send('/v1/reserve', credit), send('/v1/reserve', credit),
    send('/v1/reserve', { plan: 'yearly', credit: false })]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409, 409]);
  const { reservation } = await concurrent.find(({ ok }) => ok)!.json<{ reservation: string }>();
  const admittedPlan = concurrent[2].ok ? 'yearly' : 'monthly';
  assert.equal((await send('/v1/reserve', credit)).status, 409);
  await send('/v1/cancel', { plan: admittedPlan, reservation });
  assert.equal((await send('/v1/reserve', credit)).status, 200);
  subscribe();
  const verified = await (await send('/v1/access')).json<Access>();
  assert.equal(verified.creditEligible, false);
  assert.equal((await send('/v1/reserve', { plan: 'yearly', credit: false })).status, 409);
});

test('a changed or unavailable plan quote never opens the store and pending purchases never activate access', async () => {
  const quote: PlanQuote = { plan: 'monthly', price: '$1.99', renewalPrice: '$4.99', credit: true };
  let storeCalls = 0;
  let cancellation = '';
  const checkout = {
    reserve: async () => ({ reservation: 'one' }),
    order: async () => { storeCalls++; return 'submitted' as const; },
    cancel: async (key: string) => { cancellation = key; },
    access: async () => freeAccess,
  };
  assert.throws(() => buyPlan(quote, { ...quote, renewalPrice: '$5.99' }, checkout), /PRICE_CHANGED/);
  await assert.rejects(buyPlan(quote, quote, { ...checkout, reserve: async () => { throw new Error('offline'); } }), /offline/);
  assert.equal(storeCalls, 0);
  assert.equal((await buyPlan(quote, quote, checkout)).outcome, 'checking');
  assert.equal(storeCalls, 1);
  assert.deepEqual(await buyPlan(quote, quote, { ...checkout, order: async () => 'cancelled' }), { outcome: 'cancelled' });
  assert.equal(cancellation, 'one');
});

test('schedules a reminder from verified expiry and omits cancelled or expired renewals', () => {
  const now = Date.parse('2026-12-02T18:00:00Z');
  const expiresAt = '2026-12-04T18:00:00.000Z';
  const active: Access = { ...freeAccess, plan: { kind: 'monthly', expiresAt, renewsAt: expiresAt } };
  assert.equal(reminderDate(active, now)?.toISOString(), '2026-12-03T18:00:00.000Z');
  const late = Date.parse('2026-12-04T17:00:00Z');
  assert.equal(reminderDate(active, late)?.getTime(), late);
  assert.equal(reminderDate(active, Date.parse(expiresAt)), null);
  assert.equal(reminderDate({ ...active, plan: { ...active.plan!, renewsAt: null } }, now), null);
});
