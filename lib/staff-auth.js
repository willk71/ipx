/**
 * Shared staff auth for guest/waiver APIs (Pages Functions + sync-pinger Worker).
 *
 * Secrets / vars (Cloudflare Worker/Pages):
 *   IPX_STAFF_TOKEN       — expected staff session token (cookie / Bearer)
 *   CF_ACCESS_TEAM_DOMAIN — Cloudflare Zero Trust team name or full
 *                           host (e.g. myteam or myteam.cloudflareaccess.com).
 *                           Required together with CF_ACCESS_AUD to accept Access.
 *   CF_ACCESS_AUD         — Access application AUD tag. Required with team domain.
 *
 * Cloudflare Access is accepted only when Cf-Access-Jwt-Assertion is
 * cryptographically verified (RS256 against team certs, aud + exp checked).
 * The Cf-Access-Authenticated-User-Email header alone is never trusted.
 * If CF_ACCESS_TEAM_DOMAIN or CF_ACCESS_AUD is missing, the Access path is
 * skipped entirely and only IPX_STAFF_TOKEN is used.
 *
 * The ?auth= query param is not accepted.
 */

export const AUTH_COOKIE = 'ipx_staff_token';
export const STAFF_EMAIL_SUFFIX = '@indoorpickleballx.com';

/** In-memory cert cache (isolate-local). Refreshed periodically. */
let certCache = { host: null, fetchedAt: 0, keys: null };
const CERT_TTL_MS = 60 * 60 * 1000;

function normalizeTeamHost(teamDomain) {
  let t = String(teamDomain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '');
  if (!t) return '';
  if (!t.includes('.')) t = `${t}.cloudflareaccess.com`;
  return t.toLowerCase();
}

function b64urlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJwtJson(part) {
  const bytes = b64urlToBytes(part);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

async function fetchAccessJwks(teamHost) {
  const now = Date.now();
  if (certCache.host === teamHost && certCache.keys && now - certCache.fetchedAt < CERT_TTL_MS) {
    return certCache.keys;
  }
  const url = `https://${teamHost}/cdn-cgi/access/certs`;
  const res = await fetch(url, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!res.ok) {
    throw new Error(`Access certs fetch failed (${res.status})`);
  }
  const body = await res.json();
  const keys = Array.isArray(body.keys) ? body.keys : [];
  certCache = { host: teamHost, fetchedAt: now, keys };
  return keys;
}

async function importRsaJwk(jwk) {
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

/**
 * Verify Cf-Access-Jwt-Assertion (RS256).
 * @returns {{ ok: true, email: string, payload: object } | { ok: false, error: string }}
 */
export async function verifyAccessJwt(token, { teamDomain, aud }) {
  const teamHost = normalizeTeamHost(teamDomain);
  const expectedAud = String(aud || '').trim();
  if (!token || !teamHost || !expectedAud) {
    return { ok: false, error: 'Access JWT verification not configured.' };
  }

  const parts = String(token).split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed Access JWT.' };
  }

  let header;
  let payload;
  try {
    header = decodeJwtJson(parts[0]);
    payload = decodeJwtJson(parts[1]);
  } catch (_) {
    return { ok: false, error: 'Malformed Access JWT claims.' };
  }

  if (header.alg !== 'RS256') {
    return { ok: false, error: 'Unsupported Access JWT algorithm.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { ok: false, error: 'Access JWT expired.' };
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 5) {
    return { ok: false, error: 'Access JWT not yet valid.' };
  }

  const expectedIss = `https://${teamHost}`;
  if (String(payload.iss || '').replace(/\/$/, '') !== expectedIss) {
    return { ok: false, error: 'Access JWT issuer mismatch.' };
  }

  const audClaim = payload.aud;
  const audList = Array.isArray(audClaim) ? audClaim : [audClaim];
  if (!audList.map(String).includes(expectedAud)) {
    return { ok: false, error: 'Access JWT audience mismatch.' };
  }

  let jwks;
  try {
    jwks = await fetchAccessJwks(teamHost);
  } catch (err) {
    return { ok: false, error: err.message || 'Failed to load Access signing keys.' };
  }

  const jwk = jwks.find((k) => k && k.kid === header.kid) || null;
  if (!jwk) {
    // Key rotation race: force refresh once
    certCache.fetchedAt = 0;
    try {
      jwks = await fetchAccessJwks(teamHost);
    } catch (err) {
      return { ok: false, error: err.message || 'Failed to refresh Access signing keys.' };
    }
  }
  const keyJwk = (jwks.find((k) => k && k.kid === header.kid) || null);
  if (!keyJwk) {
    return { ok: false, error: 'Access JWT signing key not found.' };
  }

  let cryptoKey;
  try {
    cryptoKey = await importRsaJwk(keyJwk);
  } catch (_) {
    return { ok: false, error: 'Access JWT key import failed.' };
  }

  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const sig = b64urlToBytes(parts[2]);
  let valid = false;
  try {
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sig, data);
  } catch (_) {
    return { ok: false, error: 'Access JWT signature verification failed.' };
  }
  if (!valid) {
    return { ok: false, error: 'Access JWT signature invalid.' };
  }

  const email = String(payload.email || '').trim().toLowerCase();
  return { ok: true, email, payload };
}

/**
 * @returns {Promise<{ ok: true, via: string, email?: string } | { ok: false, error: string }>}
 */
export async function verifyStaffAuth(request, env) {
  const teamDomain = env && env.CF_ACCESS_TEAM_DOMAIN != null ? String(env.CF_ACCESS_TEAM_DOMAIN) : '';
  const aud = env && env.CF_ACCESS_AUD != null ? String(env.CF_ACCESS_AUD) : '';
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion') || '';

  // Access path only when both env vars are set; never trust email header alone.
  if (jwt && teamDomain && aud) {
    const verified = await verifyAccessJwt(jwt, { teamDomain, aud });
    if (verified.ok) {
      const email = (verified.email || '').toLowerCase();
      if (email.endsWith(STAFF_EMAIL_SUFFIX)) {
        return { ok: true, via: 'cf-access', email };
      }
      return {
        ok: false,
        error: `Unauthorized: Access identity must be ${STAFF_EMAIL_SUFFIX}.`
      };
    }
    // Verified-failed JWT: do not fall through to trusting any Access email header.
    // Still allow IPX_STAFF_TOKEN as an alternate staff session.
  }

  const expected = env && env.IPX_STAFF_TOKEN != null ? String(env.IPX_STAFF_TOKEN) : '';
  if (!expected) {
    return {
      ok: false,
      error:
        'Unauthorized: Staff authentication required. Set IPX_STAFF_TOKEN secret, or configure CF_ACCESS_TEAM_DOMAIN + CF_ACCESS_AUD for verified Access.'
    };
  }

  const cookieHeader = request.headers.get('Cookie') || '';
  const authHeader = request.headers.get('Authorization') || '';
  const hasCookie = cookieHeader.includes(`${AUTH_COOKIE}=${expected}`);
  const hasBearer = authHeader === `Bearer ${expected}`;

  if (hasCookie || hasBearer) {
    return { ok: true, via: hasBearer ? 'bearer' : 'cookie' };
  }

  return {
    ok: false,
    error: 'Unauthorized: Staff authentication required via verified Access or staff session.'
  };
}
