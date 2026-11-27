// Headless Color Clash tests: rules unit checks + bot-vs-bot soak with invariants.
const path = require('path');
const src = (f) => require(path.join(__dirname, '../shared', f));
src('core.js'); src('cc.js'); src('ccbot.js');
const CC = TT.cc; const BOT = TT.ccBot;
let fails = 0; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL:', m); } };

function invariant(st, tag) {
  const all = [...st.deck, ...st.discard, ...st.players.flatMap((p) => p.hand)];
  const set = new Set(all);
  ok(all.length === st.cards.length, `${tag}: card count ${all.length} != ${st.cards.length}`);
  ok(set.size === all.length, `${tag}: duplicate card ids`);
}
function mk(n, rules, seed) { return CC.create({ players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), rules, seed }); }
// put specific cards in hands for unit tests
function rig(st, hands, topCard, color) {
  const pool = st.cards.map((c) => c.id);
  const used = new Set();
  const find = (pred) => { const id = pool.find((i) => !used.has(i) && pred(st.cards[i])); used.add(id); return id; };
  st.players.forEach((pl, i) => { pl.hand = hands[i].map((pred) => find(pred)); });
  const t = find(topCard); st.discard = [t]; st.color = color || st.cards[t].c;
  st.deck = pool.filter((i) => !used.has(i));
  st.cur = 0; st.dir = 1; st.pending = 0; st.pendKind = null; st.phase = 'play'; st.drawn = null;
}
const is = (c, k, v) => (x) => x.c === c && x.k === k && (v == null || x.v === v);
const W = (k) => (x) => x.k === k;

// --- deal ---
{ const st = mk(4, {}, 7); ok(st.players.every((p) => p.hand.length === 7), 'deal 7'); ok(st.cards.length === 108, '108 cards'); ok(CC.top(st).k === 'n', 'first discard is a number'); invariant(st, 'deal'); }
// --- legality ---
{ const st = mk(2, {}, 1); rig(st, [[is('r', 'n', 5), is('b', 'n', 3)], [is('g', 'n', 1)]], is('r', 'n', 9));
  ok(CC.check(st, { type: 'play', p: 0, card: st.players[0].hand[0] }).ok, 'same colour ok');
  ok(!CC.check(st, { type: 'play', p: 0, card: st.players[0].hand[1] }).ok, 'wrong colour/number rejected');
  ok(!CC.check(st, { type: 'play', p: 1, card: st.players[1].hand[0] }).ok, 'out of turn rejected'); }
// --- reverse with 2 players acts as skip ---
{ const st = mk(2, {}, 1); rig(st, [[is('r', 'rev'), is('r', 'n', 1), is('r', 'n', 2)], [is('g', 'n', 1)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] }); ok(r.state.cur === 0, 'reverse 2p returns turn'); }
// --- skip ---
{ const st = mk(3, {}, 1); rig(st, [[is('r', 'skip'), is('r', 'n', 1)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] }); ok(r.state.cur === 2, 'skip jumps a player'); }
// --- draw two ---
{ const st = mk(3, {}, 1); rig(st, [[is('r', 'd2'), is('r', 'n', 1)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] }); ok(r.state.players[1].hand.length === 3 && r.state.cur === 2, 'd2 draws and skips'); }
// --- wild requires colour ---
{ const st = mk(2, {}, 1); rig(st, [[W('wild'), is('r', 'n', 1)], [is('g', 'n', 1)]], is('b', 'n', 9));
  ok(!CC.check(st, { type: 'play', p: 0, card: st.players[0].hand[0] }).ok, 'wild without colour rejected');
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0], color: 'g' }); ok(r.state.color === 'g', 'wild sets colour'); }
// --- w4 challenge ---
{ const st = mk(3, {}, 1); rig(st, [[W('w4'), is('b', 'n', 1), is('g', 'n', 3)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('b', 'n', 9));
  let r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0], color: 'r' }); ok(r.state.phase === 'challenge' && r.state.cur === 1, 'w4 opens challenge');
  const r2 = CC.step(r.state, { type: 'challenge', p: 1 }); ok(r2.state.players[0].hand.length === 6 && r2.state.cur === 1, 'illegal w4 punished, challenger keeps turn');
  const st2 = mk(3, {}, 1); rig(st2, [[W('w4'), is('g', 'n', 1), is('g', 'n', 3)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('b', 'n', 9));
  r = CC.step(st2, { type: 'play', p: 0, card: st2.players[0].hand[0], color: 'r' });
  const r3 = CC.step(r.state, { type: 'challenge', p: 1 }); ok(r3.state.players[1].hand.length === 7 && r3.state.cur === 2, 'failed challenge draws 6 and skips');
  const r4 = CC.step(r.state, { type: 'accept', p: 1 }); ok(r4.state.players[1].hand.length === 5 && r4.state.cur === 2, 'accept draws 4'); }
// --- last card call + catch ---
{ const st = mk(3, {}, 1); rig(st, [[is('r', 'n', 1), is('r', 'n', 2)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  let r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] }); ok(r.state.unsafe === 0, 'forgot to call => unsafe');
  const c = CC.step(r.state, { type: 'catch', p: 2, target: 0 }); ok(c.state.players[0].hand.length === 3, 'caught draws 2');
  r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0], declare: true }); ok(r.state.unsafe === null, 'declared is safe');
  const st2 = mk(3, { lastPenalty: 0 }, 1); rig(st2, [[is('r', 'n', 1), is('r', 'n', 2)], [is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  r = CC.step(st2, { type: 'play', p: 0, card: st2.players[0].hand[0] }); ok(!CC.check(r.state, { type: 'catch', p: 1, target: 0 }).ok, 'penalty off => no catch'); }
// --- reshuffle ---
{ const st = mk(2, {}, 3); rig(st, [[is('r', 'n', 1), is('r', 'n', 2)], [is('g', 'n', 1)]], is('b', 'n', 9));
  const keep = st.deck.splice(0); st.discard = keep.concat(st.discard); // move everything into discard
  const r = CC.step(st, { type: 'draw', p: 0 }); ok(r.events.some((e) => e.t === 'reshuffle'), 'reshuffle when deck empty'); invariant(r.state, 'reshuffle'); }
// --- stacking ---
{ const st = mk(3, { stack2: true }, 1); rig(st, [[is('r', 'd2'), is('r', 'n', 1)], [is('g', 'd2'), is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  let r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] }); ok(r.state.pending === 2 && r.state.cur === 1, 'stack pending');
  r = CC.step(r.state, { type: 'play', p: 1, card: r.state.players[1].hand[0] }); ok(r.state.pending === 4 && r.state.cur === 2, 'stack +2 on +2');
  r = CC.step(r.state, { type: 'draw', p: 2 }); ok(r.state.players[2].hand.length === 5 && r.state.cur === 0, 'stack resolved by draw'); }
{ const st = mk(3, { stack2: true }, 1); rig(st, [[is('r', 'd2'), is('r', 'n', 1)], [W('w4'), is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] });
  ok(!CC.check(r.state, { type: 'play', p: 1, card: r.state.players[1].hand[0], color: 'r' }).ok, 'w4 on d2 blocked without mixed'); }
{ const st = mk(3, { stackMix: true }, 1); rig(st, [[is('r', 'd2'), is('r', 'n', 1)], [W('w4'), is('g', 'n', 1)], [is('g', 'n', 2)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0] });
  const r2 = CC.step(r.state, { type: 'play', p: 1, card: r.state.players[1].hand[0], color: 'r' }); ok(r2.ok && r2.state.pending === 6, 'mixed stack w4 on d2'); }
// --- rule conflict ---
{ const n = CC.normalizeRules({ stack4: true, challenge: true }); ok(!n.rules.challenge && n.notes.length === 1, 'stack4 disables challenge'); }
// --- jump-in ---
{ const st = mk(3, { jumpIn: true }, 1); rig(st, [[is('r', 'n', 1), is('b', 'n', 3)], [is('g', 'n', 1)], [is('r', 'n', 9), is('g', 'n', 4)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 2, card: st.players[2].hand[0] }); ok(r.ok && r.state.cur === 0, 'jump-in continues after jumper');
  const st2 = mk(3, {}, 1); rig(st2, [[is('r', 'n', 1)], [is('g', 'n', 1)], [is('r', 'n', 9)]], is('r', 'n', 9));
  ok(!CC.check(st2, { type: 'play', p: 2, card: st2.players[2].hand[0] }).ok, 'no jump-in when rule off'); }
// --- seven-o ---
{ const st = mk(3, { sevenO: true }, 1); rig(st, [[is('r', 'n', 7), is('b', 'n', 3), is('b', 'n', 4)], [is('g', 'n', 1)], [is('g', 'n', 2), is('y', 'n', 2)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'play', p: 0, card: st.players[0].hand[0], target: 1 }); ok(r.state.players[0].hand.length === 1 && r.state.players[1].hand.length === 2, '7 swaps hands');
  const st2 = mk(3, { sevenO: true }, 1); rig(st2, [[is('r', 'n', 0), is('b', 'n', 3)], [is('g', 'n', 1), is('g', 'n', 5), is('g', 'n', 6)], [is('g', 'n', 2), is('y', 'n', 2)]], is('r', 'n', 9));
  const r2 = CC.step(st2, { type: 'play', p: 0, card: st2.players[0].hand[0] }); ok(r2.state.players[1].hand.length === 1 && r2.state.players[2].hand.length === 3 && r2.state.players[0].hand.length === 2, '0 rotates hands'); }
// --- draw until playable ---
{ const st = mk(2, { drawUntil: true }, 9); rig(st, [[is('b', 'n', 1)], [is('g', 'n', 1)]], is('r', 'n', 9));
  const r = CC.step(st, { type: 'draw', p: 0 }); const d = r.state.drawn; ok(d !== null && CC.matches(r.state, r.state.cards[d]), 'draw until playable'); }
// --- swap cards rule adds 2 cards ---
{ const st = mk(4, { swapCards: true }, 2); ok(st.cards.length === 110, 'swap cards added'); invariant(st, 'swap deck'); }

// --- bot vs bot soak ---
const diffs = ['easy', 'normal', 'hard', 'expert'];
const pers = TT.PERSONALITIES.map((p) => p.id);
const presets = [
  {}, { stack2: true, stack4: true }, { stackMix: true, jumpIn: true }, { sevenO: true, swapCards: true, drawUntil: true },
  { lastPenalty: 4, jumpIn: true, sevenO: true }, { lastPenalty: 0 }, { stackMix: true, sevenO: true, swapCards: true, jumpIn: true, drawUntil: true, lastPenalty: 4 },
];
let games = 0; let maxSteps = 0; let stuck = 0; let botIllegal = 0; const wins = {}; const t0 = Date.now();
const N = +(process.env.N || 400);
for (let g = 0; g < N; g++) {
  const R = TT.core.makeRng(1000 + g);
  const n = 2 + (g % 9);
  const rules = presets[g % presets.length];
  const st0 = mk(n, rules, 5000 + g);
  const profs = Array.from({ length: n }, (_, i) => ({ diff: g < N / 4 ? diffs[i % 4] : diffs[(i + g) % 3], pers: pers[(i + g) % 6] }));
  if (g >= 40 && g < N / 4) profs.forEach((p) => { if (p.diff === 'expert') p.diff = 'hard'; }); // keep runtime sane
  let st = st0; let steps = 0;
  invariant(st, 'start');
  while (st.phase !== 'over' && steps < 5000) {
    // out-of-turn reactions
    for (let p = 0; p < n; p++) {
      if (p === st.cur) continue;
      const a = BOT.react(CC.view(st, p), profs[p], R);
      if (a && R() < 0.5) { const r = CC.step(st, a); if (r.ok) { st = r.state; steps++; } }
    }
    if (st.phase === 'over') break;
    const p = CC.waitingOn(st)[0];
    let a = BOT.decide(CC.view(st, p), profs[p], R);
    let r = a ? CC.step(st, a) : { ok: false };
    if (!r.ok) { botIllegal++; if (botIllegal < 5) console.log('bot illegal', a, r.err); a = CC.legalActions(st, p)[0]; r = CC.step(st, a); }
    if (!r.ok) { stuck++; break; }
    st = r.state; steps++;
    if (steps % 50 === 0) invariant(st, `g${g} s${steps}`);
  }
  invariant(st, `end g${g}`);
  if (st.phase !== 'over') { stuck++; console.log('did not finish', g, n, JSON.stringify(rules)); }
  else { games++; const d = profs[st.winner].diff; wins[d] = (wins[d] || 0) + 1; }
  maxSteps = Math.max(maxSteps, steps);
}
console.log(`CC unit+soak: ${passes} checks passed, ${fails} failed`);
console.log(`soak: ${games}/${N} games finished, stuck=${stuck}, bot illegal picks=${botIllegal}, max steps=${maxSteps}, ${(Date.now() - t0)}ms`);
console.log('wins by difficulty (mixed tables):', wins);

// Difficulty check: 4-player tables, 1 bot of tested level vs 3 easy bots
function league(level, games) {
  let w = 0;
  for (let g = 0; g < games; g++) {
    const R = TT.core.makeRng(77 + g); let st = mk(4, {}, 9000 + g);
    const profs = [{ diff: level, pers: 'pixel' }, { diff: 'easy', pers: 'nori' }, { diff: 'easy', pers: 'nori' }, { diff: 'easy', pers: 'nori' }];
    let s = 0;
    while (st.phase !== 'over' && s < 3000) { const p = st.cur; let a = BOT.decide(CC.view(st, p), profs[p], R); let r = CC.step(st, a); if (!r.ok) r = CC.step(st, CC.legalActions(st, p)[0]); st = r.state; s++; }
    if (st.winner === 0) w++;
  }
  return w / games;
}
for (const lv of ['easy', 'normal', 'hard', 'expert']) console.log(`win rate ${lv} vs 3 easy: ${(league(lv, lv === 'expert' ? 120 : 400) * 100).toFixed(1)}% (baseline 25%)`);
process.exitCode = fails || stuck ? 1 : 0;
