// Poker (No-Limit Texas Hold'em) adapter: wraps the shared engine for the authoritative server.
// Play chips only. Hidden: other seats' hole cards and the deck.
'use strict';
const TT = require('../engine');

const E = TT.pk;

function think(ctx, p) {
  const base = ctx.fast ? 450 : 1100;
  return base + ctx.rng() * base * 0.9;
}
function decide(st, p, prof, rng) {
  let a = null;
  try { a = TT.pkBot.decide(E.view(st, p), prof, rng); } catch (e) { a = null; }
  if (!a || !E.check(st, a).ok) { const L = E.legalActions(st, p); a = L.find((x) => x.type === 'check') || L.find((x) => x.type === 'fold') || L[0] || null; }
  return a;
}
// a human who lets the clock run out checks if they can, otherwise folds
function timeUp(st, p, apply) {
  if (st.phase !== 'bet' || st.cur !== p) return;
  apply(E.check(st, { type: 'check', p }).ok ? { type: 'check', p } : { type: 'fold', p });
}

module.exports = {
  id: 'pk',
  name: 'Poker',
  min: E.LIMITS[0],
  max: E.LIMITS[1],
  engine: E,
  defaultRules() { return Object.assign({}, E.DEFAULT_RULES, { timeLimit: 30 }); },
  normalizeRules(r) {
    r = r || {};
    const pick = (k, list, d) => (list.includes(+r[k]) ? +r[k] : d);
    const out = {
      stack: pick('stack', [100, 200, 500, 1000], E.DEFAULT_RULES.stack),
      bb: pick('bb', [2, 4, 10, 20], E.DEFAULT_RULES.bb),
      hands: pick('hands', [0, 10, 20, 40], E.DEFAULT_RULES.hands),
      blindUp: pick('blindUp', [0, 4, 6, 10], E.DEFAULT_RULES.blindUp),
      timeLimit: pick('timeLimit', [0, 15, 30, 60], 30),
    };
    out.sb = Math.max(1, Math.floor(out.bb / 2));
    return out;
  },
  create(players, rules, seed) { return E.create({ players, rules, seed }); },
  dealt(st) { return st.players.reduce((n, pl) => n + pl.hole.length, 0); },
  check: E.check,
  step: E.step,
  waitingOn: E.waitingOn,
  legalActions: E.legalActions,
  endAction() { return { type: 'end', p: -1 }; },

  plan(st, ctx) {
    const bots = []; let window = null;
    if (st.phase !== 'bet' || st.cur < 0) return { bots, window };
    const cur = st.cur;
    if (ctx.isBot(cur)) bots.push({ p: cur, delay: think(ctx, cur), decide: (s) => decide(s, cur, ctx.prof(cur), ctx.rng) });
    else if (st.rules.timeLimit) window = { key: 'turn:' + st.actionId + ':' + cur, ms: st.rules.timeLimit * 1000, kind: 'turn', p: cur, expire: (s, apply) => timeUp(s, cur, apply) };
    return { bots, window };
  },

  // time the clients need to show these events before the next bot move
  eventWait(evs, fast) {
    let w = 0;
    for (const e of evs) {
      if (e.t === 'board') w = Math.max(w, fast ? 450 : 800);
      if (e.t === 'win') w = Math.max(w, e.show ? (fast ? 1600 : 3200) : (fast ? 900 : 1600));
      if (e.t === 'hand') w = Math.max(w, fast ? 500 : 900);
    }
    return w;
  },

  mask(st, v) { return E.redact(st, v, []).state; },
  filterEvents(evs) { return evs; }, // showdown cards are public; nothing else in events is hidden
  winner(st) { return st.winner; },
  ranking(st) { return st.result ? st.result.order.slice() : st.players.map((_, i) => i).sort((a, b) => st.players[b].stack - st.players[a].stack); },
};
