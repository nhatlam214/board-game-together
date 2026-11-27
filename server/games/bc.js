// Boom Cats adapter: wraps the shared engine for the authoritative server.
'use strict';
const TT = require('../engine');
const { deckIds, oppIds, botDecide } = require('./common');

const E = TT.bc;

function think(ctx, p) {
  const base = ctx.fast ? 320 : 820;
  const d = ctx.prof(p).diff;
  return base + ctx.rng() * base * 0.8 + (d === 'expert' ? 120 : 0);
}
const decideMain = (st, p, prof, rng) => botDecide(E, st, p, (v) => TT.bcBot.decide(v, prof, rng));

module.exports = {
  id: 'bc',
  name: 'Boom Cats',
  min: 2,
  max: 5,
  engine: E,
  defaultRules() { return Object.assign({}, E.DEFAULT_RULES); },
  normalizeRules(r) {
    r = r || {};
    return { combos: r.combos === 'pairs' ? 'pairs' : 'full', handSize: [4, 7].includes(+r.handSize) ? +r.handSize : 7 };
  },
  create(players, rules, seed) { return E.create({ players, rules, seed }); },
  check: E.check,
  step: E.step,
  waitingOn: E.waitingOn,
  legalActions: E.legalActions,

  plan(st, ctx) {
    const bots = []; let window = null;
    if (st.phase === 'react') {
      const r = st.react;
      const ms = ctx.fast ? 2600 : 4200;
      // the same window keeps running after a pass; a new Xù Lông opens a new one
      window = {
        key: 'react:' + r.by + ':' + r.nopes + ':' + st.turn + ':' + r.cards[0], ms, kind: 'react',
        expire: (s, apply) => { for (const p of E.waitingOn(s)) if (!ctx.isBot(p)) apply({ type: 'pass', p }); },
      };
      const left = ctx.windowLeft(window.key, ms);
      for (const p of E.waitingOn(st)) {
        if (!ctx.isBot(p)) continue;
        const delay = Math.min(350 + ctx.rng() * ms * 0.55, Math.max(50, left - 150));
        bots.push({ p, delay, decide: (s) => decideMain(s, p, ctx.prof(p), ctx.rng) });
      }
      return { bots, window };
    }
    const p = E.waitingOn(st)[0];
    if (p != null && ctx.isBot(p)) bots.push({ p, delay: think(ctx, p) * (st.phase === 'turn' ? 1 : 0.8), decide: (s) => decideMain(s, p, ctx.prof(p), ctx.rng) });
    return { bots, window };
  },

  eventWait(evs, fast) {
    let w = 0;
    for (const e of evs) {
      if (e.t === 'bomb') w = Math.max(w, fast ? 600 : 1100);
      if (e.t === 'defuse') w = Math.max(w, fast ? 950 : 1400);
      if (e.t === 'boom') w = Math.max(w, fast ? 1350 : 1800);
      if (e.t === 'future') w = Math.max(w, 350);
    }
    return fast ? Math.min(w, 900) : w;
  },

  mask(st, v) {
    return {
      game: 'bc', v: st.v, rng: 0, rules: st.rules, cards: st.cards,
      players: st.players.map((pl, p) => ({ name: pl.name, out: pl.out, hand: p === v ? pl.hand.slice() : oppIds(p, pl.hand.length) })),
      deck: deckIds(st.deck), discard: st.discard.slice(), removed: [], cur: st.cur, turns: st.turns, phase: st.phase,
      // who has already let a card through would reveal who holds no Xù Lông, so only your own answer is sent
      react: st.react ? Object.assign({}, st.react, { passed: st.react.passed.map((x, i) => (i === v ? x : false)) }) : null,
      favor: st.favor, defuse: st.defuse,
      pick: st.pick && st.cur === v ? st.pick : (st.pick ? { options: [] } : null),
      winner: st.winner, turn: st.turn, actionId: st.actionId,
      know: st.know.map((k, i) => (i === v ? k.slice() : [])),
      used: st.used, stats: st.stats, pub: [], order: st.order, elim: st.elim,
    };
  },
  filterEvents(evs, v) {
    return evs.map((e) => {
      if (e.t === 'draw' && e.p !== v) return { t: 'draw', p: e.p };
      if (e.t === 'steal' && e.from !== v && e.to !== v) return { t: 'steal', from: e.from, to: e.to };
      if (e.t === 'give' && e.from !== v && e.to !== v) return { t: 'give', from: e.from, to: e.to };
      if (e.t === 'future' && e.p !== v) return { t: 'future', p: e.p };
      return e;
    });
  },
  winner(st) { return st.winner; },
  ranking(st) { const top = [st.winner, ...st.elim.slice().reverse()].filter((x) => x != null && x >= 0); return top.concat(st.players.map((_, i) => i).filter((i) => !top.includes(i))); },
};
