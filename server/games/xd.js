// Xì dách adapter: a session of rounds with a rotating banker, played with table chips.
// Hidden: other hands until they are settled, and the deck.
'use strict';
const TT = require('../engine');

const E = TT.xd;
const BETS = [[5, 25], [10, 50], [20, 100]];

function think(ctx) { const base = ctx.fast ? 400 : 1000; return base + ctx.rng() * base * 0.8; }
function decide(st, p, prof, rng) {
  let a = null;
  try { a = TT.xdBot.decide(E.view(st, p), prof, rng); } catch (e) { a = null; }
  if (!a || !E.check(st, a).ok) { const L = E.legalActions(st, p); a = L.find((x) => x.type === 'stand') || L[0] || null; }
  return a;
}
// when a person's clock runs out: smallest bet, stand, or (banker) settle everyone if allowed, else draw
function fallback(st, p) {
  const L = E.legalActions(st, p);
  if (st.phase === 'bet') return L[0] || null;
  return L.find((x) => x.type === 'stand') || L.find((x) => x.type === 'hit') || null;
}

module.exports = {
  id: 'xd',
  name: 'Xì dách',
  min: E.LIMITS[0],
  max: E.LIMITS[1],
  engine: E,
  defaultRules() { return Object.assign({}, E.DEFAULT_RULES, { timeLimit: 30 }); },
  normalizeRules(r) {
    r = r || {};
    const pick = (k, list, d) => (list.includes(+r[k]) ? +r[k] : d);
    const bet = BETS.find((b) => b[0] === +r.minBet) || BETS[0];
    return {
      stack: pick('stack', [100, 200, 500], E.DEFAULT_RULES.stack),
      minBet: bet[0], maxBet: bet[1],
      rounds: pick('rounds', [0, 6, 12, 24], E.DEFAULT_RULES.rounds),
      playerNeed: 16, bankerNeed: 15,
      rotate: r.rotate !== false,
      timeLimit: pick('timeLimit', [0, 15, 30, 60], 30),
    };
  },
  create(players, rules, seed) { return E.create({ players, rules, seed }); },
  dealt() { return 0; }, // cards are dealt after the bets, not at the start
  check: E.check,
  step: E.step,
  waitingOn: E.waitingOn,
  legalActions: E.legalActions,
  loose(st) { return st.phase === 'bet'; }, // everyone bets at once
  endAction() { return { type: 'end', p: -1 }; },

  plan(st, ctx) {
    const bots = []; let window = null;
    const wait = E.waitingOn(st);
    for (const p of wait) {
      if (!ctx.isBot(p)) continue;
      const key = 'xd:' + st.round + ':' + st.phase + ':' + p + ':' + st.players[p].hand.length;
      bots.push({ p, delay: ctx.due(key, think(ctx)), decide: (s) => decide(s, p, ctx.prof(p), ctx.rng) });
    }
    const people = wait.filter((p) => !ctx.isBot(p));
    if (people.length && st.rules.timeLimit) {
      const key = st.phase === 'bet' ? 'bet:' + st.round : 'turn:' + st.actionId + ':' + st.cur;
      window = {
        key, ms: st.rules.timeLimit * 1000, kind: st.phase === 'bet' ? 'bet' : 'turn', p: st.phase === 'bet' ? null : st.cur,
        expire: (s, apply) => { for (const p of E.waitingOn(s)) { if (ctx.isBot(p)) continue; const a = fallback(s, p); if (a) s = apply(a) || s; } },
      };
    }
    return { bots, window };
  },
  eventWait(evs, fast) {
    let w = 0; const k = fast ? 0.55 : 1;
    for (const e of evs) {
      if (e.t === 'deal') w = Math.max(w, 1100 * k);
      if (e.t === 'special') w = Math.max(w, 1600 * k);
      if (e.t === 'settle') w = Math.max(w, 900 * k);
      if (e.t === 'roundEnd') w = Math.max(w, 2600 * k);
      if (e.t === 'hit') w = Math.max(w, 450 * k);
    }
    return w;
  },
  mask(st, v) { return E.redact(st, v, []).state; },
  filterEvents(evs, v, st) { return E.redact(st, v, evs).events; },
  winner(st) { return st.winner; },
  ranking(st) { return st.result ? st.result.order.slice() : st.players.map((_, i) => i).sort((a, b) => st.players[b].stack - st.players[a].stack); },
};
