/* Tiến lên bots. Reads only view(). Four levels:
   easy: lowest legal play, passes at random. normal: groups its hand greedily and plays whole groups.
   hard: splits the hand into the fewest plays (exact search over rank counts), saves 2s and bombs, chops when an
   opponent is close to going out. expert: hard + remembers every card played, knows which plays nobody can beat,
   counts opponents' cards and leads unbeatable plays when they run low. */
(function (G) {
  const TT = G.TT;
  const T = () => TT.tl;
  const ZERO = () => 0.5; let SIM_HARD = true;
  let EXB = 0.35; let MC_MINE = 13; let MC_ALL = 52; let MC_K = 5; let MC_SIMS = 12; let MC_MS = 9; let MC_HARD = 14;
  // ---------- hand planner: fewest plays, over rank counts ----------
  // memo: rank-count key -> cost * 64 + choice (type code * 14 + length), small numbers only
  const memo = new Map();
  const P5 = []; { let x = 1; for (let i = 0; i < 13; i++) { P5.push(x); x *= 5; } }
  const TYPES = ['single', 'pair', 'triple', 'quad', 'straight', 'dt'];
  const keyOf = (cnt) => { let key = 0; for (let i = 0; i < 13; i++) key += cnt[i] * P5[i]; return key; };
  function take(cnt, r, ty, len, sign) {
    if (ty === 4) for (let x = r; x < r + len; x++) cnt[x] -= sign;
    else if (ty === 5) for (let x = r; x < r + len / 2; x++) cnt[x] -= 2 * sign;
    else cnt[r] -= len * sign;
  }
  // cheapest split of rank counts into plays (fewest plays, then fewer low singles, bombs kept)
  function best(cnt, key) {
    if (key === 0) return 0;
    const hit = memo.get(key); if (hit !== undefined) return hit;
    let r = 0; while (!cnt[r]) r++;
    let bc = Infinity; let bch = -1;
    const tryIt = (ty, len, pen) => {
      take(cnt, r, ty, len, 1); const sub = Math.floor(best(cnt, keyOf(cnt)) / 128) / 1000 - 10; take(cnt, r, ty, len, -1);
      const cost = 1 + pen + sub; if (cost < bc - 1e-9) { bc = cost; bch = ty * 14 + len; }
    };
    tryIt(0, 1, r === 12 ? 0 : r < 8 ? 0.12 + (8 - r) * 0.02 : 0);
    if (cnt[r] >= 2) tryIt(1, 2, r < 6 ? 0.04 : 0);
    if (cnt[r] >= 3) tryIt(2, 3, 0);
    if (cnt[r] === 4) tryIt(3, 4, -0.35);
    if (r <= 9) {
      let e = r + 1; while (e <= 11 && cnt[e] >= 1) { if (e - r + 1 >= 3) tryIt(4, e - r + 1, -0.02 * (e - r + 1)); e++; }
      if (cnt[r] >= 2) { let f = r + 1; while (f <= 11 && cnt[f] >= 2) { if (f - r + 1 >= 3) tryIt(5, (f - r + 1) * 2, -0.3); f++; } }
    }
    if (memo.size > 400000) memo.clear();
    const out = Math.round((bc + 10) * 1000) * 128 + bch; memo.set(key, out);
    return out;
  }
  const costOf = (cnt) => { const k = keyOf(cnt); return k ? Math.floor(best(cnt, k) / 128) / 1000 - 10 : 0; };
  // cost + the plan (list of [type, rank, len])
  function plan(cnt0) {
    const cnt = cnt0.slice(); const cost = costOf(cnt); const items = [];
    for (let key = keyOf(cnt); key; key = keyOf(cnt)) {
      const ch = best(cnt, key) % 128; let r = 0; while (!cnt[r]) r++;
      const ty = Math.floor(ch / 14); const len = ch % 14; items.push([TYPES[ty], r, len]); take(cnt, r, ty, len, 1);
    }
    return { cost, items };
  }
  function counts(hand) { const c = new Array(13).fill(0); hand.forEach((x) => c[T().rk(x)]++); return c; }
  const planCost = (hand) => costOf(counts(hand));
  // turn a rank plan into real cards: runs take the lowest suits first, singles end up with what is left
  function realize(hand, items) {
    const by = []; for (let r = 0; r < 13; r++) by.push([]);
    T().sortHand(hand).forEach((c) => by[T().rk(c)].push(c));
    const order = items.map((it, i) => [it, i]).sort((a, b) => rankOrd(a[0]) - rankOrd(b[0]));
    const out = new Array(items.length);
    for (const [[type, r, len], i] of order) {
      const cards = [];
      if (type === 'straight') for (let x = r; x < r + len; x++) cards.push(by[x].shift());
      else if (type === 'dt') for (let x = r; x < r + len / 2; x++) cards.push(by[x].shift(), by[x].shift());
      else for (let k = 0; k < len; k++) cards.push(by[r].shift());
      out[i] = cards;
    }
    return out;
  }
  function rankOrd(it) { return { dt: 0, straight: 1, quad: 2, triple: 3, pair: 4, single: 5 }[it[0]]; }
  const minus = (hand, cards) => hand.filter((c) => !cards.includes(c));

  // ---------- helpers ----------
  function info(v, me) {
    const opps = v.players.map((Q, i) => (i !== me && !Q.out ? i : -1)).filter((i) => i >= 0);
    const n = opps.map((i) => v.players[i].hand.length);
    return { opps, minOpp: n.length ? Math.min(...n) : 13, maxOpp: n.length ? Math.max(...n) : 0 };
  }
  function legalPlays(v, me) {
    const hand = v.players[me].hand; const t = v.table;
    const L = [];
    for (const cards of T().gen(hand)) {
      const c = T().combo(cards); if (!c) continue;
      if (t) { if (!T().beats(t.c, c, v.rules, t.chop)) continue; }
      else if (v.first && !cards.includes(v.first)) continue;
      L.push({ cards, c });
    }
    return L;
  }
  const play = (me, cards) => ({ type: 'play', p: me, cards });
  const pass = (me) => ({ type: 'pass', p: me });
  const has2 = (cards) => cards.filter((c) => c[0] === '2').length;
  const low = (a, b) => a.c.top - b.c.top || a.c.n - b.c.n;

  // ---------- easy ----------
  function easy(v, me, R) {
    const L = legalPlays(v, me);
    if (v.table && (!L.length || R() < 0.28)) return pass(me);
    L.sort(low); return play(me, L[0].cards);
  }

  // ---------- normal: greedy groups, plays whole groups ----------
  function groups(hand) {
    const by = []; for (let r = 0; r < 13; r++) by.push([]);
    T().sortHand(hand).forEach((c) => by[T().rk(c)].push(c));
    const out = [];
    for (let r = 0; r < 13; r++) if (by[r].length === 4) { out.push(by[r]); by[r] = []; }
    for (;;) { // longest straight first
      let best = null;
      for (let r = 0; r <= 9; r++) { let e = r; while (e <= 11 && by[e].length) e++; if (e - r >= 3 && (!best || e - r > best[1] - best[0])) best = [r, e]; }
      if (!best) break;
      const s = []; for (let x = best[0]; x < best[1]; x++) s.push(by[x].shift()); out.push(s);
    }
    for (let r = 0; r < 13; r++) { if (by[r].length >= 2) out.push(by[r].splice(0, by[r].length)); }
    for (let r = 0; r < 13; r++) for (const c of by[r]) out.push([c]);
    return out;
  }
  function normal(v, me, R, W) {
    const hand = v.players[me].hand; const L = legalPlays(v, me); const I = info(v, me);
    const G = groups(hand); const isGroup = (cards) => G.some((g) => g.length === cards.length && g.every((c) => cards.includes(c)));
    if (!v.table) {
      let C = G.map((cards) => ({ cards, c: T().combo(cards) })).filter((x) => x.c && (!v.first || x.cards.includes(v.first)));
      if (!C.length) C = L.slice();
      const weak = C.filter((x) => !T().isBomb(x.c) && x.c.r !== 12);
      const pool = weak.length ? weak : C; pool.sort(low);
      if (I.minOpp === 1) { const multi = pool.filter((x) => x.c.n > 1); if (multi.length) return play(me, multi[0].cards); return play(me, pool[pool.length - 1].cards); }
      return play(me, pool[0].cards);
    }
    if (!L.length) return pass(me);
    L.sort(low);
    const whole = L.filter((x) => isGroup(x.cards) && x.c.r !== 12 && !T().isBomb(x.c));
    if (whole.length && R() > 0.06) return play(me, whole[0].cards);
    const urgent = I.minOpp <= 2 || v.players[v.table.by].hand.length <= 3;
    const chop = L.find((x) => T().isBomb(x.c));
    if (chop && (T().isHeo(v.table.c) || urgent)) return play(me, chop.cards);
    const two = L.find((x) => x.c.r === 12 && !T().isBomb(x.c));
    if (two && (urgent || R() < 0.35 + (W.aggro || 0))) return play(me, two.cards);
    if (urgent) { const any = L.filter((x) => !T().isBomb(x.c)); if (any.length) return play(me, any[0].cards); }
    if (L[0].c.type === 'single' && L[0].c.r < 10 && R() < 0.3) return play(me, L[0].cards); // break a group now and then
    return pass(me);
  }

  // ---------- hard / expert ----------
  function unseenOf(v, me) {
    const gone = new Set(v.players[me].hand.concat(v.played || []));
    return T().deck().filter((c) => !gone.has(c));
  }
  // expert: a play is "boss" when no combination left among the unseen cards (that an opponent could hold) beats it
  function bossCheck(v, me) {
    const unseen = unseenOf(v, me); const I = info(v, me);
    const maxTop = {}; const bombs = [];
    for (const cards of T().gen(unseen)) {
      if (cards.length > I.maxOpp) continue;
      const c = T().combo(cards); if (!c) continue;
      const k = c.type + c.n; if (!(k in maxTop) || c.top > maxTop[k]) maxTop[k] = c.top;
      if (T().isBomb(c)) bombs.push(c);
    }
    return (c) => !(c.top < (maxTop[c.type + c.n] != null ? maxTop[c.type + c.n] : -1)) && !bombs.some((o) => T().beats(c, o, v.rules, false) === 2);
  }
  // rough "nobody will beat this" for the hard bot, which does not count cards
  function strongGuess(c) {
    if (T().isBomb(c)) return true;
    if (c.type === 'single') return c.top >= 50; // 2♦ 2♥
    if (c.type === 'pair') return c.r >= 12 || (c.r === 11 && (c.top & 3) === 3);
    if (c.type === 'triple') return c.r >= 10;
    if (c.type === 'straight') return c.r === 11 && c.n >= 5;
    return false;
  }
  function smart(v, me, R, W, expert) {
    const hand = v.players[me].hand; const I = info(v, me); const L = legalPlays(v, me);
    const boss = expert ? bossCheck(v, me) : strongGuess;
    // expert scores what is left by plays needed, less a bonus for each play nobody can beat (each one wins a lead)
    const evalH = (h) => {
      if (!expert || !h.length) return planCost(h); const pl = plan(counts(h));
      const items = realize(h, pl.items); let b = 0; let weak = 0;
      for (const cards of items) { const c = T().combo(cards); if (c && boss(c)) b++; else weak++; }
      return pl.cost - EXB * b + (weak <= 1 && b > 0 ? -1 : 0);
    };
    const chaos = (W.chaos || 0) * 0.6; const caution = W.caution || 0; const aggro = W.aggro || 0;
    const P0 = plan(counts(hand)); const base = evalH(hand);
    // finishing move?
    const win = L.find((x) => x.cards.length === hand.length); if (win) return [{ a: play(me, win.cards), s: -99 }];
    if (!v.table) {
      const items = realize(hand, P0.items).map((cards) => ({ cards, c: T().combo(cards) })).filter((x) => x.c);
      let C = items.filter((x) => !v.first || x.cards.includes(v.first));
      if (!C.length) { // the required card is not in a planned play: the play containing it that keeps the rest best
        return L.map((x) => ({ a: play(me, x.cards), s: planCost(minus(hand, x.cards)) + x.c.top / 200 })).sort((a, b) => a.s - b.s);
      }
      // two plays left: lead the one that holds, then finish
      if (C.length === 2 && !v.first) { const b = C.find((x) => boss(x.c)); if (b) return [{ a: play(me, b.cards), s: -50 }]; }
      if (expert && !v.first) { const bs = C.filter((x) => boss(x.c)); if (bs.length >= C.length - 1 && bs.length) { bs.sort(low); return [{ a: play(me, bs[0].cards), s: -50 }]; } }
      const out = [];
      if (expert) { for (const x of L) if (!C.some((y) => y.cards.join() === x.cards.join())) C.push(Object.assign({ extra: true }, x)); }
      for (const x of C) {
        const c = x.c; const isB = boss(c);
        let s = c.top / 52 - 0.12 * (c.n - 1);
        if (c.r === 12 || T().isBomb(c)) s += 3;
        if (I.minOpp === 1 && c.type === 'single' && !isB) s += 5 + (51 - c.top) / 52;
        if (I.minOpp === 2 && c.type === 'pair' && !isB) s += 2;
        if (I.minOpp <= c.n - 1 && c.n >= 3) s -= 0.5; // they cannot answer a long play
        if (expert && isB && I.minOpp <= 3) s -= 1.5;
        s += (R() - 0.5) * chaos;
        if (x.extra) s += 1 + planCost(minus(hand, x.cards)) - P0.cost;
        out.push({ a: play(me, x.cards), s });
      }
      return out.sort((a, b) => a.s - b.s);
    }
    // following
    if (!L.length) return [{ a: pass(me), s: 0 }];
    const t = v.table; const owner = t.by; const ownerLeft = v.players[owner].hand.length;
    const danger = I.minOpp <= 2 || ownerLeft <= 3;
    let passS = base + 0.55 - aggro * 0.3 + caution * 0.2;
    if (ownerLeft <= 2) passS += 2.5; else if (I.minOpp <= 2) passS += 1.2; else if (ownerLeft <= 4) passS += 0.6;
    const out = [{ a: pass(me), s: passS }];
    for (const x of L) {
      const rest = minus(hand, x.cards); let s = evalH(rest);
      const twos = has2(x.cards); const bomb = T().isBomb(x.c);
      if (twos && !bomb) s += twos * (danger || base <= 3 ? 0.15 : 0.75 + caution * 0.4);
      if (bomb) s += T().isHeo(t.c) || T().isBomb(t.c) ? (danger ? 0 : 0.3) : (danger ? 0.2 : 1.5);
      if (expert && boss(x.c)) s -= base <= 4 ? 0.6 : 0.25;
      s += x.c.top / 520 + (R() - 0.5) * chaos;
      out.push({ a: play(me, x.cards), s });
    }
    return out.sort((a, b) => a.s - b.s);
  }

  // ---------- expert endgame: deal the unseen cards to the opponents many times and play it out ----------
  function simPolicy(S, i) {
    if (SIM_HARD) {
      const v = { players: S.hands.map((h, j) => ({ hand: h, out: S.out[j], passed: S.passed[j] })), table: S.table, first: S.first, rules: S.rules, phase: 'play', cur: i };
      const a = smart(v, i, ZERO, {}, false)[0].a; return a.type === 'play' ? a.cards : null;
    }
    const hand = S.hands[i]; const n = S.hands.length;
    let minOpp = 13; for (let j = 0; j < n; j++) if (j !== i && !S.out[j]) minOpp = Math.min(minOpp, S.hands[j].length);
    if (!S.table) {
      let G = groups(hand).map((cards) => ({ cards, c: T().combo(cards) })).filter((x) => x.c);
      if (S.first) { const g = G.find((x) => x.cards.includes(S.first)); return g ? g.cards : [S.first]; }
      if (G.length === 1) return G[0].cards;
      G.sort(low);
      if (minOpp === 1) { const multi = G.filter((x) => x.c.n > 1); return multi.length ? multi[0].cards : G[G.length - 1].cards; }
      const weak = G.filter((x) => x.c.r !== 12 && !T().isBomb(x.c));
      return (weak.length ? weak : G)[0].cards;
    }
    const L = [];
    for (const cards of T().gen(hand)) { const c = T().combo(cards); if (c && T().beats(S.table.c, c, S.rules, S.table.chop)) L.push({ cards, c }); }
    if (!L.length) return null;
    const win = L.find((x) => x.cards.length === hand.length); if (win) return win.cards;
    L.sort(low);
    const G = groups(hand); const whole = L.filter((x) => x.c.r !== 12 && !T().isBomb(x.c) && G.some((g) => g.length === x.cards.length && g.every((c) => x.cards.includes(c))));
    if (whole.length) return whole[0].cards;
    if (S.hands[S.table.by].length <= 2 || minOpp <= 1) return L[0].cards;
    return null;
  }
  function simGo(S, i, cards) {
    const n = S.hands.length;
    const next = (from, ok) => { for (let k = 1; k <= n; k++) { const j = (from + k) % n; if (ok(j)) return j; } return -1; };
    const round = (leader) => { S.table = null; S.passed.fill(false); S.cur = leader; };
    if (!cards) { S.passed[i] = true; }
    else {
      const c = T().combo(cards); const t = S.table;
      S.hands[i] = S.hands[i].filter((x) => !cards.includes(x)); S.first = null;
      S.table = { c, by: i, chop: !!t && T().isBomb(c) && (T().isHeo(t.c) || T().isBomb(t.c)) };
      if (!S.hands[i].length) { S.out[i] = true; S.order.push(i); if (S.mode === 'first' || S.out.filter((o) => !o).length <= 1) { S.done = true; return; } }
    }
    const owner = S.table ? S.table.by : i;
    const nx = next(i, (j) => !S.out[j] && !S.passed[j]);
    if (nx === owner && !S.out[owner]) round(owner);
    else if (nx < 0) round(next(owner, (j) => !S.out[j]));
    else S.cur = nx;
  }
  const clock = () => (G.performance && G.performance.now ? G.performance.now() : Date.now());
  // plays each candidate out against fresh guesses of the opponents' hands; stops at the time budget and keeps only
  // complete passes (every candidate played out on the same deal). Returns null when not even one pass fits.
  function rollouts(v, me, cands, R, sims) {
    const unseen = unseenOf(v, me);
    const opps = v.players.map((Q, i) => (i !== me && !Q.out ? i : -1)).filter((i) => i >= 0);
    const score = cands.map(() => 0); const t0 = clock(); const hard = t0 + MC_HARD; let done = 0;
    for (let s = 0; s < sims; s++) {
      if (s >= 1 && clock() - t0 > MC_MS) break;
      const d = unseen.slice();
      for (let k = d.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); const x = d[k]; d[k] = d[j]; d[j] = x; }
      const hands0 = v.players.map((Q, i) => (i === me ? Q.hand.slice() : []));
      let at = 0; for (const i of opps) { hands0[i] = T().sortHand(d.slice(at, at + v.players[i].hand.length)); at += v.players[i].hand.length; }
      const part = []; let late = false;
      for (const cd of cands) {
        const S = { hands: hands0.map((h) => h.slice()), out: v.players.map((Q) => !!Q.out), passed: v.players.map((Q) => !!Q.passed), table: v.table ? { c: v.table.c, by: v.table.by, chop: v.table.chop } : null,
          cur: me, order: (v.order || []).slice(), first: v.first, rules: v.rules, mode: v.rules.mode, done: false };
        simGo(S, me, cd.a.type === 'play' ? cd.a.cards : null);
        for (let g = 0; g < 160 && !S.done && !S.out[me]; g++) { if ((g & 7) === 7 && clock() > hard) { late = true; break; } const i = S.cur; simGo(S, i, simPolicy(S, i)); }
        if (late) break;
        let place = S.order.indexOf(me);
        if (place < 0) place = S.mode === 'first' ? 1 + S.hands[me].length / 14 : S.order.length + 0.5;
        part.push(place);
      }
      if (late) break;
      part.forEach((x, k) => { score[k] += x; }); done++;
    }
    return done ? score : null;
  }

  function decide(v, prof, R) {
    const me = v.me != null && v.me >= 0 ? v.me : v.cur;
    if (v.phase !== 'play' || v.cur !== me) return null;
    const diff = (prof && prof.diff) || 'normal'; const W = (TT.persById && prof ? (TT.persById(prof.pers) || {}).w : null) || {};
    if (diff === 'easy') return easy(v, me, R);
    if (diff === 'normal') return normal(v, me, R, W);
    const list = smart(v, me, R, W, diff === 'expert');
    if (diff === 'expert' && list.length > 1) {
      const cards = v.players.reduce((a, Q, i) => a + (Q.out ? 0 : Q.hand.length), 0);
      const mine = v.players[me].hand.length;
      if (mine <= MC_MINE && cards <= MC_ALL) {
        const cands = list.slice(0, MC_K); const sc = rollouts(v, me, cands, R, MC_SIMS);
        if (!sc) return list[0].a;
        let bi = 0; for (let k = 1; k < cands.length; k++) if (sc[k] < sc[bi] - 1e-9) bi = k;
        return cands[bi].a;
      }
    }
    return list[0].a;
  }
  // the board's "Gợi ý": what a strong player would play here (null = better to pass)
  function hint(v, me) {
    const R = () => 0.5; const L = smart(Object.assign({}, v, { me }), me, R, {}, true); const a = L[0] && L[0].a;
    return a && a.type === 'play' ? a.cards : null;
  }
  TT.tlBot = { set SIMH(x) { SIM_HARD = x; }, set EXB(x) { EXB = x; }, set MC(o) { [MC_MINE, MC_ALL, MC_K, MC_SIMS, MC_MS = 9, MC_HARD = 14] = o; }, decide, hint, plan: (hand) => plan(counts(hand)), legalPlays };
})(typeof window !== 'undefined' ? window : globalThis);
