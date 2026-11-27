/* Color Clash bots. Input: TT.cc.view(state, p) only (no hidden info). */
(function (G) {
  const TT = G.TT;
  const CC = TT.cc;
  const DIFF = {
    easy: { declare: 0.65, catchP: 0.3, jumpP: 0.25, noise: 6 },
    normal: { declare: 0.92, catchP: 0.6, jumpP: 0.55, noise: 2.5 },
    hard: { declare: 0.98, catchP: 0.85, jumpP: 0.8, noise: 1 },
    expert: { declare: 1, catchP: 0.95, jumpP: 0.9, noise: 0.4 },
  };
  const isWild = (c) => c.k === 'wild' || c.k === 'w4' || c.k === 'swap';

  function colorCounts(hand) {
    const m = { r: 0, y: 0, g: 0, b: 0 };
    for (const c of hand) if (c.c) m[c.c]++;
    return m;
  }
  // Colors a player seems to lack: they drew/passed while that color was active (public info)
  function lackedColors(v, who) {
    const lack = {};
    for (const e of v.pub) {
      if (e.p !== who) continue;
      if (e.t === 'pass') lack[e.color] = (lack[e.color] || 0) + 1;
      if (e.t === 'play' && lack[e.color]) lack[e.color] = Math.max(0, lack[e.color] - 1);
    }
    return lack;
  }
  function bestColor(v, prof, rand, excludeId) {
    const hand = v.hand.filter((c) => c.id !== excludeId);
    const cnt = colorCounts(hand);
    let best = null; let bs = -1e9;
    const nxt = CC.nextIdx({ players: new Array(v.n), dir: v.dir }, v.me, 1);
    const lack = prof.diff === 'hard' || prof.diff === 'expert' ? lackedColors(v, nxt) : {};
    for (const c of CC.COLORS) {
      let s = cnt[c] * 3 + (lack[c] || 0) * 2.5;
      if (prof.diff === 'easy') s = rand() * 4;
      s += rand() * 0.5;
      if (s > bs) { bs = s; best = c; }
    }
    return best;
  }
  function pickTarget(v, prof, rand) {
    const others = [];
    for (let i = 0; i < v.n; i++) if (i !== v.me) others.push(i);
    if (prof.diff === 'easy') return rand.pick(others);
    // swap with the smallest hand
    return others.reduce((a, b) => (v.counts[b] < v.counts[a] ? b : a));
  }

  // Probability the w4 player held a card of the previous color (estimate from unseen pool)
  function illegalProb(v) {
    const by = v.w4By; const col = v.w4PrevColor;
    if (by == null) return 0;
    const seen = new Set(v.hand.map((c) => c.id).concat(v.discard.map((c) => c.id)));
    const unseen = v.allCards.filter((c) => !seen.has(c.id));
    const f = unseen.filter((c) => c.c === col).length / Math.max(1, unseen.length);
    const h = v.counts[by];
    let p = 1 - Math.pow(1 - f, h);
    const lack = lackedColors(v, by);
    if (lack[col]) p *= 0.4;
    return p;
  }

  function scorePlay(v, prof, rand, a) {
    const w = TT.persById(prof.pers).w;
    const c = v.hand.find((x) => x.id === a.card);
    const hand = v.hand;
    const cnt = colorCounts(hand);
    const nxt = CC.nextIdx({ players: new Array(v.n), dir: v.dir }, v.me, 1);
    const threat = v.counts[nxt] <= 2;
    const minOpp = Math.min(...v.counts.filter((_, i) => i !== v.me));
    let s = 10;
    if (c.c) s += cnt[c.c] * 1.5;
    if (c.k === 'n') s += c.v * 0.25;
    if (isWild(c)) s -= 9 + w.hoard * 12 + w.caution * 6;
    if (c.k === 'w4') s -= 3;
    if (['skip', 'rev', 'd2', 'w4'].includes(c.k)) {
      s += w.action * 10;
      if (threat) s += 16 * (1 + w.aggro);
      else s -= w.hoard * 6;
      if (c.k === 'd2' || c.k === 'w4') s += w.aggro * 5;
    }
    if (c.k === 'swap' || (v.rules.sevenO && c.k === 'n' && c.v === 7)) {
      const t = a.target; s += (hand.length - 1 - v.counts[t]) * 3;
    }
    if (v.rules.sevenO && c.k === 'n' && c.v === 0) {
      const from = CC.nextIdx({ players: new Array(v.n), dir: -v.dir }, v.me, 1);
      s += (hand.length - 1 - v.counts[from]) * 2.5;
    }
    if (prof.diff === 'hard' || prof.diff === 'expert') {
      // one-ply lookahead: how playable is my remaining hand, how likely can the next player follow
      const col = a.color || c.c;
      const rest = hand.filter((x) => x.id !== c.id);
      const follow = rest.filter((x) => isWild(x) || x.c === col || (x.k === c.k && (x.k !== 'n' || x.v === c.v))).length;
      s += Math.min(follow, 3) * 2.2;
      const seen = new Set(hand.map((x) => x.id).concat(v.discard.map((x) => x.id)));
      const unseen = v.allCards.filter((x) => !seen.has(x.id));
      const f = unseen.filter((x) => isWild(x) || x.c === col || (x.k === c.k && (x.k !== 'n' || x.v === c.v))).length / Math.max(1, unseen.length);
      const lack = lackedColors(v, nxt);
      const pNext = (1 - Math.pow(1 - f, v.counts[nxt])) * (lack[col] ? 0.6 : 1);
      const skipsNext = ['skip', 'd2', 'w4'].includes(c.k) || (c.k === 'rev' && v.n === 2);
      if (!skipsNext) s -= pNext * (threat ? 14 : 5);
      if (isWild(c) && rest.length > 2 && !threat) s -= 6;
      if (rest.length === 1 && isWild(rest[0])) s += 5; // leave a wild as the last card
    }
    // keep a card in reserve with same colour as current option set
    s += (rand() - 0.5) * (DIFF[prof.diff].noise + w.chaos * 14);
    return s;
  }

  function decide(v, prof, rand) {
    const legal = legalFromView(v);
    if (!legal.length) return null;
    const D = DIFF[prof.diff] || DIFF.normal;
    if (v.phase === 'challenge') {
      if (prof.diff === 'easy') return { type: rand() < 0.25 ? 'challenge' : 'accept', p: v.me };
      const pr = illegalProb(v);
      const th = prof.diff === 'normal' ? 0.55 : 0.42;
      const w = TT.persById(prof.pers).w;
      return { type: pr > th - w.aggro * 0.15 + w.caution * 0.15 ? 'challenge' : 'accept', p: v.me };
    }
    const plays = legal.filter((a) => a.type === 'play' && v.cur === v.me);
    const other = legal.find((a) => a.type !== 'play');
    if (!plays.length) return other;
    if (prof.diff === 'expert') {
      const a = TT.ccExpert ? TT.ccExpert(v, prof, rand, plays, other) : null;
      if (a) return finalize(v, prof, rand, a, D);
    }
    // collapse colour variants: choose our colour, then score
    const cand = [];
    const seen = new Set();
    for (const a of plays) {
      const c = v.hand.find((x) => x.id === a.card);
      const key = a.card + ':' + (a.target == null ? '' : a.target);
      if (seen.has(key)) continue; seen.add(key);
      const a2 = Object.assign({}, a);
      if (CC.needsColor(c)) a2.color = bestColor(v, prof, rand, c.id);
      if (CC.needsTarget(v, c) && v.hand.length > 1) a2.target = a.target != null ? a.target : pickTarget(v, prof, rand);
      cand.push(a2);
    }
    // illegal-bluff guard: normal/hard never bluff a w4 when they hold the current colour (Nori sometimes does)
    const filtered = cand.filter((a) => {
      const c = v.hand.find((x) => x.id === a.card);
      if (c.k !== 'w4' || !v.rules.challenge) return true;
      const holdsColor = v.hand.some((x) => x.id !== c.id && x.c === v.color);
      if (!holdsColor) return true;
      if (prof.pers === 'nori' && rand() < 0.3) return true;
      return prof.diff === 'easy';
    });
    const pool = filtered.length ? filtered : cand;
    let best = null; let bs = -1e9;
    if (prof.diff === 'easy' && rand() < 0.55) best = rand.pick(pool);
    else for (const a of pool) { const s = scorePlay(v, prof, rand, a); if (s > bs) { bs = s; best = a; } }
    // stacking: sometimes prefer to just draw if hoarding (only when pending small)
    if (v.pending > 0 && TT.persById(prof.pers).w.hoard > 0.3 && v.pending <= 2 && rand() < 0.3 && other) return other;
    // a drawn card: occasionally keep a drawn wild
    if (v.drawn != null && other && isWild(v.hand.find((x) => x.id === best.card)) && TT.persById(prof.pers).w.hoard > 0.3 && v.hand.length > 3) return other;
    return finalize(v, prof, rand, best, D);
  }
  function finalize(v, prof, rand, a, D) {
    if (a.type === 'play') {
      a.declare = v.hand.length === 2 ? rand() < (prof.pers === 'miso' ? 1 : D.declare) : false;
    }
    return a;
  }
  // Out-of-turn reactions: catching a missed last-card call, jump-in, or calling late for ourselves
  function react(v, prof, rand) {
    const D = DIFF[prof.diff] || DIFF.normal;
    if (v.unsafe === v.me) return { type: 'declare', p: v.me };
    if (v.unsafe != null && v.rules.lastPenalty && rand() < D.catchP) return { type: 'catch', p: v.me, target: v.unsafe };
    if (v.rules.jumpIn && v.cur !== v.me && v.pending === 0 && v.phase === 'play') {
      const id = v.canPlayIds[0];
      if (id != null && rand() < D.jumpP) return { type: 'play', p: v.me, card: id, declare: v.hand.length === 2 };
    }
    return null;
  }
  // legal actions reconstructed from view (bot-safe)
  function legalFromView(v) {
    const out = [];
    if (v.phase === 'over') return out;
    if (v.phase === 'challenge') { if (v.cur === v.me) out.push({ type: 'accept', p: v.me }, { type: 'challenge', p: v.me }); return out; }
    for (const id of v.canPlayIds) {
      const c = v.hand.find((x) => x.id === id);
      const tg = CC.needsTarget(v, c) ? [...Array(v.n).keys()].filter((i) => i !== v.me) : [undefined];
      for (const t of tg) out.push({ type: 'play', p: v.me, card: id, color: CC.needsColor(c) ? 'r' : undefined, target: t });
    }
    if (v.cur === v.me) out.push(v.drawn != null ? { type: 'pass', p: v.me } : { type: 'draw', p: v.me });
    return out;
  }

  // ---------- Expert: determinized Monte Carlo rollouts ----------
  function fastPolicy(st, p, R) {
    if (st.phase === 'challenge') return { type: R() < 0.3 ? 'challenge' : 'accept', p };
    const hand = st.players[p].hand;
    let best = null; let bs = -1e9;
    for (const id of hand) {
      if (!CC.canPlay(st, p, id)) continue;
      const c = st.cards[id];
      let s = R() * 2 + (c.k === 'n' ? c.v * 0.1 : 1) - (c.k === 'w4' || c.k === 'wild' ? 5 : 0) + (c.c ? hand.filter((h) => st.cards[h].c === c.c).length * 0.8 : 0);
      if (s > bs) { bs = s; best = c; }
    }
    if (p !== st.cur) return null;
    if (!best) return st.drawn != null ? { type: 'pass', p } : { type: 'draw', p };
    const a = { type: 'play', p, card: best.id, declare: true };
    if (CC.needsColor(best)) { const m = { r: 0, y: 0, g: 0, b: 0 }; for (const id of hand) { const c = st.cards[id]; if (c.c) m[c.c]++; } a.color = Object.keys(m).sort((x, y) => m[y] - m[x])[0]; }
    if (CC.needsTarget(st, best)) { let t = (p + 1) % st.players.length; for (let i = 0; i < st.players.length; i++) if (i !== p && st.players[i].hand.length < st.players[t].hand.length) t = i; a.target = t; }
    return a;
  }
  function determinize(v, R) {
    const mine = new Set(v.hand.map((c) => c.id));
    const disc = v.discard.map((c) => c.id);
    const discSet = new Set(disc);
    const unseen = v.allCards.map((c) => c.id).filter((id) => !mine.has(id) && !discSet.has(id));
    for (let i = unseen.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = unseen[i]; unseen[i] = unseen[j]; unseen[j] = t; }
    const players = [];
    for (let i = 0; i < v.n; i++) {
      if (i === v.me) players.push({ name: '', hand: v.hand.map((c) => c.id) });
      else players.push({ name: '', hand: unseen.splice(0, v.counts[i]) });
    }
    return {
      game: 'cc', rng: Math.floor(R() * 1e9) | 1, rules: v.rules, cards: v.allCards, players, deck: unseen, discard: disc.slice(),
      cur: v.cur, dir: v.dir, color: v.color, pending: v.pending, pendKind: v.pendKind, phase: 'play', drawn: v.drawn,
      unsafe: null, w4: null, winner: null, turn: 0, actionId: 0, stats: players.map(() => ({ played: 0, drawn: 0, actions: 0 })), pub: [],
    };
  }
  function evalState(st, me) {
    if (st.phase === 'over') return st.winner === me ? 100 : 0;
    const mine = st.players[me].hand.length;
    const opp = Math.min(...st.players.filter((_, i) => i !== me).map((p) => p.hand.length));
    return 50 + (opp - mine) * 6;
  }
  // Expert: shortlist with the hard heuristic, then rerank by determinized full-game rollouts
  TT.ccExpert = function (v, prof, rand, plays, other) {
    const cand = [];
    const seen = new Set();
    for (const a of plays) {
      const c = v.hand.find((x) => x.id === a.card);
      const key = c.c + c.k + c.v + ':' + a.target;
      if (seen.has(key)) continue; seen.add(key);
      const a2 = Object.assign({}, a);
      if (CC.needsColor(c)) a2.color = bestColor(v, prof, rand, c.id);
      if (CC.needsTarget(v, c) && a2.target == null) a2.target = pickTarget(v, prof, rand);
      a2.h = scorePlay(v, Object.assign({}, prof, { diff: 'hard' }), rand, a2);
      cand.push(a2);
    }
    cand.sort((x, y) => y.h - x.h);
    const short = cand.slice(0, 3);
    if (short.length === 1) { delete short[0].h; return short[0]; }
    const K = TT.ccExpert.K || 60;
    let best = short[0]; let bs = -1e9;
    for (const a of short) {
      let tot = 0;
      for (let k = 0; k < K; k++) {
        const st = determinize(v, rand);
        const a2 = Object.assign({}, a); delete a2.h;
        if (!CC.check(st, a2).ok) { tot -= 50; continue; }
        CC.applyMut(st, a2);
        for (let d = 0; d < 400 && st.phase !== 'over'; d++) {
          const act = fastPolicy(st, st.cur, rand);
          if (!act || !CC.check(st, act).ok) break;
          CC.applyMut(st, act);
        }
        tot += evalState(st, v.me);
      }
      const s = tot / K + a.h * 0.4;
      if (s > bs) { bs = s; best = a; }
    }
    delete best.h;
    return best;
  };

  TT.ccBot = { decide, react, legalFromView, DIFF };
})(typeof window !== 'undefined' ? window : globalThis);
