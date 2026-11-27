/* Ma sói (Werewolf), app-run narrator. Pure engine, no DOM.
   Roles: Dân làng, Ma sói, Tiên tri (soi một người mỗi đêm), Bảo vệ (che một người, không trùng đêm trước),
   Phù thuỷ (một bình cứu, một bình độc), Thợ săn (chết thì bắn theo một người), Thần tình yêu (đêm đầu ghép đôi;
   một người chết thì người kia chết theo), Già làng (sống sót lần đầu bị sói cắn), Thằng ngốc (bị treo thì lộ bài,
   được sống nhưng mất quyền bỏ phiếu).
   Phases: night (step 1: sói, bảo vệ, tiên tri, thần tình yêu đêm đầu; step 2: phù thuỷ) -> dawn -> day (thảo luận)
   -> vote -> night ... with 'hunter' whenever a hunter dies. The narrator (p = -1: the host's page) ends the
   discussion. Hidden: roles of living players (except to fellow wolves), night choices, seer results. */
(function (G) {
  const TT = G.TT; const core = TT.core;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ROLES = {
    dan: { name: 'Dân làng', team: 'village', night: false, how: 'Không có phép. Ban ngày tìm và treo cổ Ma sói.' },
    soi: { name: 'Ma sói', team: 'wolf', night: true, how: 'Mỗi đêm cả bầy chọn một người để cắn.' },
    tien: { name: 'Tiên tri', team: 'village', night: true, how: 'Mỗi đêm soi một người: có phải Ma sói không.' },
    bv: { name: 'Bảo vệ', team: 'village', night: true, how: 'Mỗi đêm che một người khỏi sói cắn.' },
    phu: { name: 'Phù thuỷ', team: 'village', night: true, how: 'Một bình cứu, một bình độc, mỗi bình dùng một lần.' },
    tho: { name: 'Thợ săn', team: 'village', night: false, how: 'Khi chết được bắn theo một người.' },
    cupid: { name: 'Thần tình yêu', team: 'village', night: true, how: 'Đêm đầu ghép đôi hai người. Một người chết, người kia chết theo.' },
    gia: { name: 'Già làng', team: 'village', night: false, how: 'Sống sót lần đầu bị sói cắn.' },
    ngoc: { name: 'Thằng ngốc', team: 'village', night: false, how: 'Bị treo thì lật bài, được sống nhưng mất quyền bỏ phiếu.' },
  };
  const ORDER = ['soi', 'tien', 'bv', 'phu', 'tho', 'cupid', 'gia', 'ngoc', 'dan'];
  const LIMITS = [5, 16];
  // a sensible deck for n players
  function suggest(n) {
    const r = { soi: n >= 12 ? 3 : n >= 7 ? 2 : 1, tien: 1, bv: n >= 6 ? 1 : 0, phu: n >= 7 ? 1 : 0, tho: n >= 8 ? 1 : 0, cupid: n >= 10 ? 1 : 0, gia: n >= 11 ? 1 : 0, ngoc: n >= 13 ? 1 : 0 };
    if (n >= 15) r.soi = 4;
    return r;
  }
  const DEFAULT_RULES = { roles: null, talk: 120, reveal: true, guardRepeat: false, witchSelf: true };
  function normRules(r, n) {
    const R = Object.assign({}, DEFAULT_RULES, r || {});
    const roles = Object.assign({}, R.roles || suggest(n || 8));
    for (const k of ORDER) if (k !== 'dan') roles[k] = Math.max(0, Math.min(k === 'soi' ? 6 : 1, roles[k] | 0));
    delete roles.dan;
    R.roles = roles; R.talk = [0, 30, 60, 90, 120, 180, 300].includes(R.talk | 0) ? R.talk | 0 : 120;
    R.reveal = R.reveal !== false; R.guardRepeat = !!R.guardRepeat; R.witchSelf = R.witchSelf !== false;
    return R;
  }
  // checks a role deck against a player count; returns a reason when it cannot be played
  function deckProblem(roles, n) {
    const specials = Object.keys(roles).reduce((a, k) => a + (roles[k] | 0), 0);
    if (n < LIMITS[0]) return 'Cần ít nhất ' + LIMITS[0] + ' người';
    if (!(roles.soi > 0)) return 'Cần ít nhất 1 Ma sói';
    if (specials > n) return 'Nhiều vai hơn số người (' + specials + '/' + n + ')';
    if (roles.soi * 2 >= n) return 'Sói phải ít hơn một nửa số người';
    return '';
  }
  function create(cfg) {
    const n = cfg.players.length; const R = normRules(cfg.rules, n);
    const st = { game: 'ww', rules: R, rng: cfg.seed | 0, actionId: 0, turn: 0, phase: 'night', step: 1, night: 0, day: 0, winner: -1, win: null, result: null, pub: [], log: [] };
    const deck = []; for (const k of ORDER) if (k !== 'dan') for (let i = 0; i < (R.roles[k] | 0); i++) deck.push(k);
    while (deck.length < n) deck.push('dan'); deck.length = n;
    core.shuffle(st, deck);
    st.players = cfg.players.map((p, i) => ({ name: p.name, role: deck[i], alive: true, lover: -1, lives: deck[i] === 'gia' ? 2 : 1, canVote: true, revealed: false, ready: false, says: 0 }));
    st.potions = { heal: true, poison: true }; st.lastGuard = -1; st.seen = {}; st.votes = {}; st.hunterQ = []; st.after = null; st.lovers = null;
    const ev = []; startNight(st, ev);
    return st;
  }
  const alive = (st) => st.players.map((P, i) => (P.alive ? i : -1)).filter((i) => i >= 0);
  const roleOf = (st, i) => st.players[i].role;
  const isWolf = (st, i) => roleOf(st, i) === 'soi';
  const has = (st, role) => st.players.findIndex((P) => P.alive && P.role === role);
  function pub(st, e) { e.day = st.day; e.night = st.night; st.pub.push(e); if (st.pub.length > 400) st.pub.splice(0, st.pub.length - 400); }

  function startNight(st, ev) {
    st.night++; st.phase = 'night'; st.step = 1;
    st.nv = { wolf: {}, guard: null, peek: null, link: null, done: {}, victim: -1, heal: false, poison: -1 };
    st.players.forEach((P) => { P.ready = false; });
    ev.push({ t: 'night', n: st.night }); pub(st, { t: 'night', n: st.night });
    maybeNightDone(st, ev);
  }
  // who still has a night move to make
  function nightActors(st) {
    const out = [];
    if (st.step === 1) {
      for (const i of alive(st)) {
        const r = roleOf(st, i);
        if (r === 'soi' && st.nv.wolf[i] == null) out.push(i);
        else if (r === 'bv' && !st.nv.done[i]) out.push(i);
        else if (r === 'tien' && !st.nv.done[i]) out.push(i);
        else if (r === 'cupid' && st.night === 1 && !st.nv.done[i]) out.push(i);
      }
    } else if (st.step === 2) {
      const w = has(st, 'phu'); if (w >= 0 && !st.nv.done[w]) out.push(w);
    }
    return out;
  }
  function maybeNightDone(st, ev) {
    if (st.phase !== 'night') return;
    if (nightActors(st).length) return;
    if (st.step === 1) {
      // the wolves' target: most picks, ties broken by the shuffle
      const tally = {}; for (const w in st.nv.wolf) { const t = st.nv.wolf[w]; if (t >= 0) tally[t] = (tally[t] || 0) + 1; }
      const keys = Object.keys(tally).map(Number); let victim = -1;
      if (keys.length) { const top = Math.max(...keys.map((k) => tally[k])); const c = keys.filter((k) => tally[k] === top); victim = c[core.rint(st, c.length)]; }
      st.nv.victim = victim;
      const w = has(st, 'phu');
      if (w >= 0 && (st.potions.heal || st.potions.poison)) { st.step = 2; ev.push({ t: 'witchTurn', to: [w], victim }); return; }
    }
    dawn(st, ev);
  }
  function dawn(st, ev) {
    st.phase = 'dawn'; const nv = st.nv; const deaths = [];
    let v = nv.victim;
    if (v >= 0 && nv.guard === v) v = -1;
    if (v >= 0 && nv.heal) v = -1;
    if (v >= 0 && roleOf(st, v) === 'gia' && st.players[v].lives > 1) { st.players[v].lives--; v = -1; }
    if (v >= 0) deaths.push([v, 'wolf']);
    if (nv.poison >= 0 && !deaths.some((d) => d[0] === nv.poison)) deaths.push([nv.poison, 'poison']);
    st.lastGuard = nv.guard == null ? -1 : nv.guard;
    st.day++;
    const died = [];
    for (const [p, cause] of deaths) kill(st, ev, p, cause, died);
    ev.push({ t: 'dawn', day: st.day, deaths: died.map((d) => ({ p: d.p, cause: d.cause, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
    pub(st, { t: 'dawn', deaths: died.map((d) => ({ p: d.p, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
    if (checkWin(st, ev)) return;
    st.after = 'day'; if (!runHunters(st, ev)) startDay(st, ev);
  }
  function kill(st, ev, p, cause, died) {
    const P = st.players[p]; if (!P.alive) return;
    P.alive = false; P.revealed = st.rules.reveal; died.push({ p, cause });
    if (P.role === 'tho') st.hunterQ.push(p);
    if (P.lover >= 0 && st.players[P.lover].alive) kill(st, ev, P.lover, 'grief', died);
  }
  function runHunters(st, ev) {
    while (st.hunterQ.length) { const h = st.hunterQ[0]; st.phase = 'hunter'; st.hunter = h; ev.push({ t: 'hunterTurn', p: h }); return true; }
    return false;
  }
  function startDay(st, ev) {
    st.phase = 'day'; st.players.forEach((P) => { P.ready = false; P.says = 0; }); st.votes = {};
    ev.push({ t: 'day', day: st.day, talk: st.rules.talk }); pub(st, { t: 'day' });
  }
  function startVote(st, ev) {
    st.phase = 'vote'; st.votes = {};
    ev.push({ t: 'voteStart' }); pub(st, { t: 'voteStart' });
  }
  const voters = (st) => alive(st).filter((i) => st.players[i].canVote);
  function resolveVote(st, ev) {
    const tally = {}; for (const v in st.votes) { const t = st.votes[v]; if (t >= 0) tally[t] = (tally[t] || 0) + 1; }
    const keys = Object.keys(tally).map(Number); const votes = Object.assign({}, st.votes);
    let target = -1;
    if (keys.length) { const top = Math.max(...keys.map((k) => tally[k])); const c = keys.filter((k) => tally[k] === top); if (c.length === 1) target = c[0]; }
    if (target < 0) { ev.push({ t: 'noLynch', tally, votes }); pub(st, { t: 'noLynch', tally, votes }); }
    else if (roleOf(st, target) === 'ngoc' && !st.players[target].revealed) {
      st.players[target].revealed = true; st.players[target].canVote = false;
      ev.push({ t: 'fool', p: target, tally, votes }); pub(st, { t: 'fool', p: target, votes });
    } else {
      const died = []; kill(st, ev, target, 'lynch', died);
      ev.push({ t: 'lynch', p: target, role: st.rules.reveal ? roleOf(st, target) : null, tally, votes, deaths: died.map((d) => ({ p: d.p, cause: d.cause, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
      pub(st, { t: 'lynch', p: target, votes, deaths: died.map((d) => ({ p: d.p, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
      if (checkWin(st, ev)) return;
    }
    st.after = 'night'; if (!runHunters(st, ev)) startNight(st, ev);
  }
  function checkWin(st, ev) {
    const a = alive(st); const W = a.filter((i) => isWolf(st, i)).length; const O = a.length - W;
    let win = null;
    if (st.lovers && a.length === 2 && a.includes(st.lovers[0]) && a.includes(st.lovers[1]) && isWolf(st, st.lovers[0]) !== isWolf(st, st.lovers[1])) win = 'lovers';
    else if (W === 0) win = 'village';
    else if (W >= O) win = 'wolf';
    if (!win) return false;
    st.phase = 'over'; st.win = win;
    const winners = st.players.map((P, i) => i).filter((i) => (win === 'lovers' ? st.lovers.includes(i) : win === 'wolf' ? isWolf(st, i) : !isWolf(st, i)));
    // lovers on one team win with that team
    st.result = { team: win, winners, roles: st.players.map((P) => P.role) };
    st.winner = winners.find((i) => st.players[i].alive) ?? winners[0] ?? -1;
    st.players.forEach((P) => { P.revealed = true; });
    ev.push({ t: 'over', team: win, winners, roles: st.result.roles }); pub(st, { t: 'over', team: win });
    return true;
  }

  function err(m) { return { ok: false, err: m }; }
  const okT = (st, t) => Number.isInteger(t) && t >= 0 && t < st.players.length && st.players[t].alive;
  function check(st, a) {
    if (!a || typeof a !== 'object') return err('Nước đi không hợp lệ');
    if (st.phase === 'over') return err('Ván đã kết thúc');
    if (a.p === -1) {
      if (a.type === 'startVote') return st.phase === 'day' ? { ok: true } : err('Chưa tới lúc bỏ phiếu');
      if (a.type === 'end') return { ok: true };
      return err('Người dẫn không làm được việc này');
    }
    const P = st.players[a.p]; if (!P) return err('Không có ghế này');
    if (st.phase === 'hunter') {
      if (a.p !== st.hunter || a.type !== 'shoot') return err('Đang chờ Thợ săn');
      if (a.target !== -1 && (!okT(st, a.target) || a.target === a.p)) return err('Chọn người còn sống');
      return { ok: true };
    }
    if (!P.alive) return err('Bạn đã chết');
    if (st.phase === 'night') {
      if (!nightActors(st).includes(a.p)) return err('Đêm nay bạn không cần làm gì');
      const r = P.role;
      if (st.step === 2) {
        if (a.type !== 'witch') return err('Phù thuỷ chọn bình');
        if (a.heal && (!st.potions.heal || st.nv.victim < 0 || (!st.rules.witchSelf && st.nv.victim === a.p))) return err('Không cứu được');
        if (a.poison != null && a.poison !== -1 && (!st.potions.poison || !okT(st, a.poison) || a.poison === a.p)) return err('Không dùng độc được');
        return { ok: true };
      }
      if (r === 'soi') { if (a.type !== 'kill' || !okT(st, a.target) || isWolf(st, a.target)) return err('Chọn một người không phải sói'); return { ok: true }; }
      if (r === 'bv') { if (a.type !== 'guard' || !okT(st, a.target)) return err('Chọn người để bảo vệ'); if (!st.rules.guardRepeat && a.target === st.lastGuard) return err('Không được bảo vệ một người hai đêm liền'); return { ok: true }; }
      if (r === 'tien') { if (a.type !== 'peek' || !okT(st, a.target) || a.target === a.p) return err('Chọn người để soi'); return { ok: true }; }
      if (r === 'cupid') { if (a.type !== 'link' || !okT(st, a.a) || !okT(st, a.b) || a.a === a.b) return err('Chọn hai người khác nhau'); return { ok: true }; }
      return err('Đêm nay bạn không cần làm gì');
    }
    if (st.phase === 'day') {
      if (a.type === 'ready') return P.ready ? err('Bạn đã sẵn sàng') : { ok: true };
      if (a.type === 'say') { if (P.says >= 3) return err('Bạn đã nói đủ hôm nay'); if (!['accuse', 'claim', 'clear', 'trust'].includes(a.kind)) return err('?'); if (a.kind !== 'claim' || a.target != null) { if (!okT(st, a.target)) return err('Chọn người còn sống'); } return { ok: true }; }
      return err('Đang thảo luận');
    }
    if (st.phase === 'vote') {
      if (a.type !== 'vote') return err('Đang bỏ phiếu');
      if (!P.canVote) return err('Bạn không còn quyền bỏ phiếu');
      if (st.votes[a.p] != null) return err('Bạn đã bỏ phiếu');
      if (a.target !== -1 && !okT(st, a.target)) return err('Chọn người còn sống');
      return { ok: true };
    }
    return err('Chờ chút');
  }
  function step(st0, a) {
    const c = check(st0, a); if (!c.ok) return { ok: false, err: c.err, state: st0, events: [] };
    const st = clone(st0); const ev = []; st.actionId++; st.turn++;
    const p = a.p;
    if (a.type === 'end') { st.phase = 'over'; st.win = 'none'; st.result = { team: 'none', winners: [], roles: st.players.map((P) => P.role) }; st.players.forEach((P) => { P.revealed = true; }); ev.push({ t: 'over', team: 'none', winners: [], roles: st.result.roles }); return { ok: true, state: st, events: ev }; }
    if (a.type === 'startVote') { startVote(st, ev); return { ok: true, state: st, events: ev }; }
    if (st.phase === 'hunter') {
      st.hunterQ.shift(); const died = [];
      if (a.target >= 0) kill(st, ev, a.target, 'shot', died);
      ev.push({ t: 'shot', by: p, p: a.target, deaths: died.map((d) => ({ p: d.p, cause: d.cause, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
      pub(st, { t: 'shot', by: p, p: a.target, deaths: died.map((d) => ({ p: d.p, role: st.rules.reveal ? roleOf(st, d.p) : null })) });
      if (checkWin(st, ev)) return { ok: true, state: st, events: ev };
      if (!runHunters(st, ev)) { if (st.after === 'day') startDay(st, ev); else startNight(st, ev); }
      return { ok: true, state: st, events: ev };
    }
    if (st.phase === 'night') {
      if (a.type === 'kill') { st.nv.wolf[p] = a.target; ev.push({ t: 'wolfPick', p, target: a.target, to: alive(st).filter((i) => isWolf(st, i)) }); }
      else if (a.type === 'guard') { st.nv.guard = a.target; st.nv.done[p] = true; ev.push({ t: 'acted', p, to: [p] }); }
      else if (a.type === 'peek') { st.nv.done[p] = true; const w = isWolf(st, a.target); (st.seen[p] = st.seen[p] || {})[a.target] = w; ev.push({ t: 'peek', p, target: a.target, wolf: w, to: [p] }); }
      else if (a.type === 'link') { st.nv.done[p] = true; st.players[a.a].lover = a.b; st.players[a.b].lover = a.a; st.lovers = [a.a, a.b]; ev.push({ t: 'lovers', a: a.a, b: a.b, to: [p, a.a, a.b] }); }
      else if (a.type === 'witch') {
        st.nv.done[p] = true;
        if (a.heal) { st.nv.heal = true; st.potions.heal = false; }
        if (a.poison != null && a.poison >= 0) { st.nv.poison = a.poison; st.potions.poison = false; }
        ev.push({ t: 'acted', p, to: [p] });
      }
      maybeNightDone(st, ev);
      return { ok: true, state: st, events: ev };
    }
    if (st.phase === 'day') {
      const P = st.players[p];
      if (a.type === 'say') { P.says++; const e = { t: 'say', p, kind: a.kind, target: a.target == null ? -1 : a.target, wolf: a.kind === 'claim' ? !!a.wolf : undefined }; ev.push(e); pub(st, Object.assign({}, e)); return { ok: true, state: st, events: ev }; }
      P.ready = true; ev.push({ t: 'ready', p });
      if (alive(st).every((i) => st.players[i].ready)) startVote(st, ev);
      return { ok: true, state: st, events: ev };
    }
    if (st.phase === 'vote') {
      st.votes[p] = a.target; ev.push({ t: 'vote', p, target: a.target });
      if (voters(st).every((i) => st.votes[i] != null)) resolveVote(st, ev);
      return { ok: true, state: st, events: ev };
    }
    return { ok: true, state: st, events: ev };
  }
  function waitingOn(st) {
    if (st.phase === 'night') return nightActors(st);
    if (st.phase === 'hunter') return [st.hunter];
    if (st.phase === 'day') return alive(st).filter((i) => !st.players[i].ready);
    if (st.phase === 'vote') return voters(st).filter((i) => st.votes[i] == null);
    return [];
  }
  function legalActions(st, p) {
    const out = []; const targets = alive(st);
    if (st.phase === 'hunter' && p === st.hunter) { out.push({ type: 'shoot', p, target: -1 }); targets.filter((t) => t !== p).forEach((t) => out.push({ type: 'shoot', p, target: t })); return out; }
    if (!st.players[p] || !st.players[p].alive) return out;
    if (st.phase === 'night' && nightActors(st).includes(p)) {
      if (st.step === 2) { out.push({ type: 'witch', p, heal: false, poison: -1 }); return out; }
      const r = roleOf(st, p);
      if (r === 'soi') targets.filter((t) => !isWolf(st, t)).forEach((t) => out.push({ type: 'kill', p, target: t }));
      if (r === 'bv') targets.filter((t) => st.rules.guardRepeat || t !== st.lastGuard).forEach((t) => out.push({ type: 'guard', p, target: t }));
      if (r === 'tien') targets.filter((t) => t !== p).forEach((t) => out.push({ type: 'peek', p, target: t }));
      if (r === 'cupid') { const o = targets.filter((t) => t !== p); out.push({ type: 'link', p, a: p, b: o[0] }); }
    }
    if (st.phase === 'day' && !st.players[p].ready) out.push({ type: 'ready', p });
    if (st.phase === 'vote' && st.players[p].canVote && st.votes[p] == null) { out.push({ type: 'vote', p, target: -1 }); targets.filter((t) => t !== p).forEach((t) => out.push({ type: 'vote', p, target: t })); }
    return out;
  }
  // what seat p may know (p = -1: a spectator)
  function view(st, p) {
    const me = st.players[p]; const over = st.phase === 'over';
    const wolfMe = me && me.role === 'soi';
    const v = clone(st); v.rng = 0; v.me = p;
    v.players.forEach((P, i) => {
      const known = over || i === p || P.revealed || (wolfMe && P.role === 'soi');
      if (!known) P.role = '?';
      if (!over && i !== p && !(me && me.lover === i)) P.lover = -1;
      if (!over && i !== p) P.lives = 1;
    });
    if (!over) {
      v.seen = me && st.seen[p] ? { [p]: clone(st.seen[p]) } : {};
      v.lovers = me && me.lover >= 0 ? [p, me.lover] : null;
      const nv = st.nv || {}; const r = me ? me.role : '';
      v.nv = { wolf: wolfMe ? clone(nv.wolf) : {}, done: me && nv.done && nv.done[p] ? { [p]: true } : {}, victim: r === 'phu' && st.step === 2 && st.phase === 'night' ? nv.victim : -1, heal: false, poison: -1, guard: r === 'bv' ? nv.guard : null };
      v.lastGuard = r === 'bv' ? st.lastGuard : -1;
      v.potions = r === 'phu' ? clone(st.potions) : null;
    }
    return v;
  }
  function redact(st, p, evs) {
    const v = view(st, p); v.redacted = true; v.pub = st.pub.slice(-120);
    const out = [];
    for (const e of evs || []) { if (e.to && !e.to.includes(p) && st.phase !== 'over') continue; const x = clone(e); delete x.to; out.push(x); }
    return { state: v, events: out };
  }
  TT.ww = { create, step, check, legalActions, waitingOn, view, redact, ROLES, ORDER, LIMITS, DEFAULT_RULES, normRules, suggest, deckProblem, alive };
})(typeof window !== 'undefined' ? window : globalThis);
