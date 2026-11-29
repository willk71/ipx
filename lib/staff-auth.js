/**
 * Shared staff auth for guest/waiver APIs (Pages Functions + sync-pinger Worker).
 *
 * Secrets (Cloudflare Worker/Pages):
 *   IPX_STAFF_TOKEN — expected staff session token (cookie / Bearer). Same value
 *                     previously hardcoded as the SHA-256 of the staff password.
 *
 * Cloudflare Access: trust Cf-Access-Authenticated-User-Email only when the
 * request also carries Cf-Access-Jwt-Assertion (Access actually enforced).
 *
 * The ?auth= query param is no longer accepted.
 */

export const AUTH_COOKIE = 'ipx_staff_token';

/** True when this request passed through an enforced Cloudflare Access policy. */
export function isCloudflareAccessEnforced(request) {
  return Boolean(request.headers.get('Cf-Access-Jwt-Assertion'));
}

/**
 * @returns {{ ok: true, via: string } | { ok: false, error: string }}
 */
export function verifyStaffAuth(request, env) {
  if (isCloudflareAccessEnforced(request)) {
    const cfAccessEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase();
    if (cfAccessEmail.endsWith('@indoorpickleballx.com')) {
      return { ok: true, via: 'cf-access' };
    }
  }

  const expected = env && env.IPX_STAFF_TOKEN != null ? String(env.IPX_STAFF_TOKEN) : '';
  if (!expected) {
    return {
      ok: false,
      error:
        'Unauthorized: Staff authentication required. Set IPX_STAFF_TOKEN secret, or enforce Cloudflare Access on this route.'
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
    error: 'Unauthorized: Staff authentication required via @indoorpickleballx.com or staff session.'
  };
}
