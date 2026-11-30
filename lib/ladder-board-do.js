/**
 * Per-board Durable Object for ladder match writes.
 *
 * One instance per board slug (4_0_plus / 3_75 / 3_5). Serializes appends,
 * duplicate checks, and standings recomputes, then mirrors state to KV so
 * TV standings / GET handlers keep reading ladder_standings_* unchanged.
 */

import {
  applyMatchAppend,
  persistBoardState,
  readMatchesStore
} from './ladder-api.js';

export class LadderBoard {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'POST' && (url.pathname === '/append' || url.pathname.endsWith('/append'))) {
      let body;
      try {
        body = await request.json();
      } catch (_) {
        return Response.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
      }
      return this.handleAppend(body);
    }
    return new Response('Not found', { status: 404 });
  }

  async ensureStore(board) {
    let store = await this.state.storage.get('matchesStore');
    if (store && store.periods) return store;
    store = await readMatchesStore(this.env, board);
    await this.state.storage.put('matchesStore', store);
    return store;
  }

  async handleAppend({ board, match, period }) {
    if (!board || !board.id || !board.slug || !match || !period || !period.periodId) {
      return Response.json(
        { ok: false, error: 'board, match, and period are required.' },
        { status: 400 }
      );
    }

    // blockConcurrencyWhile ensures hydrate + append + persist are atomic
    // even across storage I/O within this DO instance.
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
}
