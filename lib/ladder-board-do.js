/**
 * Per-board Durable Object for ladder match writes.
 *
 * One instance per board slug (4_0_plus / 3_75 / 3_5). Serializes appends,
 * deletes, duplicate checks, and standings recomputes, then mirrors state to
 * KV so TV standings / GET handlers keep reading ladder_standings_* unchanged.
 */

import {
  applyMatchAppend,
  applyMatchDelete,
  getPeriodInfo,
  persistBoardState,
  readMatchesStore,
  recomputeStandings,
  rekeyMatchPeriods
} from './ladder-api.js';

export class LadderBoard {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
    }

    if (path === '/append' || path.endsWith('/append')) {
      return this.handleAppend(body);
    }
    if (path === '/delete' || path.endsWith('/delete')) {
      return this.handleDelete(body);
    }
    return new Response('Not found', { status: 404 });
  }

  async ensureStore(board) {
    let stored = await this.state.storage.get('matchesStore');
    let store = stored && stored.periods ? stored : await readMatchesStore(this.env, board);
    const rekeyed = rekeyMatchPeriods(store);
    store = rekeyed.store;
    if (rekeyed.changed || !stored) {
      await this.state.storage.put('matchesStore', store);
      if (rekeyed.changed && this.env.IPX_DATA) {
        const period = getPeriodInfo();
        const bucket = (store.periods && store.periods[period.periodId]) || { matches: [] };
        await persistBoardState(this.env, board, store, {
          board: board.id,
          periodId: period.periodId,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          nextResetSunday: period.nextResetSunday,
          openEnded: period.openEnded === true,
          standings: recomputeStandings(bucket.matches || []),
          matchCount: (bucket.matches || []).length,
          lastUpdated: store.lastUpdated || new Date().toISOString()
        });
      }
    }
    return store;
  }

  async handleAppend({ board, match, period }) {
    if (!board || !board.id || !board.slug || !match || !period || !period.periodId) {
      return Response.json(
        { ok: false, error: 'board, match, and period are required.' },
        { status: 400 }
      );
    }

    return this.state.blockConcurrencyWhile(async () => {
      const store = await this.ensureStore(board);
      const nowMs = Date.parse(match.createdAt || '') || Date.now();
      const result = applyMatchAppend(store, board, match, period, nowMs);
      if (!result.ok) {
        return Response.json(
          { ok: false, error: result.error },
          { status: result.status || 409 }
        );
      }

      await this.state.storage.put('matchesStore', result.store);
      if (this.env.IPX_DATA) {
        await persistBoardState(this.env, board, result.store, result.standingsPayload);
      }

      return Response.json({
        ok: true,
        match,
        standings: result.standingsPayload.standings,
        standingsPayload: result.standingsPayload,
        matchCount: result.standingsPayload.matchCount
      });
    });
  }

  async handleDelete({ board, matchId, period }) {
    if (!board || !board.id || !board.slug || !matchId || !period || !period.periodId) {
      return Response.json(
        { ok: false, error: 'board, matchId, and period are required.' },
        { status: 400 }
      );
    }

    return this.state.blockConcurrencyWhile(async () => {
      const store = await this.ensureStore(board);
      const result = applyMatchDelete(store, board, matchId, period);
      if (!result.ok) {
        return Response.json(
          { ok: false, error: result.error },
          { status: result.status || 404 }
        );
      }

      await this.state.storage.put('matchesStore', result.store);
      if (this.env.IPX_DATA) {
        await persistBoardState(this.env, board, result.store, result.standingsPayload);
      }

      return Response.json({
        ok: true,
        removed: result.removed,
        standings: result.standingsPayload.standings,
        standingsPayload: result.standingsPayload,
        matchCount: result.standingsPayload.matchCount
      });
    });
  }
}
