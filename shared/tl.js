/* Tiến lên miền Nam: 2–4 players, 13 cards each from a standard 52-card deck. Pure engine, no DOM.
   Cards are TT.std strings ('3s', 'Th', '2h'). Rank order 3 4 5 6 7 8 9 10 J Q K A 2; suit order ♠ < ♣ < ♦ < ♥.
   Plays: single, pair, triple (sám), straight (sảnh, 3+ ranks, no 2), four of a kind (tứ quý), consecutive pairs
   (đôi thông, 3+ pairs, no 2). Beat with the same type and length and a higher top card. Chặt: 3 đôi thông beats a
   single 2; tứ quý beats a single 2, a pair of 2s and 3 đôi thông; 4+ đôi thông beat a 2, a pair of 2s, tứ quý and
   shorter đôi thông.
   Rounds: a player who passes sits out until the round is won. When everyone else has passed, the last player to
   play leads anything. If that player has already gone out, the lead passes to the next player still holding
   cards after them (the standard "lead passes to the next player" rule).
   Opening lead: rules.lead (a seat) when given, else whoever holds the lowest dealt card (3♠ with four players),
   and the opening play must contain that card.
   Hidden: other seats' hands. */
(function (G) {
  const TT = G.TT; const core = TT.core;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const RK = '3456789TJQKA2'; const SU = 'scdh';
  const RNAME = { T: '10' }; const SSYM = { s: '♠', c: '♣', d: '♦', h: '♥' };
  const DEFAULT_RULES = { mode: 'full', toi: true, chong: true, timer: 30, lead: -1 };
  const LIMITS = [2, 4];
  const okCard = (c) => typeof c === 'string' && c.length === 2 && RK.indexOf(c[0]) >= 0 && SU.indexOf(c[1]) >= 0;
  const cv = (c) => RK.indexOf(c[0]) * 4 + SU.indexOf(c[1]); // 0 (3♠) .. 51 (2♥)
  const vc = (v) => RK[v >> 2] + SU[v & 3];
  const rk = (c) => RK.indexOf(c[0]); // 0 (3) .. 12 (2)
  const byVal = (a, b) => cv(a) - cv(b);
  const sortHand = (h) => h.slice().sort(byVal);
  const label = (c) => (!c || c === '??' ? 'lá úp' : (RNAME[c[0]] || c[0]) + SSYM[c[1]]);
  function deck() { const d = []; for (let v = 0; v < 52; v++) d.push(vc(v)); return d; }

  function normRules(r, n) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    R.mode = R.mode === 'first' ? 'first' : 'full';
    R.toi = R.toi !== false && R.toi !== 'false' && R.toi !== 0;
    R.chong = R.chong !== false && R.chong !== 'false' && R.chong !== 0;
    R.timer = Math.max(0, Math.min(120, R.timer | 0));
    R.lead = Number.isInteger(+R.lead) && +R.lead >= 0 && (!n || +R.lead < n) ? +R.lead : -1;
    return R;
  }

  // ---------- combinations ----------
  // { type: single|pair|triple|straight|quad|dt, n: cards, k: pairs (dt), top: value of the highest card, r: its rank }
  function combo(cards) {
    if (!Array.isArray(cards) || !cards.length || cards.length > 13) return null;
    if (!cards.every(okCard) || new Set(cards).size !== cards.length) return null;
    const vs = cards.map(cv).sort((a, b) => a - b); const n = vs.length; const rs = vs.map((v) => v >> 2); const top = vs[n - 1]; const r = rs[n - 1];
    const mk = (type, extra) => Object.assign({ type, n, top, r }, extra || {});
    if (n === 1) return mk('single');
    if (rs.every((x) => x === rs[0])) return n === 2 ? mk('pair') : n === 3 ? mk('triple') : n === 4 ? mk('quad') : null;
    if (n >= 3 && r <= 11 && rs.every((x, i) => i === 0 || x === rs[i - 1] + 1)) return mk('straight');
    if (n >= 6 && n % 2 === 0 && r <= 11) {
      let ok = true;
      for (let i = 0; i < n; i += 2) { if (rs[i] !== rs[i + 1] || (i && rs[i] !== rs[i - 2] + 1)) { ok = false; break; } }
      if (ok) return mk('dt', { k: n / 2 });
    }
    return null;
  }
  const isBomb = (c) => !!c && (c.type === 'quad' || (c.type === 'dt' && c.k >= 3));
  const isHeo = (c) => !!c && c.r === 12 && (c.type === 'single' || c.type === 'pair' || c.type === 'triple');
  function comboName(c) {
    if (!c) return '';
    switch (c.type) {
      case 'single': return c.r === 12 ? 'Heo' : 'Lá lẻ';
      case 'pair': return c.r === 12 ? 'Đôi heo' : 'Đôi';
      case 'triple': return c.r === 12 ? 'Sám heo' : 'Sám cô';
      case 'straight': return 'Sảnh ' + c.n;
      case 'quad': return c.r === 12 ? 'Tứ quý heo' : 'Tứ quý';
      case 'dt': return c.k + ' đôi thông';
    }
    return '';
  }
  const typeDesc = (c) => ({ single: 'một lá', pair: 'một đôi', triple: 'sám cô', straight: 'sảnh ' + c.n + ' lá', quad: 'tứ quý', dt: c.k + ' đôi thông' })[c.type];
  // does c beat table combo t? 0 no, 1 same type and higher, 2 a chop across types. tChop: t was itself a chop.
  function beats(t, c, rules, tChop) {
    if (!t || !c) return 0;
    if (c.type === t.type && c.n === t.n && c.top > t.top) return 1;
    if (tChop && rules && rules.chong === false) return 0;
    const dtk = c.type === 'dt' ? c.k : 0;
    if (t.type === 'single' && t.r === 12) return c.type === 'quad' || dtk >= 3 ? 2 : 0;
    if (t.type === 'pair' && t.r === 12) return c.type === 'quad' || dtk >= 4 ? 2 : 0;
    if (t.type === 'dt' && t.k === 3) return c.type === 'quad' || dtk >= 4 ? 2 : 0;
    if (t.type === 'quad') return dtk >= 4 ? 2 : 0;
    if (t.type === 'dt' && t.k >= 4) return dtk > t.k ? 2 : 0;
    return 0;
  }
  // every distinct play worth considering from a set of cards (not every suit permutation: lower cards of a
  // straight or run of pairs take the lowest suits, the top rank takes each suit in turn)
  function gen(hand) {
    const by = []; for (let r = 0; r < 13; r++) by.push([]);
    sortHand(hand).forEach((c) => by[rk(c)].push(c));
    const out = [];
    for (let r = 0; r < 13; r++) {
      const g = by[r]; const m = g.length;
      for (let i = 0; i < m; i++) out.push([g[i]]);
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) out.push([g[i], g[j]]);
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) for (let k = j + 1; k < m; k++) out.push([g[i], g[j], g[k]]);
      if (m === 4) out.push(g.slice());
    }
    for (let r = 0; r <= 9; r++) {
      if (!by[r].length) continue;
      for (let e = r + 1; e <= 11 && by[e].length; e++) {
        if (e - r + 1 < 3) continue;
        const low = []; for (let x = r; x < e; x++) low.push(by[x][0]);
        for (const c of by[e]) out.push(low.concat([c]));
      }
    }
    for (let r = 0; r <= 9; r++) {
      if (by[r].length < 2) continue;
      for (let e = r + 1; e <= 11 && by[e].length >= 2; e++) {
        if (e - r + 1 < 3) continue;
        const low = []; for (let x = r; x < e; x++) low.push(by[x][0], by[x][1]);
        const g = by[e]; out.push(low.concat([g[0], g[1]])); if (g.length > 2) out.push(low.concat([g[0], g[g.length - 1]]));
      }
    }
    return out;
  }

  // ---------- tới trắng ----------
  const TOI = { rong: ['Sảnh rồng', 4], heo: ['Tứ quý heo', 3], dt5: ['5 đôi thông', 2], sau: ['6 đôi', 1] };
  function toiKind(hand) {
    const cnt = new Array(13).fill(0); hand.forEach((c) => cnt[rk(c)]++);
    if (cnt.slice(0, 12).every((x) => x >= 1)) return 'rong';
    if (cnt[12] === 4) return 'heo';
    let run = 0; for (let r = 0; r <= 11; r++) { run = cnt[r] >= 2 ? run + 1 : 0; if (run >= 5) return 'dt5'; }
    if (cnt.reduce((a, x) => a + (x >> 1), 0) >= 6) return 'sau';
    return null;
  }

  // ---------- state ----------
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 300) st.pub.splice(0, st.pub.length - 300); }
  const active = (st) => st.players.map((P, i) => (P.out ? -1 : i)).filter((i) => i >= 0);
  function nextFrom(st, i, ok) { const n = st.players.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (ok(j)) return j; } return -1; }
  const topVal = (h) => (h.length ? Math.max(...h.filter((c) => c !== '??').map(cv), -1) : -1);

  function create(cfg) {
    const n = cfg.players.length; const R = normRules(cfg.rules, n);
    const st = {
      game: 'tl', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'play', cur: -1, winner: -1, result: null, pub: [],
      players: cfg.players.map((p) => ({ name: p.name, hand: [], out: false, place: 0, passed: false })),
      table: null, last: null, first: null, order: [], played: [], round: 1, toi: null, chops: 0,
    };
    const d = core.shuffle(st, deck());
    for (let k = 0; k < 13; k++) for (let i = 0; i < n; i++) st.players[i].hand.push(d.pop());
    st.players.forEach((P) => { P.hand = sortHand(P.hand); });
    if (R.lead >= 0) { st.cur = R.lead; }
    else {
      let best = 99; let who = 0;
      st.players.forEach((P, i) => { const v = cv(P.hand[0]); if (v < best) { best = v; who = i; } });
      st.cur = who; st.first = vc(best);
    }
    pub(st, { t: 'deal', lead: st.cur, first: st.first });
    if (R.toi) {
      let pick = null;
      st.players.forEach((P, i) => { const k = toiKind(P.hand); if (k && (!pick || TOI[k][1] > TOI[pick.kind][1] || (TOI[k][1] === TOI[pick.kind][1] && topVal(P.hand) > topVal(st.players[pick.p].hand)))) pick = { p: i, kind: k }; });
      if (pick) {
        st.toi = { p: pick.p, kind: pick.kind, name: TOI[pick.kind][0] };
        st.order.push(pick.p); st.players[pick.p].out = true; st.players[pick.p].place = 1;
        pub(st, { t: 'toi', p: pick.p, kind: pick.kind, name: TOI[pick.kind][0], cards: st.players[pick.p].hand.slice() });
        finishGame(st, [], 'toi');
      }
    }
    return st;
  }
  // rank whoever still holds cards: fewer cards first, then the higher top card
  function finishGame(st, ev, why) {
    const rest = active(st).sort((a, b) => st.players[a].hand.length - st.players[b].hand.length || topVal(st.players[b].hand) - topVal(st.players[a].hand));
    for (const i of rest) {
      const P = st.players[i]; st.order.push(i); P.place = st.order.length;
      const heo = P.hand.filter((c) => c[0] === '2');
      if (heo.length && why !== 'toi' && P.place > 1) { const e = { t: 'thoi', p: i, cards: heo }; ev.push(e); pub(st, e); }
    }
    st.phase = 'over'; st.cur = -1; st.table = st.table || null; st.winner = st.order[0];
    st.result = { order: st.order.slice(), left: st.players.map((P) => P.hand.length), why, toi: st.toi };
    const e = { t: 'over', winner: st.winner, order: st.order.slice(), why }; ev.push(e); pub(st, e);
  }
  function newRound(st, ev, leader) {
    st.table = null; st.players.forEach((P) => { P.passed = false; }); st.cur = leader; st.round++;
    const e = { t: 'round', p: leader }; ev.push(e); pub(st, e);
  }
  // after a play or a pass by `from`: the next player still in the round, or the round is over
  function advance(st, ev, from) {
    const owner = st.table ? st.table.by : from;
    const nx = nextFrom(st, from, (j) => !st.players[j].out && !st.players[j].passed);
    if (nx === owner && !st.players[owner].out) return newRound(st, ev, owner);
    if (nx < 0) return newRound(st, ev, nextFrom(st, owner, (j) => !st.players[j].out));
    st.cur = nx;
  }

  function err(m) { return { ok: false, err: m }; }
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (a.type === 'end') { if (a.p !== -1) return err('Chỉ bàn mới kết thúc được'); if (st.phase === 'over') return err('Ván đã kết thúc'); return { ok: true }; }
    if (st.phase !== 'play') return err('Ván đã kết thúc');
    if (a.type === 'timeout') return a.p === -1 && st.cur >= 0 ? { ok: true } : err('Nước đi không hợp lệ');
    if (a.p !== st.cur) return err('Chưa tới lượt bạn');
    const P = st.players[a.p];
    if (a.type === 'pass') return st.table ? { ok: true } : err('Bạn đang đánh trước, không bỏ lượt được');
    if (a.type !== 'play') return err('Nước đi không hợp lệ');
    const cards = a.cards;
    if (!Array.isArray(cards) || !cards.length) return err('Chọn lá bài để đánh');
    if (!cards.every((c) => P.hand.includes(c)) || new Set(cards).size !== cards.length) return err('Bạn không có lá đó');
    const c = combo(cards);
    if (!c) return err('Mấy lá này không thành bộ');
    if (!st.table) {
      if (st.first && !cards.includes(st.first)) return err('Lượt đầu phải đánh kèm ' + label(st.first));
      return { ok: true };
    }
    if (!beats(st.table.c, c, st.rules, st.table.chop)) {
      const t = st.table.c;
      if (c.type !== t.type && !isBomb(c)) return err('Phải đánh ' + typeDesc(t) + ' để chặn');
      if (c.type === t.type && c.n !== t.n) return err('Phải đúng ' + t.n + ' lá');
      if (st.table.chop && st.rules.chong === false && c.type !== t.type) return err('Luật này không cho chặt chồng');
      return err('Chưa đủ lớn để chặn ' + comboName(t));
    }
    return { ok: true };
  }
  function step(st0, a) {
    const ck = check(st0, a); if (!ck.ok) return { ok: false, err: ck.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    if (a.type === 'end') { finishGame(st, ev, 'end'); return { ok: true, state: st, events: ev }; }
    let act = a;
    if (a.type === 'timeout') {
      const p = st.cur; const e = { t: 'timeout', p }; ev.push(e); pub(st, e);
      act = st.table ? { type: 'pass', p } : { type: 'play', p, cards: [st.first || st.players[p].hand[0]] };
    }
    const p = act.p; const P = st.players[p];
    if (act.type === 'pass') {
      P.passed = true; const e = { t: 'pass', p }; ev.push(e); pub(st, e);
      advance(st, ev, p);
      return { ok: true, state: st, events: ev };
    }
    const cards = sortHand(act.cards); const c = combo(cards);
    const t = st.table;
    const chop = !!t && isBomb(c) && (isHeo(t.c) || isBomb(t.c));
    P.hand = P.hand.filter((x) => !cards.includes(x));
    st.played.push(...cards); st.first = null;
    const e = { t: 'play', p, cards, c, name: comboName(c), left: P.hand.length, beat: t ? t.by : -1 };
    if (chop) { e.chop = { victim: t.by, what: comboName(t.c), heo: isHeo(t.c), stack: !!t.chop || isBomb(t.c), with: comboName(c) }; st.chops++; }
    ev.push(e); pub(st, { t: 'play', p, cards, name: e.name, chop: e.chop || null });
    st.table = { cards, c, by: p, chop }; st.last = { cards, c, by: p, name: e.name };
    if (!P.hand.length) {
      P.out = true; st.order.push(p); P.place = st.order.length;
      const o = { t: 'out', p, place: P.place }; ev.push(o); pub(st, o);
      if (st.rules.mode === 'first' || active(st).length <= 1) { finishGame(st, ev, st.rules.mode === 'first' ? 'first' : 'full'); return { ok: true, state: st, events: ev }; }
    }
    advance(st, ev, p);
    return { ok: true, state: st, events: ev };
  }
  function legalActions(st, p) {
    if (st.phase !== 'play' || st.cur !== p) return [];
    const P = st.players[p]; const out = [];
    if (st.table) out.push({ type: 'pass', p });
    for (const cards of gen(P.hand)) { const a = { type: 'play', p, cards }; if (check(st, a).ok) out.push(a); }
    return out;
  }
  const waitingOn = (st) => (st.phase === 'play' && st.cur >= 0 ? [st.cur] : []);
  function view(st, p) {
    const v = clone(st); v.rng = 0; v.me = p;
    if (st.phase !== 'over') v.players.forEach((P, i) => { if (i !== p) P.hand = P.hand.map(() => '??'); });
    return v;
  }
  function redact(st, p, evs) {
    const v = view(st, p); v.redacted = true; v.pub = st.pub.slice(-60);
    return { state: v, events: (evs || []).map((e) => clone(e)) };
  }
  TT.tl = { create, step, check, legalActions, waitingOn, view, redact, normRules, DEFAULT_RULES, LIMITS,
    RK, SU, cv, vc, rk, label, sortHand, combo, comboName, beats, isBomb, isHeo, gen, toiKind, TOI, deck, active };
})(typeof window !== 'undefined' ? window : globalThis);
