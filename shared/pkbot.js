/* Poker bots: Monte Carlo equity against the live opponents, pot odds, a little personality. Reads only view(). */
(function (G) {
  const TT = G.TT; const S = TT.std;
  const SIMS = { easy: 50, normal: 160, hard: 320, expert: 500 };
  const NOISE = { easy: 0.16, normal: 0.07, hard: 0.04, expert: 0.025 };
  function equity(v, me, sims, R) {
    const known = new Set(v.players[me].hole.concat(v.board));
    const pool = S.deck().filter((c) => !known.has(c));
    const opps = v.players.map((P, i) => (i !== me && !P.out && !P.folded ? i : -1)).filter((i) => i >= 0).length;
    if (!opps) return 1;
    let win = 0;
    const d = pool.slice();
    for (let s = 0; s < sims; s++) {
      // partial shuffle: we need 2*opps + (5 - board) cards
      const need = 2 * opps + 5 - v.board.length;
      for (let i = 0; i < need; i++) { const j = i + Math.floor(R() * (d.length - i)); const t = d[i]; d[i] = d[j]; d[j] = t; }
      let k = 0; const board = v.board.concat(d.slice(k, k + 5 - v.board.length)); k += 5 - v.board.length;
      const mine = S.evaluate(v.players[me].hole.concat(board)).score;
      let best = 0;
      for (let o = 0; o < opps; o++) { const sc = S.evaluate([d[k], d[k + 1]].concat(board)).score; k += 2; if (sc > best) best = sc; }
      if (mine > best) win += 1; else if (mine === best) win += 0.5;
    }
    return win / sims;
  }
  function decide(v, prof, R) {
    const me = v.cur; const P = v.players[me]; const diff = prof.diff || 'normal'; const W = (TT.persById(prof.pers) || {}).w || {};
    const pot = v.players.reduce((a, q) => a + q.total, 0);
    const need = v.toCall - P.bet; const max = P.bet + P.stack;
    let eq = equity(v, me, SIMS[diff] || 160, R) + (R() - 0.5) * 2 * (NOISE[diff] || 0.07);
    const opps = v.players.filter((q, i) => i !== me && !q.out && !q.folded).length;
    const aggro = (W.aggro || 0) + (W.chaos || 0) * (R() - 0.5) * 2 - (W.caution || 0);
    // value of a fair share against this many players
    const fair = 1 / (opps + 1);
    const odds = need > 0 ? need / (pot + need) : 0;
    const strong = eq > Math.min(0.85, fair + 0.28 - aggro * 0.1);
    const good = eq > fair + 0.08 - aggro * 0.08;
    const canRaise = !P.capped && max > v.toCall;
    const raiseTo = (frac) => { const mn = Math.min(max, v.toCall + v.minRaise); let to = v.toCall + Math.round((pot + need) * frac); to = Math.max(mn, Math.min(max, to)); return { type: 'raise', p: me, to }; };
    if (diff === 'easy') { // loose and passive
      if (need <= 0) return canRaise && eq > 0.7 && R() < 0.5 ? raiseTo(0.5) : { type: 'check', p: me };
      return eq + 0.1 > odds || R() < 0.25 ? { type: 'call', p: me } : { type: 'fold', p: me };
    }
    // occasional bluff when checked to
    const bluff = (diff === 'hard' || diff === 'expert') && need <= 0 && v.board.length >= 3 && opps <= 2 && R() < 0.12 + aggro * 0.1;
    if (canRaise && (strong || bluff)) {
      if (strong && eq > 0.8 && P.stack <= pot * 1.2) return { type: 'raise', p: me, to: max };
      const r = raiseTo(strong ? 0.6 + R() * 0.4 : 0.5);
      if (need <= 0 || R() < 0.75) return r;
    }
    if (need <= 0) return canRaise && good && R() < 0.35 + aggro * 0.2 ? raiseTo(0.4) : { type: 'check', p: me };
    // pay off when the price is right; big calls need more
    const commit = need / Math.max(1, P.stack + P.bet);
    const margin = (diff === 'expert' ? 0.0 : 0.03) + commit * 0.12;
    if (eq > odds + margin) return { type: 'call', p: me };
    return { type: 'fold', p: me };
  }
  TT.pkBot = { decide, equity };
})(typeof window !== 'undefined' ? window : globalThis);
