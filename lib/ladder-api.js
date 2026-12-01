/**
 * IPX bi-weekly peak-time Open Play ladder — shared API core
 * Used by Pages Function (/api/ladder) and sync-pinger Worker.
 *
 * Boards: 4.0+, 3.75, 3.5 (separate matches/standings KV keys).
 * Eligible sessions: CourtReserve titles containing "Open Play", excluding
 * lunch/afternoon/weekend-early/coached variants, starting at 5pm+ (NY local
 * wall time as stored on the schedule).
 */

export const SESSION_FILTER_LABEL = 'Peak Open Play';
/** @deprecated Prefer SESSION_FILTER_LABEL; kept for older clients. */
export const SESSION_TITLE_NEEDLE = SESSION_FILTER_LABEL;

/** @deprecated Legacy single-board keys — migrated into 4.0+ on first read. */
export const MATCHES_KV_KEY = 'ladder_matches_4_0';
/** @deprecated Legacy single-board keys — migrated into 4.0+ on first read. */
export const STANDINGS_KV_KEY = 'ladder_standings_4_0';

export const LADDER_BOARDS = [
  { id: '4.0+', label: '4.0+', slug: '4_0_plus' },
  { id: '3.75', label: '3.75', slug: '3_75' },
  { id: '3.5', label: '3.5', slug: '3_5' }
];

const BOARD_BY_ID = Object.fromEntries(LADDER_BOARDS.map((b) => [b.id, b]));
const BOARD_BY_SLUG = Object.fromEntries(LADDER_BOARDS.map((b) => [b.slug, b]));

const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/** Off-peak / coached Open Play titles — not ladder-eligible. */
const OFF_PEAK_OPEN_PLAY_RE = /\b(lunch\s*break|afternoon|weekend\s*early|coached)\b/i;
/** Peak Open Play starts at or after this local hour (schedule wall clock). */
const PEAK_START_HOUR = 17;

/**
 * Anchor Sunday (America/New_York calendar date) for bi-weekly periods.
 * Phase chosen so the Dec 2026 cycle ends / resets on Sunday Dec 13
 * (period Sun Nov 29 → Sat Dec 12, reset Sun Dec 13).
 */
const PERIOD_EPOCH_NY = '2025-01-12';

export function nyDateString(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return { y, m, d };
}

function ymdToUtcNoonMs({ y, m, d }) {
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

function addDaysYmd(ymd, days) {
  const ms = ymdToUtcNoonMs(parseYmd(ymd)) + days * 86400000;
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Bi-weekly period keyed by its starting Sunday (NY). Resets every other Sunday. */
export function getPeriodInfo(date = new Date()) {
  const todayNy = nyDateString(date);
  const epochMs = ymdToUtcNoonMs(parseYmd(PERIOD_EPOCH_NY));
  const todayMs = ymdToUtcNoonMs(parseYmd(todayNy));
  const daysSinceEpoch = Math.floor((todayMs - epochMs) / 86400000);
  const periodIndex = Math.floor(Math.max(0, daysSinceEpoch) / 14);
  const periodStart = addDaysYmd(PERIOD_EPOCH_NY, periodIndex * 14);
  const nextReset = addDaysYmd(periodStart, 14);
  // Inclusive through the reset Sunday (UI: "ending Dec 13").
  // Matches on that Sunday land in the *next* period via getPeriodInfo(createdAt).
  const periodEnd = nextReset;
  return {
    periodId: periodStart,
    periodStart,
    periodEnd,
    nextResetSunday: nextReset,
    periodIndex
  };
}

/**
 * Re-bucket matches by createdAt under the current epoch rules.
 * Needed when PERIOD_EPOCH_NY shifts so older periodIds do not orphan live matches.
 * @returns {{ store: object, changed: boolean }}
 */
export function rekeyMatchPeriods(store) {
  if (!store || !store.periods) return { store: store || { periods: {} }, changed: false };

  const nextPeriods = {};
  for (const bucket of Object.values(store.periods)) {
    for (const match of (bucket && bucket.matches) || []) {
      const when = match && match.createdAt ? new Date(match.createdAt) : new Date();
      const period = getPeriodInfo(Number.isNaN(when.getTime()) ? new Date() : when);
      if (!nextPeriods[period.periodId]) {
        nextPeriods[period.periodId] = {
          meta: {
            periodId: period.periodId,
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            nextResetSunday: period.nextResetSunday
          },
          matches: []
        };
      }
      nextPeriods[period.periodId].matches.push({ ...match, periodId: period.periodId });
    }
  }

  const fingerprint = (periods) =>
    Object.keys(periods)
      .sort()
      .map((id) => {
        const b = periods[id] || {};
        const meta = b.meta || {};
        const ids = (b.matches || []).map((m) => `${m && m.id}:${m && m.periodId}`).join(',');
        return `${id}|${meta.periodEnd || ''}|${meta.nextResetSunday || ''}|${ids}`;
      })
      .join(';');

  if (fingerprint(store.periods) === fingerprint(nextPeriods)) {
    return { store, changed: false };
  }

  return {
    store: {
      ...store,
      periods: nextPeriods
    },
    changed: true
  };
}

export function normalizePlayerId(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function displayName(name) {
  if (!name) return '';
  return String(name)
    .replace(/([^\W_]+[^\s-]*) */g, (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase())
    .trim();
}

/**
 * Parse board id from query/body. Accepts `4.0+`, `4.0%2B`, `4_0_plus`, `3.75`, `3.5`.
 * @returns {{ id: string, label: string, slug: string } | null}
 */
export function parseBoard(raw) {
  if (raw == null || raw === '') return null;
  let s = String(raw).trim();
  try {
    s = decodeURIComponent(s);
  } catch (_) {}
  s = s.trim();
  if (BOARD_BY_ID[s]) return BOARD_BY_ID[s];
  const slug = s.toLowerCase().replace(/\+/g, '_plus').replace(/\./g, '_').replace(/_+/g, '_');
  if (BOARD_BY_SLUG[slug]) return BOARD_BY_SLUG[slug];
  // Common aliases
  if (s === '4.0' || s === '4' || /^4\.0\s*\+$/i.test(s)) return BOARD_BY_ID['4.0+'];
  if (s === '3.75' || s === '375') return BOARD_BY_ID['3.75'];
  if (s === '3.5' || s === '35') return BOARD_BY_ID['3.5'];
  return null;
}

export function matchesKvKeyForBoard(board) {
  return `ladder_matches_${board.slug}`;
}

export function standingsKvKeyForBoard(board) {
  return `ladder_standings_${board.slug}`;
}

export function isLadderSessionTitle(title) {
  const t = String(title || '');
  if (!/open\s*play/i.test(t)) return false;
  if (OFF_PEAK_OPEN_PLAY_RE.test(t)) return false;
  return true;
}

/** Peak window: schedule start hour (local wall clock in ISO-like string) >= 17. */
export function isPeakOpenPlayStart(startTime) {
  const hour = Number(String(startTime || '').substring(11, 13));
  if (!Number.isFinite(hour)) return true; // title-only fallback when time missing
  return hour >= PEAK_START_HOUR;
}

export function isLadderSession(title, startTime) {
  return isLadderSessionTitle(title) && isPeakOpenPlayStart(startTime);
}

/** Validate one game: first to 11, win by 2. Returns winner side 'a'|'b' or null. */
export function validateGameScore(scoreA, scoreB) {
  const a = Number(scoreA);
  const b = Number(scoreB);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return null;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
  const max = Math.max(a, b);
  const min = Math.min(a, b);
  if (max < 11) return null;
  if (max - min < 2) return null;
  // Once someone reaches 11+, game ends at win-by-2 (no inflated scores beyond that rule)
  if (max > 11 && max - min !== 2) return null;
  return a > b ? 'a' : 'b';
}

/**
 * games: [{ a: number, b: number }, ...]
 * One game = one match. Accept a single score for new entries; still score
 * legacy 1–3 game payloads when recomputing older standings.
 */
export function scoreMatch(games) {
  if (!Array.isArray(games) || games.length < 1 || games.length > 3) {
    return { ok: false, error: 'Enter one game score (first to 11, win by 2).' };
  }
  let winsA = 0;
  let winsB = 0;
  const normalized = [];
  for (let i = 0; i < games.length; i++) {
    const g = games[i] || {};
    const winner = validateGameScore(g.a, g.b);
    if (!winner) {
      return {
        ok: false,
        error:
          games.length === 1
            ? 'Invalid score (first to 11, win by 2).'
            : `Game ${i + 1}: invalid score (first to 11, win by 2).`
      };
    }
    if (winner === 'a') winsA += 1;
    else winsB += 1;
    normalized.push({ a: Number(g.a), b: Number(g.b), winner });
  }
  if (winsA === winsB) {
    return { ok: false, error: 'Match must have a winner.' };
  }
  const matchWinner = winsA > winsB ? 'a' : 'b';
  return {
    ok: true,
    games: normalized,
    winsA,
    winsB,
    matchWinner
  };
}

export function emptyStanding(player) {
  return {
    playerId: player.playerId,
    name: player.name,
    points: 0,
    matchWins: 0,
    matchLosses: 0,
    gamesWon: 0,
    gamesLost: 0,
    matchesPlayed: 0,
    form: [] // recent W/L, newest last
  };
}

export function recomputeStandings(matches) {
  const byId = {};
  for (const m of matches || []) {
    const teamA = m.teamA || [];
    const teamB = m.teamB || [];
    const ensure = (p) => {
      const id = p.playerId || normalizePlayerId(p.name);
      if (!byId[id]) byId[id] = emptyStanding({ playerId: id, name: p.name || id });
      else if (p.name) byId[id].name = p.name;
      return byId[id];
    };
    teamA.forEach(ensure);
    teamB.forEach(ensure);

    const scored = scoreMatch(m.games || []);
    if (!scored.ok) continue;

    const winners = scored.matchWinner === 'a' ? teamA : teamB;
    const losers = scored.matchWinner === 'a' ? teamB : teamA;

    winners.forEach((p) => {
      const s = ensure(p);
      s.matchWins += 1;
      s.matchesPlayed += 1;
      s.points += 3; // match win
      s.form.push('W');
      if (s.form.length > 5) s.form.shift();
    });
    losers.forEach((p) => {
      const s = ensure(p);
      s.matchLosses += 1;
      s.matchesPlayed += 1;
      s.points += 1; // match loss
      s.form.push('L');
      if (s.form.length > 5) s.form.shift();
    });

    // Track games won/lost for display / tiebreak only — no points for games.
    scored.games.forEach((g) => {
      const gw = g.winner === 'a' ? teamA : teamB;
      const gl = g.winner === 'a' ? teamB : teamA;
      gw.forEach((p) => {
        ensure(p).gamesWon += 1;
      });
      gl.forEach((p) => {
        ensure(p).gamesLost += 1;
      });
    });
  }

  return Object.values(byId).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.matchWins !== a.matchWins) return b.matchWins - a.matchWins;
    if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
    return String(a.name).localeCompare(String(b.name));
  });
}

/** Canonical ladder scoring shown in API + UI copy. */
export const LADDER_SCORING = {
  matchWin: 3,
  matchLoss: 1,
  gameTo: 11,
  winBy: 2
};

export function extractLadderSessions(scheduleObj, { daysBack = 1, daysForward = 0 } = {}) {
  const events = Array.isArray(scheduleObj)
    ? scheduleObj
    : (scheduleObj && scheduleObj.events) || [];

  const todayNy = nyDateString();
  const allowedDates = new Set();
  for (let i = -daysBack; i <= daysForward; i++) {
    allowedDates.add(addDaysYmd(todayNy, i));
  }

  const map = {};
  events.forEach((e) => {
    const title = e.title || e.DivisionName || e.EventName || '';
    const startTime = e.startTime || e.StartTime || '';
    if (!startTime) return;
    if (!isLadderSession(title, startTime)) return;
    const datePart = startTime.substring(0, 10);
    if (!allowedDates.has(datePart)) return;

    const eventId = String(e.eventId || e.EventId || '').split('_')[0];
    const key = `${eventId}_${startTime}`;
    if (!map[key]) {
      map[key] = {
        sessionKey: key,
        eventId,
        title: String(title).trim(),
        startTime,
        endTime: e.endTime || e.EndTime || '',
        playerCount: 0,
        players: new Map()
      };
    }
    let pName = e.playerName;
    if (!pName) {
      const f = e.FirstName || e.MemberFirstName || '';
      const l = e.LastName || e.MemberLastName || '';
      if (f) pName = `${f} ${l ? String(l).charAt(0) : ''}`.trim();
      else if (e.MemberName) pName = e.MemberName;
    }
    if (pName) {
      const name = displayName(pName);
      const playerId = normalizePlayerId(name);
      if (playerId && !map[key].players.has(playerId)) {
        map[key].players.set(playerId, {
          playerId,
          name,
          checkedIn: e.checkedIn === true || e.IsCheckedIn === true
        });
      }
    }
  });

  return Object.values(map)
    .map((s) => {
      const players = Array.from(s.players.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      return {
        sessionKey: s.sessionKey,
        eventId: s.eventId,
        title: s.title,
        startTime: s.startTime,
        endTime: s.endTime,
        playerCount: players.length,
        players
      };
    })
    .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
}

export async function readJsonKv(env, key, fallback) {
  if (!env.IPX_DATA) return fallback;
  try {
    const raw = await env.IPX_DATA.get(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

export async function writeJsonKv(env, key, value) {
  const nowIso = new Date().toISOString();
  await env.IPX_DATA.put(key, JSON.stringify(value), {
    metadata: { lastUpdated: nowIso }
  });
  return nowIso;
}

export function stampBoardOnStore(store, boardId) {
  if (!store || !store.periods) return store;
  for (const periodId of Object.keys(store.periods)) {
    const bucket = store.periods[periodId];
    if (!bucket || !Array.isArray(bucket.matches)) continue;
    bucket.matches = bucket.matches.map((m) =>
      m && m.board ? m : { ...m, board: boardId }
    );
  }
  return store;
}

/**
 * Read matches for a board. Migrates legacy ladder_matches_4_0 → 4.0+ once.
 * Demo keys (ladder_matches_4_0_demo) are not used in production; no demo mode in this build.
 */
export async function readMatchesStore(env, board) {
  const key = matchesKvKeyForBoard(board);
  let store = await readJsonKv(env, key, null);
  if (!store && board.id === '4.0+') {
    const legacy = await readJsonKv(env, MATCHES_KV_KEY, null);
    if (legacy && legacy.periods) {
      store = stampBoardOnStore(legacy, board.id);
      store.lastUpdated = store.lastUpdated || new Date().toISOString();
      await writeJsonKv(env, key, store);
      const legacyStandings = await readJsonKv(env, STANDINGS_KV_KEY, null);
      if (legacyStandings) {
        await writeJsonKv(env, standingsKvKeyForBoard(board), {
          ...legacyStandings,
          board: board.id
        });
      }
    }
  }
  store = store || { periods: {}, lastUpdated: null, board: board.id };
  const rekeyed = rekeyMatchPeriods(store);
  if (rekeyed.changed && env.IPX_DATA) {
    store = rekeyed.store;
    store.lastUpdated = new Date().toISOString();
    await writeJsonKv(env, key, store);
    // Refresh current-period standings mirror after epoch remapping.
    const period = getPeriodInfo();
    const bucket = (store.periods && store.periods[period.periodId]) || { matches: [] };
    await writeJsonKv(env, standingsKvKeyForBoard(board), {
      board: board.id,
      periodId: period.periodId,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      nextResetSunday: period.nextResetSunday,
      standings: recomputeStandings(bucket.matches || []),
      matchCount: (bucket.matches || []).length,
      lastUpdated: store.lastUpdated
    });
  } else if (rekeyed.changed) {
    store = rekeyed.store;
  }
  return store;
}

/**
 * Append a match onto an in-memory store (duplicate check + prune + standings).
 * Used by the per-board Durable Object so concurrent submits serialize.
 *
 * @returns {{ ok: true, store: object, standingsPayload: object } | { ok: false, error: string, status?: number }}
 */
export function applyMatchAppend(store, board, match, period, nowMs = Date.now()) {
  if (!store.periods) store.periods = {};
  if (!store.periods[period.periodId]) {
    store.periods[period.periodId] = {
      meta: {
        periodId: period.periodId,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        nextResetSunday: period.nextResetSunday
      },
      matches: []
    };
  }

  const existing = store.periods[period.periodId].matches || [];
  if (isDuplicateMatch(existing, match, nowMs)) {
    return {
      ok: false,
      status: 409,
      error: 'Duplicate match: same session, players, and scores within the last 10 minutes.'
    };
  }

  store.periods[period.periodId].matches.push(match);
  store.lastUpdated = match.createdAt || new Date().toISOString();
  store.board = board.id;

  // Prune very old periods (keep last 6 = ~12 weeks)
  const periodIds = Object.keys(store.periods).sort();
  while (periodIds.length > 6) {
    const drop = periodIds.shift();
    delete store.periods[drop];
  }

  const standings = recomputeStandings(store.periods[period.periodId].matches);
  const standingsPayload = {
    board: board.id,
    periodId: period.periodId,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    nextResetSunday: period.nextResetSunday,
    standings,
    matchCount: store.periods[period.periodId].matches.length,
    lastUpdated: store.lastUpdated
  };

  return { ok: true, store, standingsPayload };
}

/**
 * Remove a match by id and recompute standings for the period.
 * @returns {{ ok: true, store, standingsPayload, removed } | { ok: false, error, status? }}
 */
export function applyMatchDelete(store, board, matchId, period) {
  if (!matchId) {
    return { ok: false, status: 400, error: 'matchId is required.' };
  }
  if (!store.periods) store.periods = {};
  const bucket = store.periods[period.periodId];
  if (!bucket || !Array.isArray(bucket.matches)) {
    return { ok: false, status: 404, error: 'No matches found for this period.' };
  }
  const idx = bucket.matches.findIndex((m) => m && m.id === matchId);
  if (idx < 0) {
    return { ok: false, status: 404, error: 'Match not found.' };
  }
  const removed = bucket.matches[idx];
  bucket.matches.splice(idx, 1);
  store.lastUpdated = new Date().toISOString();
  store.board = board.id;

  const standings = recomputeStandings(bucket.matches);
  const standingsPayload = {
    board: board.id,
    periodId: period.periodId,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    nextResetSunday: period.nextResetSunday,
    standings,
    matchCount: bucket.matches.length,
    lastUpdated: store.lastUpdated
  };
  return { ok: true, store, standingsPayload, removed };
}

export async function persistBoardState(env, board, store, standingsPayload) {
  await writeJsonKv(env, matchesKvKeyForBoard(board), store);
  await writeJsonKv(env, standingsKvKeyForBoard(board), standingsPayload);
}

async function callLadderBoardDo(env, path, body) {
  if (!env.LADDER_BOARD) {
    return {
      ok: false,
      status: 503,
      error:
        'LADDER_BOARD Durable Object binding is not configured. Set the binding on Pages and sync-pinger (see wrangler.toml).'
    };
  }
  const board = body.board;
  const id = env.LADDER_BOARD.idFromName(board.slug);
  const stub = env.LADDER_BOARD.get(id);
  const res = await stub.fetch(`https://ladder-board${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status || 500,
      error: (data && data.error) || `Ladder board write failed (${res.status})`
    };
  }
  return { ok: true, ...(data || {}) };
}

/**
 * Route a board write through the LadderBoard Durable Object (one instance per board).
 * Serializes append + duplicate check + standings recompute; DO mirrors state to KV.
 */
export async function appendMatchViaDurableObject(env, { board, match, period }) {
  return callLadderBoardDo(env, '/append', {
    board: { id: board.id, label: board.label, slug: board.slug },
    match,
    period
  });
}

/** Delete a match through the same per-board Durable Object. */
export async function deleteMatchViaDurableObject(env, { board, matchId, period }) {
  return callLadderBoardDo(env, '/delete', {
    board: { id: board.id, label: board.label, slug: board.slug },
    matchId,
    period
  });
}

async function readStandingsStore(env, board, period) {
  const key = standingsKvKeyForBoard(board);
  let store = await readJsonKv(env, key, null);
  if (!store && board.id === '4.0+') {
    store = await readJsonKv(env, STANDINGS_KV_KEY, null);
  }
  if (!store) {
    return { periodId: null, standings: [], lastUpdated: null, board: board.id };
  }
  return { ...store, board: board.id };
}

function playerIdSet(teamA, teamB) {
  return [...(teamA || []), ...(teamB || [])]
    .map((p) => p.playerId || normalizePlayerId(p.name))
    .filter(Boolean)
    .sort()
    .join('|');
}

function scoresFingerprint(games) {
  return (games || [])
    .map((g) => `${Number(g.a)}-${Number(g.b)}`)
    .join(';');
}

export function isDuplicateMatch(existingMatches, candidate, nowMs = Date.now()) {
  const candPlayers = playerIdSet(candidate.teamA, candidate.teamB);
  const candScores = scoresFingerprint(candidate.games);
  const candSession = candidate.sessionKey || '';
  for (const m of existingMatches || []) {
    if ((m.sessionKey || '') !== candSession) continue;
    const created = Date.parse(m.createdAt || '');
    if (!Number.isFinite(created)) continue;
    if (Math.abs(nowMs - created) > DUPLICATE_WINDOW_MS) continue;
    if (playerIdSet(m.teamA, m.teamB) !== candPlayers) continue;
    if (scoresFingerprint(m.games) !== candScores) continue;
    return true;
  }
  return false;
}

function extractProvidedPin(request, payload) {
  const headerPin = request.headers.get('X-Ladder-Pin') || '';
  const bodyPin = payload && payload.pin != null ? String(payload.pin) : '';
  const auth = request.headers.get('Authorization') || '';
  const bearer = /^Bearer\s+(.+)$/i.exec(auth);
  return String(headerPin || bodyPin || (bearer ? bearer[1] : '') || '').trim();
}

function verifyTabletPin(request, env, payload) {
  const expected = env.LADDER_TABLET_PIN != null ? String(env.LADDER_TABLET_PIN) : '';
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: 'Ladder tablet PIN not configured. Set Worker/Pages secret LADDER_TABLET_PIN.'
    };
  }
  const provided = extractProvidedPin(request, payload);
  if (!provided || provided !== expected) {
    return { ok: false, status: 401, error: 'Invalid or missing tablet PIN.' };
  }
  return { ok: true };
}

async function loadSessionRoster(env, { sessionKey, eventId, startTime, daysBack = 7 }) {
  let scheduleObj = null;
  if (env.IPX_DATA) {
    try {
      const raw = await env.IPX_DATA.get('schedule_latest');
      if (raw) scheduleObj = JSON.parse(raw);
    } catch (_) {}
  }
  if (!scheduleObj) {
    return { ok: false, error: 'Schedule not available; cannot verify roster.', status: 503 };
  }
  const sessions = extractLadderSessions(scheduleObj, { daysBack, daysForward: 0 });
  const session =
    sessions.find((s) => s.sessionKey === sessionKey) ||
    sessions.find(
      (s) =>
        (!eventId || s.eventId === eventId) && (!startTime || s.startTime === startTime)
    );
  if (!session) {
    return { ok: false, error: 'Session not found on schedule roster.', status: 400 };
  }
  return { ok: true, session };
}

function playersOnRoster(session, players) {
  const rosterIds = new Set((session.players || []).map((p) => p.playerId));
  const missing = [];
  for (const p of players) {
    if (!rosterIds.has(p.playerId)) missing.push(p.name || p.playerId);
  }
  return missing;
}

async function buildBoardStandingsPayload(env, board, period) {
  const matchesStore = await readMatchesStore(env, board);
  const standingsStore = await readStandingsStore(env, board, period);
  const bucket = (matchesStore.periods && matchesStore.periods[period.periodId]) || {
    matches: []
  };
  // Always recompute from matches so scoring-formula changes apply immediately.
  const standings = recomputeStandings(bucket.matches || []);
  return {
    board: board.id,
    boardLabel: board.label,
    period,
    scoring: { ...LADDER_SCORING },
    standings,
    matchCount: (bucket.matches || []).length,
    lastUpdated: standingsStore.lastUpdated || matchesStore.lastUpdated
  };
}

export async function handleLadderRequest(request, env, corsHeaders = {}) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    ...corsHeaders
  };

  if (method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (body, status = 200, extra = {}) =>
    new Response(JSON.stringify(body, null, 2), {
      status,
      headers: { ...headers, ...extra }
    });

  const period = getPeriodInfo();
  const action = (url.searchParams.get('action') || '').toLowerCase();
  const boardParam = url.searchParams.get('board');

  // --- GET ---
  if (method === 'GET') {
    if (action === 'boards') {
      return json({
        boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label })),
        period,
        scoring: { ...LADDER_SCORING }
      });
    }

    if (action === 'sessions' || action === 'roster') {
      let scheduleObj = null;
      if (env.IPX_DATA) {
        try {
          const raw = await env.IPX_DATA.get('schedule_latest');
          if (raw) scheduleObj = JSON.parse(raw);
        } catch (_) {}
      }
      if (!scheduleObj) {
        return json({
          period,
          boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label })),
          sessions: [],
          message: 'Schedule not available in KV yet.'
        });
      }

      const daysBack = Math.min(7, Math.max(0, parseInt(url.searchParams.get('daysBack') || '1', 10) || 1));
      const sessions = extractLadderSessions(scheduleObj, { daysBack, daysForward: 0 });

      if (action === 'roster') {
        const sessionKey = url.searchParams.get('sessionKey') || '';
        const eventId = url.searchParams.get('eventId') || '';
        const startTime = url.searchParams.get('startTime') || '';
        let session =
          sessions.find((s) => s.sessionKey === sessionKey) ||
          sessions.find(
            (s) =>
              (!eventId || s.eventId === eventId) &&
              (!startTime || s.startTime === startTime)
          );
        if (!session) {
          return json({ error: 'Session not found for ladder filter.', period, sessions }, 404);
        }
        return json({
          period,
          session: {
            sessionKey: session.sessionKey,
            eventId: session.eventId,
            title: session.title,
            startTime: session.startTime,
            endTime: session.endTime,
            playerCount: session.playerCount
          },
          players: session.players,
          source: 'schedule_latest'
        });
      }

      return json({
        period,
        filter: SESSION_FILTER_LABEL,
        boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label })),
        sessions,
        scheduleDate: scheduleObj.date || null,
        lastUpdated: scheduleObj.lastUpdated || null
      });
    }

    if (action === 'matches') {
      const board = parseBoard(boardParam);
      if (!board) {
        return json(
          {
            error: 'Query param board is required (4.0+, 3.75, or 3.5).',
            boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label }))
          },
          400
        );
      }
      const store = await readMatchesStore(env, board);
      const periodId = url.searchParams.get('periodId') || period.periodId;
      const bucket = (store.periods && store.periods[periodId]) || { matches: [] };
      return json({
        board: board.id,
        period: periodId === period.periodId ? period : { periodId, ...bucket.meta },
        matches: bucket.matches || [],
        lastUpdated: store.lastUpdated
      });
    }

    if (action === 'period') {
      return json({
        period,
        boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label })),
        scoring: { ...LADDER_SCORING }
      });
    }

    // standings (default) — ?board= for one board; omit board for all three (TV)
    if (boardParam) {
      const board = parseBoard(boardParam);
      if (!board) {
        return json(
          {
            error: 'Invalid board. Use 4.0+, 3.75, or 3.5.',
            boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label }))
          },
          400
        );
      }
      const payload = await buildBoardStandingsPayload(env, board, period);
      return json(payload);
    }

    const boardsPayload = [];
    for (const board of LADDER_BOARDS) {
      boardsPayload.push(await buildBoardStandingsPayload(env, board, period));
    }
    return json({
      period,
      scoring: { ...LADDER_SCORING },
      boards: boardsPayload,
      lastUpdated: boardsPayload
        .map((b) => b.lastUpdated)
        .filter(Boolean)
        .sort()
        .pop() || null
    });
  }

  // --- POST: submit match ---
  if (method === 'POST') {
    if (!env.IPX_DATA) {
      return json({ success: false, error: 'Cloudflare KV IPX_DATA binding not found.' }, 500);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (_) {
      return json({ success: false, error: 'Invalid JSON body.' }, 400);
    }

    const pinCheck = verifyTabletPin(request, env, payload);
    if (!pinCheck.ok) {
      return json({ success: false, error: pinCheck.error }, pinCheck.status);
    }

    const board = parseBoard(payload.board || boardParam);
    if (!board) {
      return json(
        {
          success: false,
          error: 'board is required (4.0+, 3.75, or 3.5).',
          boards: LADDER_BOARDS.map((b) => ({ id: b.id, label: b.label }))
        },
        400
      );
    }

    // Delete a mistaken / test match (PIN required).
    if (payload.action === 'deleteMatch') {
      const matchId = String(payload.matchId || '').trim();
      if (!matchId) {
        return json({ success: false, error: 'matchId is required.' }, 400);
      }
      const deleted = await deleteMatchViaDurableObject(env, { board, matchId, period });
      if (!deleted.ok) {
        return json({ success: false, error: deleted.error }, deleted.status || 500);
      }
      return json({
        success: true,
        deleted: true,
        removed: deleted.removed || null,
        board: board.id,
        period,
        standings: deleted.standings || (deleted.standingsPayload && deleted.standingsPayload.standings) || [],
        matchCount:
          deleted.matchCount != null
            ? deleted.matchCount
            : (deleted.standingsPayload && deleted.standingsPayload.matchCount) || 0
      });
    }

    const teamA = Array.isArray(payload.teamA) ? payload.teamA : [];
    const teamB = Array.isArray(payload.teamB) ? payload.teamB : [];
    if (teamA.length !== 2 || teamB.length !== 2) {
      return json({ success: false, error: 'Need exactly 2 players per team (4 total).' }, 400);
    }

    const normalizeTeam = (team) =>
      team.map((p) => {
        const name = displayName(p.name || p);
        const playerId = p.playerId || normalizePlayerId(name);
        return { playerId, name };
      });

    const normA = normalizeTeam(teamA);
    const normB = normalizeTeam(teamB);
    const ids = [...normA, ...normB].map((p) => p.playerId);
    if (ids.some((id) => !id) || new Set(ids).size !== 4) {
      return json({ success: false, error: 'Four distinct players required.' }, 400);
    }

    const scored = scoreMatch(payload.games || []);
    if (!scored.ok) {
      return json({ success: false, error: scored.error }, 400);
    }

    const sessionKey = payload.sessionKey || '';
    const eventId = payload.eventId || '';
    const startTime = payload.startTime || '';
    if (!sessionKey && !eventId) {
      return json({ success: false, error: 'sessionKey (or eventId + startTime) is required.' }, 400);
    }

    const rosterCheck = await loadSessionRoster(env, {
      sessionKey,
      eventId,
      startTime,
      daysBack: 7
    });
    if (!rosterCheck.ok) {
      return json({ success: false, error: rosterCheck.error }, rosterCheck.status || 400);
    }
    const missing = playersOnRoster(rosterCheck.session, [...normA, ...normB]);
    if (missing.length) {
      return json(
        {
          success: false,
          error: `Player(s) not on session roster: ${missing.join(', ')}`
        },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const match = {
      id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      board: board.id,
      periodId: period.periodId,
      createdAt: nowIso,
      sessionKey: sessionKey || rosterCheck.session.sessionKey,
      eventId: eventId || rosterCheck.session.eventId,
      sessionTitle: payload.sessionTitle || rosterCheck.session.title || SESSION_FILTER_LABEL,
      startTime: startTime || rosterCheck.session.startTime || '',
      teamA: normA,
      teamB: normB,
      games: scored.games.map(({ a, b, winner }) => ({ a, b, winner })),
      winsA: scored.winsA,
      winsB: scored.winsB,
      matchWinner: scored.matchWinner,
      author: payload.author || 'Court Tablet'
    };

    // Serialize per-board writes through a Durable Object so concurrent submits
    // cannot drop a match or both pass the duplicate guard.
    const appended = await appendMatchViaDurableObject(env, { board, match, period });
    if (!appended.ok) {
      return json({ success: false, error: appended.error }, appended.status || 500);
    }

    return json({
      success: true,
      match: appended.match || match,
      board: board.id,
      period,
      standings: appended.standings || (appended.standingsPayload && appended.standingsPayload.standings) || [],
      matchCount:
        appended.matchCount != null
          ? appended.matchCount
          : (appended.standingsPayload && appended.standingsPayload.matchCount) || 0
    });
  }

  return new Response('Method Not Allowed', { status: 405, headers });
}
