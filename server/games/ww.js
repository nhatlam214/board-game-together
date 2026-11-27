// Ma sói (Werewolf) adapter. The server is the narrator: it runs the night, the discussion clock and the vote.
// The host picks the roles (or leaves them on automatic); nobody learns a living player's role from the server
// unless the rules say so (fellow wolves, the seer's own results, revealed deaths).
'use strict';
const TT = require('../engine');

const E = TT.ww;
const ROLE_KEYS = E.ORDER.filter((k) => k !== 'dan');

function think(ctx, phase) {
  const base = phase === 'day' ? (ctx.fast ? 1500 : 4000) : ctx.fast ? 700 : 1800;
  return base + ctx.rng() * base;
}
function decide(st, p, prof, rng) {
  let a = null;
  try { a = TT.wwBot.decide(E.view(st, p), prof, rng); } catch (e) { a = null; }
  if (!a || !E.check(st, a).ok) a = safe(st, p, rng);
  return a;
}
// a move that is always allowed: abstain, stay quiet, or a random legal target at night
function safe(st, p, rng) {
  const L = E.legalActions(st, p);
  if (!L.length) return null;
  if (st.phase === 'vote') return L.find((x) => x.target === -1) || L[0];
  if (st.phase === 'hunter') return L.find((x) => x.target === -1) || L[0];
  if (st.phase === 'day') return L.find((x) => x.type === 'ready') || L[0];
  return L[Math.floor(rng() * L.length)] || L[0];
}
const autoRoles = (n) => E.suggest(n);

module.exports = {
  id: 'ww',
  name: 'Ma sói',
  min: E.LIMITS[0],
  max: E.LIMITS[1],
  engine: E,
  defaultRules() { return { roles: null, talk: 120, reveal: true, guardRepeat: false, witchSelf: true, timeLimit: 60 }; },
  normalizeRules(r) {
    r = r || {};
    let roles = null;
    if (r.roles && typeof r.roles === 'object') {
      roles = {};
      for (const k of ROLE_KEYS) roles[k] = Math.max(0, Math.min(k === 'soi' ? 6 : 1, (+r.roles[k]) | 0));
    }
    return {
      roles,
      talk: [30, 60, 90, 120, 180, 300].includes(+r.talk) ? +r.talk : 120,
      reveal: r.reveal !== false,
      guardRepeat: !!r.guardRepeat,
      witchSelf: r.witchSelf !== false,
      timeLimit: [30, 60, 90].includes(+r.timeLimit) ? +r.timeLimit : 60,
    };
  },
  startError(rules, n) { return E.deckProblem(rules.roles || autoRoles(n), n); },
  create(players, rules, seed) {
    const R = Object.assign({}, rules, { roles: rules.roles || autoRoles(players.length) });
    return E.create({ players, rules: R, seed });
  },
  dealt() { return 0; },
  check: E.check,
  step: E.step,
  waitingOn: E.waitingOn,
  legalActions: E.legalActions,
  loose() { return true; }, // night moves and votes come in at the same time; the engine checks each one
  endAction() { return { type: 'end', p: -1 }; },

  plan(st, ctx) {
    const bots = []; let window = null;
    if (st.phase === 'over') return { bots, window };
    const wait = E.waitingOn(st);
    for (const p of wait) {
      if (!ctx.isBot(p)) continue;
      const P = st.players[p];
      const key = ['ww', st.phase, st.night, st.day, st.step, p, P.says || 0].join(':');
      bots.push({ p, delay: ctx.due(key, think(ctx, st.phase)), decide: (s) => decide(s, p, ctx.prof(p), ctx.rng) });
    }
    if (st.phase === 'day') {
      // the discussion ends when everyone alive is ready, or when the clock runs out
      window = { key: 'talk:' + st.day, ms: st.rules.talk * 1000, kind: 'talk', p: null, expire: (s, apply) => { apply({ type: 'startVote', p: -1 }); } };
    } else if (wait.some((p) => !ctx.isBot(p))) {
      const key = ['act', st.phase, st.night, st.day, st.step].join(':');
      window = {
        key, ms: st.rules.timeLimit * 1000, kind: st.phase, p: null,
        expire: (s, apply) => {
          for (const p of E.waitingOn(s)) {
            if (ctx.isBot(p)) continue;
            // a sleepy villager: abstain from the vote, otherwise let the table's bot brain move for them
            const a = s.phase === 'vote' || s.phase === 'hunter' ? safe(s, p, ctx.rng) : decide(s, p, { pers: 'pixel', diff: 'normal' }, ctx.rng);
            if (a) s = apply(a) || s;
          }
        },
      };
    }
    return { bots, window };
  },
  eventWait(evs, fast) {
    let w = 0; const k = fast ? 0.5 : 1;
    for (const e of evs) {
      if (e.t === 'night') w = Math.max(w, 2200 * k);
      if (e.t === 'dawn') w = Math.max(w, 3000 * k);
      if (e.t === 'lynch' || e.t === 'noLynch' || e.t === 'fool') w = Math.max(w, 3000 * k);
      if (e.t === 'shot') w = Math.max(w, 2200 * k);
      if (e.t === 'voteStart') w = Math.max(w, 900 * k);
    }
    return w;
  },
  mask(st, v) { return E.redact(st, v, []).state; },
  filterEvents(evs, v, st) { return E.redact(st, v, evs).events; },
  winner(st) { return st.winner; },
  ranking(st) {
    const W = st.result && st.result.winners ? st.result.winners : [];
    return W.concat(st.players.map((_, i) => i).filter((i) => !W.includes(i)));
  },
  // the winning side, for splitting the entry fees; null when the game was called off
  teamWinners(st) { return st.result && st.result.team && st.result.team !== 'none' ? st.result.winners.slice() : null; },
};
