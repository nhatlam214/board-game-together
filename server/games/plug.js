// Adapter for the "plug-in" games (Tiến lên, Nối từ, Xí ngầu nói dối). Their engines all follow one contract
// (create/step/check/legalActions/waitingOn/view/redact/normRules, see the artifact's GAMES.md), so one adapter
// covers them; each game only adds its bot think time, its turn clock and how long its events take to show.
// Every one is a ranked game: result.order decides the coin payout.
'use strict';
const TT = require('../engine');

function make(id, name, o) {
  const E = TT[id];
  const bot = () => TT[id + 'Bot'];
  function decide(st, p, prof, rng) {
    let a = null;
    try { const v = E.view(st, p); v.me = p; a = bot().decide(v, prof, rng); } catch (e) { a = null; }
    if (a) a.p = p;
    if (!a || !E.check(st, a).ok) { const L = E.legalActions(st, p); a = (o.safe && o.safe(L)) || L[0] || null; }
    return a;
  }
  return {
    id, name, plug: true,
    min: E.LIMITS[0],
    max: E.LIMITS[1],
    engine: E,
    defaultRules() { return Object.assign({}, E.DEFAULT_RULES); },
    // the engine clamps every rule itself; only known keys get through
    normalizeRules(r, n) {
      const keys = Object.keys(E.DEFAULT_RULES); const src = {};
      for (const k of keys) if (r && r[k] !== undefined) src[k] = r[k];
      return E.normRules(src, n || E.LIMITS[1]);
    },
    create(players, rules, seed) { return E.create({ players, rules: E.normRules(rules, players.length), seed }); },
    dealt() { return 0; },
    check: E.check,
    step: E.step,
    waitingOn: E.waitingOn,
    legalActions: E.legalActions,
    endAction() { return { type: 'end', p: -1 }; },

    plan(st, ctx) {
      const bots = []; let window = null;
      if (st.phase === 'over') return { bots, window };
      const wait = E.waitingOn(st);
      for (const p of wait) {
        if (!ctx.isBot(p)) continue;
        const prof = ctx.prof(p);
        const ms = o.think(st, p, prof.diff, ctx.rng) * (ctx.fast ? 0.45 : 1);
        bots.push({ p, delay: ctx.due(id + ':' + st.actionId + ':' + p, ms), decide: (s) => decide(s, p, prof, ctx.rng) });
      }
      // the turn clock runs for people only; bots answer well inside it
      const T = o.timer(st);
      if (T && wait.some((p) => !ctx.isBot(p))) window = { key: T.key, ms: T.ms, kind: 'turn', p: st.cur >= 0 ? st.cur : null, expire: (s, apply) => { const T2 = o.timer(s); if (T2 && T2.key === T.key) apply(T2.action); } };
      return { bots, window };
    },
    eventWait(evs, fast) { let w = 0; for (const e of evs) w = Math.max(w, o.wait(e) || 0); return w * (fast ? 0.5 : 1); },
    mask(st, v) { return E.redact(st, v, []).state; },
    filterEvents(evs, v, st) { return E.redact(st, v, evs).events; },
    winner(st) { return st.winner; },
    ranking(st) { return st.result && st.result.order ? st.result.order.slice() : st.players.map((_, i) => i); },
  };
}

const tl = make('tl', 'Tiến lên', {
  think: (st, p, diff, R) => (st.table ? 550 + R() * 700 : 750 + R() * 800) + (diff === 'expert' ? 150 : 0),
  timer: (st) => (st.phase === 'play' && st.rules.timer && st.cur >= 0 ? { key: 'tl' + st.actionId + ':' + st.cur, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } } : null),
  wait: (e) => (e.t === 'play' && e.chop ? 1300 : e.t === 'out' ? 1100 : 0),
  safe: (L) => L.find((x) => x.type === 'pass'),
});
const nt = make('nt', 'Nối từ', {
  think: (st, p, diff, R) => TT.ntBot.think(st, p, diff, R),
  timer: (st) => (st.phase === 'play' && st.cur >= 0 ? { key: 'nt' + st.actionId + ':' + st.cur, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } } : null),
  wait: (e) => (e.t === 'fail' ? 1300 : e.t === 'elim' ? 1700 : e.t === 'chain' ? (e.why === 'fail' ? 2400 : e.why === 'dead' ? 1400 : 0) : 0),
});
const ld = make('ld', 'Xí ngầu nói dối', {
  think: (st, p, diff, R) => 800 + R() * 1100 + (st.bid ? 200 : 0),
  timer: (st) => (st.phase === 'bid' && st.rules.timer ? { key: 'ld' + st.actionId, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } } : null),
  wait: (e) => (e.t === 'reveal' ? 3800 : 0),
});

module.exports = { tl, nt, ld, make };
