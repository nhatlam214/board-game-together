/* Boom Cats rules engine. Pure functions over JSON state. Deck top = last element. */
(function (G) {
  const TT = G.TT;
  const { rnd, rint, shuffle, clone } = TT.core;

  // Original card set. k = mechanic key, name = shown name.
  const KINDS = {
    bomb: { name: 'Mèo Bùm', desc: 'Rút phải lá này mà không có Cuộn Len là bạn bị loại.', nopeable: false },
    defuse: { name: 'Cuộn Len', desc: 'Dỗ Mèo Bùm bằng cuộn len, rồi lén nhét nó lại vào chồng bài ở vị trí bạn chọn.', nopeable: false },
    nope: { name: 'Xù Lông', desc: 'Chặn một lá vừa được đánh (trừ Mèo Bùm và Cuộn Len). Có thể Xù Lông lại một Xù Lông.', nopeable: true },
    attack: { name: 'Vồ Mồi', desc: 'Kết thúc lượt không cần rút. Người kế tiếp phải chơi 2 lượt (cộng dồn nếu bị Vồ liên tiếp).', nopeable: true },
    skip: { name: 'Ngủ Trưa', desc: 'Kết thúc một lượt mà không phải rút bài.', nopeable: true },
    favor: { name: 'Nũng Nịu', desc: 'Chọn một người. Họ phải tự chọn một lá trên tay đưa cho bạn.', nopeable: true },
    shuffle: { name: 'Lộn Xộn', desc: 'Xáo lại chồng bài rút.', nopeable: true },
    future: { name: 'Ria Tiên Tri', desc: 'Bí mật xem 3 lá trên cùng của chồng bài.', nopeable: true },
    cat: { name: 'Mèo', desc: 'Không dùng một mình. Có 2 lá giống nhau thì đánh đôi để rút ngẫu nhiên 1 lá của người khác.', nopeable: true },
  };
  const CATS = ['Mèo Bánh Bao', 'Mèo Dưa Hấu', 'Mèo Ninja Lười', 'Mèo Phi Hành', 'Mèo Bông Gòn'];
  const DEFAULT_RULES = { combos: 'full', handSize: 7 }; // combos: 'pairs' | 'full'

  function cardName(c) { return c.k === 'cat' ? CATS[c.cat] : KINDS[c.k].name; }
  function sameKind(a, b) { return a.k === b.k && (a.k !== 'cat' || a.cat === b.cat); }
  function kindKey(c) { return c.k === 'cat' ? 'cat' + c.cat : c.k; }

  function create(cfg) {
    const rules = Object.assign({}, DEFAULT_RULES, cfg.rules || {});
    const n = cfg.players.length;
    if (n < 2 || n > 5) throw new Error('Boom Cats cần 2–5 người');
    const cards = [];
    const add = (k, cat) => cards.push({ id: cards.length, k, cat: cat == null ? -1 : cat });
    const counts = { nope: 5, attack: 4, skip: 4, favor: 4, shuffle: 4, future: 5 };
    for (const k in counts) for (let i = 0; i < counts[k]; i++) add(k);
    for (let c = 0; c < 5; c++) for (let i = 0; i < 4; i++) add('cat', c);
    const base = cards.map((c) => c.id);
    for (let i = 0; i < 6; i++) add('defuse');
    for (let i = 0; i < n - 1; i++) add('bomb');
    const st = {
      game: 'bc', v: 1, rng: (cfg.seed | 0) || 1, rules, cards,
      players: cfg.players.map((p) => ({ name: p.name, hand: [], out: false })),
      deck: [], discard: [], removed: [], cur: 0, turns: 1, phase: 'turn',
      react: null, favor: null, defuse: null, pick: null, winner: null, turn: 0, actionId: 0,
      know: cfg.players.map(() => []), // know[p][i] = known kindKey of deck position i from top, or null
      used: cfg.players.map(() => ({ defuse: 0 })), // public: defuses played
      stats: cfg.players.map(() => ({ played: 0, drawn: 0, nopes: 0, defused: 0 })),
      pub: [], order: [], elim: [],
    };
    shuffle(st, base);
    const hs = rules.handSize;
    for (let r = 0; r < hs; r++) for (let p = 0; p < n; p++) st.players[p].hand.push(base.pop());
    const defs = cards.filter((c) => c.k === 'defuse').map((c) => c.id);
    for (let p = 0; p < n; p++) st.players[p].hand.push(defs.pop());
    const extra = n <= 3 ? 2 : defs.length;
    for (let i = 0; i < defs.length; i++) (i < extra ? base : st.removed).push(defs[i]);
    for (const c of cards) if (c.k === 'bomb') base.push(c.id);
    st.deck = shuffle(st, base);
    st.cur = rint(st, n);
    return st;
  }

  const alive = (st) => st.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  function nextAlive(st, from) {
    const n = st.players.length;
    for (let s = 1; s <= n; s++) { const i = (from + s) % n; if (!st.players[i].out) return i; }
    return from;
  }
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 300) st.pub.splice(0, st.pub.length - 300); }
  const err = (m) => ({ ok: false, err: m });
  const card = (st, id) => st.cards[id];

  // What kind of play is this set of cards?
  function classify(st, ids) {
    if (!ids || !ids.length) return null;
    if (new Set(ids).size !== ids.length) return null;
    const cs = ids.map((id) => card(st, id));
    if (cs.length === 1) {
      const c = cs[0];
      if (['attack', 'skip', 'favor', 'shuffle', 'future'].includes(c.k)) return c.k;
      return null;
    }
    if (cs.some((c) => c.k === 'bomb' || c.k === 'defuse')) return null;
    if (cs.length === 2 && sameKind(cs[0], cs[1]) && cs[0].k === 'cat') return 'pair';
    if (st.rules.combos === 'full') {
      if (cs.length === 3 && cs.every((c) => sameKind(c, cs[0])) && cs[0].k === 'cat') return 'triple';
      if (cs.length === 5 && new Set(cs.map(kindKey)).size === 5) return 'five';
    }
    return null;
  }
  const needsTarget = (kind) => kind === 'favor' || kind === 'pair' || kind === 'triple';

  function check(st, a) {
    if (st.phase === 'over') return err('Ván đã kết thúc');
    const p = a.p;
    if (p == null || !st.players[p] || st.players[p].out) return err('Người chơi không hợp lệ');
    const hand = st.players[p].hand;
    switch (a.type) {
      case 'play': {
        if (st.phase !== 'turn' || p !== st.cur) return err('Chưa đến lượt bạn');
        if (!a.cards || !a.cards.every((id) => hand.includes(id))) return err('Bạn không có lá đó');
        const kind = classify(st, a.cards);
        if (!kind) return err('Không phải cách đánh hợp lệ');
        if (needsTarget(kind)) {
          const t = a.target;
          if (t == null || t === p || !st.players[t] || st.players[t].out) return err('Cần chọn một người còn trong ván');
          if (st.players[t].hand.length === 0) return err('Người đó không còn lá nào');
        }
        if (kind === 'triple' && !a.named) return err('Cần gọi tên một lá');
        return { ok: true, kind };
      }
      case 'nope':
        if (st.phase !== 'react') return err('Không có gì để chặn');
        if (!hand.includes(a.card) || card(st, a.card).k !== 'nope') return err('Cần một lá Xù Lông');
        return { ok: true };
      case 'pass':
        if (st.phase !== 'react') return err('Không cần bỏ qua');
        if (st.react.passed[p]) return err('Đã bỏ qua');
        return { ok: true };
      case 'draw':
        if (st.phase !== 'turn' || p !== st.cur) return err('Chưa đến lượt bạn');
        return { ok: true };
      case 'place':
        if (st.phase !== 'defuse' || p !== st.cur) return err('Không cần đặt bài');
        if (!(a.pos >= 0 && a.pos <= st.deck.length)) return err('Vị trí không hợp lệ');
        return { ok: true };
      case 'give':
        if (st.phase !== 'favor' || st.favor.to !== p) return err('Không ai xin bài bạn');
        if (!hand.includes(a.card)) return err('Bạn không có lá đó');
        return { ok: true };
      case 'pick':
        if (st.phase !== 'pick' || p !== st.cur) return err('Không cần chọn');
        if (!st.pick.options.includes(a.card)) return err('Không lấy được lá đó');
        return { ok: true };
      default: return err('Hành động lạ');
    }
  }

  function step(st0, a) {
    const c = check(st0, a);
    if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0);
    return applyMut(st, a, c);
  }

  function endTurn(st, ev) {
    st.turns -= 1;
    if (st.turns <= 0) { st.cur = nextAlive(st, st.cur); st.turns = 1; st.turn++; ev.push({ t: 'turn', p: st.cur, turns: 1 }); }
    else ev.push({ t: 'turn', p: st.cur, turns: st.turns });
  }
  function autoPass(st) {
    // players with no reaction card cannot respond; mark them passed (engine-side only, UI shows a uniform window)
    st.players.forEach((pl, i) => {
      if (pl.out) st.react.passed[i] = true;
      else if (!pl.hand.some((id) => card(st, id).k === 'nope')) st.react.passed[i] = true;
    });
  }
  function shiftKnow(st, fn) { st.know = st.know.map((k, i) => fn(k, i)); }

  function applyMut(st, a, chk) {
    const ev = [];
    const p = a.p;
    st.actionId++;
    const hand = st.players[p].hand;
    const take = (ids) => { for (const id of ids) hand.splice(hand.indexOf(id), 1); };
    switch (a.type) {
      case 'play': {
        const kind = (chk && chk.kind) || classify(st, a.cards);
        take(a.cards);
        st.discard.push(...a.cards);
        st.stats[p].played += a.cards.length;
        st.react = { kind, by: p, cards: a.cards.slice(), target: a.target == null ? null : a.target, named: a.named || null, nopes: 0, passed: st.players.map(() => false), chain: [] };
        st.phase = 'react';
        autoPass(st);
        st.react.passed[p] = true; // nobody needs to block their own card
        ev.push({ t: 'play', p, kind, cards: a.cards.slice(), target: st.react.target, named: st.react.named });
        pub(st, { t: 'play', p, kind, kinds: a.cards.map((id) => kindKey(card(st, id))), target: st.react.target, named: st.react.named });
        if (st.react.passed.every(Boolean)) resolve(st, ev);
        break;
      }
      case 'nope': {
        take([a.card]); st.discard.push(a.card);
        st.react.nopes++; st.react.chain.push(p);
        st.react.passed = st.players.map(() => false);
        st.react.passed[p] = true; // you do not need to answer your own Xù Lông
        autoPass(st);
        st.stats[p].nopes++;
        ev.push({ t: 'nope', p, n: st.react.nopes });
        pub(st, { t: 'nope', p, n: st.react.nopes });
        if (st.react.passed.every(Boolean)) resolve(st, ev);
        break;
      }
      case 'pass': {
        st.react.passed[p] = true;
        if (st.react.passed.every(Boolean)) resolve(st, ev);
        break;
      }
      case 'draw': {
        const id = st.deck.pop();
        shiftKnow(st, (k) => k.slice(1));
        st.stats[p].drawn++;
        const cd = card(st, id);
        if (cd.k === 'bomb') {
          ev.push({ t: 'bomb', p, id });
          pub(st, { t: 'bomb', p });
          const di = hand.findIndex((x) => card(st, x).k === 'defuse');
          if (di >= 0) {
            const d = hand.splice(di, 1)[0];
            st.discard.push(d);
            st.used[p].defuse++; st.stats[p].defused++;
            st.phase = 'defuse'; st.defuse = { p, bomb: id, defuse: d };
            ev.push({ t: 'defuse', p, id: d });
            pub(st, { t: 'defuse', p });
          } else {
            // eliminated: hand and the bomb leave play face up
            st.players[p].out = true;
            st.discard.push(...hand.splice(0), id);
            st.elim.push(p);
            ev.push({ t: 'boom', p });
            pub(st, { t: 'boom', p });
            const al = alive(st);
            if (al.length === 1) { st.phase = 'over'; st.winner = al[0]; ev.push({ t: 'win', p: al[0] }); break; }
            st.cur = nextAlive(st, p); st.turns = 1; st.turn++;
            ev.push({ t: 'turn', p: st.cur, turns: 1 });
          }
        } else {
          hand.push(id);
          ev.push({ t: 'draw', p, id });
          pub(st, { t: 'draw', p });
          endTurn(st, ev);
        }
        break;
      }
      case 'place': {
        const pos = a.pos;
        st.deck.splice(st.deck.length - pos, 0, st.defuse.bomb);
        // the placer knows exactly where it went; everyone else's deck knowledge becomes stale
        shiftKnow(st, (k, i) => {
          if (i !== p) return [];
          const nk = k.slice(); while (nk.length < pos) nk.push(null); nk.splice(pos, 0, 'bomb'); return nk;
        });
        ev.push({ t: 'placed', p });
        pub(st, { t: 'placed', p, deck: st.deck.length });
        st.defuse = null; st.phase = 'turn';
        endTurn(st, ev);
        break;
      }
      case 'give': {
        const from = p; const to = st.favor.by;
        take([a.card]); st.players[to].hand.push(a.card);
        ev.push({ t: 'give', from, to, id: a.card });
        pub(st, { t: 'give', from, to });
        st.favor = null; st.phase = 'turn';
        break;
      }
      case 'pick': {
        st.discard.splice(st.discard.indexOf(a.card), 1);
        hand.push(a.card);
        ev.push({ t: 'pick', p, id: a.card });
        pub(st, { t: 'pick', p, kind: kindKey(card(st, a.card)) });
        st.pick = null; st.phase = 'turn';
        break;
      }
    }
    return { ok: true, state: st, events: ev };
  }

  function resolve(st, ev) {
    const r = st.react; st.react = null; st.phase = 'turn';
    if (r.nopes % 2 === 1) { ev.push({ t: 'noped', kind: r.kind, by: r.by }); return; }
    const p = r.by;
    ev.push({ t: 'resolve', kind: r.kind, by: p, target: r.target });
    switch (r.kind) {
      case 'attack': {
        const extra = st.turns > 1 ? st.turns : 0;
        st.cur = nextAlive(st, p); st.turns = extra + 2; st.turn++;
        ev.push({ t: 'attacked', p: st.cur, turns: st.turns });
        ev.push({ t: 'turn', p: st.cur, turns: st.turns });
        break;
      }
      case 'skip': endTurn(st, ev); break;
      case 'shuffle':
        shuffle(st, st.deck); st.know = st.know.map(() => []);
        ev.push({ t: 'shuffled' });
        break;
      case 'future': {
        const top3 = st.deck.slice(-3).reverse();
        st.know[p] = top3.map((id) => kindKey(card(st, id)));
        ev.push({ t: 'future', p, ids: top3, private: p });
        break;
      }
      case 'favor': {
        const t = r.target;
        if (st.players[t].out || !st.players[t].hand.length) { ev.push({ t: 'empty', p: t }); break; }
        st.phase = 'favor'; st.favor = { by: p, to: t };
        ev.push({ t: 'askFavor', p, target: t });
        break;
      }
      case 'pair': {
        const t = r.target; const th = st.players[t].hand;
        if (st.players[t].out || !th.length) { ev.push({ t: 'empty', p: t }); break; }
        const id = th.splice(rint(st, th.length), 1)[0];
        st.players[p].hand.push(id);
        ev.push({ t: 'steal', from: t, to: p, id });
        pub(st, { t: 'steal', from: t, to: p });
        break;
      }
      case 'triple': {
        const t = r.target; const th = st.players[t].hand;
        const idx = th.findIndex((id) => kindKey(card(st, id)) === r.named);
        if (idx >= 0) { const id = th.splice(idx, 1)[0]; st.players[p].hand.push(id); ev.push({ t: 'named', from: t, to: p, id, hit: true }); pub(st, { t: 'named', from: t, to: p, kind: r.named, hit: true }); }
        else { ev.push({ t: 'named', from: t, to: p, hit: false, kind: r.named }); pub(st, { t: 'named', from: t, to: p, kind: r.named, hit: false }); }
        break;
      }
      case 'five': {
        const opts = st.discard.filter((id) => !r.cards.includes(id) && card(st, id).k !== 'bomb');
        if (!opts.length) { ev.push({ t: 'empty', p }); break; }
        st.phase = 'pick'; st.pick = { options: opts };
        ev.push({ t: 'pickStart', p });
        break;
      }
    }
  }

  function waitingOn(st) {
    switch (st.phase) {
      case 'turn': case 'defuse': case 'pick': return [st.cur];
      case 'react': return st.react.passed.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
      case 'favor': return [st.favor.to];
      default: return [];
    }
  }

  function legalActions(st, p) {
    const out = [];
    const pl = st.players[p];
    if (st.phase === 'over' || pl.out) return out;
    const hand = pl.hand;
    if (st.phase === 'react') {
      if (!st.react.passed[p]) {
        out.push({ type: 'pass', p });
        const n = hand.find((id) => card(st, id).k === 'nope'); if (n != null) out.push({ type: 'nope', p, card: n });
      }
      return out;
    }
    if (st.phase === 'favor') { if (st.favor.to === p) for (const id of hand) out.push({ type: 'give', p, card: id }); return out; }
    if (st.phase === 'defuse') { if (st.cur === p) for (let pos = 0; pos <= st.deck.length; pos++) out.push({ type: 'place', p, pos }); return out; }
    if (st.phase === 'pick') { if (st.cur === p) for (const id of st.pick.options) out.push({ type: 'pick', p, card: id }); return out; }
    if (p !== st.cur) return out;
    out.push({ type: 'draw', p });
    const targets = alive(st).filter((i) => i !== p && st.players[i].hand.length > 0);
    for (const id of hand) {
      const k = classify(st, [id]);
      if (!k) continue;
      if (needsTarget(k)) for (const t of targets) out.push({ type: 'play', p, cards: [id], target: t });
      else out.push({ type: 'play', p, cards: [id] });
    }
    // cat combos
    const byKey = {};
    for (const id of hand) { const c = card(st, id); if (c.k === 'cat') (byKey[c.cat] = byKey[c.cat] || []).push(id); }
    for (const k in byKey) {
      const ids = byKey[k];
      if (ids.length >= 2) for (const t of targets) out.push({ type: 'play', p, cards: ids.slice(0, 2), target: t });
      if (st.rules.combos === 'full' && ids.length >= 3) for (const t of targets) out.push({ type: 'play', p, cards: ids.slice(0, 3), target: t, named: 'defuse' });
    }
    if (st.rules.combos === 'full') {
      const uniq = {};
      for (const id of hand) { const c = card(st, id); if (c.k !== 'defuse' && c.k !== 'bomb' && !uniq[kindKey(c)]) uniq[kindKey(c)] = id; }
      const ids = Object.values(uniq);
      if (ids.length >= 5 && st.discard.some((id) => card(st, id).k !== 'bomb')) out.push({ type: 'play', p, cards: ids.slice(0, 5) });
    }
    return out;
  }

  // Bot-safe view
  function view(st, p) {
    return {
      game: 'bc', me: p, n: st.players.length,
      hand: st.players[p].hand.map((id) => Object.assign({}, card(st, id))),
      counts: st.players.map((pl) => pl.hand.length), out: st.players.map((pl) => pl.out),
      cur: st.cur, turns: st.turns, phase: st.phase, deckSize: st.deck.length,
      bombsLeft: alive(st).length - 1 - (st.phase === 'defuse' ? 1 : 0), // public: alive-1 bombs stay in the deck
      know: (st.know[p] || []).slice(),
      react: st.react ? { kind: st.react.kind, by: st.react.by, target: st.react.target, nopes: st.react.nopes, named: st.react.named, passed: st.react.passed[p] } : null,
      favorBy: st.favor ? st.favor.by : null, favorTo: st.favor ? st.favor.to : null,
      pickOptions: st.phase === 'pick' && st.cur === p ? st.pick.options.map((id) => Object.assign({}, card(st, id))) : null,
      discard: st.discard.map((id) => Object.assign({}, card(st, id))),
      used: st.used.map((u) => Object.assign({}, u)), rules: Object.assign({}, st.rules),
      pub: st.pub.slice(-120),
    };
  }

  TT.bc = { KINDS, CATS, DEFAULT_RULES, create, step, check, applyMut, classify, needsTarget, waitingOn, legalActions, view, cardName, kindKey, alive, nextAlive, sameKind };
})(typeof window !== 'undefined' ? window : globalThis);
