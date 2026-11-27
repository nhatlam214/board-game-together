/* Poker: No-Limit Texas Hold'em, a session of hands. Pure engine, no DOM.
   Every seat starts with the same stack; blinds can rise every few hands; the session ends when one seat holds
   every chip, the hand limit is reached, or the table says so (action 'end' from the narrator, p = -1).
   Hidden: other seats' hole cards and the deck. */
(function (G) {
  const TT = G.TT; const core = TT.core; const S = TT.std;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_RULES = { stack: 200, sb: 2, bb: 4, hands: 20, blindUp: 6 };
  const LIMITS = [2, 8];
  function normRules(r) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    R.stack = Math.max(20, Math.min(100000, R.stack | 0)); R.bb = Math.max(2, R.bb | 0); R.sb = Math.max(1, Math.min(R.bb, R.sb | 0 || Math.floor(R.bb / 2)));
    R.hands = Math.max(0, Math.min(200, R.hands | 0)); R.blindUp = Math.max(0, Math.min(50, R.blindUp | 0));
    return R;
  }
  function create(cfg) {
    const R = normRules(cfg.rules);
    const st = {
      game: 'pk', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'bet', winner: -1,
      players: cfg.players.map((p) => ({ name: p.name, stack: R.stack, hole: [], bet: 0, total: 0, folded: false, allin: false, out: false, acted: false, capped: false, bust: 0 })),
      deck: [], board: [], dealer: -1, cur: -1, street: 'preflop', toCall: 0, minRaise: R.bb, sb: R.sb, bb: R.bb, handNo: 0, last: null, pub: [], bustSeq: 0, result: null,
    };
    st.dealer = core.rint(st, st.players.length);
    const ev = []; newHand(st, ev);
    return st;
  }
  const alive = (st) => st.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  const inHand = (st) => st.players.map((p, i) => (!p.out && !p.folded ? i : -1)).filter((i) => i >= 0);
  const canAct = (st) => inHand(st).filter((i) => !st.players[i].allin);
  function nextFrom(st, i, ok) { const n = st.players.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (ok(j)) return j; } return -1; }
  function pot(st) { return st.players.reduce((a, p) => a + p.total, 0); }
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 300) st.pub.splice(0, st.pub.length - 300); }
  function post(st, p, amt) { const P = st.players[p]; const a = Math.min(amt, P.stack); P.stack -= a; P.bet += a; P.total += a; if (P.stack === 0) P.allin = true; return a; }

  function newHand(st, ev) {
    const live = alive(st);
    if (live.length < 2 || (st.rules.hands && st.handNo >= st.rules.hands)) return endSession(st, ev);
    st.handNo++;
    if (st.rules.blindUp && st.handNo > 1 && (st.handNo - 1) % st.rules.blindUp === 0) { st.sb *= 2; st.bb *= 2; ev.push({ t: 'blinds', sb: st.sb, bb: st.bb }); pub(st, { t: 'blinds', sb: st.sb, bb: st.bb }); }
    st.players.forEach((P) => { P.hole = []; P.bet = 0; P.total = 0; P.folded = P.out; P.allin = false; P.acted = false; P.capped = false; });
    st.board = []; st.street = 'preflop';
    st.deck = core.shuffle(st, S.deck());
    st.dealer = nextFrom(st, st.dealer, (j) => !st.players[j].out);
    const heads = live.length === 2;
    const sbP = heads ? st.dealer : nextFrom(st, st.dealer, (j) => !st.players[j].out);
    const bbP = nextFrom(st, sbP, (j) => !st.players[j].out);
    for (let r = 0; r < 2; r++) for (const i of live) st.players[i].hole.push(st.deck.pop());
    post(st, sbP, st.sb); post(st, bbP, st.bb);
    st.toCall = st.bb; st.minRaise = st.bb; st.sbP = sbP; st.bbP = bbP;
    st.cur = nextFrom(st, bbP, (j) => !st.players[j].out && !st.players[j].folded && !st.players[j].allin);
    ev.push({ t: 'hand', n: st.handNo, dealer: st.dealer, sb: sbP, bb: bbP, sbAmt: st.sb, bbAmt: st.bb });
    pub(st, { t: 'hand', n: st.handNo, dealer: st.dealer });
    settleIfDone(st, ev);
  }
  function endSession(st, ev) {
    st.phase = 'over'; st.cur = -1;
    const order = st.players.map((p, i) => i).sort((a, b) => st.players[b].stack - st.players[a].stack || st.players[b].bust - st.players[a].bust);
    st.winner = order[0]; st.result = { order, chips: st.players.map((p) => p.stack) };
    ev.push({ t: 'over', winner: st.winner }); pub(st, { t: 'over', winner: st.winner });
  }
  // after any action: move on to the next player, street, showdown or hand
  function settleIfDone(st, ev) {
    if (st.phase !== 'bet') return;
    const live = inHand(st);
    if (live.length === 1) { award(st, ev, [[live[0]]], false); return; }
    const acting = canAct(st);
    const roundDone = acting.every((i) => st.players[i].acted && st.players[i].bet === st.toCall) && (acting.length > 0 || true);
    if (!roundDone && !(acting.length === 1 && st.players[acting[0]].bet >= st.toCall)) {
      if (st.cur < 0 || st.players[st.cur].folded || st.players[st.cur].allin || (st.players[st.cur].acted && st.players[st.cur].bet === st.toCall)) st.cur = nextFrom(st, st.cur < 0 ? st.dealer : st.cur, (j) => { const P = st.players[j]; return !P.out && !P.folded && !P.allin && !(P.acted && P.bet === st.toCall); });
      return;
    }
    // street complete
    if (acting.length <= 1) { // nobody left to bet: run the board out
      while (st.board.length < 5) { st.deck.pop(); dealBoard(st, ev, st.board.length === 0 ? 3 : 1); }
      return showdown(st, ev);
    }
    if (st.street === 'river') return showdown(st, ev);
    st.deck.pop(); // burn
    if (st.street === 'preflop') { dealBoard(st, ev, 3); st.street = 'flop'; } else if (st.street === 'flop') { dealBoard(st, ev, 1); st.street = 'turn'; } else { dealBoard(st, ev, 1); st.street = 'river'; }
    st.players.forEach((P) => { P.bet = 0; P.acted = false; P.capped = false; });
    st.toCall = 0; st.minRaise = st.bb;
    st.cur = nextFrom(st, st.dealer, (j) => { const P = st.players[j]; return !P.out && !P.folded && !P.allin; });
    ev.push({ t: 'street', street: st.street });
  }
  function dealBoard(st, ev, n) { const cards = []; for (let i = 0; i < n; i++) cards.push(st.deck.pop()); st.board.push(...cards); ev.push({ t: 'board', cards, board: st.board.slice() }); }
  function showdown(st, ev) {
    const live = inHand(st); const ranks = {};
    for (const i of live) ranks[i] = S.evaluate(st.players[i].hole.concat(st.board));
    // pots from contributions, smallest all-in first
    const contrib = st.players.map((p) => p.total); const pots = [];
    const levels = [...new Set(live.map((i) => contrib[i]))].sort((a, b) => a - b);
    let prev = 0;
    for (const L of levels) {
      let amt = 0; for (let i = 0; i < contrib.length; i++) amt += Math.max(0, Math.min(contrib[i], L) - prev);
      const elig = live.filter((i) => contrib[i] >= L);
      if (amt > 0) pots.push({ amt, elig }); prev = L;
    }
    // anything above the highest live contribution (folded over-bets cannot exist, but be safe) goes to the last pot
    const rest = contrib.reduce((a, c) => a + Math.max(0, c - prev), 0); if (rest && pots.length) pots[pots.length - 1].amt += rest;
    const winners = pots.map((P) => { const best = Math.max(...P.elig.map((i) => ranks[i].score)); return P.elig.filter((i) => ranks[i].score === best); });
    award(st, ev, winners, true, pots, ranks);
  }
  function award(st, ev, winnerSets, show, pots, ranks) {
    if (!pots) pots = [{ amt: pot(st), elig: winnerSets[0] }];
    const paid = st.players.map(() => 0);
    pots.forEach((P, k) => {
      const W = winnerSets[k]; const share = Math.floor(P.amt / W.length); let odd = P.amt - share * W.length;
      // odd chips go to the first winner left of the dealer
      const ordered = W.slice().sort((a, b) => ((a - st.dealer + st.players.length) % st.players.length) - ((b - st.dealer + st.players.length) % st.players.length));
      for (const i of ordered) { const x = share + (odd > 0 ? 1 : 0); if (odd > 0) odd--; st.players[i].stack += x; paid[i] += x; }
    });
    const shown = {}; if (show) for (const i of inHand(st)) shown[i] = st.players[i].hole.slice();
    st.last = { hand: st.handNo, board: st.board.slice(), shown, paid, pots: pots.map((P, k) => ({ amt: P.amt, winners: winnerSets[k] })), names: show && ranks ? Object.fromEntries(Object.keys(ranks).map((i) => [i, ranks[i].name])) : {}, best: show && ranks ? Object.fromEntries(Object.keys(ranks).map((i) => [i, ranks[i].best])) : {} };
    ev.push({ t: 'win', show, shown, paid, pots: st.last.pots, names: st.last.names, best: st.last.best, board: st.board.slice() });
    pub(st, { t: 'win', paid, names: st.last.names });
    st.players.forEach((P, i) => { P.bet = 0; P.total = 0; if (!P.out && P.stack <= 0) { P.out = true; P.bust = ++st.bustSeq; ev.push({ t: 'bust', p: i }); pub(st, { t: 'bust', p: i }); } });
    st.cur = -1;
    newHand(st, ev);
  }

  function err(m) { return { ok: false, err: m }; }
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (a.type === 'end') { if (a.p !== -1) return err('Chỉ bàn mới kết thúc được'); if (st.phase === 'over') return err('Đã xong'); return { ok: true }; }
    if (st.phase !== 'bet') return err('Phiên đã kết thúc');
    if (a.p !== st.cur) return err('Chưa tới lượt bạn');
    const P = st.players[a.p]; const need = st.toCall - P.bet;
    switch (a.type) {
      case 'fold': return { ok: true };
      case 'check': return need > 0 ? err('Phải theo ' + need + ' hoặc bỏ') : { ok: true };
      case 'call': return need <= 0 ? err('Không có gì để theo, hãy xem bài') : { ok: true };
      case 'raise': {
        if (P.capped) return err('Không được tố thêm ở vòng này');
        const to = a.to | 0; const max = P.bet + P.stack;
        if (to > max) return err('Không đủ chip');
        if (to === max) return to > st.toCall ? { ok: true } : err('Hãy theo');
        if (to < st.toCall + st.minRaise) return err('Tố tối thiểu tới ' + (st.toCall + st.minRaise));
        return { ok: true };
      }
      default: return err('Nước đi không hợp lệ');
    }
  }
  function step(st0, a) {
    const c = check(st0, a); if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    if (a.type === 'end') { st.players.forEach((P) => { P.stack += P.total; P.total = 0; P.bet = 0; }); endSession(st, ev); return { ok: true, state: st, events: ev }; }
    const p = a.p; const P = st.players[p];
    if (a.type === 'fold') { P.folded = true; ev.push({ t: 'act', p, type: 'fold' }); pub(st, { t: 'act', p, type: 'fold' }); }
    else if (a.type === 'check') { P.acted = true; ev.push({ t: 'act', p, type: 'check' }); pub(st, { t: 'act', p, type: 'check' }); }
    else if (a.type === 'call') { const amt = post(st, p, st.toCall - P.bet); P.acted = true; ev.push({ t: 'act', p, type: P.allin ? 'allin' : 'call', amt, to: P.bet }); pub(st, { t: 'act', p, type: 'call', amt }); }
    else if (a.type === 'raise') {
      const to = a.to | 0; const inc = to - st.toCall; post(st, p, to - P.bet); P.acted = true;
      if (inc >= st.minRaise) { st.minRaise = inc; st.players.forEach((Q, j) => { if (j !== p) { Q.acted = false; Q.capped = false; } }); }
      else st.players.forEach((Q, j) => { if (j !== p && Q.acted) { Q.acted = false; Q.capped = true; } }); // short all-in: others may only call or fold
      st.toCall = Math.max(st.toCall, P.bet);
      ev.push({ t: 'act', p, type: P.allin ? 'allin' : 'raise', to: P.bet }); pub(st, { t: 'act', p, type: 'raise', to: P.bet });
    }
    st.cur = p; settleIfDone(st, ev);
    return { ok: true, state: st, events: ev };
  }
  function legalActions(st, p) {
    if (st.phase !== 'bet' || st.cur !== p) return [];
    const P = st.players[p]; const need = st.toCall - P.bet; const out = [{ type: 'fold', p }];
    if (need <= 0) out.push({ type: 'check', p }); else out.push({ type: 'call', p });
    const max = P.bet + P.stack;
    if (!P.capped && max > st.toCall) { const mn = Math.min(max, st.toCall + st.minRaise); out.push({ type: 'raise', p, to: mn }); if (max > mn) out.push({ type: 'raise', p, to: max }); }
    return out;
  }
  const waitingOn = (st) => (st.phase === 'bet' && st.cur >= 0 ? [st.cur] : []);
  // what seat p may see (p = -1: spectator)
  function view(st, p) {
    const v = clone(st); v.deck = st.deck.map(() => '??'); v.rng = 0; v.me = p;
    v.players.forEach((P, i) => { if (i !== p) P.hole = P.hole.map(() => '??'); });
    return v;
  }
  function redact(st, p, evs) {
    const v = view(st, p); v.redacted = true; v.deck = []; v.deckN = st.deck.length; v.pub = st.pub.slice(-60);
    return { state: v, events: (evs || []).map((e) => clone(e)) };
  }
  const potSize = pot;
  TT.pk = { create, step, check, legalActions, waitingOn, view, redact, DEFAULT_RULES, LIMITS, normRules, potSize, inHand };
})(typeof window !== 'undefined' ? window : globalThis);
