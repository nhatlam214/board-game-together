/* Xí ngầu nói dối (liar's dice). Pure engine, no DOM.
   Every seat starts with rules.dice dice, rolled secretly each round. Players take turns raising a bid
   "at least q dice on the whole table show face f", or call the last bid a lie ("Xạo!"), or (optional rule)
   claim it is exactly right ("Đúng phóc"). The loser of a challenge drops one die; no dice = out.
   Wild ones (rules.wild): a 1 counts as any face. Bids on 1s then follow the usual halving rule:
   moving to 1s needs at least half the quantity (rounded up), moving away from 1s needs double + 1.
   House rule: with wild ones the opening bid of a round may not be on face 1.
   Bids never exceed the number of dice on the table.
   Hidden: other seats' dice until a reveal. The last reveal stays in st.last for the board. */
(function (G) {
  const TT = G.TT; const core = TT.core;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_RULES = { dice: 5, wild: true, exact: false, timer: 30 };
  const LIMITS = [2, 6];
  const off = (x) => x === false || x === 0 || x === 'false' || x === '0';
  function normRules(r) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    R.dice = Math.max(3, Math.min(6, (R.dice | 0) || DEFAULT_RULES.dice));
    R.wild = R.wild == null ? true : !off(R.wild);
    R.exact = !!R.exact && !off(R.exact);
    const t = R.timer | 0; R.timer = t <= 0 ? 0 : Math.max(10, Math.min(120, t));
    return R;
  }
  // a total order on bids: a raise must have a higher value. With wild ones, k ones sit just above 2k of a plain face.
  const bidValue = (q, f, wild) => (wild && f === 1 ? 20 * q + 7 : 10 * q + f);
  function isRaise(prev, q, f, wild, total) {
    if (!Number.isInteger(q) || !Number.isInteger(f) || q < 1 || q > total || f < 1 || f > 6) return false;
    if (!prev) return !(wild && f === 1);
    return bidValue(q, f, wild) > bidValue(prev.q, prev.f, wild);
  }
  const matches = (d, f, wild) => d === f || (wild && f !== 1 && d === 1);
  const countFace = (dice, f, wild) => dice.reduce((a, d) => a + (matches(d, f, wild) ? 1 : 0), 0);
  const live = (st) => st.players.map((P, i) => (P.out ? -1 : i)).filter((i) => i >= 0);
  const totalDice = (st) => st.players.reduce((a, P) => a + (P.out ? 0 : P.left), 0);
  function nextLive(st, i) { const n = st.players.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (!st.players[j].out) return j; } return -1; }
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 200) st.pub.splice(0, st.pub.length - 200); }
  // every legal bid, lowest first
  function legalBids(st) {
    const total = totalDice(st); const out = [];
    for (let q = 1; q <= total; q++) for (let f = 1; f <= 6; f++) if (isRaise(st.bid, q, f, st.rules.wild, total)) out.push({ q, f });
    return out.sort((a, b) => bidValue(a.q, a.f, st.rules.wild) - bidValue(b.q, b.f, st.rules.wild));
  }
  function minRaise(st) { const L = legalBids(st); return L.length ? L[0] : null; }

  function create(cfg) {
    const R = normRules(cfg.rules, cfg.players.length);
    const st = {
      game: 'ld', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'bid', cur: -1, winner: -1, result: null, pub: [],
      players: cfg.players.map((p) => ({ name: p.name, left: R.dice, dice: [], out: false, elim: 0 })),
      round: 0, bid: null, bids: [], last: null, elimSeq: 0, starter: -1,
    };
    newRound(st, core.rint(st, st.players.length), []);
    return st;
  }
  function newRound(st, starter, ev) {
    st.round++; st.bid = null; st.bids = []; st.starter = starter; st.cur = starter;
    st.players.forEach((P) => { P.dice = []; if (!P.out) { for (let k = 0; k < P.left; k++) P.dice.push(core.rint(st, 6) + 1); P.dice.sort((a, b) => a - b); } });
    ev.push({ t: 'round', n: st.round, starter, total: totalDice(st) });
    pub(st, { t: 'round', n: st.round, starter });
  }
  function rank(st) {
    return st.players.map((_, i) => i).sort((a, b) => {
      const A = st.players[a]; const B = st.players[b];
      return B.left - A.left || (B.out ? B.elim : 1e9) - (A.out ? A.elim : 1e9) || a - b;
    });
  }
  function endGame(st, ev) {
    st.phase = 'over'; st.cur = -1; st.bid = st.bid || null;
    const order = rank(st);
    st.winner = order[0]; st.result = { order, dice: st.players.map((P) => P.left) };
    ev.push({ t: 'over', winner: st.winner }); pub(st, { t: 'over', winner: st.winner });
  }
  function doBid(st, p, q, f, ev) {
    st.bid = { p, q, f }; st.bids.push({ p, q, f });
    ev.push({ t: 'bid', p, q, f }); pub(st, { t: 'bid', p, q, f });
    st.cur = nextLive(st, p);
  }
  function resolve(st, p, kind, ev) {
    const b = st.bid; const wild = st.rules.wild;
    const all = st.players.map((P) => P.dice.slice());
    const count = all.reduce((a, d) => a + countFace(d, b.f, wild), 0);
    let loser = -1; let gainer = -1;
    if (kind === 'call') loser = count < b.q ? b.p : p;
    else if (count === b.q) gainer = p; else loser = p;
    ev.push({ t: 'call', p, kind, bid: Object.assign({}, b) });
    const rev = { round: st.round, kind, caller: p, bid: Object.assign({}, b), count, truth: count >= b.q, hit: kind === 'exact' && count === b.q, loser, gainer, wild, dice: all, bids: st.bids.map((x) => [x.p, x.q, x.f]) };
    st.last = rev;
    ev.push(Object.assign({ t: 'reveal' }, clone(rev)));
    pub(st, Object.assign({ t: 'reveal' }, clone(rev)));
    if (gainer >= 0) {
      const P = st.players[gainer]; const before = P.left; P.left = Math.min(st.rules.dice, P.left + 1);
      ev.push({ t: 'gain', p: gainer, left: P.left, got: P.left - before }); pub(st, { t: 'gain', p: gainer, left: P.left });
    }
    if (loser >= 0) {
      const P = st.players[loser]; P.left--;
      ev.push({ t: 'lose', p: loser, left: P.left }); pub(st, { t: 'lose', p: loser, left: P.left });
      if (P.left <= 0) { P.left = 0; P.out = true; P.dice = []; P.elim = ++st.elimSeq; ev.push({ t: 'out', p: loser }); pub(st, { t: 'out', p: loser }); }
    }
    if (live(st).length <= 1) { st.players.forEach((P) => { if (P.out) P.dice = []; }); return endGame(st, ev); }
    const who = loser >= 0 ? loser : p;
    newRound(st, st.players[who].out ? nextLive(st, who) : who, ev);
  }

  function err(m) { return { ok: false, err: m }; }
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (a.type === 'end') { if (a.p !== -1) return err('Chỉ bàn mới kết thúc được'); if (st.phase === 'over') return err('Ván đã kết thúc'); return { ok: true }; }
    if (st.phase !== 'bid') return err('Ván đã kết thúc');
    if (a.type === 'timeout') return a.p === -1 ? { ok: true } : err('Nước đi không hợp lệ');
    if (a.p !== st.cur) return err('Chưa tới lượt bạn');
    switch (a.type) {
      case 'bid': {
        const q = a.q; const f = a.f; const total = totalDice(st);
        if (!Number.isInteger(q) || !Number.isInteger(f) || f < 1 || f > 6 || q < 1) return err('Mức tố không hợp lệ');
        if (q > total) return err('Trên bàn chỉ có ' + total + ' viên');
        if (!st.bid && st.rules.wild && f === 1) return err('Mặt 1 là mặt đại: không được mở vòng bằng mặt 1');
        if (!isRaise(st.bid, q, f, st.rules.wild, total)) {
          const b = st.bid;
          if (st.rules.wild && b.f !== 1 && f === 1) return err('Chuyển sang mặt 1 cần ít nhất ' + Math.ceil(b.q / 2) + ' viên');
          if (st.rules.wild && b.f === 1 && f !== 1) return err('Rời mặt 1 cần ít nhất ' + (2 * b.q + 1) + ' viên');
          return err('Phải tố cao hơn ' + b.q + ' × mặt ' + b.f);
        }
        return { ok: true };
      }
      case 'call': return st.bid ? { ok: true } : err('Chưa có ai tố để hô Xạo');
      case 'exact': if (!st.rules.exact) return err('Luật Đúng phóc đang tắt'); return st.bid ? { ok: true } : err('Chưa có ai tố');
      default: return err('Nước đi không hợp lệ');
    }
  }
  function step(st0, a) {
    const c = check(st0, a); if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    if (a.type === 'end') { endGame(st, ev); return { ok: true, state: st, events: ev }; }
    let A = a;
    if (a.type === 'timeout') {
      const p = st.cur; const mr = minRaise(st);
      A = mr ? { type: 'bid', p, q: mr.q, f: mr.f } : { type: 'call', p };
      ev.push({ t: 'timeout', p, auto: A.type }); pub(st, { t: 'timeout', p });
    }
    if (A.type === 'bid') doBid(st, A.p, A.q, A.f, ev);
    else resolve(st, A.p, A.type === 'exact' ? 'exact' : 'call', ev);
    return { ok: true, state: st, events: ev };
  }
  function legalActions(st, p) {
    if (st.phase !== 'bid' || st.cur !== p) return [];
    const out = legalBids(st).map((b) => ({ type: 'bid', p, q: b.q, f: b.f }));
    if (st.bid) { out.push({ type: 'call', p }); if (st.rules.exact) out.push({ type: 'exact', p }); }
    return out;
  }
  const waitingOn = (st) => (st.phase === 'bid' && st.cur >= 0 ? [st.cur] : []);
  // what seat p may see (p = -1: spectator): others' dice are '??' until the game is over
  function view(st, p) {
    const v = clone(st); v.rng = 0; v.me = p;
    if (st.phase !== 'over') v.players.forEach((P, i) => { if (i !== p) P.dice = P.dice.map(() => '??'); });
    return v;
  }
  function redact(st, p, evs) {
    const v = view(st, p); v.redacted = true; v.pub = st.pub.slice(-60);
    return { state: v, events: (evs || []).map((e) => clone(e)) };
  }
  TT.ld = { create, step, check, legalActions, waitingOn, view, redact, DEFAULT_RULES, LIMITS, normRules, isRaise, bidValue, matches, countFace, totalDice, legalBids, minRaise, nextLive };
})(typeof window !== 'undefined' ? window : globalThis);
