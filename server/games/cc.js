// Color Clash adapter: wraps the shared engine for the authoritative server.
'use strict';
const TT = require('../engine');
const { deckIds, oppIds, botDecide } = require('./common');

const E = TT.cc;

function think(ctx, p) {
  const base = ctx.fast ? 320 : 820;
  const d = ctx.prof(p).diff;
  return base + ctx.rng() * base * 0.8 + (d === 'expert' ? 120 : 0);
}

function decideMain(st, p, prof, rng) {
  return botDecide(E, st, p, (v) => TT.ccBot.decide(v, prof, rng), (a) => {
    if (a.type === 'play' && E.needsColor(st.cards[a.card]) && !a.color) a.color = 'r';
  });
}
function decideReact(st, p, prof, rng) {
  let a = null;
  try { a = TT.ccBot.react(E.view(st, p), prof, rng); } catch (e) { a = null; }
  return a && E.check(st, a).ok ? a : null;
}

// What happens when a human's turn timer (rule "timeLimit") runs out.
function timeUp(st, p, apply) {
  if (st.cur !== p) return;
  if (st.phase === 'challenge') return apply({ type: 'accept', p });
  if (st.drawn !== null) return apply({ type: 'pass', p });
  const s2 = apply({ type: 'draw', p });
  if (s2 && s2.cur === p && s2.drawn !== null) apply({ type: 'pass', p });
}

module.exports = {
  id: 'cc',
  name: 'Color Clash',
  min: 2,
  max: 10,
  engine: E,
  defaultRules() { return Object.assign({}, E.DEFAULT_RULES); },
  normalizeRules(r) {
    const allowed = Object.keys(E.DEFAULT_RULES);
    const clean = {};
    for (const k of allowed) if (r && r[k] !== undefined) clean[k] = r[k];
    const out = E.normalizeRules(clean).rules;
    for (const k of ['challenge', 'stack2', 'stack4', 'stackMix', 'jumpIn', 'sevenO', 'swapCards', 'drawUntil']) out[k] = !!out[k];
    out.timeLimit = [0, 15, 30, 60].includes(+out.timeLimit) ? +out.timeLimit : 0;
    out.lastPenalty = [0, 2, 4].includes(+out.lastPenalty) ? +out.lastPenalty : 2;
    out.handSize = [5, 7, 10].includes(+out.handSize) ? +out.handSize : 7;
    out.preset = typeof out.preset === 'string' ? out.preset.slice(0, 16) : 'classic';
    return out;
  },
  create(players, rules, seed) { return E.create({ players, rules, seed }); },
  check: E.check,
  step: E.step,
  waitingOn: E.waitingOn,
  legalActions: E.legalActions,

  // Bots and timers for the current state. The room clears and re-plans after every action.
  plan(st, ctx) {
    const bots = []; let window = null;
    const cur = st.cur;
    if (ctx.isBot(cur)) {
      let d = think(ctx, cur);
      if (st.unsafe != null && ctx.isBot(st.unsafe) && ctx.humans) d += 900; // give humans a moment to catch a bot
      bots.push({ p: cur, delay: d, decide: (s) => decideMain(s, cur, ctx.prof(cur), ctx.rng) });
    } else if (st.rules.timeLimit && (st.phase === 'play' || st.phase === 'challenge')) {
      window = { key: 'turn:' + st.turn + ':' + cur, ms: st.rules.timeLimit * 1000, kind: 'turn', p: cur, expire: (s, apply) => timeUp(s, cur, apply) };
    }
    // out-of-turn bot reactions: late call, catching, jump-in
    for (let p = 0; p < st.players.length; p++) {
      if (!ctx.isBot(p)) continue;
      const prof = ctx.prof(p);
      const D = TT.ccBot.DIFF[prof.diff] || TT.ccBot.DIFF.normal;
      let delay = null;
      if (st.unsafe === p) delay = 1200 + ctx.rng() * 1800 * (prof.diff === 'easy' ? 1.5 : 1);
      else if (st.unsafe != null && st.rules.lastPenalty && st.phase === 'play') delay = 700 + (ctx.rng() * 1700) / (D.catchP + 0.2);
      else if (st.rules.jumpIn && p !== cur && st.pending === 0 && st.phase === 'play' && E.view(st, p).canPlayIds.length) delay = 450 + ctx.rng() * 1100;
      if (delay != null) bots.push({ p, delay, decide: (s) => decideReact(s, p, prof, ctx.rng) });
    }
    return { bots, window };
  },

  // Animation time the clients need after these events before bots move on.
  eventWait() { return 0; },

  // The state as seat `v` may see it (v = -1: nobody's hand).
  mask(st, v) {
    return {
      game: 'cc', v: st.v, rng: 0, rules: st.rules, ruleNotes: st.ruleNotes, cards: st.cards,
      players: st.players.map((pl, p) => ({ name: pl.name, hand: p === v ? pl.hand.slice() : oppIds(p, pl.hand.length) })),
      deck: deckIds(st.deck), discard: st.discard.slice(), cur: st.cur, dir: st.dir, color: st.color,
      pending: st.pending, pendKind: st.pendKind, phase: st.phase, drawn: st.cur === v ? st.drawn : (st.drawn === null ? null : -1),
      unsafe: st.unsafe, w4: st.w4 ? { by: st.w4.by, prevColor: st.w4.prevColor } : null, // whether the +4 was legal stays secret
      winner: st.winner, turn: st.turn, actionId: st.actionId, stats: st.stats, pub: [],
    };
  },
  filterEvents(evs, v) {
    return evs.map((e) => (e.t === 'draw' && e.p !== v ? { t: 'draw', p: e.p, n: e.n } : e));
  },
  winner(st) { return st.winner; },
  ranking(st) { return st.players.map((_, i) => i).sort((a, b) => (a === st.winner ? -1 : b === st.winner ? 1 : st.players[a].hand.length - st.players[b].hand.length)); },
};
