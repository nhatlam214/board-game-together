/* Color Clash rules engine. Pure functions over JSON state. Top of deck/discard = last element. */
(function (G) {
  const TT = G.TT;
  const { rnd, shuffle, clone } = TT.core;
  const COLORS = ['r', 'y', 'g', 'b'];
  const WILDS = { wild: 1, w4: 1, swap: 1 };

  const DEFAULT_RULES = {
    preset: 'classic',
    challenge: true, // Wild +4 may be challenged
    stack2: false, stack4: false, stackMix: false,
    jumpIn: false, sevenO: false, swapCards: false,
    drawUntil: false, timeLimit: 0, // seconds per human turn, 0 = off (UI enforced)
    lastPenalty: 2, // 0 = off, 2 or 4 cards for forgetting to call last card
    handSize: 7,
  };
  // Returns a list of human-readable conflicts; normalizes rules so conflicting ones are disabled.
  function normalizeRules(r) {
    const rules = Object.assign({}, DEFAULT_RULES, r || {});
    const notes = [];
    if (rules.stackMix) { rules.stack2 = true; rules.stack4 = true; }
    if ((rules.stack4 || rules.stackMix) && rules.challenge) {
      rules.challenge = false;
      notes.push('Thách đấu +4 bị tắt vì đang bật cộng dồn +4.');
    }
    return { rules, notes };
  }

  function buildDeck(rules) {
    const cards = [];
    const add = (c, k, v) => cards.push({ id: cards.length, c, k, v });
    for (const c of COLORS) {
      add(c, 'n', 0);
      for (let v = 1; v <= 9; v++) { add(c, 'n', v); add(c, 'n', v); }
      for (const k of ['skip', 'rev', 'd2']) { add(c, k, -1); add(c, k, -1); }
    }
    for (let i = 0; i < 4; i++) add(null, 'wild', -1);
    for (let i = 0; i < 4; i++) add(null, 'w4', -1);
    if (rules.swapCards) { add(null, 'swap', -1); add(null, 'swap', -1); }
    return cards;
  }

  function create(cfg) {
    const { rules, notes } = normalizeRules(cfg.rules);
    const n = cfg.players.length;
    if (n < 2 || n > 10) throw new Error('Color Clash cần 2–10 người');
    const st = {
      game: 'cc', v: 1, rng: (cfg.seed | 0) || 1, rules, ruleNotes: notes,
      cards: buildDeck(rules),
      players: cfg.players.map((p) => ({ name: p.name, hand: [] })),
      deck: [], discard: [], cur: 0, dir: 1, color: null,
      pending: 0, pendKind: null, phase: 'play', drawn: null, unsafe: null,
      w4: null, winner: null, turn: 0, actionId: 0,
      stats: cfg.players.map(() => ({ played: 0, drawn: 0, actions: 0 })),
      pub: [],
    };
    st.deck = shuffle(st, st.cards.map((c) => c.id));
    const hs = Math.min(rules.handSize, Math.floor((st.deck.length - 20) / n));
    for (let r = 0; r < hs; r++) for (let p = 0; p < n; p++) st.players[p].hand.push(st.deck.pop());
    // first discard must be a number card
    let i = st.deck.length - 1;
    while (st.cards[st.deck[i]].k !== 'n') i--;
    const first = st.deck.splice(i, 1)[0];
    st.discard.push(first);
    st.color = st.cards[first].c;
    st.cur = Math.floor(rnd(st) * n);
    return st;
  }

  const top = (st) => st.cards[st.discard[st.discard.length - 1]];
  const nextIdx = (st, from, steps) => {
    const n = st.players.length;
    let i = from;
    for (let s = 0; s < steps; s++) i = (((i + st.dir) % n) + n) % n;
    return i;
  };
  const identical = (a, b) => a.c === b.c && a.k === b.k && (a.k !== 'n' || a.v === b.v) && !WILDS[a.k];

  function matches(st, card) {
    if (WILDS[card.k]) return true;
    const t = top(st);
    if (card.c === st.color) return true;
    if (card.k === t.k && (card.k !== 'n' || card.v === t.v)) return true;
    return false;
  }
  function stackable(st, card) {
    const r = st.rules;
    if (st.pendKind === 'd2') return (card.k === 'd2' && r.stack2) || (card.k === 'w4' && r.stackMix);
    if (st.pendKind === 'w4') return (card.k === 'w4' && r.stack4) || (card.k === 'd2' && r.stackMix && card.c === st.color);
    return false;
  }
  // Can player p play card id right now (ignoring extra params)?
  function canPlay(st, p, id) {
    if (st.phase !== 'play') return false;
    const pl = st.players[p];
    if (!pl.hand.includes(id)) return false;
    const card = st.cards[id];
    if (p !== st.cur) {
      return !!(st.rules.jumpIn && st.pending === 0 && identical(card, top(st)));
    }
    if (st.pending > 0) return stackable(st, card);
    if (st.drawn !== null && st.drawn !== id) return false;
    return matches(st, card);
  }
  const needsColor = (card) => !!WILDS[card.k];
  const needsTarget = (st, card) => card.k === 'swap' || (st.rules.sevenO && card.k === 'n' && card.v === 7);

  function drawCards(st, p, n, ev) {
    const got = [];
    for (let i = 0; i < n; i++) {
      if (st.deck.length === 0) {
        if (st.discard.length <= 1) break;
        const t = st.discard.pop();
        st.deck = shuffle(st, st.discard);
        st.discard = [t];
        ev.push({ t: 'reshuffle', n: st.deck.length });
      }
      const id = st.deck.pop();
      st.players[p].hand.push(id);
      got.push(id);
    }
    st.stats[p].drawn += got.length;
    if (got.length) { ev.push({ t: 'draw', p, n: got.length, ids: got }); pub(st, { t: 'draw', p, n: got.length, color: st.color }); }
    return got;
  }
  function pub(st, e) { st.pub.push(e); if (st.pub.length > 300) st.pub.splice(0, st.pub.length - 300); }

  function advance(st, steps) { st.cur = nextIdx(st, st.cur, steps); st.drawn = null; st.turn++; }

  function err(m) { return { ok: false, err: m }; }

  // Validate without mutating
  function check(st, a) {
    if (st.phase === 'over') return err('Ván đã kết thúc');
    const p = a.p;
    if (p == null || p < 0 || p >= st.players.length) return err('Người chơi không hợp lệ');
    switch (a.type) {
      case 'play': {
        if (!canPlay(st, p, a.card)) return err('Không thể đánh lá này');
        const card = st.cards[a.card];
        if (needsColor(card) && !COLORS.includes(a.color)) return err('Cần chọn màu');
        if (needsTarget(st, card) && st.players[p].hand.length > 1) {
          if (a.target == null || a.target === p || a.target < 0 || a.target >= st.players.length) return err('Cần chọn người để đổi bài');
        }
        return { ok: true };
      }
      case 'draw':
        if (st.phase !== 'play' || p !== st.cur) return err('Chưa đến lượt');
        if (st.drawn !== null) return err('Bạn đã rút, hãy đánh lá vừa rút hoặc bỏ lượt');
        return { ok: true };
      case 'pass':
        if (st.phase !== 'play' || p !== st.cur || st.drawn === null) return err('Không thể bỏ lượt lúc này');
        return { ok: true };
      case 'accept': case 'challenge':
        if (st.phase !== 'challenge' || p !== st.cur) return err('Không có gì để thách đấu');
        return { ok: true };
      case 'declare':
        if (st.unsafe !== p) return err('Không cần báo');
        return { ok: true };
      case 'catch':
        if (!st.rules.lastPenalty) return err('Luật phạt đang tắt');
        if (st.unsafe == null || st.unsafe === p || a.target !== st.unsafe) return err('Không bắt được');
        return { ok: true };
      default: return err('Hành động lạ');
    }
  }

  function step(st0, a) {
    const c = check(st0, a);
    if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0);
    return applyMut(st, a);
  }
  // Mutating apply (assumes check passed). Used directly by bot simulations on private copies.
  function applyMut(st, a) {
    const ev = [];
    const p = a.p;
    st.actionId++;
    // any real move by someone other than the unsafe player closes the catch window
    if (['play', 'draw', 'pass', 'accept', 'challenge'].includes(a.type) && st.unsafe != null && st.unsafe !== p) st.unsafe = null;

    if (a.type === 'declare') { st.unsafe = null; ev.push({ t: 'declare', p }); return { ok: true, state: st, events: ev }; }
    if (a.type === 'catch') {
      const tg = a.target; st.unsafe = null;
      ev.push({ t: 'caught', p, target: tg });
      pub(st, { t: 'caught', p, target: tg });
      drawCards(st, tg, st.rules.lastPenalty, ev);
      return { ok: true, state: st, events: ev };
    }
    if (a.type === 'draw') {
      if (st.pending > 0) {
        const n = st.pending; st.pending = 0; st.pendKind = null;
        drawCards(st, p, n, ev); ev.push({ t: 'skipped', p }); advance(st, 1);
        return { ok: true, state: st, events: ev };
      }
      if (st.rules.drawUntil) {
        let last = null;
        for (let guard = 0; guard < 200; guard++) {
          const g = drawCards(st, p, 1, ev);
          if (!g.length) break;
          last = g[0];
          if (matches(st, st.cards[last])) break;
          last = null;
        }
        if (last !== null) st.drawn = last; else { pub(st, { t: 'pass', p, color: st.color }); advance(st, 1); }
      } else {
        const g = drawCards(st, p, 1, ev);
        if (g.length && matches(st, st.cards[g[0]])) st.drawn = g[0];
        else { pub(st, { t: 'pass', p, color: st.color }); ev.push({ t: 'pass', p }); advance(st, 1); }
      }
      return { ok: true, state: st, events: ev };
    }
    if (a.type === 'pass') {
      pub(st, { t: 'pass', p, color: st.color }); ev.push({ t: 'pass', p }); advance(st, 1);
      return { ok: true, state: st, events: ev };
    }
    if (a.type === 'accept') {
      st.phase = 'play'; st.w4 = null;
      drawCards(st, p, 4, ev); ev.push({ t: 'skipped', p }); advance(st, 1);
      return { ok: true, state: st, events: ev };
    }
    if (a.type === 'challenge') {
      const w = st.w4; st.phase = 'play'; st.w4 = null;
      if (w.illegal) {
        ev.push({ t: 'challenge', p, target: w.by, ok: true });
        pub(st, { t: 'challenge', p, target: w.by, ok: true });
        drawCards(st, w.by, 4, ev);
        // challenger keeps the turn and plays on the new color
      } else {
        ev.push({ t: 'challenge', p, target: w.by, ok: false });
        pub(st, { t: 'challenge', p, target: w.by, ok: false });
        drawCards(st, p, 6, ev); ev.push({ t: 'skipped', p }); advance(st, 1);
      }
      return { ok: true, state: st, events: ev };
    }
    // ---- play ----
    const card = st.cards[a.card];
    const hand = st.players[p].hand;
    const jump = p !== st.cur;
    const prevColor = st.color;
    if (jump) { ev.push({ t: 'jump', p }); st.cur = p; }
    const illegalW4 = card.k === 'w4' && hand.some((id) => id !== card.id && st.cards[id].c === prevColor);
    hand.splice(hand.indexOf(card.id), 1);
    st.discard.push(card.id);
    st.drawn = null;
    st.color = needsColor(card) ? a.color : card.c;
    st.stats[p].played++;
    if (card.k !== 'n') st.stats[p].actions++;
    ev.push({ t: 'play', p, id: card.id, color: st.color });
    pub(st, { t: 'play', p, id: card.id, color: st.color, prevColor });
    if (hand.length === 1) {
      if (a.declare) ev.push({ t: 'declare', p });
      else st.unsafe = p;
    }
    if (hand.length === 0) {
      st.phase = 'over'; st.winner = p; st.unsafe = null;
      // a finishing draw card still hits the next player (for score flavour only)
      ev.push({ t: 'win', p });
      return { ok: true, state: st, events: ev };
    }
    const r = st.rules;
    const n = st.players.length;
    switch (card.k) {
      case 'skip': ev.push({ t: 'skipped', p: nextIdx(st, p, 1) }); advance(st, 2); break;
      case 'rev':
        st.dir *= -1; ev.push({ t: 'reverse', dir: st.dir });
        if (n === 2) { ev.push({ t: 'skipped', p: nextIdx(st, p, 1) }); advance(st, 2); } else advance(st, 1);
        break;
      case 'd2':
        if (r.stack2 || r.stackMix) { st.pending += 2; st.pendKind = 'd2'; ev.push({ t: 'stack', n: st.pending }); advance(st, 1); }
        else { const v = nextIdx(st, p, 1); drawCards(st, v, 2, ev); ev.push({ t: 'skipped', p: v }); advance(st, 2); }
        break;
      case 'w4':
        if (r.stack4 || r.stackMix) { st.pending += 4; st.pendKind = 'w4'; ev.push({ t: 'stack', n: st.pending }); advance(st, 1); }
        else if (r.challenge) { advance(st, 1); st.phase = 'challenge'; st.w4 = { by: p, illegal: illegalW4, prevColor }; }
        else { const v = nextIdx(st, p, 1); drawCards(st, v, 4, ev); ev.push({ t: 'skipped', p: v }); advance(st, 2); }
        break;
      case 'swap': {
        const t = a.target; swapHands(st, p, t); ev.push({ t: 'swap', a: p, b: t }); advance(st, 1); break;
      }
      case 'n':
        if (r.sevenO && card.v === 7) { const t = a.target; swapHands(st, p, t); ev.push({ t: 'swap', a: p, b: t }); }
        else if (r.sevenO && card.v === 0) { rotateHands(st); ev.push({ t: 'rotate', dir: st.dir }); }
        advance(st, 1);
        break;
      default: advance(st, 1);
    }
    return { ok: true, state: st, events: ev };
  }
  function swapHands(st, a, b) {
    const t = st.players[a].hand; st.players[a].hand = st.players[b].hand; st.players[b].hand = t; st.unsafe = null;
    pub(st, { t: 'swap', a, b });
  }
  function rotateHands(st) {
    const n = st.players.length; const hs = st.players.map((pl) => pl.hand);
    for (let i = 0; i < n; i++) st.players[(((i + st.dir) % n) + n) % n].hand = hs[i];
    st.unsafe = null; pub(st, { t: 'rotate' });
  }

  // Who must act now (for the driver)
  function waitingOn(st) { return st.phase === 'over' ? [] : [st.cur]; }

  // Enumerate legal actions for p (used for fallback and tests)
  function legalActions(st, p) {
    const out = [];
    if (st.phase === 'over') return out;
    if (st.phase === 'challenge') { if (p === st.cur) out.push({ type: 'accept', p }, { type: 'challenge', p }); return out; }
    for (const id of st.players[p].hand) {
      if (!canPlay(st, p, id)) continue;
      const card = st.cards[id];
      const base = { type: 'play', p, card: id, declare: st.players[p].hand.length === 2 };
      const colors = needsColor(card) ? COLORS : [undefined];
      const targets = needsTarget(st, card) ? st.players.map((_, i) => i).filter((i) => i !== p) : [undefined];
      for (const color of colors) for (const target of targets) {
        const a2 = Object.assign({}, base); if (color) a2.color = color; if (target != null) a2.target = target; out.push(a2);
      }
    }
    if (p === st.cur) {
      if (st.drawn !== null) out.push({ type: 'pass', p }); else out.push({ type: 'draw', p });
    }
    return out;
  }

  // Public + own information only. Bots receive ONLY this.
  function view(st, p) {
    return {
      game: 'cc', me: p, n: st.players.length,
      hand: st.players[p].hand.map((id) => Object.assign({}, st.cards[id])),
      counts: st.players.map((pl) => pl.hand.length),
      top: Object.assign({}, top(st)), color: st.color, dir: st.dir, cur: st.cur,
      pending: st.pending, pendKind: st.pendKind, phase: st.phase, drawn: st.drawn,
      unsafe: st.unsafe, rules: Object.assign({}, st.rules), deckSize: st.deck.length,
      discard: st.discard.map((id) => Object.assign({}, st.cards[id])),
      w4By: st.w4 ? st.w4.by : null, w4PrevColor: st.w4 ? st.w4.prevColor : null,
      pub: st.pub.slice(-120), totalCards: st.cards.length,
      allCards: st.cards.map((c) => Object.assign({}, c)), // the deck list is public knowledge (composition only)
      canPlayIds: st.players[p].hand.filter((id) => canPlay(st, p, id)),
    };
  }

  TT.cc = { applyMut, COLORS, DEFAULT_RULES, normalizeRules, create, step, check, canPlay, legalActions, waitingOn, view, top, matches, needsColor, needsTarget, nextIdx, identical };
})(typeof window !== 'undefined' ? window : globalThis);
