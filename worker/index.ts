import { ENDING_PRODUCTS, PROTECTED_EPISODES, seriesEndingsCapped, hasPlan, isPlan, ownsEnding, type Access } from '../src/billing/products';
import { receiptMode, verifiedAccess } from './entitlements';

type Env = Cloudflare.Env;
const endingById = new Map(ENDING_PRODUCTS.map((product) => [product.item.id, product]));
const episodeById = new Map(PROTECTED_EPISODES.map((item) => [item.id, item]));
const mediaPaths = new Set([...ENDING_PRODUCTS.map(({ item }) => item.mediaPath), ...PROTECTED_EPISODES.map(({ mediaPath }) => mediaPath)]);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validSignature = /^[a-f0-9]{64}$/;
const mediaLifetime = 120_000;
// An ad ticket says "this app started an ad for this episode". The server cannot see whether the ad was watched
// (interstitials have no server-side proof), so a free viewer who skips it only costs ad revenue, never a paid item.
// The ticket still stops forged flags, other customers' or other episodes' tickets, and instant claims of a shown ad.
const adTicketLifetime = 10 * 60_000;
const adMinimumShown = 1_000;
const adOutcomes = new Set(['shown', 'closed', 'unavailable']);
const encoding = new TextEncoder();
const privateHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

function json(value: object, status = 200) { return Response.json(value, { status, headers: privateHeaders }); }
function failed(status: number, error: string) { return json({ error }, status); }

const signingKey = (secret: string) => crypto.subtle.importKey('raw', encoding.encode(secret),
  { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function sign(key: CryptoKey, message: string) {
  const signature = await crypto.subtle.sign('HMAC', key, encoding.encode(message));
  return [...new Uint8Array(signature)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

async function serveMedia(request: Request, url: URL, key: CryptoKey, env: Env) {
  const expires = Number(url.searchParams.get('expires'));
  const signature = url.searchParams.get('grant') ?? '';
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || !validSignature.test(signature)) return failed(403, 'locked');
  const bytes = Uint8Array.from(signature.match(/../g)!, (part) => parseInt(part, 16));
  if (!await crypto.subtle.verify('HMAC', key, bytes, encoding.encode(`media:${url.pathname}:${expires}`))) {
    return failed(403, 'locked');
  }
  const objectName = url.pathname.slice('/media/'.length);
  const headers = new Headers({ ...privateHeaders, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' });
  if (request.method === 'HEAD') {
    const object = await env.MEDIA.head(objectName);
    if (!object) return failed(404, 'not_found');
    headers.set('Content-Length', String(object.size));
    return new Response(null, { headers });
  }
  const object = await env.MEDIA.get(objectName, { range: request.headers }).catch(async (error: unknown) => {
    if (!(error instanceof Error) || !error.message.endsWith('(10039)')) throw error;
    const metadata = await env.MEDIA.head(objectName);
    if (metadata) headers.set('Content-Range', `bytes */${metadata.size}`);
    return new Response(null, { status: 416, headers });
  });
  if (object instanceof Response) return object;
  if (!object) return failed(404, 'not_found');
  const range = object.range;
  if (range && 'offset' in range && range.offset !== undefined && range.length !== undefined) {
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set('Content-Length', String(range.length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { headers });
}

const adMessage = (customer: string, episode: string, issuedAt: number) => `ad:${customer}:${episode}:${issuedAt}`;
const clearedMessage = (customer: string, episode: string) => `cleared:${customer}:${episode}`;

async function adTicketValid(key: CryptoKey, customer: string, episode: string, ad: unknown, now: number) {
  if (!ad || typeof ad !== 'object' || !('ticket' in ad) || !('outcome' in ad)) return false;
  const { ticket, outcome } = ad;
  if (typeof ticket !== 'string' || typeof outcome !== 'string' || !adOutcomes.has(outcome)) return false;
  const [issued, signature = ''] = ticket.split('.');
  const issuedAt = Number(issued);
  if (!Number.isSafeInteger(issuedAt) || !validSignature.test(signature)) return false;
  const age = now - issuedAt;
  if (age < 0 || age > adTicketLifetime || (outcome !== 'unavailable' && age < adMinimumShown)) return false;
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g)!, (part) => parseInt(part, 16)),
    encoding.encode(adMessage(customer, episode, issuedAt)));
}

async function clearedValid(key: CryptoKey, customer: string, episode: string, cleared: unknown) {
  if (typeof cleared !== 'string' || !validSignature.test(cleared)) return false;
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(cleared.match(/../g)!, (part) => parseInt(part, 16)),
    encoding.encode(clearedMessage(customer, episode)));
}

async function pending(database: D1Database, customer: string) {
  return database.prepare('SELECT ending, reservation FROM pending_checkout WHERE customer = ?').bind(customer)
    .first<{ ending: string; reservation: string }>();
}

function canBuy(access: Access, ending: string) {
  const seriesId = ENDING_PRODUCTS.find(({ item }) => item.id === ending)?.seriesId ?? '';
  return !ownsEnding(access, ending) && !seriesEndingsCapped(access.endings, seriesId);
}

export async function handleRequest(request: Request, env: Env, providerFetch = fetch) {
  try {
    if (!env.KET_ACCESS_SECRET || env.KET_ACCESS_SECRET.length < 32 || !env.REVENUECAT_API_KEY) return failed(503, 'unavailable');
    const url = new URL(request.url);
    const key = await signingKey(env.KET_ACCESS_SECRET);
    if (mediaPaths.has(url.pathname) && ['GET', 'HEAD'].includes(request.method)) {
      return await serveMedia(request, url, key, env);
    }
    const api = ['/v1/customer', '/v1/access', '/v1/reserve', '/v1/cancel', '/v1/media', '/v1/ad-start'];
    if (!api.includes(url.pathname)) return failed(404, 'not_found');
    const auth = request.headers.get('Authorization') ?? '';
    const credential = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!uuid.test(credential)) return failed(401, 'unauthorized');
    const appUserId = `ket_${await sign(key, `customer:${credential}`)}`;
    const lookup = async () => {
      const access = await verifiedAccess(appUserId, env.REVENUECAT_API_KEY, Date.now(), providerFetch, receiptMode(env.KET_RECEIPT_MODE));
      if (access.plan) {
        await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND ending = ?')
          .bind(appUserId, access.plan.kind).run();
      }
      return access;
    };
    if (request.method === 'GET') {
      if (url.pathname === '/v1/customer') return json({ appUserId });
      if (url.pathname === '/v1/access') return json(await lookup());
      return failed(405, 'method_not_allowed');
    }
    if (request.method !== 'POST' || !['/v1/reserve', '/v1/cancel', '/v1/media', '/v1/ad-start'].includes(url.pathname)) {
      return failed(405, 'method_not_allowed');
    }
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return failed(400, 'invalid_item');
    const ending = 'ending' in body && typeof body.ending === 'string' ? endingById.get(body.ending)?.item : undefined;
    const episode = 'episode' in body && typeof body.episode === 'string' ? episodeById.get(body.episode) : undefined;
    const plan = 'plan' in body && typeof body.plan === 'string' && isPlan(body.plan) ? body.plan : undefined;
    const checkout = plan ?? ending?.id;

    if (url.pathname === '/v1/cancel') {
      if (!checkout) return failed(404, 'not_found');
      if (!('reservation' in body) || typeof body.reservation !== 'string' || !uuid.test(body.reservation)) {
        return failed(400, 'invalid_reservation');
      }
      await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND ending = ? AND reservation = ?')
        .bind(appUserId, checkout, body.reservation).run();
      return json({ cancelled: true });
    }

    if (url.pathname === '/v1/ad-start') {
      if (!episode) return failed(404, 'not_found');
      const issuedAt = Date.now();
      return json({ ticket: `${issuedAt}.${await sign(key, adMessage(appUserId, episode.id, issuedAt))}` });
    }
    const access = await lookup();
    if (url.pathname === '/v1/media') {
      const item = episode ?? ending;
      if (!item) return failed(404, 'not_found');
      // Endings are only ever paid. Episodes 7 and up are free for a plan holder, after an ad, or once an ad was cleared.
      let cleared: string | undefined;
      if (episode && !hasPlan(access)) {
        const seen = 'cleared' in body && await clearedValid(key, appUserId, episode.id, body.cleared);
        const adDone = !seen && await adTicketValid(key, appUserId, episode.id, 'ad' in body ? body.ad : undefined, Date.now());
        if (!seen && !adDone) return failed(403, 'locked');
        cleared = await sign(key, clearedMessage(appUserId, episode.id));
      } else if (!(episode ? hasPlan(access) : ownsEnding(access, item.id))) return failed(403, 'locked');
      const expires = Date.now() + mediaLifetime;
      const media = new URL(item.mediaPath, url.origin);
      media.searchParams.set('expires', String(expires));
      media.searchParams.set('grant', await sign(key, `media:${media.pathname}:${expires}`));
      return json({ url: media.toString(), ...(cleared ? { cleared } : {}) });
    }

    if (!checkout) return failed(404, 'not_found');
    const eligible = (current: Access) => plan
      ? !hasPlan(current) && 'credit' in body && body.credit === (plan === 'monthly' && current.creditEligible)
      : canBuy(current, checkout);
    if (!eligible(access)) return failed(409, 'ineligible');
    const previous = await pending(env.PURCHASES, appUserId);
    if (previous && access.endings.includes(previous.ending)) {
      await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND reservation = ?')
        .bind(appUserId, previous.reservation).run();
    }
    const reservation = crypto.randomUUID();
    const inserted = await env.PURCHASES.prepare('INSERT OR IGNORE INTO pending_checkout (customer, ending, reservation) VALUES (?, ?, ?) RETURNING reservation')
      .bind(appUserId, checkout, reservation).first<{ reservation: string }>();
    const result = await pending(env.PURCHASES, appUserId);
    if (!result || result.ending !== checkout || (plan && result.reservation !== inserted?.reservation)) {
      return failed(409, 'pending_purchase');
    }
    // Recheck after claiming the row. A different checkout may have completed during the first lookup.
    let admitted = false;
    try {
      if (!eligible(await lookup())) return failed(409, 'ineligible');
      admitted = true;
      return json({ reservation: result.reservation });
    } finally {
      if (inserted && !admitted) {
        await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND reservation = ?')
          .bind(appUserId, inserted.reservation).run();
      }
    }
  } catch {
    return failed(503, 'unavailable');
  }
}

export default { fetch: (request: Request, env: Env) => handleRequest(request, env) };
