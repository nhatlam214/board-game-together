/* Online match controller. Same table, effects and dialogs as the local game (match.js),
   but the server owns the state: this only shows what the server sends and sends your moves. */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let M = null;
  const now = () => performance.now();
  const S = () => TT.store.d.settings;
  const sfx = (n) => TT.audio.play(n);
  const toast = (m) => TT.ui.toast(m);

  // ---------- from the server ----------
  function seatsFrom(list, me) { return list.map((s, i) => (i === me ? Object.assign({}, s, { kind: 'human' }) : s)); }
  function onMatch(m) {
    if (m.game !== 'cc' && m.game !== 'bc') { if (M) stop(true); return; } // drawn by simple.js
    const same = M && !M.ended && M.seed === m.seed && M.game === m.game;
    if (same && !m.fresh) { // reconnected into the running match
      M.state = m.state; M.seats = seatsFrom(m.seats, m.you); M.viewer = m.you; M.over = m.over; if (m.payout) M.payout = m.payout;
      applyTimer(m.timer); renderHUD(); prompts();
      if (m.over && !M.endShown) finish(m.series);
      return;
    }
    stop(true);
    if (TT.match.M) TT.match.stop(true); // an online table replaces a local game
    const E = m.game === 'cc' ? TT.cc : TT.bc;
    M = {
      game: m.game, E, state: m.state, seed: m.seed, seats: seatsFrom(m.seats, m.you), viewer: m.you, handOrder: {},
      selected: new Set(), covered: false, timers: [], log: [], t0: Date.now(), series: m.series,
      humans: 1, botRng: TT.core.makeRng((m.seed ^ 0x2545f491) | 0), lastChat: 0, ended: false, paused: false,
      declareArmed: false, inputLocked: false, deadline: 0, sortMode: 0, theme: m.game, reactEnd: 0, reactDur: 1,
      inflight: null, over: !!m.over, promptKey: null, promptDlg: null, speed: m.speed, endShown: false, payout: m.payout || null,
    };
    TT.table.setMatch(M);
    TT.table.state.spawnDefault = true;
    TT.ui.closeAll(); TT.ui.showScreen(null);
    $('#hud').hidden = false; $('#btnChat').hidden = false;
    applyTheme(); TT.audio.startMusic(M.game);
    renderLog(); renderHUD();
    if (m.fresh) {
      M.animLock = true;
      const dur = TT.table.dealIn() || 0;
      for (let i = 0; i < Math.min(14, dur / 0.05); i++) setTimeout(() => sfx('deal'), i * 60);
      sfx('shuffle');
      later(dur * 1000 + 400, () => { M.animLock = false; renderHUD(); prompts(); });
      const bots = M.seats.map((s, i) => (s.kind === 'bot' ? i : -1)).filter((i) => i >= 0);
      if (bots.length) later(dur * 1000 + 300, () => chat(M.botRng.pick(bots), 'start', 0.8));
    } else { toast('Đã vào lại ván đang chơi'); prompts(); }
    applyTimer(m.timer);
    if (m.over) finish(m.series);
  }
  function onUpdate(m) {
    if (!M || M.ended) return;
    hintSpawns(m.events);
    M.state = m.state;
    if (m.by === M.viewer) { M.selected.clear(); M.declareArmed = false; }
    else if (M.selected.size) { const h = new Set(M.state.players[M.viewer].hand); M.selected.forEach((id) => { if (!h.has(id)) M.selected.delete(id); }); }
    const wait = handleEvents(m.events);
    applyTimer(m.timer);
    renderHUD();
    if (wait > 0) { M.animLock = true; clearTimeout(M.animT); M.animT = later(wait, () => { M.animLock = false; renderHUD(); prompts(); }); } else if (!M.animLock) prompts();
    if (m.payout) M.payout = m.payout;
    if (m.over) { M.over = true; finish(m.series); }
  }
  function onSeats(m) { if (!M) return; M.seats = seatsFrom(m.seats, M.viewer); renderHUD(); }
  function onTimer(m) { if (!M || m.actionId !== M.state.actionId) return; applyTimer(m.timer); if (M.state.phase === 'react') showReact(M.state.react); }
  function onAck(m) {
    if (!M || m.aid !== M.inflight) return;
    M.inflight = null; clearTimeout(M.inflightT);
    if (!m.ok && m.err !== 'stale') { sfx('deny'); toast(m.err); }
    renderHUD();
  }
  function onChat(m) {
    if (!M || !m.line || m.line.sys) return;
    const p = M.seats.findIndex((s) => s.pid === m.line.pid);
    if (p >= 0) TT.table.say(p, m.line.text, 4);
    addLog(m.line.name + ': ' + m.line.text);
  }

  // cards that come out of hidden places fly from the right seat
  function hintSpawns(evs) {
    const T = TT.table; const sp = T.state.spawn;
    for (const e of evs || []) {
      if (e.t === 'play' && e.p !== M.viewer) {
        const s = T.seatXY(e.p); const ids = e.id != null ? [e.id] : e.cards || [];
        ids.forEach((id) => sp.set(id, { x: s.x, y: s.y, face: 0, s: 0.45 }));
      }
      if ((e.t === 'steal' || e.t === 'give' || e.t === 'named') && e.to === M.viewer && e.id != null) { const s = T.seatXY(e.from); sp.set(e.id, { x: s.x, y: s.y, face: 0, s: 0.45 }); }
    }
  }
  function applyTimer(t) {
    M.deadline = 0; M.reactEnd = 0;
    if (!t) return;
    const end = TT.net.toPerf(t.end);
    if (t.kind === 'turn' && t.p === M.viewer) M.deadline = end;
    if (t.kind === 'react') { M.reactEnd = end; M.reactDur = t.ms; }
  }

  // ---------- lifecycle ----------
  function later(ms, fn) { const id = setTimeout(() => { if (M && !M.ended) fn(); }, ms); M.timers.push(id); return id; }
  function applyTheme() { const t = S().theme; TT.bg.setTheme(t === 'auto' ? (M ? M.game : 'menu') : t); }
  function stop(silent) {
    if (!M) return;
    M.timers.forEach(clearTimeout); M.ended = true;
    TT.ui.closeAll(); hideReact();
    M = null; TT.table.setMatch(null); TT.table.state.spawnDefault = false;
    $('#hud').hidden = true; $('#btnChat').hidden = true; $('#timer').hidden = true;
    if (!silent) { TT.bg.setTheme(S().theme === 'auto' ? 'menu' : S().theme); TT.audio.startMusic('menu'); }
  }

  // ---------- sending moves ----------
  function act(a) {
    if (!M || M.ended || M.over) return false;
    if (M.inflight) return false;
    a = Object.assign({}, a); delete a.p; // the server knows who you are
    const aid = TT.net.act(a, M.state.actionId);
    if (!aid) { toast('Mất kết nối, đang nối lại...'); return false; }
    M.inflight = aid; clearTimeout(M.inflightT);
    M.inflightT = setTimeout(() => { if (M && M.inflight === aid) { M.inflight = null; renderHUD(); } }, 4000);
    return true;
  }

  // ---------- what the table needs from me right now ----------
  const isBot = (p) => M.seats[p] && (M.seats[p].kind === 'bot' || M.seats[p].auto);
  function prompts() {
    if (!M || M.ended || M.animLock) return;
    const st = M.state; const me = M.viewer;
    let key = null; let open = null;
    if (st.phase !== 'over') {
      if (M.game === 'cc') {
        if (st.cur === me && st.phase === 'challenge') { key = 'chal:' + st.actionId; open = challengeDialog; }
      } else if (st.phase !== 'react') {
        const p = M.E.waitingOn(st)[0];
        if (p === me) {
          if (st.phase === 'defuse') { key = 'def:' + st.actionId; open = placeDialog; }
          if (st.phase === 'favor') { key = 'fav:' + st.actionId; open = giveDialog; }
          if (st.phase === 'pick') { key = 'pick:' + st.actionId; open = pickDialog; }
        }
      }
    }
    if (M.promptDlg && M.promptDlg.key !== key) { const d = M.promptDlg; M.promptDlg = null; d.rec.close(); }
    if (key && !M.promptDlg) { const rec = open(); if (rec) M.promptDlg = { key, rec }; }
    if (M.game === 'bc' && st.phase === 'react') showReact(st.react); else hideReact();
    const turnKey = st.turn + ':' + st.cur;
    if (myTurn() && M.turnSfx !== turnKey) { M.turnSfx = turnKey; sfx('turn'); }
  }

  // ---------- Boom Cats reaction window ----------
  function showReact(r) {
    const el = $('#react'); el.hidden = false;
    const st = M.state; const me = M.viewer;
    const who = esc(N(r.by));
    const what = TT.text.BC_PLAY[r.kind];
    const tgt = r.target != null ? ' → ' + esc(N(r.target)) : '';
    const status = r.nopes ? `<b class="hot">${r.nopes % 2 ? 'Đang bị chặn' : 'Đã được gỡ chặn'}</b> (${r.nopes} Xù Lông)` : 'Ai muốn Xù Lông?';
    const last = r.chain.length ? r.chain[r.chain.length - 1] : r.by;
    let btns = '';
    if (!st.players[me].out && me !== last) {
      const hasNope = st.players[me].hand.some((id) => st.cards[id].k === 'nope');
      const passed = st.react.passed[me];
      btns = `<button class="btn nope" id="rNope" ${hasNope && !passed ? '' : 'disabled'}>XÙ LÔNG!</button><button class="btn" id="rPass" ${passed ? 'disabled' : ''}>${passed ? 'Đã cho qua' : 'Cho qua'}</button>`;
      if (!hasNope) btns += '<span class="dim">Bạn không có Xù Lông</span>';
    }
    el.innerHTML = `<div class="react-top"><span>${who} đánh <b>${esc(what)}</b>${tgt}</span><span>${status}</span></div><div class="bar"><i></i></div><div class="react-btns">${btns}</div>`;
    const nb = el.querySelector('#rNope');
    if (nb) nb.onclick = () => { const id = M.state.players[M.viewer].hand.find((x) => M.state.cards[x].k === 'nope'); if (id != null) act({ type: 'nope', card: id }); };
    const pb = el.querySelector('#rPass');
    if (pb) pb.onclick = () => { if (!M.state.react.passed[M.viewer]) { act({ type: 'pass' }); pb.disabled = true; pb.textContent = 'Đã cho qua'; } };
  }
  function hideReact() { const el = $('#react'); if (el) { el.hidden = true; el.innerHTML = ''; } }

  // ---------- events → effects, log, chatter ----------
  const N = (p) => (M.seats[p] ? M.seats[p].name : '?');
  const fast = () => S().fast || M.speed === 'fast';
  function handleEvents(evs) {
    const T = TT.table; const st = M.state; let wait = 0; const me = M.viewer;
    for (const e of evs) {
      const line = TT.text.logLine(M, e); if (line) addLog(line);
      if (M.game === 'cc') {
        switch (e.t) {
          case 'play': {
            const c = st.cards[e.id]; const P = T.pileXY();
            const col = TT.art.SUIT[e.color] ? TT.art.SUIT[e.color].base : '#fff';
            T.ringPulse(P.x, P.y, col);
            const S2 = { n: 'place', skip: 'skip', rev: 'reverse', d2: 'plus', wild: 'wild', w4: 'plus', swap: 'wild' }; sfx(S2[c.k] || 'place');
            if (c.k === 'w4') setTimeout(() => sfx('wild'), 150);
            const B = { skip: 'CẤM LƯỢT!', rev: 'ĐẢO CHIỀU!', d2: '+2!', w4: '+4!', swap: 'HOÁN ĐỔI!' };
            if (B[c.k]) T.banner(B[c.k], col);
            if (!c.c) T.burst(P.x, P.y, ['#e0464e', '#f2b632', '#36a96a', '#3a78ee'], 26, { speed: 300 });
            if (c.k !== 'n') chat(e.p, 'action', 0.3);
            break;
          }
          case 'draw': for (let i = 0; i < Math.min(e.n, 5); i++) setTimeout(() => sfx('draw'), i * 70); if (e.n >= 4) T.shakeIt(5); if (e.n >= 2) chat(e.p, 'hit', 0.35); break;
          case 'reshuffle': sfx('shuffle'); toast('Hết bài rút, xáo lại chồng bỏ'); break;
          case 'skipped': T.status(e.p, 'skip', 1.2); break;
          case 'jump': T.banner('CHEN LƯỢT!', '#5fd3e8'); break;
          case 'declare': T.status(e.p, 'last', 1.8); sfx('alert'); chat(e.p, 'last', 0.6); break;
          case 'caught': T.banner('BẮT LỖI!', '#ff7a2f', { sub: N(e.target) + ' quên báo' }); sfx('hiss'); T.shakeIt(6); if (e.p === me) bump('catches'); break;
          case 'challenge': T.banner(e.ok ? 'THÁCH ĐÚNG!' : 'THÁCH SAI!', e.ok ? '#7ccf8a' : '#e0464e'); sfx(e.ok ? 'saved' : 'deny'); if (e.ok && e.p === me) bump('challengesWon'); break;
          case 'swap': case 'rotate': sfx('shuffle'); if (e.t === 'rotate') T.banner('CHUYỀN BÀI!', '#ffe07a'); break;
          case 'win': T.stars(T.seatXY(e.p).x, T.seatXY(e.p).y, 60); break;
        }
      } else {
        switch (e.t) {
          case 'play': {
            sfx(e.kind === 'pair' || e.kind === 'triple' || e.kind === 'five' ? 'purr' : 'place');
            const B = { attack: ['VỒ MỒI!', '#ff5a5a'], skip: ['NGỦ TRƯA', '#7fb0ff'], favor: ['NŨNG NỊU', '#ff9fcf'], shuffle: ['LỘN XỘN!', '#5fd3e8'], future: ['RIA TIÊN TRI', '#ffe07a'], pair: ['ĐÔI MÈO!', '#f8e6c0'], triple: ['BỘ BA MÈO!', '#f8e6c0'], five: ['NĂM LÁ!', '#ffe07a'] };
            const b = B[e.kind]; if (b) T.banner(b[0], b[1], { dur: 0.9 });
            chat(e.p, 'action', 0.22);
            break;
          }
          case 'nope': T.banner('XÙ LÔNG!', '#c98bff'); sfx('reaction'); T.shakeIt(4); chat(e.p, 'nope', 0.45); if (e.p === me) bump('nopes'); break;
          case 'noped': T.banner('BỊ CHẶN', '#c98bff', { size: 44, dur: 0.8 }); break;
          case 'attacked': T.status(e.p, 'text', 1.6, { text: 'x' + e.turns + ' LƯỢT', color: '#ff7a7a' }); sfx('skip'); chat(e.p, 'hit', 0.3); break;
          case 'shuffled': sfx('shuffle'); break;
          case 'future': sfx('peek'); if (e.p === me && e.ids) { const ids = e.ids.slice(); wait = Math.max(wait, 350); setTimeout(() => futureDialog(ids), 400); } break;
          case 'steal': sfx('purr'); if (e.id != null && e.to === me) toast('Bạn trộm được: ' + TT.text.bcLabel(st.cards[e.id])); if (e.id != null && e.from === me) toast('Bạn bị trộm mất: ' + TT.text.bcLabel(st.cards[e.id])); chat(e.from, 'hit', 0.3); break;
          case 'named': sfx(e.hit ? 'purr' : 'deny'); break;
          case 'give': sfx('place'); if (e.id != null && e.to === me) toast('Bạn nhận được: ' + TT.text.bcLabel(st.cards[e.id])); break;
          case 'pick': sfx('select'); break;
          case 'draw': sfx('draw'); break;
          case 'bomb': { T.banner('MÈO BÙM!', '#ff7a2f', { dur: 1.2, size: 72 }); sfx('fuse'); T.shakeIt(8); wait = Math.max(wait, fast() ? 600 : 1100); break; }
          case 'defuse': { const d = fast() ? 450 : 900; setTimeout(() => { if (!M) return; T.banner('ĐƯỢC CỨU!', '#7ccf8a', { sub: 'Cuộn Len dỗ mèo ngủ' }); sfx('saved'); const s = T.seatXY(e.p); T.burst(s.x, s.y, ['#7ccf8a', '#f4ead2'], 24); chat(e.p, 'saved', 0.7); }, d); wait = Math.max(wait, d + 500); if (e.p === me) bump('defused'); break; }
          case 'boom': { const d = fast() ? 450 : 900; setTimeout(() => { if (!M) return; sfx('boom'); T.shakeIt(18); const s = T.seatXY(e.p); T.smoke(s.x, s.y, 24); T.burst(s.x, s.y, ['#ff7a2f', '#ffe07a', '#e0464e', '#5d536b'], 40, { speed: 380 }); T.banner('BÙM!', '#ff7a2f', { sub: N(e.p) + ' bị loại' }); T.status(e.p, 'dizzy', 2); chat(e.p, 'boom', 0.9); }, d); wait = Math.max(wait, d + 900); break; }
          case 'placed': sfx('place'); break;
          case 'win': setTimeout(() => { if (!M) return; const s = TT.table.seatXY(e.p); T.stars(s.x, s.y, 60); }, 700); break;
        }
      }
    }
    if (fast()) wait = Math.min(wait, 900);
    return wait;
  }
  function bump(k, n) { const s = TT.store.d.stats; s[k] = (s[k] || 0) + (n || 1); TT.store.save(); }
  function chat(p, kind, prob) {
    if (!S().chatter || !M || p == null || !M.seats[p] || M.seats[p].kind !== 'bot') return;
    const t = now(); if (t - M.lastChat < 2200 || Math.random() > prob) return;
    const line = TT.text.chat(M.seats[p].prof.pers, kind); if (!line) return;
    M.lastChat = t; TT.table.say(p, line, 2.6);
  }
  function addLog(line) { M.log.push(line); if (M.log.length > 80) M.log.shift(); renderLog(); }
  function renderLog() {
    const el = $('#logList'); if (!el || !M) return;
    el.innerHTML = M.log.slice(-40).map((l) => `<li>${esc(l)}</li>`).join('');
    el.scrollTop = el.scrollHeight;
    const last = $('#logLast'); if (last) last.textContent = M.log.length ? M.log[M.log.length - 1] : '';
  }

  // ---------- input from the table ----------
  function playableSet() {
    if (!M || M.over) return null;
    const st = M.state; const me = M.viewer; if (me < 0 || st.players[me].out) return null;
    const key = st.actionId + ':' + me + ':' + M.selected.size;
    if (M._pk === key) return M._ps;
    const set = new Set();
    if (M.game === 'cc') { for (const id of st.players[me].hand) if (TT.cc.canPlay(st, me, id)) set.add(id); }
    else {
      const hand = st.players[me].hand; const C = (id) => st.cards[id];
      if (st.phase === 'react' && !st.react.passed[me]) hand.forEach((id) => { if (C(id).k === 'nope') set.add(id); });
      else if (st.phase === 'turn' && st.cur === me) {
        const cats = {};
        hand.forEach((id) => { const c = C(id); if (['attack', 'skip', 'favor', 'shuffle', 'future'].includes(c.k)) set.add(id); if (c.k === 'cat') (cats[c.cat] = cats[c.cat] || []).push(id); });
        for (const k in cats) if (cats[k].length >= 2) cats[k].forEach((id) => set.add(id));
        if (st.rules.combos === 'full') { const kinds = new Set(hand.map((id) => C(id)).filter((c) => c.k !== 'defuse' && c.k !== 'bomb').map(TT.bc.kindKey)); if (kinds.size >= 5) hand.forEach((id) => { const c = C(id); if (c.k !== 'defuse' && c.k !== 'bomb') set.add(id); }); }
      }
    }
    M._pk = key; M._ps = set; return set;
  }
  function myTurn() {
    if (!M || M.over) return false;
    const st = M.state; const me = M.viewer;
    if (M.game === 'cc') return st.cur === me && st.phase === 'play';
    return st.phase === 'turn' && st.cur === me;
  }
  const busy = () => !M || M.inputLocked || M.animLock || !!M.inflight;
  function canDraw() { if (!myTurn() || busy()) return false; return M.game === 'cc' ? M.state.drawn === null : true; }
  function activeSeats() {
    if (!M) return [];
    const st = M.state;
    if (M.game === 'bc') { if (st.phase === 'react') return [st.react.chain.length ? st.react.chain[st.react.chain.length - 1] : st.react.by]; if (st.phase === 'favor') return [st.favor.to]; }
    return st.phase === 'over' ? [] : [st.cur];
  }
  function onCardTap(id) {
    if (busy()) return;
    const st = M.state; const me = M.viewer;
    if (M.game === 'cc') {
      if (!TT.cc.canPlay(st, me, id)) {
        sfx('deny');
        if (st.cur !== me) toast(st.rules.jumpIn ? 'Chưa tới lượt. Chỉ chen được bằng lá giống hệt lá trên cùng.' : 'Chưa tới lượt của bạn');
        else if (st.phase === 'challenge') toast('Hãy quyết định có thách đấu không');
        else if (st.pending > 0) toast('Đang bị cộng dồn: đỡ bằng lá cộng hoặc bấm chồng bài để nhận');
        else if (st.drawn !== null) toast('Chỉ được đánh lá vừa rút, hoặc bỏ lượt');
        else toast('Lá này không khớp màu hoặc số');
        return;
      }
      if (M.selected.has(id)) playCC(id); else { M.selected = new Set([id]); sfx('select'); renderHUD(); if (st.cards[id].k !== 'n') onInspect(id, false); }
      return;
    }
    if (st.phase === 'react') { const c = st.cards[id]; if (c.k === 'nope' && !st.react.passed[me]) act({ type: 'nope', card: id }); else sfx('deny'); return; }
    const c = st.cards[id];
    if (!myTurn()) { sfx('deny'); onInspect(id, false); return; }
    if (c.k === 'defuse' || c.k === 'nope') { sfx('deny'); onInspect(id, false); return; }
    if (c.k === 'cat' && !M.selected.has(id)) {
      const C = (x) => st.cards[x]; const hand = st.players[me].hand;
      const same = hand.filter((x) => C(x).k === 'cat' && C(x).cat === c.cat);
      const others = [...M.selected].filter((x) => !(C(x).k === 'cat' && C(x).cat === c.cat));
      const five = st.rules.combos === 'full' && new Set(hand.map(C).filter((q) => q.k !== 'defuse' && q.k !== 'bomb').map(TT.bc.kindKey)).size >= 5;
      if (same.length < 2 && !five) { sfx('deny'); toast('Lá mèo không dùng một mình: cần 2 lá ' + TT.bc.CATS[c.cat] + ' mới đánh được'); onInspect(id, false); return; }
      if (same.length >= 2 && !others.length) { const cur = [...M.selected]; M.selected = new Set(cur.length ? same.slice(0, Math.min(same.length, cur.length + 1)) : same.slice(0, 2)); if (!M.selected.has(id)) M.selected.add(id); sfx('select'); renderHUD(); return; }
    }
    if (M.selected.has(id)) M.selected.delete(id); else { M.selected.add(id); onInspect(id, false); }
    sfx('select'); renderHUD();
  }
  function onDrop(id) {
    if (busy()) return;
    if (M.game === 'cc') { if (TT.cc.canPlay(M.state, M.viewer, id)) playCC(id); else { sfx('deny'); toast('Không đánh được lá này lúc này'); } return; }
    const st = M.state;
    if (st.phase === 'react') return onCardTap(id);
    const ids = M.selected.has(id) ? [...M.selected] : [id];
    playBC(ids);
  }
  function onDeckTap() {
    if (busy()) return;
    if (!canDraw()) { if (M.game === 'cc' && myTurn() && M.state.drawn !== null) toast('Bạn đã rút rồi: đánh lá vừa rút hoặc bỏ lượt'); else { sfx('deny'); toast('Chưa tới lượt của bạn'); } return; }
    act({ type: 'draw' });
  }
  function onSeatTap(p) {
    if (!M) return;
    const st = M.state;
    if (M.game === 'cc' && st.unsafe === p && p !== M.viewer && !M.over) { act({ type: 'catch', target: p }); return; }
    const s = M.seats[p]; const per = s.kind === 'bot' ? TT.persById(s.prof.pers) : null;
    const tag = s.kind === 'remote' ? (s.auto ? ' · máy đang chơi thay' : s.online === false ? ' · mất kết nối' : ' · trực tuyến') : '';
    toast(s.name + (per ? ' · ' + per.trait + ' · ' + TT.DIFF_NAME[s.prof.diff] : '') + tag + ' · ' + st.players[p].hand.length + ' lá');
  }
  function onEmptyTap() { if (M && M.selected.size) { M.selected.clear(); renderHUD(); } hideInspect(); }

  // ---------- Color Clash plays ----------
  function playCC(id) {
    const st = M.state; const me = M.viewer; const c = st.cards[id];
    const finish2 = (color, target) => {
      const declare = st.players[me].hand.length === 2 && (M.declareArmed || S().autoDeclare);
      act({ type: 'play', card: id, color, target, declare });
    };
    const withTarget = (color) => {
      if (TT.cc.needsTarget(st, c) && st.players[me].hand.length > 1) targetDialog('Đổi bài với ai?', st.players.map((_, i) => i).filter((i) => i !== me), (t) => finish2(color, t));
      else finish2(color);
    };
    if (TT.cc.needsColor(c)) colorDialog((col) => withTarget(col)); else withTarget(undefined);
  }
  function challengeDialog() {
    const st = M.state; const by = st.w4 ? st.w4.by : null;
    const prev = st.w4 ? TT.COLOR_NAME[st.w4.prevColor] : '';
    return dialog({
      title: 'Bị +4 Đổi Màu', modal: true,
      html: `<p><b>${esc(N(by))}</b> vừa đánh +4 Đổi Màu (màu trước đó: <b>${esc(prev)}</b>).</p><p>Nếu bạn nghĩ họ còn lá màu ${esc(prev)} trên tay, hãy thách đấu. Đúng: họ rút 4 và bạn được đánh tiếp. Sai: bạn rút 6.</p>`,
      buttons: [{ label: 'Nhận 4 lá', onClick: () => act({ type: 'accept' }) }, { label: 'Thách đấu!', cls: 'primary', onClick: () => act({ type: 'challenge' }) }],
    });
  }

  // ---------- Boom Cats plays ----------
  function playBC(ids) {
    const st = M.state; const me = M.viewer;
    if (!myTurn()) { sfx('deny'); return; }
    const kind = TT.bc.classify(st, ids);
    if (!kind) { sfx('deny'); toast(ids.length === 1 ? 'Lá mèo không dùng một mình: cần 2 lá giống nhau' : 'Chưa đánh được: cần 2 hoặc 3 lá mèo giống nhau, hoặc 5 lá khác loại'); return; }
    const go = (target, named) => act({ type: 'play', cards: ids, target, named });
    if (TT.bc.needsTarget(kind)) {
      const ts = TT.bc.alive(st).filter((i) => i !== me && st.players[i].hand.length > 0);
      if (!ts.length) { toast('Không còn ai có bài để nhắm'); return; }
      const title = kind === 'favor' ? 'Nũng Nịu với ai?' : kind === 'pair' ? 'Trộm bài của ai?' : 'Gọi tên lá của ai?';
      targetDialog(title, ts, (t) => { if (kind === 'triple') nameDialog((k) => go(t, k)); else go(t); });
    } else go();
  }
  function placeDialog() {
    const st = M.state; const n = st.deck.length;
    const opts = [{ pos: 0, l: 'Trên cùng' }];
    if (n >= 1) opts.push({ pos: 1, l: 'Thứ 2' });
    if (n >= 2) opts.push({ pos: 2, l: 'Thứ 3' });
    if (n >= 4) opts.push({ pos: Math.floor(n / 2), l: 'Giữa' });
    if (n >= 1) opts.push({ pos: n, l: 'Dưới cùng' });
    const d = dialog({
      title: 'Nhét Mèo Bùm vào đâu?', modal: true,
      html: `<p>Chỉ bạn biết vị trí này. Chồng bài có ${n} lá.</p><div class="place-row">${opts.map((o) => `<button class="btn" data-pos="${o.pos}">${o.l}</button>`).join('')}<button class="btn" data-pos="rand">Ngẫu nhiên</button></div>
        <label class="slider-row">Tự chọn: <input type="range" id="plR" min="0" max="${n}" value="0"> <b id="plV">lá thứ 1 tính từ trên</b></label>`,
      buttons: [{ label: 'Đặt ở vị trí đã chọn', cls: 'primary', onClick: () => act({ type: 'place', pos: +d.el.querySelector('#plR').value }) }],
    });
    const r = d.el.querySelector('#plR'); const v = d.el.querySelector('#plV');
    r.oninput = () => { v.textContent = +r.value === n ? 'dưới cùng' : 'lá thứ ' + (+r.value + 1) + ' tính từ trên'; };
    d.el.querySelectorAll('[data-pos]').forEach((b) => (b.onclick = () => { const pos = b.dataset.pos === 'rand' ? Math.floor(Math.random() * (n + 1)) : +b.dataset.pos; d.close(); act({ type: 'place', pos }); }));
    return d;
  }
  function cardPickDialog(title, text, ids, onPick, modal) {
    const st = M.state;
    const d = dialog({ title, modal: modal !== false, html: `<p>${text}</p><div class="pick-grid"></div>`, buttons: modal === false ? [{ label: 'Đóng' }] : [] });
    const grid = d.el.querySelector('.pick-grid');
    ids.forEach((id) => {
      const c = st.cards[id]; if (!c) return;
      const b = document.createElement('button'); b.className = 'pick-card';
      b.appendChild(TT.table.cardCanvas(M.game, c, 3)); const s = document.createElement('span'); s.textContent = TT.text.bcLabel(c); b.appendChild(s);
      if (onPick) b.onclick = () => { d.close(); onPick(id); }; else b.disabled = true;
      grid.appendChild(b);
    });
    return d;
  }
  function giveDialog() {
    const st = M.state; const me = M.viewer;
    return cardPickDialog('Nũng Nịu', `<b>${esc(N(st.favor.by))}</b> nũng nịu xin bài. Chọn một lá để đưa:`, st.players[me].hand.slice(), (id) => act({ type: 'give', card: id }));
  }
  function pickDialog() {
    const st = M.state;
    return cardPickDialog('Nhặt bài', 'Chọn 1 lá ở chồng bỏ để lấy về tay:', st.pick.options.slice(), (id) => act({ type: 'pick', card: id }));
  }
  function futureDialog(ids) {
    if (!M) return;
    const d = cardPickDialog('Ria Tiên Tri', 'Ba lá trên cùng (trái = lá sẽ rút đầu tiên). Chỉ bạn thấy:', ids, null, false);
    if (!ids.length) d.el.querySelector('p').textContent = 'Chồng bài đã hết.';
  }
  function nameDialog(cb) {
    const keys = ['defuse', 'nope', 'attack', 'skip', 'favor', 'shuffle', 'future', 'cat0', 'cat1', 'cat2', 'cat3', 'cat4'];
    const d = dialog({ title: 'Gọi tên lá muốn lấy', html: '<div class="name-grid"></div>', buttons: [{ label: 'Hủy' }] });
    const g = d.el.querySelector('.name-grid');
    keys.forEach((k) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = TT.text.kindName(k); b.onclick = () => { d.close(); cb(k); }; g.appendChild(b); });
  }

  // ---------- generic dialogs ----------
  function dialog(o) {
    M.inputLocked = true;
    let rec = null;
    rec = TT.ui.modal(Object.assign({}, o, { onClose: () => { if (M) { M.inputLocked = false; if (M.promptDlg && M.promptDlg.rec === rec) M.promptDlg = null; renderHUD(); } if (o.onClose) o.onClose(); } }));
    return rec;
  }
  function colorDialog(cb) {
    const d = dialog({ title: 'Chọn màu', html: '<div class="color-grid"></div>', buttons: [{ label: 'Hủy' }] });
    const g = d.el.querySelector('.color-grid');
    const hand = M.state.players[M.viewer].hand.map((id) => M.state.cards[id]);
    for (const c of TT.cc.COLORS) {
      const b = document.createElement('button'); b.className = 'color-btn'; b.style.setProperty('--c', TT.art.SUIT[c].base);
      const cnt = hand.filter((x) => x.c === c).length;
      b.innerHTML = `<span>${TT.COLOR_NAME[c]}</span><small>${cnt} lá</small>`;
      b.onclick = () => { d.close(); sfx('select'); cb(c); };
      g.appendChild(b);
    }
  }
  function targetDialog(title, list, cb) {
    const d = dialog({ title, html: '<div class="target-grid"></div>', buttons: [{ label: 'Hủy' }] });
    const g = d.el.querySelector('.target-grid');
    for (const p of list) {
      const b = document.createElement('button'); b.className = 'target-btn';
      const cv = document.createElement('canvas'); cv.width = 56; cv.height = 56; cv.className = 'pix'; cv.getContext('2d').drawImage(TT.table.avTex(M.seats[p].avatar), 0, 0, 56, 56);
      b.appendChild(cv); const s = document.createElement('span'); s.textContent = `${M.seats[p].name} · ${M.state.players[p].hand.length} lá`; b.appendChild(s);
      b.onclick = () => { d.close(); sfx('select'); cb(p); };
      g.appendChild(b);
    }
  }

  // ---------- HUD ----------
  function renderHUD() {
    if (!M) return;
    const st = M.state; const me = M.viewer;
    $('#hudTitle').textContent = (M.game === 'cc' ? 'COLOR CLASH' : 'BOOM CATS') + ' · VÁN ' + (M.series ? M.series.n : 1);
    let turn = '';
    const cur = activeSeats()[0];
    if (st.phase === 'over') turn = 'Ván đã kết thúc';
    else if (M.game === 'bc' && st.phase === 'react') turn = 'Cửa sổ Xù Lông';
    else if (cur === me) turn = 'Lượt của bạn' + (M.game === 'bc' && st.turns > 1 ? ' (còn ' + st.turns + ' lượt)' : '');
    else turn = 'Lượt của ' + N(cur) + (isBot(cur) && M.seats[cur].kind === 'remote' ? ' (máy chơi thay)' : '');
    if (!TT.net.open) turn = 'Mất kết nối, đang nối lại...';
    $('#hudTurn').textContent = turn;
    const A = $('#actions'); A.innerHTML = '';
    const btn = (label, cls, fn, dis) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = label; b.disabled = !!dis || !!M.inflight; b.onclick = () => { if (busy()) return; fn(); }; A.appendChild(b); return b; };
    let prompt = '';
    const visible = me >= 0 && !st.players[me].out && st.phase !== 'over';
    if (visible && M.game === 'cc') {
      const mine = st.players[me].hand;
      if (myTurn()) {
        if (st.pending > 0) { prompt = `Bị cộng dồn +${st.pending}: đỡ bằng lá cộng, hoặc nhận bài.`; btn('Nhận +' + st.pending, 'warn', () => act({ type: 'draw' })); }
        else if (st.drawn !== null) { prompt = 'Lá vừa rút đánh được. Đánh luôn hay giữ lại?'; btn('Đánh lá vừa rút', 'primary', () => playCC(st.drawn)); btn('Bỏ lượt', '', () => act({ type: 'pass' })); }
        else { prompt = M.selected.size ? 'Chạm lá đã chọn lần nữa (hoặc bấm Đánh) để đánh.' : 'Chọn lá cùng màu hoặc cùng số. Không có thì bấm chồng bài để rút.'; btn('Rút bài', '', () => act({ type: 'draw' })); }
        if (M.selected.size && st.drawn === null) { const id = [...M.selected][0]; btn('Đánh', 'primary', () => playCC(id)); }
        if (mine.length === 2 && !S().autoDeclare) { const b = btn(M.declareArmed ? 'ĐÃ BÁO MỘT LÁ' : 'MỘT LÁ!', M.declareArmed ? 'ok' : 'hot pulse', () => { M.declareArmed = !M.declareArmed; if (M.declareArmed) sfx('alert'); renderHUD(); }); b.title = 'Bấm trước khi đánh lá áp chót'; }
      } else if (st.phase === 'play') {
        prompt = st.rules.jumpIn ? 'Có lá giống hệt lá trên cùng thì chạm để chen lượt.' : '';
        if (M.selected.size) btn('Chen lượt!', 'primary', () => playCC([...M.selected][0]));
      }
      if (st.unsafe === me) btn('MỘT LÁ! (báo muộn)', 'hot pulse', () => act({ type: 'declare' }));
      if (mine.length > 1) btn(M.sortMode === 1 ? 'Xếp: số' : 'Xếp: màu', 'ghost', () => sortHand());
    } else if (visible && M.game === 'bc') {
      if (myTurn()) {
        const ids = [...M.selected]; const kind = ids.length ? TT.bc.classify(st, ids) : null;
        prompt = ids.length ? (kind ? 'Bấm Đánh để dùng ' + TT.text.BC_PLAY[kind] + '.' : 'Chưa phải cách đánh hợp lệ.') : 'Đánh bài nếu muốn, rồi bấm chồng bài để rút và kết thúc lượt.';
        if (ids.length) { btn(kind ? 'Đánh ' + TT.text.BC_PLAY[kind] : 'Đánh', 'primary', () => playBC(ids), !kind); btn('Bỏ chọn', 'ghost', () => { M.selected.clear(); renderHUD(); }); }
        else { const groups = {}; st.players[me].hand.forEach((id) => { const c = st.cards[id]; if (c.k === 'cat') (groups[c.cat] = groups[c.cat] || []).push(id); });
          for (const k in groups) { const g = groups[k]; if (g.length < 2) continue; const nm = TT.bc.CATS[k].replace(/^Mèo /, '');
            btn('Đánh đôi ' + nm, '', () => playBC(g.slice(0, 2)));
            if (g.length >= 3 && st.rules.combos === 'full') btn('Đánh bộ ba ' + nm, '', () => playBC(g.slice(0, 3))); } }
        btn('Rút bài' + (st.turns > 1 ? ' (' + st.turns + ' lượt)' : ''), ids.length ? '' : 'warn', () => act({ type: 'draw' }));
      } else if (st.phase === 'favor' && st.favor.to !== me) prompt = N(st.favor.to) + ' đang chọn lá để đưa...';
      else if (st.phase === 'defuse' && st.cur !== me) prompt = N(st.cur) + ' đang lén nhét Mèo Bùm lại...';
      if (st.players[me].hand.length > 1) btn('Xếp theo loại', 'ghost', () => sortHand());
      const k = st.know[me] || []; const shown = k.slice(0, 3);
      if (shown.some((x) => x != null)) prompt += (prompt ? ' ' : '') + 'Bạn biết: ' + shown.map((x, i) => (i + 1) + '. ' + (x ? TT.text.kindName(x) : '?')).join(', ') + '.';
    } else if (M.game === 'bc' && st.players[me].out && st.phase !== 'over') prompt = 'Bạn đã bị loại. Ngồi xem mọi người chơi tiếp nhé.';
    $('#prompt').textContent = prompt;
    $('#prompt').hidden = !prompt;
    renderFloaters();
  }
  function renderFloaters() {
    const F = $('#floaters'); F.innerHTML = '';
    if (!M || M.game !== 'cc') return;
    const st = M.state; const me = M.viewer;
    if (st.unsafe != null && st.unsafe !== me && st.rules.lastPenalty && st.phase !== 'over' && me >= 0) {
      const p = st.unsafe; const b = document.createElement('button'); b.className = 'btn hot pulse floater'; b.textContent = 'BẮT LỖI!';
      b.dataset.seat = p; b.onclick = () => act({ type: 'catch', target: p }); F.appendChild(b);
    }
  }
  function sortHand() {
    const st = M.state; const me = M.viewer; const C = (id) => st.cards[id];
    const ord = st.players[me].hand.slice();
    if (M.game === 'cc') {
      const ci = { r: 0, y: 1, g: 2, b: 3, null: 4 }; const ki = { n: 0, skip: 1, rev: 2, d2: 3, wild: 4, swap: 5, w4: 6 };
      M.sortMode = (M.sortMode + 1) % 2;
      if (M.sortMode === 1) ord.sort((a, b) => ci[C(a).c] - ci[C(b).c] || ki[C(a).k] - ki[C(b).k] || C(a).v - C(b).v);
      else ord.sort((a, b) => ki[C(a).k] - ki[C(b).k] || C(a).v - C(b).v || ci[C(a).c] - ci[C(b).c]);
    } else {
      const ki = { defuse: 0, nope: 1, attack: 2, skip: 3, favor: 4, shuffle: 5, future: 6, cat: 7, bomb: 8 };
      ord.sort((a, b) => ki[C(a).k] - ki[C(b).k] || C(a).cat - C(b).cat);
    }
    M.handOrder[me] = ord; sfx('shuffle'); renderHUD();
  }
  let lastTick = 0;
  function onFrame() {
    if (!M) return;
    const L = TT.table.state.L;
    const hud = $('#hud'); const hv = Math.round(L.ch * 1.08 + 14) + 'px';
    if (hud.style.getPropertyValue('--hand-h') !== hv) hud.style.setProperty('--hand-h', hv);
    $('#floaters').querySelectorAll('[data-seat]').forEach((b) => { const s = TT.table.seatXY(+b.dataset.seat); b.style.left = s.x + 'px'; b.style.top = s.y - L.av * 0.95 + 'px'; });
    const t = now();
    if (M.reactEnd) { const i = $('#react .bar i'); if (i) i.style.width = Math.max(0, (M.reactEnd - t) / M.reactDur * 100) + '%'; }
    const tm = $('#timer');
    if (M.deadline) {
      const left = Math.max(0, M.deadline - t); tm.hidden = false; tm.textContent = Math.ceil(left / 1000) + 's';
      tm.classList.toggle('hot', left < 5000);
      if (left < 5000 && left > 0 && Math.floor(left / 1000) !== lastTick) { lastTick = Math.floor(left / 1000); sfx('tick'); }
      if (left <= 0) { M.deadline = 0; tm.hidden = true; }
    } else tm.hidden = true;
  }

  // ---------- card inspect ----------
  function onInspect(id, hover) {
    if (!M) return;
    const c = M.state.cards[id]; if (!c) return;
    const el = $('#inspect'); el.innerHTML = ''; el.hidden = false;
    el.appendChild(TT.table.cardCanvas(M.game, c, 5));
    const t = document.createElement('div'); t.className = 'insp-text';
    const name = M.game === 'cc' ? TT.text.ccLabel(c) : TT.text.bcLabel(c);
    const desc = M.game === 'cc' ? TT.text.ccDesc(c, M.state.rules) : TT.text.bcDesc(c);
    if (M.game === 'bc') {
      const info = TT.text.bcCard(c, M.state.rules);
      t.innerHTML = `<span class="insp-role">${esc(info.role)}</span><b>${esc(name)}</b><p>${esc(desc)}</p><p class="dim">${esc(info.like)}</p>`;
    } else t.innerHTML = `<b>${esc(name)}</b><p>${esc(desc)}</p>`;
    el.appendChild(t);
    clearTimeout(M.inspT);
    if (!hover) M.inspT = setTimeout(hideInspect, 4200);
  }
  function hideInspect() { const el = $('#inspect'); if (el) el.hidden = true; }
  function openGuide() { if (!M || document.querySelector('.modal-wrap')) return; hideInspect(); TT.ui.guideDialog(M.game, () => {}); }

  // ---------- menu (an online table never pauses) ----------
  function pause() {
    if (!M) return;
    const r = M.state.rules; let rules = '';
    if (M.game === 'cc') {
      rules = TT.text.CC_RULES.filter((x) => r[x.k]).map((x) => x.name).join(', ') || 'Cổ điển, không luật thêm';
      rules += '. Phạt quên báo: ' + (r.lastPenalty ? r.lastPenalty + ' lá' : 'tắt') + '. Giới hạn giờ: ' + (r.timeLimit ? r.timeLimit + ' giây' : 'tắt') + '.';
    } else rules = r.combos === 'full' ? 'Đầy đủ combo (đôi, bộ ba, năm lá)' : 'Chỉ combo đôi';
    const room = TT.lobby.room;
    TT.ui.modal({
      title: 'Menu', html: `<p class="dim">Bàn trực tuyến không tạm dừng được: mọi người vẫn đang chơi.</p><p class="dim">Phòng <b>${esc(room ? room.code : '')}</b> · Luật: ${esc(rules)}</p>`,
      buttons: [
        { label: 'Về bàn', cls: 'primary' },
        { label: 'Cài đặt', onClick: () => TT.ui.settingsDialog(() => pause()) },
        { label: 'Cách chơi', onClick: () => TT.ui.howtoDialog(M.game, () => pause()) },
        { label: 'Rời phòng', cls: 'danger', onClick: () => TT.ui.confirm('Rời phòng?', 'Máy sẽ chơi thay bạn ở ván này. Bạn có thể vào lại bằng mã phòng.', 'Rời phòng', () => TT.lobby.leave(), () => pause()) },
      ],
    });
  }
  function chatPrompt() {
    if (!M) return;
    const d = TT.ui.modal({ title: 'Nhắn cả bàn', html: '<input id="chatIn" maxlength="160" placeholder="Nhập tin nhắn..." style="width:100%">', buttons: [{ label: 'Thôi' }, { label: 'Gửi', cls: 'primary', onClick: () => { const v = inp.value.trim(); if (v) TT.net.send({ t: 'chat', text: v }); } }] });
    const inp = d.el.querySelector('#chatIn'); inp.focus();
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const v = inp.value.trim(); if (v) TT.net.send({ t: 'chat', text: v }); d.close(); } };
  }

  // ---------- end of match ----------
  function finish(series) {
    if (!M || M.endShown) return;
    M.endShown = true; M.over = true; M.series = series || M.series; hideReact(); $('#timer').hidden = true; M.deadline = 0;
    if (M.promptDlg) { const d = M.promptDlg; M.promptDlg = null; d.rec.close(); }
    const st = M.state; const w = st.winner; const me = M.viewer;
    const sd = TT.store.d.stats; const mins = (Date.now() - M.t0) / 60000;
    sd.games++; sd[M.game + 'Games']++; sd.minutes += mins; sd.cardsPlayed += st.stats[me].played; sd.onlineGames = (sd.onlineGames || 0) + 1;
    if (w === me) { sd.wins++; sd[M.game + 'Wins']++; sd.streak++; sd.bestStreak = Math.max(sd.bestStreak, sd.streak); } else { sd.losses++; sd.streak = 0; }
    TT.store.save(true);
    const win = w === me;
    setTimeout(() => sfx(win ? 'victory' : 'defeat'), 500);
    setTimeout(() => endDialog(win, mins), fast() ? 900 : 1700);
  }
  function endDialog(win, mins) {
    if (!M) return;
    const st = M.state; const w = st.winner;
    let order;
    if (M.game === 'cc') order = M.seats.map((_, i) => i).sort((a, b) => (a === w ? -1 : b === w ? 1 : st.players[a].hand.length - st.players[b].hand.length));
    else order = [w, ...st.elim.slice().reverse()].concat(M.seats.map((_, i) => i).filter((i) => i !== w && !st.elim.includes(i)));
    const head = win ? 'BẠN THẮNG!' : (M.game === 'bc' && st.players[M.viewer] && st.players[M.viewer].out ? 'BẠN BỊ LOẠI · ' + esc(N(w)) + ' THẮNG' : esc(N(w)) + ' THẮNG');
    const cols = M.game === 'cc' ? ['Còn', 'Đánh', 'Rút', 'Chức năng'] : ['Hạng', 'Đánh', 'Rút', 'Xù Lông', 'Dỗ mèo'];
    const rows = order.map((p, i) => {
      const s = st.stats[p]; const seat = M.seats[p];
      const nm = esc(N(p)) + (seat.kind === 'bot' ? ` <small>${TT.DIFF_NAME[seat.prof.diff]}</small>` : seat.auto ? ' <small>máy chơi thay</small>' : p === M.viewer ? ' <small>(bạn)</small>' : '');
      const vals = M.game === 'cc' ? [st.players[p].hand.length + ' lá', s.played, s.drawn, s.actions] : ['#' + (i + 1), s.played, s.drawn, s.nopes, s.defused];
      return `<tr class="${p === w ? 'win' : ''}"><td>${nm}</td>${vals.map((v) => `<td>${v}</td>`).join('')}</tr>`;
    }).join('');
    const ser = M.series;
    const series = ser && (ser.n > 1 || ser.wins.some((x) => x > 1)) ? `<p class="series">Tỉ số loạt trận (${ser.n} ván): ${M.seats.map((s, i) => esc(s.name) + ' ' + (ser.wins[i] || 0)).join(' · ')}</p>` : '';
    const host = TT.lobby.isHost();
    const my = M.payout && M.payout[M.viewer];
    const net = my ? my.got - my.fee : 0;
    const coins = my && my.fee ? `<p class="payout">Phí bàn ${TT.wallet.fmt(my.fee)} xu · nhận về ${TT.wallet.fmt(my.got)} xu · <span class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : '−'}${TT.wallet.fmt(Math.abs(net))} xu</span>${my.why ? '<br><small>' + esc(my.why) + '</small>' : ''}</p>` : '';
    const html = `<div class="end-head ${win ? 'good' : ''}">${head}</div>${coins}<table class="stats"><tr><th>Người chơi</th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows}</table>${series}<p class="dim">${st.turn} lượt · ${Math.max(1, Math.round(mins))} phút</p>${host ? '' : '<p class="dim">Chờ chủ phòng chọn đấu lại hoặc về phòng chờ...</p>'}`;
    const buttons = host
      ? [{ label: 'Đấu lại', cls: 'primary', onClick: () => TT.net.send({ t: 'rematch' }) }, { label: 'Về phòng chờ', onClick: () => TT.net.send({ t: 'lobby' }) }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }]
      : [{ label: 'Xem bàn', cls: 'primary' }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }];
    M.endDlg = TT.ui.modal({ title: 'Kết quả', modal: true, cls: 'end', html, buttons });
  }

  G.addEventListener('keydown', (e) => {
    if (!M || M.ended) return;
    if (e.key === 'Escape') { if (!document.querySelector('.modal-wrap')) pause(); return; }
    if (document.querySelector('.modal-wrap') || busy() || M.over) return;
    if (e.key === ' ' || e.key === 'd' || e.key === 'D') { e.preventDefault(); if (canDraw()) onDeckTap(); else if (M.game === 'cc' && myTurn() && M.state.drawn !== null) act({ type: 'pass' }); }
    else if (e.key === 's' || e.key === 'S') sortHand();
    else if (e.key === 'Enter') { if (M.selected.size) { if (M.game === 'cc') playCC([...M.selected][0]); else playBC([...M.selected]); } }
    else if (e.key === 'u' || e.key === 'U') { if (M.game === 'cc') { if (M.state.unsafe === M.viewer) act({ type: 'declare' }); else { M.declareArmed = !M.declareArmed; renderHUD(); } } }
    else if (e.key === 'n' || e.key === 'N') { if (M.game === 'bc' && M.state.phase === 'react') { const id = M.state.players[M.viewer].hand.find((x) => M.state.cards[x].k === 'nope'); if (id != null) act({ type: 'nope', card: id }); } }
    else if (/^[1-9]$/.test(e.key)) { const ord = M.handOrder[M.viewer] || []; const id = ord[+e.key - 1]; if (id != null) onCardTap(id); }
  });

  TT.net.on('match', onMatch);
  TT.net.on('update', onUpdate);
  TT.net.on('seats', onSeats);
  TT.net.on('timer', onTimer);
  TT.net.on('ack', onAck);
  TT.net.on('chat', onChat);
  TT.net.on('down', () => { if (M) renderHUD(); });
  TT.net.on('up', () => { if (M) renderHUD(); });

  TT.netmatch = {
    stop, pause, openGuide, chatPrompt, applyTheme, renderHUD, get M() { return M; },
    callbacks: { onCardTap, onDrop, onDeckTap, onSeatTap, onEmptyTap, onInspect, onInspectEnd: hideInspect, playableSet, isMyTurn: myTurn, canDraw, activeSeats, canDrag: () => M && !busy() && !M.over, onDragStart: () => { hideInspect(); sfx('select'); }, onFrame },
  };
})(window);
