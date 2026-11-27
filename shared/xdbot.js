/* Xì dách bots: draw by risk of busting from the cards they cannot see; the banker settles likely-weak hands first. */
(function (G) {
  const TT = G.TT; const S = TT.std;
  function unseen(v, me) {
    const seen = new Set(); v.players.forEach((P) => P.hand.forEach((c) => { if (c !== '??') seen.add(c); }));
    return S.deck().filter((c) => !seen.has(c));
  }
  // chance that one more card keeps us at 21 or less (and, with 4 cards, gives ngũ linh)
  function safeChance(v, me) {
    const hand = v.players[me].hand; const pool = unseen(v, me); let ok = 0;
    for (const c of pool) if (TT.xd.points(hand.concat([c])) <= 21) ok++;
    return pool.length ? ok / pool.length : 0;
  }
  function decide(v, prof, R) {
    const diff = prof.diff || 'normal'; const W = (TT.persById(prof.pers) || {}).w || {};
    const me = v.me; const P = v.players[me]; const Rr = v.rules;
    if (v.phase === 'bet') {
      const mx = TT.xd.maxBet(v, me); const span = mx - Rr.minBet;
      const lean = 0.25 + (W.aggro || 0) - (W.caution || 0) + (W.chaos || 0) * (R() - 0.5);
      const amt = Rr.minBet + Math.round(span * Math.max(0, Math.min(1, lean + (R() - 0.5) * 0.3)) * 0.6);
      return { type: 'bet', p: me, amount: Math.max(Rr.minBet, Math.min(mx, amt)) };
    }
    const pts = TT.xd.points(P.hand); const n = P.hand.length;
    if (v.phase === 'play') {
      if (n >= 5 || pts > 21) return { type: 'stand', p: me };
      if (pts < Rr.playerNeed) return { type: 'hit', p: me };
      const safe = diff === 'easy' ? 0.5 + (R() - 0.5) * 0.4 : safeChance(v, me);
      const want = n === 4 ? 0.55 : pts <= 17 ? 0.62 : pts === 18 ? 0.8 : 0.95;
      const brave = (W.aggro || 0) * 0.15 - (W.caution || 0) * 0.15;
      return safe + brave > want ? { type: 'hit', p: me } : { type: 'stand', p: me };
    }
    // banker
    if (n < 5 && pts < Rr.bankerNeed) return { type: 'hit', p: me };
    const open = v.players.map((Q, i) => (i !== me && Q.st === 'stood' ? i : -1)).filter((i) => i >= 0);
    if (!open.length) return { type: 'stand', p: me };
    if (n >= 5) return { type: 'stand', p: me };
    if (pts >= 19) return { type: 'stand', p: me };
    // settle players who drew 3+ cards first (more of them have busted), then decide on drawing for the rest
    const risky = open.filter((i) => v.players[i].hand.length >= (diff === 'easy' ? 4 : 3));
    if (risky.length && diff !== 'easy') return { type: 'check', p: me, target: risky[0] };
    const safe = safeChance(v, me);
    if (pts <= 16 && safe > 0.5 - (W.aggro || 0) * 0.1) return { type: 'hit', p: me };
    if (pts === 17 && safe > 0.7) return { type: 'hit', p: me };
    return { type: 'stand', p: me };
  }
  TT.xdBot = { decide };
})(typeof window !== 'undefined' ? window : globalThis);
