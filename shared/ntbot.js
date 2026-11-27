/* Nối từ bots. Each bot "knows" a fixed share of the dictionary (a pseudo-random subset per game, seat and
   personality, so it stays consistent within a game) and recalls each word it knows with some chance per turn.
   easy: knows ~25%, recalls poorly, sometimes gives up. normal: ~50%. hard: ~80%, prefers trap words (the last
   syllable has few unused continuations). expert: everything, plays the tightest traps and never hands over an easy
   continuation. Bots never play a used or invalid word. */
(function (G) {
  const TT = G.TT;
  const KNOW = { easy: 0.25, normal: 0.5, hard: 0.8, expert: 1 };
  const RECALL = { easy: 0.55, normal: 0.7, hard: 0.82, expert: 0.9 };
  const QUIT = { easy: 0.06, normal: 0.02, hard: 0, expert: 0 };
  function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
  function knows(w, v, me, diff, pers) { const k = KNOW[diff] != null ? KNOW[diff] : 0.5; return k >= 1 || hash(w + '|' + v.salt + '|' + me + '|' + pers) < k; }
  // unused continuations of syllable s
  function open(s, used) { return TT.nt.freeAfter(s, used).length; }
  function decide(v, prof, R) {
    const E = TT.nt; const me = v.me; const diff = KNOW[prof && prof.diff] != null ? prof.diff : 'normal';
    const pers = (prof && prof.pers) || 'miso'; const W = (TT.persById && TT.persById(pers) ? TT.persById(pers).w : null) || {};
    const pass = { type: 'pass', p: me };
    if (v.phase !== 'play' || v.cur !== me) return pass;
    const used = new Set(v.used); const strict = v.rules.dict !== 'loose';
    let pool;
    if (v.need) pool = E.freeAfter(v.need, used);
    else { const S = E.index().STARTS; pool = []; for (let k = 0; k < 400 && pool.length < 60; k++) { const w = S[Math.floor(R() * S.length)]; if (!used.has(w) && !pool.includes(w)) pool.push(w); } }
    const known = pool.filter((w) => knows(w, v, me, diff, pers));
    // recall: each known word comes to mind with some chance; personalities nudge it
    const r = Math.max(0.2, Math.min(0.97, RECALL[diff] + (W.caution || 0) * 0.05 - (W.chaos || 0) * 0.08));
    const found = known.filter(() => R() < r);
    if (!found.length || R() < QUIT[diff]) return pass;
    if (!v.need) { // opening move: something easy to follow for weak bots, a tight one for strong ones
      found.sort((a, b) => open(E.last(b), used) - open(E.last(a), used));
      return { type: 'word', p: me, w: diff === 'expert' || diff === 'hard' ? found[Math.floor(R() * Math.min(3, found.length))] : found[0] };
    }
    if (diff === 'easy') return { type: 'word', p: me, w: found[Math.floor(R() * found.length)] };
    // score = continuations the next player can use (fewer = nastier). In strict mode a word with none just restarts
    // the chain (no penalty), so it is a neutral move, not a trap.
    const after = new Set(used);
    const score = (w) => { after.add(w); const c = open(E.last(w), after); after.delete(w); return c === 0 ? (strict ? 40 : -1) : c; };
    if (diff === 'normal') { // mostly random, sometimes a cheap trap
      if (R() < 0.25 + (W.aggro || 0) * 0.3) { let best = found[0]; let bs = Infinity; for (const w of found) { const s = score(w); if (s < bs) { bs = s; best = w; } } return { type: 'word', p: me, w: best }; }
      return { type: 'word', p: me, w: found[Math.floor(R() * found.length)] };
    }
    const scored = found.map((w) => ({ w, s: score(w) + (W.chaos || 0) * R() * 6 }));
    if (diff === 'hard') { // prefers traps, not always the tightest
      scored.sort((a, b) => a.s - b.s);
      const top = scored.slice(0, R() < 0.7 + (W.aggro || 0) * 0.2 ? 2 : Math.max(2, Math.ceil(scored.length / 2)));
      return { type: 'word', p: me, w: top[Math.floor(R() * top.length)].w };
    }
    // expert: the tightest trap; between equals, the one where the reply's nastiest trap still leaves the most words back
    let best = null; let bs = Infinity;
    for (const x of scored) {
      let s = x.s;
      if (s > 0 && s <= 4) { const u2 = new Set(used); u2.add(x.w); const reps = E.freeAfter(E.last(x.w), u2); let least = 30; for (const y of reps) { u2.add(y); least = Math.min(least, open(E.last(y), u2)); u2.delete(y); } s += (30 - least) / 100; }
      if (s < bs || (s === bs && R() < 0.5)) { bs = s; best = x.w; }
    }
    return { type: 'word', p: me, w: best };
  }
  // thinking delay for a bot (ms, before the speed factor): fits inside the turn clock, sometimes close to it
  function think(st, p, diff, R) {
    const T = (st.rules.timer || 15) * 1000;
    const base = { easy: 0.3, normal: 0.24, hard: 0.18, expert: 0.13 }[diff] || 0.24;
    const late = { easy: 0.2, normal: 0.14, hard: 0.06, expert: 0.03 }[diff] || 0.1;
    let ms = R() < late ? T * (0.7 + R() * 0.16) : T * base * (0.55 + R() * 0.9) + 700;
    if (!st.need) ms += 600;
    return Math.max(800, Math.min(T * 0.86, ms));
  }
  TT.ntBot = { decide, think, knows, KNOW };
})(typeof window !== 'undefined' ? window : globalThis);
