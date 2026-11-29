import { verifyStaffAuth } from '../lib/staff-auth.js';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname.toLowerCase();
  const host = url.hostname.toLowerCase();
  const isStaffHost = host.startsWith('staff.');

  const staffAuth = verifyStaffAuth(context.request, context.env);
  const isAuthed = staffAuth.ok;

  // Protect sensitive staff data & guest rosters: require authentication
  if (
    path.startsWith('/data/staff_') ||
    path.startsWith('/data/raw_') ||
    path.startsWith('/schedules/') ||
    path === '/api/event-guests' ||
    path === '/api/cr-guest-registrations' ||
    path === '/api/cr-waivers'
  ) {
    if (!isAuthed) {
      if (path.startsWith('/api/')) {
        return new Response(JSON.stringify({ error: staffAuth.error || 'Unauthorized: Staff authentication required.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
        });
      }
      if (isStaffHost) {
        return new Response('Access Denied: Please unlock the schedule at https://staff.ipxbk.com first.', {
          status: 401,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      } else {
        return new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    }
  }

  return context.next();
}
