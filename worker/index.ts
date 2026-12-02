import { ENDING_PRODUCTS, ENDING_PURCHASE_LIMIT, ownsEnding, type Access } from '../src/billing/products';
import { verifiedAccess } from './entitlements';

type Env = Cloudflare.Env;
const endingById = new Map(ENDING_PRODUCTS.map((product) => [product.item.id, product]));
const endingByPath = new Map(ENDING_PRODUCTS.map((product) => [product.item.mediaPath, product.item.id]));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validSignature = /^[a-f0-9]{64}$/;
const mediaLifetime = 120_000;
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

async function pending(database: D1Database, customer: string) {
  return database.prepare('SELECT ending, reservation FROM pending_checkout WHERE customer = ?').bind(customer)
    .first<{ ending: string; reservation: string }>();
}

function canBuy(access: Access, ending: string) {
  return !ownsEnding(access, ending) && access.endings.length < ENDING_PURCHASE_LIMIT;
}

export async function handleRequest(request: Request, env: Env, providerFetch = fetch) {
  try {
    if (!env.KET_ACCESS_SECRET || env.KET_ACCESS_SECRET.length < 32 || !env.REVENUECAT_API_KEY) return failed(503, 'unavailable');
    const url = new URL(request.url);
    const key = await signingKey(env.KET_ACCESS_SECRET);
    if (endingByPath.has(url.pathname) && ['GET', 'HEAD'].includes(request.method)) {
      return await serveMedia(request, url, key, env);
    }
    const api = ['/v1/customer', '/v1/access', '/v1/reserve', '/v1/cancel', '/v1/media'];
    if (!api.includes(url.pathname)) return failed(404, 'not_found');
    const auth = request.headers.get('Authorization') ?? '';
    const credential = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!uuid.test(credential)) return failed(401, 'unauthorized');
    const appUserId = `ket_${await sign(key, `customer:${credential}`)}`;
    const lookup = () => verifiedAccess(appUserId, env.REVENUECAT_API_KEY, Date.now(), providerFetch);
    if (request.method === 'GET') {
      if (url.pathname === '/v1/customer') return json({ appUserId });
      if (url.pathname === '/v1/access') return json(await lookup());
      return failed(405, 'method_not_allowed');
    }
    if (request.method !== 'POST' || !['/v1/reserve', '/v1/cancel', '/v1/media'].includes(url.pathname)) {
      return failed(405, 'method_not_allowed');
    }
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || !('ending' in body) || typeof body.ending !== 'string') {
      return failed(400, 'invalid_ending');
    }
    const entry = endingById.get(body.ending);
    if (!entry) return failed(404, 'not_found');
    const ending = entry.item.id;

    if (url.pathname === '/v1/cancel') {
      if (!('reservation' in body) || typeof body.reservation !== 'string' || !uuid.test(body.reservation)) {
        return failed(400, 'invalid_reservation');
      }
      await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND ending = ? AND reservation = ?')
        .bind(appUserId, ending, body.reservation).run();
      return json({ cancelled: true });
    }

    const access = await lookup();
    if (url.pathname === '/v1/media') {
      if (!ownsEnding(access, ending)) return failed(403, 'locked');
      const expires = Date.now() + mediaLifetime;
      const media = new URL(entry.item.mediaPath, url.origin);
      media.searchParams.set('expires', String(expires));
      media.searchParams.set('grant', await sign(key, `media:${media.pathname}:${expires}`));
      return json({ url: media.toString() });
    }

    if (!canBuy(access, ending)) return failed(409, 'ineligible');
    const previous = await pending(env.PURCHASES, appUserId);
    if (previous && access.endings.includes(previous.ending)) {
      await env.PURCHASES.prepare('DELETE FROM pending_checkout WHERE customer = ? AND reservation = ?')
        .bind(appUserId, previous.reservation).run();
    }
    await env.PURCHASES.prepare('INSERT OR IGNORE INTO pending_checkout (customer, ending, reservation) VALUES (?, ?, ?)')
      .bind(appUserId, ending, crypto.randomUUID()).run();
    const result = await pending(env.PURCHASES, appUserId);
    if (!result || result.ending !== ending) return failed(409, 'pending_purchase');
    // Recheck after claiming the row. A different checkout may have completed since the first lookup.
    const latest = await lookup();
    if (!canBuy(latest, ending)) return failed(409, 'ineligible');
    return json({ reservation: result.reservation });
  } catch {
    return failed(503, 'unavailable');
  }
}

export default { fetch: (request: Request, env: Env) => handleRequest(request, env) };
