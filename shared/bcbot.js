/* Boom Cats bots. Input: TT.bc.view(state, p) only. */
(function (G) {
  const TT = G.TT;
  const BC = TT.bc;
  const VALUE = { defuse: 100, nope: 40, attack: 35, skip: 30, future: 22, shuffle: 18, favor: 16, cat: 5 };
  const DIFF = {
    easy: { nopeP: 0.25, noise: 0.25 },
    normal: { nopeP: 0.7, noise: 0.1 },
    hard: { nopeP: 0.9, noise: 0.04 },
    expert: { nopeP: 0.95, noise: 0.01 },
  };
  const has = (v, k) => v.hand.find((c) => c.k === k);
  const W = (prof) => TT.persById(prof.pers).w;

  // Estimated probability the next draw is a Mèo Bùm, using only own knowledge + public log
  function risk(v, prof) {
    if (v.know.length && v.know[0] != null) return v.know[0] === 'bomb' ? 1 : 0;
    let r = v.bombsLeft / Math.max(1, v.deckSize);
    if (prof.diff === 'hard' || prof.diff === 'expert') {
      // someone just defused and tucked the bomb back; with no draw since, players tend to put it near the top
      for (let i = v.pub.length - 1; i >= 0; i--) {
        const e = v.pub[i];
        if (e.t === 'draw' || e.t === 'shuffle' || (e.t === 'play' && e.kind === 'shuffle')) break;
        if (e.t === 'placed' && e.p !== v.me) { r = Math.max(r, prof.diff === 'expert' ? 0.55 : 0.4); break; }
      }
      // known safe cards below the top shift the estimate a little
      const knownSafe = v.know.filter((k) => k && k !== 'bomb').length;
      if (knownSafe && v.know[0] == null) r = v.bombsLeft / Math.max(1, v.deckSize - knownSafe);
    }
    return Math.min(1, r);
  }
  function defuseProb(v, q) {
    // each player starts with one Cuộn Len; extras may have been drawn (unknown)
    const used = v.used[q].defuse;
    return used === 0 ? 0.85 : 0.2;
  }
  function richestTarget(v, prof, rand) {
    const ts = [];
    for (let i = 0; i < v.n; i++) if (i !== v.me && !v.out[i] && v.counts[i] > 0) ts.push(i);
    if (!ts.length) return null;
    if (prof.diff === 'easy') return rand.pick(ts);
    let best = ts[0]; let bs = -1;
    for (const t of ts) {
      const s = v.counts[t] + (prof.diff !== 'normal' ? defuseProb(v, t) * 3 : 0) + rand() * 0.5;
      if (s > bs) { bs = s; best = t; }
    }
    return best;
  }
  function catGroups(v) {
    const g = {};
    for (const c of v.hand) if (c.k === 'cat') (g[c.cat] = g[c.cat] || []).push(c.id);
    return g;
  }
  function nextAliveFromView(v, from) {
    for (let s = 1; s <= v.n; s++) { const i = (from + s) % v.n; if (!v.out[i]) return i; }
    return from;
  }

  function decideTurn(v, prof, rand) {
    const D = DIFF[prof.diff] || DIFF.normal; const w = W(prof);
    const r = risk(v, prof);
    const def = has(v, 'defuse');
    const chaos = rand() < D.noise + w.chaos * 0.3;
    if (prof.diff === 'easy' || chaos) {
      if (v.know[0] === 'bomb') { const e = has(v, 'skip') || has(v, 'attack') || has(v, 'shuffle'); if (e) return { type: 'play', p: v.me, cards: [e.id] }; }
      if (rand() < 0.3) {
        const opts = v.hand.filter((c) => ['attack', 'skip', 'favor', 'shuffle', 'future'].includes(c.k));
        if (opts.length) { const c = rand.pick(opts); const a = { type: 'play', p: v.me, cards: [c.id] }; if (c.k === 'favor') { a.target = richestTarget(v, prof, rand); if (a.target == null) return { type: 'draw', p: v.me }; } return a; }
      }
      return { type: 'draw', p: v.me };
    }
    const danger = def ? 0.42 - w.caution * 0.15 : 0.16 - w.caution * 0.08;
    const knownBomb = v.know[0] === 'bomb';
    const unknownTop = !(v.know.length && v.know[0] != null);
    // 1) see ahead when uncertain and somewhat risky
    const fut = has(v, 'future');
    if (fut && unknownTop && r > (def ? 0.22 : 0.1) - w.caution * 0.05) return { type: 'play', p: v.me, cards: [fut.id] };
    // 2) steal a Cuộn Len if we lack one
    if (!def) {
      const g = catGroups(v);
      for (const k in g) {
        if (g[k].length >= 3 && v.rules.combos === 'full') {
          const t = richestTarget(v, prof, rand); if (t != null) return { type: 'play', p: v.me, cards: g[k].slice(0, 3), target: t, named: 'defuse' };
        }
      }
      if (v.rules.combos === 'full' && v.discard.some((c) => c.k === 'defuse')) {
        const uniq = {};
        for (const c of v.hand) if (c.k !== 'defuse' && c.k !== 'bomb' && !uniq[BC.kindKey(c)]) uniq[BC.kindKey(c)] = c;
        const cs = Object.values(uniq).sort((a, b) => VALUE[a.k] - VALUE[b.k]);
        if (cs.length >= 5 && cs.slice(0, 5).reduce((s, c) => s + VALUE[c.k], 0) < 140) return { type: 'play', p: v.me, cards: cs.slice(0, 5).map((c) => c.id) };
      }
      for (const k in g) if (g[k].length >= 2) { const t = richestTarget(v, prof, rand); if (t != null) return { type: 'play', p: v.me, cards: g[k].slice(0, 2), target: t }; }
      const fav = has(v, 'favor');
      if (fav && w.hoard < 0.3) { const t = richestTarget(v, prof, rand); if (t != null) return { type: 'play', p: v.me, cards: [fav.id], target: t }; }
    } else if (w.hoard < 0.3) {
      // with a Cuộn Len in hand, still farm cards sometimes
      const g = catGroups(v);
      for (const k in g) if (g[k].length >= 2 && rand() < 0.6 + w.action * 0.4) { const t = richestTarget(v, prof, rand); if (t != null) return { type: 'play', p: v.me, cards: g[k].slice(0, 2), target: t }; }
      const fav = has(v, 'favor');
      if (fav && rand() < 0.3 + w.action) { const t = richestTarget(v, prof, rand); if (t != null) return { type: 'play', p: v.me, cards: [fav.id], target: t }; }
    }
    // 3) avoid the draw
    if (knownBomb || r > danger) {
      const atk = has(v, 'attack'); const sk = has(v, 'skip'); const sh = has(v, 'shuffle');
      const preferAttack = w.aggro > 0.2 || v.turns > 1;
      const e = preferAttack ? atk || sk : sk || atk;
      if (e) return { type: 'play', p: v.me, cards: [e.id] };
      if (knownBomb && sh) return { type: 'play', p: v.me, cards: [sh.id] };
    }
    // aggressive personalities attack when the next player looks weak
    const atk = has(v, 'attack');
    if (atk && (prof.diff === 'hard' || prof.diff === 'expert') && w.aggro + w.action > 0.3) {
      const nx = nextAliveFromView(v, v.me);
      if (defuseProb(v, nx) < 0.5 && r > 0.12) return { type: 'play', p: v.me, cards: [atk.id] };
    }
    if (w.action > 0.3 && rand() < 0.25) {
      const sk = has(v, 'shuffle'); if (sk && unknownTop) return { type: 'play', p: v.me, cards: [sk.id] };
    }
    return { type: 'draw', p: v.me };
  }

  function decidePlace(v, prof, rand) {
    const size = v.deckSize;
    if (prof.diff === 'easy') return { type: 'place', p: v.me, pos: rand.int(size + 1) };
    const nx = nextAliveFromView(v, v.me);
    const w = W(prof);
    // put it right on top for a next player who probably has no Cuộn Len, otherwise hide it
    const nxtWeak = defuseProb(v, nx) < 0.5;
    if ((nxtWeak || w.aggro > 0.2) && rand() < 0.75) return { type: 'place', p: v.me, pos: 0 };
    if (rand() < 0.35) return { type: 'place', p: v.me, pos: Math.min(size, 1) };
    return { type: 'place', p: v.me, pos: rand.int(size + 1) };
  }
  function decideGive(v, prof, rand) {
    const sorted = v.hand.slice().sort((a, b) => VALUE[a.k] - VALUE[b.k]);
    if (prof.diff === 'easy') return { type: 'give', p: v.me, card: rand.pick(v.hand).id };
    return { type: 'give', p: v.me, card: sorted[0].id };
  }
  function decidePick(v, prof, rand) {
    const opts = v.pickOptions.slice().sort((a, b) => VALUE[b.k] - VALUE[a.k]);
    return { type: 'pick', p: v.me, card: prof.diff === 'easy' ? rand.pick(opts).id : opts[0].id };
  }
  function decideReact(v, prof, rand) {
    const nope = has(v, 'nope');
    if (!nope || v.react.passed) return { type: 'pass', p: v.me };
    const D = DIFF[prof.diff] || DIFF.normal; const w = W(prof);
    const R = v.react;
    const mine = R.by === v.me; // someone blocked my card: counter if it mattered
    const effectLive = R.nopes % 2 === 0;
    let want = false;
    if (mine && !effectLive) want = ['attack', 'skip', 'triple', 'five'].includes(R.kind) || (R.kind === 'pair' && rand() < 0.5);
    else if (!mine && effectLive) {
      const nx = nextAliveFromView(v, R.by);
      if (R.target === v.me && ['favor', 'pair', 'triple'].includes(R.kind)) want = true;
      if (R.kind === 'attack' && nx === v.me) want = true;
      if (R.kind === 'triple' && R.target === v.me && R.named === 'defuse' && has(v, 'defuse')) want = true;
      if (R.kind === 'shuffle' && v.know[0] === 'bomb' && v.cur !== v.me) want = rand() < 0.3; // keep the trap
      if (w.aggro > 0.3 && rand() < 0.15) want = true;
    } else if (!mine && !effectLive) {
      // a Xù Lông is protecting me from someone's card that hit me? counter only if it hurts me
      const nx = nextAliveFromView(v, R.by);
      if (R.kind === 'skip' && R.by !== v.me && nx === v.me && v.cur === R.by) want = false;
    }
    if (want && rand() < D.nopeP + w.aggro * 0.1 - w.hoard * 0.1) return { type: 'nope', p: v.me, card: nope.id };
    return { type: 'pass', p: v.me };
  }

  function decide(v, prof, rand) {
    switch (v.phase) {
      case 'turn': return decideTurn(v, prof, rand);
      case 'defuse': return decidePlace(v, prof, rand);
      case 'favor': return decideGive(v, prof, rand);
      case 'pick': return decidePick(v, prof, rand);
      case 'react': return decideReact(v, prof, rand);
      default: return null;
    }
  }
  TT.bcBot = { decide, risk, DIFF };
})(typeof window !== 'undefined' ? window : globalThis);
