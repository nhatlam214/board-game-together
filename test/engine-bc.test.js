// Headless Boom Cats tests: rules unit checks + bot-vs-bot soak with invariants.
const path = require('path');
const src = (f) => require(path.join(__dirname, '../shared', f));
src('core.js'); src('bc.js'); src('bcbot.js');
const BC = TT.bc; const BOT = TT.bcBot;
let fails = 0; let passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL:', m); } };
function invariant(st, tag) {
  const all = [...st.deck, ...st.discard, ...st.removed, ...st.players.flatMap((p) => p.hand)];
  if (st.defuse) all.push(st.defuse.bomb);
  ok(all.length === st.cards.length, `${tag}: count ${all.length} != ${st.cards.length}`);
  ok(new Set(all).size === all.length, `${tag}: duplicate ids`);
  const alive = st.players.filter((p) => !p.out).length;
  const bombs = st.deck.filter((id) => st.cards[id].k === 'bomb').length + (st.defuse ? 1 : 0);
  if (st.phase !== 'over') ok(bombs === alive - 1, `${tag}: bombs ${bombs} vs alive ${alive}`);
}
const mk = (n, rules, seed) => BC.create({ players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), rules, seed });
function rig(st, hands, deckTop) {
  // hands: arrays of kind keys; deckTop: kinds from top down
  const pool = st.cards.map((c) => c.id); const used = new Set();
  const find = (key) => { const id = pool.find((i) => !used.has(i) && BC.kindKey(st.cards[i]) === key); if (id == null) throw new Error('no ' + key); used.add(id); return id; };
  st.players.forEach((pl, i) => { pl.hand = hands[i].map(find); pl.out = false; });
  const top = (deckTop || []).map(find);
  const rest = pool.filter((i) => !used.has(i));
  // keep alive-1 bombs in the deck
  const bombsNeeded = st.players.length - 1 - top.filter((id) => st.cards[id].k === 'bomb').length;
  const bombs = rest.filter((i) => st.cards[i].k === 'bomb');
  const others = rest.filter((i) => st.cards[i].k !== 'bomb');
  st.deck = others.slice(0, 10).concat(bombs.slice(0, bombsNeeded)).concat(top.reverse());
  st.removed = others.slice(10).concat(bombs.slice(bombsNeeded));
  st.discard = []; st.cur = 0; st.turns = 1; st.phase = 'turn'; st.know = st.players.map(() => []);
}
const play = (st, a) => { const r = BC.step(st, a); if (!r.ok) console.log('unexpected', a, r.err); return r.state; };
const passAll = (st) => { let w; while (st.phase === "react" && (w = BC.waitingOn(st)).length) st = play(st, { type: "pass", p: w[0] }); return st; };

// deal
for (const n of [2, 3, 4, 5]) {
  const st = mk(n, {}, 11 + n);
  ok(st.players.every((p) => p.hand.length === 8 && p.hand.filter((id) => st.cards[id].k === 'defuse').length >= 1), `deal ${n}: 8 cards incl. Cuộn Len`);
  ok(st.deck.filter((id) => st.cards[id].k === 'bomb').length === n - 1, `deal ${n}: bombs = n-1`);
  ok(st.players.every((p) => p.hand.every((id) => st.cards[id].k !== 'bomb')), 'no bomb dealt');
  invariant(st, 'deal' + n);
}
// normal draw ends turn
{ let st = mk(3, {}, 1); rig(st, [['skip'], ['cat0'], ['cat1']], ['cat2']); st = play(st, { type: 'draw', p: 0 });
  ok(st.cur === 1 && st.players[0].hand.length === 2, 'draw ends turn'); }
// bomb with defuse -> placement
{ let st = mk(3, {}, 1); rig(st, [['defuse'], ['cat0'], ['cat1']], ['bomb']); st = play(st, { type: 'draw', p: 0 });
  ok(st.phase === 'defuse' && st.players[0].hand.length === 0, 'Cuộn Len used'); invariant(st, 'defuse');
  ok(!BC.check(st, { type: 'draw', p: 0 }).ok, 'must place before anything else');
  st = play(st, { type: 'place', p: 0, pos: 0 }); ok(st.cards[st.deck[st.deck.length - 1]].k === 'bomb' && st.cur === 1, 'bomb placed on top, turn passes');
  ok(st.know[0][0] === 'bomb' && st.know[1].length === 0, 'only the placer knows the spot'); invariant(st, 'placed'); }
// bomb without defuse -> eliminated, last one wins
{ let st = mk(2, {}, 1); rig(st, [['cat0'], ['cat1']], ['bomb']); st = play(st, { type: 'draw', p: 0 });
  ok(st.players[0].out && st.phase === 'over' && st.winner === 1, 'explode and last survivor wins'); }
{ let st = mk(3, {}, 1); rig(st, [['cat0'], ['cat1'], ['cat2']], ['bomb']); st = play(st, { type: 'draw', p: 0 });
  ok(st.players[0].out && st.phase === 'turn' && st.cur === 1, 'elimination passes turn'); invariant(st, 'elim'); }
// attack + stacking
{ let st = mk(3, {}, 1); rig(st, [['attack', 'cat0'], ['attack', 'cat1'], ['cat2']], ['cat3', 'cat4']);
  st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }); st = passAll(st);
  ok(st.cur === 1 && st.turns === 2, 'attack gives 2 turns');
  st = play(st, { type: 'play', p: 1, cards: [st.players[1].hand[0]] }); st = passAll(st);
  ok(st.cur === 2 && st.turns === 4, 'stacked attack gives remaining+2');
  st = play(st, { type: 'draw', p: 2 }); ok(st.cur === 2 && st.turns === 3, 'draw uses one of the turns'); }
// skip
{ let st = mk(3, {}, 1); rig(st, [['skip', 'cat0'], ['cat1'], ['cat2']], []); st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }); st = passAll(st);
  ok(st.cur === 1 && st.players[0].hand.length === 1, 'skip ends turn without drawing'); }
// favor
{ let st = mk(3, {}, 1); rig(st, [['favor'], ['cat1', 'nope'], ['cat2']], []);
  ok(!BC.check(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }).ok, 'favor needs target');
  st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]], target: 1 });
  ok(st.phase === 'react' && BC.waitingOn(st).join() === '1', 'only a Xù Lông holder can respond');
  st = play(st, { type: 'pass', p: 1 }); ok(st.phase === 'favor' && st.favor.to === 1, 'target chooses');
  const give = st.players[1].hand[0]; st = play(st, { type: 'give', p: 1, card: give });
  ok(st.players[0].hand.includes(give) && st.phase === 'turn' && st.cur === 0, 'favor gives chosen card'); }
// shuffle clears knowledge
{ let st = mk(3, {}, 1); rig(st, [['future', 'shuffle'], ['cat1'], ['cat2']], ['cat3', 'cat4', 'bomb']);
  st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }); st = passAll(st);
  ok(st.know[0].join() === 'cat3,cat4,bomb' && st.know[1].length === 0, 'Ria Tiên Tri shows top 3 only to user');
  const before = st.deck.slice();
  st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }); st = passAll(st);
  ok(st.know[0].length === 0 && st.deck.length === before.length, 'shuffle keeps cards, clears knowledge'); }
// nope / counter-nope
{ let st = mk(3, {}, 1); rig(st, [['attack', 'nope'], ['nope'], ['cat2']], []);
  st = play(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] });
  ok(BC.waitingOn(st).join() === '1', 'player can not block own card first');
  st = play(st, { type: 'nope', p: 1, card: st.players[1].hand[0] });
  ok(BC.waitingOn(st).join() === '0', 'original player may counter');
  let s2 = play(st, { type: 'pass', p: 0 }); ok(s2.cur === 0 && s2.phase === 'turn', 'noped attack has no effect');
  st = play(st, { type: 'nope', p: 0, card: st.players[0].hand[0] }); ok(st.phase === 'turn' && st.cur === 1 && st.turns === 2, 'counter-noped attack works'); }
// bomb & defuse cannot be noped / played
{ let st = mk(3, {}, 1); rig(st, [['defuse', 'nope'], ['nope'], ['cat2']], ['bomb']);
  ok(!BC.check(st, { type: 'play', p: 0, cards: [st.players[0].hand[0]] }).ok, 'Cuộn Len can not be played freely');
  ok(!BC.check(st, { type: 'play', p: 0, cards: [st.players[0].hand[1]] }).ok, 'Xù Lông can not be played alone');
  st = play(st, { type: 'draw', p: 0 }); ok(!BC.check(st, { type: 'nope', p: 1, card: st.players[1].hand[0] }).ok, 'defuse can not be noped'); }
// combos
{ let st = mk(3, {}, 1); rig(st, [['cat0', 'cat0'], ['skip', 'future'], ['cat2']], []);
  st = play(st, { type: 'play', p: 0, cards: st.players[0].hand.slice(), target: 1 }); st = passAll(st);
  ok(st.players[0].hand.length === 1 && st.players[1].hand.length === 1, 'pair steals a random card'); }
{ let st = mk(3, { combos: 'full' }, 1); rig(st, [['cat1', 'cat1', 'cat1'], ['skip', 'defuse'], ['cat2']], []);
  st = play(st, { type: 'play', p: 0, cards: st.players[0].hand.slice(), target: 1, named: 'defuse' }); st = passAll(st);
  ok(st.players[0].hand.some((id) => st.cards[id].k === 'defuse'), 'triple takes named card'); }
{ let st = mk(3, { combos: 'pairs' }, 1); rig(st, [['cat1', 'cat1', 'cat1'], ['skip'], ['cat2']], []);
  ok(!BC.check(st, { type: 'play', p: 0, cards: st.players[0].hand.slice(), target: 1, named: 'skip' }).ok, 'triple off in pairs mode'); }
{ let st = mk(3, { combos: 'full' }, 1); rig(st, [['cat0', 'cat1', 'cat2', 'cat3', 'skip'], ['skip'], ['cat2']], []);
  st.discard = [st.cards.find((c) => c.k === 'defuse' && !st.players.some((p) => p.hand.includes(c.id))).id]; st.deck = st.deck.filter((id) => id !== st.discard[0]); st.removed = st.removed.filter((id) => id !== st.discard[0]);
  st = play(st, { type: 'play', p: 0, cards: st.players[0].hand.slice() }); st = passAll(st);
  ok(st.phase === 'pick', 'five different -> pick from discard');
  st = play(st, { type: 'pick', p: 0, card: st.pick.options[0] }); ok(st.players[0].hand.some((id) => st.cards[id].k === 'defuse'), 'picked Cuộn Len back'); }
// hidden information: views never contain other hands or deck order
{ const st = mk(4, {}, 99); const v = BC.view(st, 0);
  const others = new Set(st.players.slice(1).flatMap((p) => p.hand));
  ok(!('deck' in v) && v.hand.every((c) => !others.has(c.id)), 'view hides opponents and deck');
  ok(JSON.stringify(v).indexOf('"players"') < 0, 'view has no raw players'); }

// soak
const diffs = ['easy', 'normal', 'hard', 'expert']; const pers = TT.PERSONALITIES.map((p) => p.id);
const N = +(process.env.N || 1500); let fin = 0; let stuck = 0; let illegal = 0; let maxSteps = 0; const wins = {}; const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const R = TT.core.makeRng(300 + g); const n = 2 + (g % 4);
  let st = mk(n, { combos: g % 2 ? 'full' : 'pairs' }, 7000 + g);
  const profs = Array.from({ length: n }, (_, i) => ({ diff: diffs[(i + g) % 4], pers: pers[(i * 2 + g) % 6] }));
  let steps = 0;
  while (st.phase !== 'over' && steps < 4000) {
    const w = BC.waitingOn(st);
    const p = w[Math.floor(R() * w.length)];
    // hidden info guard: bot only sees view
    let a = BOT.decide(BC.view(st, p), profs[p], R);
    let r = a ? BC.step(st, a) : { ok: false };
    if (!r.ok) { illegal++; if (illegal < 6) console.log('bot illegal', JSON.stringify(a), r.err, st.phase); r = BC.step(st, BC.legalActions(st, p)[0]); }
    if (!r.ok) { stuck++; break; }
    st = r.state; steps++;
    if (steps % 25 === 0) invariant(st, `g${g}s${steps}`);
  }
  invariant(st, 'end' + g);
  if (st.phase === 'over') { fin++; const d = profs[st.winner].diff; wins[d] = (wins[d] || 0) + 1; } else { stuck++; console.log('unfinished', g); }
  maxSteps = Math.max(maxSteps, steps);
}
console.log(`BC unit+soak: ${passes} checks passed, ${fails} failed`);
console.log(`soak: ${fin}/${N} finished, stuck=${stuck}, bot illegal=${illegal}, max steps=${maxSteps}, ${Date.now() - t0}ms`);
console.log('wins by difficulty (mixed tables, equal seats):', wins);
function league(level, games, opp) {
  let w = 0;
  for (let g = 0; g < games; g++) {
    const R = TT.core.makeRng(55 + g); let st = mk(4, { combos: 'full' }, 4000 + g);
    const seat = g % 4; const op = ['miso', 'mochi', 'tofu'];
    const profs = [0, 1, 2, 3].map((i) => (i === seat ? { diff: level, pers: 'pixel' } : { diff: opp, pers: op[i % 3] }));
    let s = 0;
    while (st.phase !== 'over' && s < 4000) { const ws = BC.waitingOn(st); const p = ws[0]; let r = BC.step(st, BOT.decide(BC.view(st, p), profs[p], R)); if (!r.ok) r = BC.step(st, BC.legalActions(st, p)[0]); st = r.state; s++; }
    if (st.winner === seat) w++;
  }
  return (w / games * 100).toFixed(1) + '%';
}
for (const lv of diffs) console.log(`win rate ${lv} vs 3 easy: ${league(lv, 600, 'easy')}  | vs 3 normal: ${league(lv, 600, 'normal')} (baseline 25%)`);
process.exitCode = fails || stuck ? 1 : 0;
