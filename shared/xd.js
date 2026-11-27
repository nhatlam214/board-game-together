/* Xì dách (Vietnamese blackjack), a session of rounds with a rotating banker ("nhà cái"). Pure engine, no DOM.
   Points: 2-9 face value, 10 J Q K = 10, A = 1/10/11 with two cards, 1/10 with three, 1 with four or five.
   Hands, best first: Xì bàng (two aces) > Xì dách (ace + a ten-card) > Ngũ linh (five cards, 21 or less)
   > a normal hand of 16-21 (banker 15-21) > Non (stood too low) / Quắc (over 21).
   Specials are shown at the deal and settle at once. Players act in turn (rút / dằn), then the banker draws and may
   "xét" (settle with) single players once at 15 or more, or settle everyone left. Specials pay double.
   Table limits: each bet is between minBet and maxBet and no more than the bettor's stack and the banker's
   share of cover, so one round can never cost more than a player has. Hidden: other hands until settled, the deck. */
(function (G) {
  const TT = G.TT; const core = TT.core; const S = TT.std;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_RULES = { stack: 200, minBet: 5, maxBet: 25, rounds: 12, playerNeed: 16, bankerNeed: 15, rotate: true };
  const LIMITS = [2, 8];
  function normRules(r) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    R.stack = Math.max(10, R.stack | 0); R.minBet = Math.max(1, R.minBet | 0); R.maxBet = Math.max(R.minBet, R.maxBet | 0);
    R.rounds = Math.max(0, Math.min(100, R.rounds | 0)); R.playerNeed = Math.max(12, Math.min(18, R.playerNeed | 0)); R.bankerNeed = Math.max(12, Math.min(18, R.bankerNeed | 0));
    R.rotate = R.rotate !== false;
    return R;
  }
  // ---- hand values ----
  function cardVal(c) { const r = c[0]; if (r === 'A') return 0; if ('TJQK'.includes(r)) return 10; return +r; }
  function points(hand) {
    const n = hand.length; const aces = hand.filter((c) => c[0] === 'A').length; let base = 0;
    for (const c of hand) base += cardVal(c);
    const opts = n <= 2 ? [1, 10, 11] : n === 3 ? [1, 10] : [1];
    let best = -1; let min = Infinity;
    const rec = (k, sum) => { if (k === aces) { if (sum <= 21 && sum > best) best = sum; if (sum < min) min = sum; return; } for (const o of opts) rec(k + 1, sum + o); };
    rec(0, base);
    return best >= 0 ? best : min;
  }
  const isTen = (c) => 'TJQK'.includes(c[0]);
  // rank: 6 xì bàng, 5 xì dách, 4 ngũ linh, 2 normal, 1 non, 0 quắc
  function classify(hand, need) {
    if (hand.length === 2 && hand[0][0] === 'A' && hand[1][0] === 'A') return { k: 'xibang', rank: 6, pts: 21, name: 'Xì bàng' };
    if (hand.length === 2 && ((hand[0][0] === 'A' && isTen(hand[1])) || (hand[1][0] === 'A' && isTen(hand[0])))) return { k: 'xidach', rank: 5, pts: 21, name: 'Xì dách' };
    const pts = points(hand);
    if (pts > 21) return { k: 'quac', rank: 0, pts, name: 'Quắc (' + pts + ')' };
    if (hand.length >= 5) return { k: 'ngulinh', rank: 4, pts, name: 'Ngũ linh (' + pts + ')' };
    if (pts < need) return { k: 'non', rank: 1, pts, name: 'Non (' + pts + ')' };
    return { k: 'du', rank: 2, pts, name: pts + ' điểm' };
  }
  const special = (c) => c.rank >= 4;
  // +x: player wins x times the bet, -x: player pays x times, 0: draw
  function compare(pc, bc) {
    if (pc.k === 'quac') return bc.k === 'quac' ? 0 : -(special(bc) ? 2 : 1);
    if (pc.k === 'non') return bc.k === 'quac' || bc.k === 'non' ? 0 : -(special(bc) ? 2 : 1);
    if (bc.k === 'quac' || bc.k === 'non') return special(pc) ? 2 : 1;
    if (pc.rank !== bc.rank) return pc.rank > bc.rank ? (special(pc) ? 2 : 1) : -(special(bc) ? 2 : 1);
    if (pc.k === 'ngulinh') return pc.pts === bc.pts ? 0 : pc.pts < bc.pts ? 2 : -2; // smaller ngũ linh wins
    if (pc.k === 'du') return pc.pts === bc.pts ? 0 : pc.pts > bc.pts ? 1 : -1;
    return 0; // same special
  }

  function create(cfg) {
    const R = normRules(cfg.rules);
    const st = {
      game: 'xd', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'bet', winner: -1, result: null,
      players: cfg.players.map((p) => ({ name: p.name, stack: R.stack, hand: [], bet: 0, st: 'idle', res: null, out: false, shown: false, cls: null })),
      banker: -1, cur: -1, round: 0, deck: [], pub: [], last: null,
    };
    st.banker = core.rint(st, st.players.length) ;
    const ev = []; startRound(st, ev, true);
    return st;
  }
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 300) st.pub.splice(0, st.pub.length - 300); }
  const n = (st) => st.players.length;
  const bettors = (st) => st.players.map((P, i) => (i !== st.banker && !P.out ? i : -1)).filter((i) => i >= 0);
  // the most one seat may bet this round
  function maxBet(st, p) {
    const R = st.rules; const B = st.players[st.banker]; const k = Math.max(1, bettors(st).length);
    return Math.max(0, Math.min(R.maxBet, st.players[p].stack, Math.floor(B.stack / (2 * k))));
  }
  function canBank(st, b) { const others = st.players.filter((P, i) => i !== b && !P.out && P.stack >= st.rules.minBet).length; return others > 0 && Math.floor(st.players[b].stack / (2 * others)) >= st.rules.minBet; }
  function startRound(st, ev, first) {
    const R = st.rules;
    st.players.forEach((P) => { if (!P.out && P.stack < R.minBet) { P.out = true; ev.push({ t: 'broke', p: st.players.indexOf(P) }); } });
    const live = st.players.filter((P) => !P.out).length;
    if (live < 2 || (R.rounds && st.round >= R.rounds)) return endSession(st, ev);
    // banker: keep or rotate to the next seat that can cover the table
    let b = st.banker; const tries = n(st);
    if (!first && R.rotate) b = (b + 1) % n(st);
    let k = 0; while (k < tries && (st.players[b].out || !canBank(st, b))) { b = (b + 1) % n(st); k++; }
    if (k >= tries) return endSession(st, ev);
    st.banker = b; st.round++;
    st.players.forEach((P, i) => { P.hand = []; P.bet = 0; P.res = null; P.shown = false; P.cls = null; P.st = P.out ? 'out' : i === b ? 'bank' : 'bet'; });
    st.deck = core.shuffle(st, S.deck());
    st.phase = 'bet'; st.cur = -1;
    ev.push({ t: 'round', n: st.round, banker: b }); pub(st, { t: 'round', n: st.round, banker: b });
  }
  function endSession(st, ev) {
    st.phase = 'over'; st.cur = -1;
    const order = st.players.map((P, i) => i).sort((a, b) => st.players[b].stack - st.players[a].stack);
    st.winner = order[0]; st.result = { order, chips: st.players.map((P) => P.stack) };
    ev.push({ t: 'over', winner: st.winner }); pub(st, { t: 'over', winner: st.winner });
  }
  function deal(st, ev) {
    const b = st.banker; const order = [];
    for (let k = 1; k <= n(st); k++) { const i = (b + k) % n(st); if (!st.players[i].out) order.push(i); }
    for (let r = 0; r < 2; r++) for (const i of order) st.players[i].hand.push(st.deck.pop());
    ev.push({ t: 'deal' });
    const B = st.players[b]; const bc = classify(B.hand, st.rules.bankerNeed);
    if (special(bc) && B.hand.length === 2) { // banker's xì bàng / xì dách settles the whole table
      B.shown = true; B.cls = bc; ev.push({ t: 'special', p: b, cls: bc, hand: B.hand.slice() });
      for (const i of bettors(st)) { const P = st.players[i]; const pc = classify(P.hand, st.rules.playerNeed); settle(st, ev, i, special(pc) ? (pc.rank === bc.rank ? 0 : pc.rank > bc.rank ? 2 : -2) : -2, pc); }
      return endRound(st, ev);
    }
    for (const i of bettors(st)) { const P = st.players[i]; const pc = classify(P.hand, st.rules.playerNeed); if (pc.rank >= 5) { ev.push({ t: 'special', p: i, cls: pc, hand: P.hand.slice() }); settle(st, ev, i, 2, pc); } }
    st.phase = 'play'; st.cur = b; advance(st, ev);
  }
  // move to the next player who still has to play, else to the banker
  function advance(st, ev) {
    const b = st.banker;
    for (let k = 1; k < n(st); k++) {
      const i = (b + k) % n(st); const P = st.players[i];
      if (P.st === 'play') { st.cur = i; return; }
    }
    if (bettors(st).every((i) => st.players[i].st === 'done')) return endRound(st, ev);
    st.phase = 'banker'; st.cur = b; ev.push({ t: 'bankerTurn', p: b });
    autoBanker(st, ev);
  }
  function autoBanker(st, ev) {
    const B = st.players[st.banker]; const c = classify(B.hand, st.rules.bankerNeed);
    if (c.k === 'quac' || B.hand.length >= 5) settleAll(st, ev);
  }
  function settle(st, ev, i, mult, pc) {
    const P = st.players[i]; const B = st.players[st.banker];
    let amt = mult * P.bet;
    if (amt < 0) amt = -Math.min(-amt, P.stack); // never more than they hold
    if (amt > 0) amt = Math.min(amt, B.stack);
    P.stack += amt; B.stack -= amt; P.res = amt; P.st = 'done'; P.shown = true; P.cls = pc;
    ev.push({ t: 'settle', p: i, amt, cls: pc, hand: P.hand.slice(), bankerCls: B.shown ? B.cls : null, bankerHand: B.shown ? B.hand.slice() : null });
    pub(st, { t: 'settle', p: i, amt, cls: pc.name });
  }
  function settleWith(st, ev, i) {
    const B = st.players[st.banker]; const bc = classify(B.hand, st.rules.bankerNeed);
    B.shown = true; B.cls = bc;
    const pc = classify(st.players[i].hand, st.rules.playerNeed);
    settle(st, ev, i, compare(pc, bc), pc);
  }
  function settleAll(st, ev) {
    for (const i of bettors(st)) if (st.players[i].st !== 'done') settleWith(st, ev, i);
    endRound(st, ev);
  }
  function endRound(st, ev) {
    const B = st.players[st.banker]; B.shown = true; if (!B.cls) B.cls = classify(B.hand, st.rules.bankerNeed);
    st.last = { round: st.round, banker: st.banker, hands: st.players.map((P) => (P.out && !P.hand.length ? null : { hand: P.hand.slice(), cls: P.cls, res: P.res, bet: P.bet })) };
    const bankDelta = -st.players.reduce((a, P, i) => a + (i !== st.banker && P.res ? P.res : 0), 0);
    ev.push({ t: 'roundEnd', banker: st.banker, bankDelta, last: st.last });
    pub(st, { t: 'roundEnd', banker: st.banker, bankDelta });
    startRound(st, ev, false);
  }

  function err(m) { return { ok: false, err: m }; }
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (a.type === 'end') return a.p === -1 && st.phase !== 'over' ? { ok: true } : err('Không kết thúc được');
    const p = a.p; const P = st.players[p]; if (!P) return err('Không có ghế này');
    if (st.phase === 'bet') {
      if (a.type !== 'bet') return err('Đang đặt cược');
      if (P.st !== 'bet') return err('Bạn không cần đặt cược');
      const amt = a.amount | 0; const mx = maxBet(st, p);
      if (amt < st.rules.minBet) return err('Cược tối thiểu ' + st.rules.minBet);
      if (amt > mx) return err('Cược tối đa ' + mx);
      return { ok: true };
    }
    if (st.phase === 'play') {
      if (p !== st.cur) return err('Chưa tới lượt bạn');
      if (a.type === 'hit') return P.hand.length >= 5 ? err('Đã đủ 5 lá') : { ok: true };
      if (a.type === 'stand') return { ok: true };
      return err('Chọn Rút hoặc Dằn');
    }
    if (st.phase === 'banker') {
      if (p !== st.banker) return err('Chưa tới lượt bạn');
      const pts = points(P.hand);
      if (a.type === 'hit') return P.hand.length >= 5 ? err('Đã đủ 5 lá') : { ok: true };
      if (a.type === 'check' || a.type === 'stand') {
        if (pts < st.rules.bankerNeed && P.hand.length < 5) return err('Nhà cái cần ít nhất ' + st.rules.bankerNeed + ' điểm mới được xét');
        if (a.type === 'check') { const t = st.players[a.target]; if (!t || a.target === p || t.st !== 'stood') return err('Chọn một người chưa xét'); }
        return { ok: true };
      }
      return err('Nước đi không hợp lệ');
    }
    return err('Phiên đã kết thúc');
  }
  function step(st0, a) {
    const c = check(st0, a); if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    if (a.type === 'end') { endSession(st, ev); return { ok: true, state: st, events: ev }; }
    const p = a.p; const P = st.players[p];
    if (a.type === 'bet') {
      P.bet = a.amount | 0; P.st = 'ready'; ev.push({ t: 'bet', p, amount: P.bet }); pub(st, { t: 'bet', p, amount: P.bet });
      if (bettors(st).every((i) => st.players[i].st === 'ready')) { bettors(st).forEach((i) => { st.players[i].st = 'play'; }); deal(st, ev); }
      return { ok: true, state: st, events: ev };
    }
    if (st.phase === 'play') {
      if (a.type === 'hit') {
        P.hand.push(st.deck.pop()); ev.push({ t: 'hit', p, n: P.hand.length, card: P.hand[P.hand.length - 1], private: p }); pub(st, { t: 'hit', p });
        if (P.hand.length >= 5 || points(P.hand) > 21) { P.st = 'stood'; ev.push({ t: 'stand', p, auto: true, n: P.hand.length }); advance(st, ev); }
      } else { P.st = 'stood'; ev.push({ t: 'stand', p, n: P.hand.length }); pub(st, { t: 'stand', p }); advance(st, ev); }
      return { ok: true, state: st, events: ev };
    }
    // banker
    if (a.type === 'hit') { P.hand.push(st.deck.pop()); ev.push({ t: 'hit', p, n: P.hand.length, card: P.hand[P.hand.length - 1], private: p }); pub(st, { t: 'hit', p }); autoBanker(st, ev); }
    else if (a.type === 'check') { ev.push({ t: 'check', p, target: a.target }); settleWith(st, ev, a.target); if (bettors(st).every((i) => st.players[i].st === 'done')) endRound(st, ev); }
    else { ev.push({ t: 'bankerStand', p }); settleAll(st, ev); }
    return { ok: true, state: st, events: ev };
  }
  function legalActions(st, p) {
    if (st.phase === 'bet') { const P = st.players[p]; if (!P || P.st !== 'bet') return []; const mx = maxBet(st, p); return [{ type: 'bet', p, amount: st.rules.minBet }].concat(mx > st.rules.minBet ? [{ type: 'bet', p, amount: mx }] : []); }
    if (st.phase === 'play' && st.cur === p) { const out = [{ type: 'stand', p }]; if (st.players[p].hand.length < 5) out.unshift({ type: 'hit', p }); return out; }
    if (st.phase === 'banker' && st.banker === p) {
      const out = []; const P = st.players[p]; if (P.hand.length < 5) out.push({ type: 'hit', p });
      if (points(P.hand) >= st.rules.bankerNeed || P.hand.length >= 5) { out.push({ type: 'stand', p }); bettors(st).forEach((i) => { if (st.players[i].st === 'stood') out.push({ type: 'check', p, target: i }); }); }
      return out;
    }
    return [];
  }
  function waitingOn(st) {
    if (st.phase === 'bet') return bettors(st).filter((i) => st.players[i].st === 'bet');
    if (st.phase === 'play' || st.phase === 'banker') return st.cur >= 0 ? [st.cur] : [];
    return [];
  }
  function view(st, p) {
    const v = clone(st); v.deck = st.deck.map(() => '??'); v.rng = 0; v.me = p;
    v.players.forEach((P, i) => { if (i !== p && !P.shown) { P.hand = P.hand.map(() => '??'); P.cls = null; } });
    return v;
  }
  function redact(st, p, evs) {
    const v = view(st, p); v.redacted = true; v.deck = []; v.deckN = st.deck.length; v.pub = st.pub.slice(-60);
    const out = (evs || []).map((e) => { const x = clone(e); if (x.private != null && x.private !== p) delete x.card; delete x.private; return x; });
    return { state: v, events: out };
  }
  TT.xd = { create, step, check, legalActions, waitingOn, view, redact, DEFAULT_RULES, LIMITS, normRules, points, classify, compare, maxBet };
})(typeof window !== 'undefined' ? window : globalThis);
