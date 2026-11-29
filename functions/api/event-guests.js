// Cloudflare Pages Function: /api/event-guests
// Serves extracted event & reservation guests from Cloudflare KV (Protected with Staff Auth).

import { verifyStaffAuth } from '../../lib/staff-auth.js';

export async function onRequest(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const staffAuth = verifyStaffAuth(request, env);
  if (!staffAuth.ok) {
    return new Response(JSON.stringify({ error: staffAuth.error }), {
      status: 401,
      headers: corsHeaders
    });
  }

  try {
    if (env.IPX_DATA) {
      const kvData = await env.IPX_DATA.get('event_guests_latest');
      if (kvData) {
        let parsed = null;
        try {
          parsed = JSON.parse(kvData);
          // Defense-in-depth: Ensure NO email or phone is ever returned even if present in legacy KV
          if (parsed && Array.isArray(parsed.guests)) {
            parsed.guests = parsed.guests.map(g => ({
              name: g.name || '',
              eventId: g.eventId || '',
              eventTitle: g.eventTitle || '',
              startTime: g.startTime || '',
              endTime: g.endTime || '',
              hostName: g.hostName || '',
              checkedIn: Boolean(g.checkedIn),
              source: g.source || 'Event Registration'
            }));
          }
        } catch (_) {}

        const outBody = parsed ? JSON.stringify(parsed, null, 2) : kvData;
        return new Response(outBody, {
          headers: {
            ...corsHeaders,
            'X-Data-Source': 'cloudflare-kv'
          }
        });
      }
    }
  } catch (err) {
    console.error('KV read error for event_guests_latest:', err);
  }

  // Fallback if KV not yet populated
  return new Response(
    JSON.stringify({
      lastUpdated: new Date().toISOString(),
      totalGuests: 0,
      sessions: [],
      guests: [],
      message: 'No guests currently registered or awaiting sync.'
    }, null, 2),
    { headers: corsHeaders }
  );
}
