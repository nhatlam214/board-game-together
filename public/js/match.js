/* Match controller: drives engines, bots, human input, HUD, in-match dialogs, stats and saving. */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let M = null;
  const now = () => performance.now();
  const S = () => TT.store.d.settings;
  const sfx = (n) => TT.audio.play(n);

  // ---------- lifecycle ----------
  function start(cfg, series) {
    stop(true);
    const E = cfg.game === 'cc' ? TT.cc : TT.bc;
    const seed = cfg.seed != null && cfg.seed !== '' ? (cfg.seed | 0) : ((Math.random() * 2147483646) | 0) + 1;
    const state = E.create({ players: cfg.seats.map((s) => ({ name: s.name })), rules: cfg.rules, seed });
    build({ cfg, state, seed, seats: cfg.seats.map((s) => Object.assign({}, s)), viewer: cfg.seats.findIndex((s) => s.kind === 'human'), handOrder: {}, log: [], elapsed: 0, series: series || { n: 1, wins: cfg.seats.map(() => 0) } });
    M.statsTouched = false; autosave();
    if (state.ruleNotes && state.ruleNotes.length) state.ruleNotes.forEach((n) => toast(n));
    M.inputLocked = true;
    const dur = TT.table.dealIn() || 0;
    for (let i = 0; i < Math.min(14, dur / 0.05); i++) setTimeout(() => sfx('deal'), i * 60);
    sfx('shuffle');
    afterRaw(dur * 1000 + 500, () => {
      M.inputLocked = false;
      const bots = M.seats.map((s, i) => (s.kind === 'bot' ? i : -1)).filter((i) => i >= 0);
      if (bots.length && M.botRng() < 0.8) chat(M.botRng.pick(bots), 'start', 1);
      schedule();
    });
  }
  function resume(sv) {
    stop(true);
    build(sv);
    toast('Đã tải ván đang chơi dở');
    schedule();
  }
  function build(sv) {
    const E = sv.cfg.game === 'cc' ? TT.cc : TT.bc;
    M = {
      cfg: sv.cfg, game: sv.cfg.game, E, state: sv.state, seed: sv.seed, seats: sv.seats, viewer: sv.viewer, handOrder: sv.handOrder || {},
      selected: new Set(), covered: sv.cfg.mode === 'local', timers: [], log: sv.log || [], t0: Date.now() - (sv.elapsed || 0), series: sv.series,
      humans: sv.seats.filter((s) => s.kind === 'human').length, botRng: TT.core.makeRng((sv.seed ^ 0x5bd1e995) + (sv.state.actionId || 0)),
      lastChat: 0, ended: false, paused: false, declareArmed: false, inputLocked: false, deadline: 0, sortMode: 0, theme: sv.cfg.game, reactEnd: 0,
    };
    if (M.humans > 1 && M.covered) { /* first reveal happens when a human must act */ }
    TT.table.setMatch(M);
    TT.ui.showScreen(null);
    $('#hud').hidden = false;
    applyTheme();
    TT.audio.startMusic(M.game);
    renderLog(); renderHUD();
  }
  function applyTheme() { const t = S().theme; TT.bg.setTheme(t === 'auto' ? (M ? M.game : 'menu') : t); }
  function stop(silent) {
    if (!M) return;
    clearTimers(); M.ended = true;
    TT.ui.closeAll(); hideCover();
    M = null; TT.table.setMatch(null);
    $('#hud').hidden = true;
    if (!silent) { TT.ui.showScreen('menu'); TT.bg.setTheme(S().theme === 'auto' ? 'menu' : S().theme); TT.audio.startMusic('menu'); }
  }
  function abandon() { TT.store.d.save = null; TT.store.save(true); stop(); }

  // ---------- timers ----------
  function after(ms, fn) { const id = setTimeout(() => { if (M && !M.paused && !M.ended) fn(); }, ms); M.timers.push(id); return id; }
  function afterRaw(ms, fn) { const id = setTimeout(() => { if (M && !M.ended) fn(); }, ms); M.timers.push(id); return id; }
  function clearTimers() { if (!M) return; M.timers.forEach(clearTimeout); M.timers = []; M.deadline = 0; if (M.reactEnd) M.reactLeft = M.reactEnd - now(); M.reactEnd = 0; }
  const fast = () => S().fast || M.cfg.speed === 'fast';
  function think(p) {
    const base = fast() ? 320 : 820; const d = M.seats[p].prof.diff;
    return base + M.botRng() * base * 0.8 + (d === 'expert' ? 120 : 0);
  }

  // ---------- applying actions ----------
  function act(a, quiet) {
    if (!M || M.ended) return false;
    const r = M.E.step(M.state, a);
    if (!r.ok) { if (!quiet) { sfx('deny'); toast(r.err); } return false; }
    M.state = r.state;
    if (a.p === M.viewer) { M.selected.clear(); M.declareArmed = false; }
    const wait = handleEvents(r.events, a);
    clearTimers();
    renderHUD(); autosave();
    if (wait > 0) { M.inputLocked = true; afterRaw(wait, () => { M.inputLocked = false; schedule(); }); } else schedule();
    return true;
  }
  function botAct(p) {
    const st = M.state; const seat = M.seats[p];
    const v = M.E.view(st, p);
    let a = null;
    try { a = M.game === 'cc' ? TT.ccBot.decide(v, seat.prof, M.botRng) : TT.bcBot.decide(v, seat.prof, M.botRng); } catch (e) { a = null; }
    if (!a || !M.E.check(st, a).ok) { const L = M.E.legalActions(st, p); a = L.find((x) => x.type === 'draw' || x.type === 'pass' || x.type === 'accept') || L[0]; if (a && M.game === 'cc' && a.type === 'play' && TT.cc.needsColor(st.cards[a.card]) && !a.color) a.color = 'r'; }
    if (a) act(a, true);
  }
  function botReactCC(p) {
    const st = M.state; const v = M.E.view(st, p);
    const a = TT.ccBot.react(v, M.seats[p].prof, M.botRng);
    if (a && M.E.check(st, a).ok) act(a, true);
  }

  // ---------- scheduling ----------
  function schedule() {
    if (!M || M.ended || M.paused) return;
    clearTimers(); hideReact();
    const st = M.state;
    if (st.phase === 'over') { finish(); return; }
    if (M.game === 'cc') scheduleCC(); else scheduleBC();
    renderHUD(); autosave();
  }
  const isBot = (p) => M.seats[p].kind === 'bot';
  function scheduleCC() {
    const st = M.state; const cur = st.cur;
    if (isBot(cur)) {
      let d = think(cur);
      if (st.unsafe != null && isBot(st.unsafe) && M.humans) d += 900; // give humans a moment to catch a bot
      after(d, () => botAct(cur));
    } else needHuman(cur, humanTurnCC);
    // out-of-turn bot reactions (late call, catching, jump-in)
    M.seats.forEach((s, p) => {
      if (s.kind !== 'bot') return;
      const D = TT.ccBot.DIFF[s.prof.diff] || TT.ccBot.DIFF.normal;
      if (st.unsafe === p) after(1200 + M.botRng() * 1800 * (s.prof.diff === 'easy' ? 1.5 : 1), () => botReactCC(p));
      else if (st.unsafe != null && st.rules.lastPenalty && st.phase === 'play') after(700 + M.botRng() * 1700 / (D.catchP + 0.2), () => botReactCC(p));
      else if (st.rules.jumpIn && p !== cur && st.pending === 0 && st.phase === 'play' && TT.cc.view(st, p).canPlayIds.length) after(450 + M.botRng() * 1100, () => botReactCC(p));
    });
  }
  function humanTurnCC() {
    const st = M.state;
    if (st.cur === M.viewer && st.phase === 'challenge') { challengeDialog(); return; }
    if (st.rules.timeLimit && st.cur === M.viewer) M.deadline = now() + st.rules.timeLimit * 1000;
    if (S().hints === false) { /* no-op */ }
    sfx('turn');
    renderHUD();
  }
  function scheduleBC() {
    const st = M.state;
    if (st.phase === 'react') { reactWindow(); return; }
    const p = M.E.waitingOn(st)[0];
    if (p == null) return;
    if (isBot(p)) after(think(p) * (st.phase === 'turn' ? 1 : 0.8), () => botAct(p));
    else needHuman(p, () => humanBC(p));
  }
  function humanBC(p) {
    const st = M.state;
    if (st.phase === 'defuse') return placeDialog();
    if (st.phase === 'favor') return giveDialog();
    if (st.phase === 'pick') return pickDialog();
    if (st.phase === 'turn' && st.cur === p) { sfx('turn'); renderHUD(); }
  }

  // ---------- pass-and-play cover ----------
  function needHuman(p, fn) {
    if (M.humans > 1 && (M.viewer !== p || M.covered)) return cover(p, fn);
    M.viewer = p; M.covered = false; fn();
  }
  function cover(p, fn, sub) {
    M.covered = true; M.selected.clear(); hideReact();
    const el = $('#cover'); el.hidden = false;
    el.innerHTML = `<div class="cover-card"><canvas class="pix av" width="112" height="112"></canvas><h2>Đến lượt ${esc(M.seats[p].name)}</h2><p>${esc(sub || 'Đưa máy cho ' + M.seats[p].name + '. Những người khác đừng nhìn trộm nhé!')}</p><button class="btn primary big" id="coverGo">Tôi là ${esc(M.seats[p].name)}, xem bài</button></div>`;
    el.querySelector('canvas').getContext('2d').drawImage(TT.table.avTex(M.seats[p].avatar), 0, 0, 112, 112);
    renderHUD();
    el.querySelector('#coverGo').onclick = () => { hideCover(); M.viewer = p; M.covered = false; M.sortMode = 0; renderHUD(); fn(); };
  }
  function hideCover() { const el = $('#cover'); if (el) { el.hidden = true; el.innerHTML = ''; } }

  // ---------- Boom Cats reaction window ----------
  function reactWindow() {
    const st = M.state; const r = st.react;
    const full = fast() ? 2600 : 4200;
    const key = r.by + ':' + r.nopes + ':' + st.turn + ':' + r.cards[0];
    let dur = full;
    if (M.reactKey === key && M.reactLeft > 600) dur = M.reactLeft; // same window continuing after a pass
    M.reactKey = key; M.reactEnd = now() + dur; M.reactDur = full;
    if (M.humans > 1) M.covered = true; // keep every hand hidden while the table decides
    const waiting = M.E.waitingOn(st);
    for (const p of waiting) if (isBot(p)) after(350 + M.botRng() * dur * 0.55, () => botAct(p));
    after(dur, () => {
      // time is up: every human still able to answer lets it pass
      let s = M.state; const evs = [];
      for (const p of M.E.waitingOn(s)) if (!isBot(p)) { const res = M.E.step(s, { type: 'pass', p }); if (res.ok) { s = res.state; evs.push(...res.events); } }
      if (s !== M.state) { M.state = s; const w = handleEvents(evs, {}); renderHUD(); autosave(); if (w > 0) { M.inputLocked = true; afterRaw(w, () => { M.inputLocked = false; schedule(); }); } else schedule(); }
    });
    showReact(r);
  }
  function lastActor(r) { return r.chain.length ? r.chain[r.chain.length - 1] : r.by; }
  function showReact(r) {
    const el = $('#react'); el.hidden = false;
    const st = M.state;
    const who = esc(M.seats[r.by].name);
    const what = TT.text.BC_PLAY[r.kind];
    const tgt = r.target != null ? ' → ' + esc(M.seats[r.target].name) : '';
    const status = r.nopes ? `<b class="hot">${r.nopes % 2 ? 'Đang bị chặn' : 'Đã được gỡ chặn'}</b> (${r.nopes} Xù Lông)` : 'Ai muốn Xù Lông?';
    let btns = '';
    const humans = M.seats.map((s, i) => (s.kind === 'human' && !st.players[i].out && i !== lastActor(r) ? i : -1)).filter((i) => i >= 0);
    if (M.humans === 1) {
      const me = M.viewer;
      if (humans.includes(me)) {
        const hasNope = st.players[me].hand.some((id) => st.cards[id].k === 'nope');
        const canNow = hasNope && !st.react.passed[me];
        btns = `<button class="btn nope" id="rNope" ${canNow ? '' : 'disabled'}>XÙ LÔNG!</button><button class="btn" id="rPass">Cho qua</button>`;
        if (!hasNope) btns += '<span class="dim">Bạn không có Xù Lông</span>';
      }
    } else {
      btns = humans.map((p) => `<button class="btn nope" data-p="${p}">${esc(M.seats[p].name)} Xù Lông</button>`).join('');
    }
    el.innerHTML = `<div class="react-top"><span>${who} đánh <b>${esc(what)}</b>${tgt}</span><span>${status}</span></div><div class="bar"><i></i></div><div class="react-btns">${btns}</div>`;
    const nb = el.querySelector('#rNope');
    if (nb) nb.onclick = () => { const id = st.players[M.viewer].hand.find((x) => M.state.cards[x].k === 'nope'); if (id != null) act({ type: 'nope', p: M.viewer, card: id }); };
    const pb = el.querySelector('#rPass');
    if (pb) pb.onclick = () => { if (!M.state.react.passed[M.viewer]) act({ type: 'pass', p: M.viewer }, true); else { pb.disabled = true; pb.textContent = 'Đã cho qua'; } };
    el.querySelectorAll('[data-p]').forEach((b) => {
      b.onclick = () => {
        const p = +b.dataset.p; clearTimers();
        cover(p, () => localNope(p), 'Chỉ ' + M.seats[p].name + ' nhìn màn hình. Bạn sẽ xem bài và quyết định có Xù Lông không.');
      };
    });
  }
  function localNope(p) {
    const st = M.state; const id = st.players[p].hand.find((x) => st.cards[x].k === 'nope');
    const body = id == null ? '<p>Bạn không có lá Xù Lông nào.</p>' : '<p>Dùng 1 lá Xù Lông để chặn lá vừa đánh?</p>';
    const btns = [{ label: 'Quay lại', onClick: () => { M.covered = true; schedule(); } }];
    if (id != null) btns.unshift({ label: 'XÙ LÔNG!', cls: 'nope', onClick: () => { M.covered = true; act({ type: 'nope', p, card: id }); } });
    dialog({ title: 'Xù Lông?', html: body, buttons: btns });
  }
  function hideReact() { const el = $('#react'); if (el) { el.hidden = true; el.innerHTML = ''; } }

  // ---------- events → effects, log, chatter ----------
  const N = (p) => (M.seats[p] ? M.seats[p].name : '?');
  function handleEvents(evs, a) {
    const T = TT.table; const st = M.state; let wait = 0;
    const solo = M.humans === 1; const me = M.viewer;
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
            if (c.k !== 'n' && isBot(e.p)) chat(e.p, 'action', 0.3);
            break;
          }
          case 'draw': for (let i = 0; i < Math.min(e.n, 5); i++) setTimeout(() => sfx('draw'), i * 70); if (e.n >= 4) T.shakeIt(5); if (e.n >= 2 && isBot(e.p)) chat(e.p, 'hit', 0.35); break;
          case 'reshuffle': sfx('shuffle'); toast('Hết bài rút, xáo lại chồng bỏ'); break;
          case 'skipped': T.status(e.p, 'skip', 1.2); break;
          case 'jump': T.banner('CHEN LƯỢT!', '#5fd3e8'); break;
          case 'declare': T.status(e.p, 'last', 1.8); sfx('alert'); if (isBot(e.p)) chat(e.p, 'last', 0.6); break;
          case 'caught': T.banner('BẮT LỖI!', '#ff7a2f', { sub: N(e.target) + ' quên báo' }); sfx('hiss'); T.shakeIt(6); if (solo && e.p === me) bump('catches'); break;
          case 'challenge': T.banner(e.ok ? 'THÁCH ĐÚNG!' : 'THÁCH SAI!', e.ok ? '#7ccf8a' : '#e0464e'); sfx(e.ok ? 'saved' : 'deny'); if (solo && e.ok && e.p === me) bump('challengesWon'); break;
          case 'swap': case 'rotate': sfx('shuffle'); if (e.t === 'rotate') T.banner('CHUYỀN BÀI!', '#ffe07a'); break;
          case 'stack': break;
          case 'win': T.stars(T.seatXY(e.p).x, T.seatXY(e.p).y, 60); break;
        }
      } else {
        switch (e.t) {
          case 'play': {
            sfx(e.kind === 'pair' || e.kind === 'triple' || e.kind === 'five' ? 'purr' : 'place');
            const B = { attack: ['VỒ MỒI!', '#ff5a5a'], skip: ['NGỦ TRƯA', '#7fb0ff'], favor: ['NŨNG NỊU', '#ff9fcf'], shuffle: ['LỘN XỘN!', '#5fd3e8'], future: ['RIA TIÊN TRI', '#ffe07a'], pair: ['ĐÔI MÈO!', '#f8e6c0'], triple: ['BỘ BA MÈO!', '#f8e6c0'], five: ['NĂM LÁ!', '#ffe07a'] };
            const b = B[e.kind]; if (b) T.banner(b[0], b[1], { dur: 0.9 });
            if (isBot(e.p)) chat(e.p, 'action', 0.22);
            break;
          }
          case 'nope': T.banner('XÙ LÔNG!', '#c98bff'); sfx('reaction'); T.shakeIt(4); if (isBot(e.p)) chat(e.p, 'nope', 0.45); if (solo && e.p === me) bump('nopes'); break;
          case 'noped': T.banner('BỊ CHẶN', '#c98bff', { size: 44, dur: 0.8 }); break;
          case 'attacked': T.status(e.p, 'text', 1.6, { text: 'x' + e.turns + ' LƯỢT', color: '#ff7a7a' }); sfx('skip'); if (isBot(e.p)) chat(e.p, 'hit', 0.3); break;
          case 'shuffled': sfx('shuffle'); break;
          case 'future': sfx('peek'); if (e.p === me && !isBot(e.p) && !M.covered) { const ids = e.ids.slice(); wait = Math.max(wait, 350); setTimeout(() => futureDialog(ids), 400); } break;
          case 'steal': sfx('purr'); if (e.to === me && !isBot(me) && !M.covered) toast('Bạn trộm được: ' + TT.text.bcLabel(st.cards[e.id])); if (e.from === me && !isBot(me) && !M.covered) toast('Bạn bị trộm mất: ' + TT.text.bcLabel(st.cards[e.id])); if (isBot(e.from)) chat(e.from, 'hit', 0.3); break;
          case 'named': sfx(e.hit ? 'purr' : 'deny'); break;
          case 'give': sfx('place'); if (e.to === me && !isBot(me) && !M.covered) toast('Bạn nhận được: ' + TT.text.bcLabel(st.cards[e.id])); break;
          case 'pick': sfx('select'); break;
          case 'draw': sfx('draw'); break;
          case 'bomb': { T.banner('MÈO BÙM!', '#ff7a2f', { dur: 1.2, size: 72 }); sfx('fuse'); T.shakeIt(8); wait = Math.max(wait, fast() ? 600 : 1100); break; }
          case 'defuse': { const d = fast() ? 450 : 900; setTimeout(() => { if (!M) return; T.banner('ĐƯỢC CỨU!', '#7ccf8a', { sub: 'Cuộn Len dỗ mèo ngủ' }); sfx('saved'); const s = T.seatXY(e.p); T.burst(s.x, s.y, ['#7ccf8a', '#f4ead2'], 24); if (isBot(e.p)) chat(e.p, 'saved', 0.7); }, d); wait = Math.max(wait, d + 500); if (solo && e.p === me) bump('defused'); break; }
          case 'boom': { const d = fast() ? 450 : 900; setTimeout(() => { if (!M) return; sfx('boom'); T.shakeIt(18); const s = T.seatXY(e.p); T.smoke(s.x, s.y, 24); T.burst(s.x, s.y, ['#ff7a2f', '#ffe07a', '#e0464e', '#5d536b'], 40, { speed: 380 }); T.banner('BÙM!', '#ff7a2f', { sub: N(e.p) + ' bị loại' }); T.status(e.p, 'dizzy', 2); if (isBot(e.p)) chat(e.p, 'boom', 0.9); }, d); wait = Math.max(wait, d + 900); break; }
          case 'placed': sfx('place'); break;
          case 'win': setTimeout(() => { if (!M) return; const s = TT.table.seatXY(e.p); T.stars(s.x, s.y, 60); }, 700); break;
          case 'turn': break;
        }
      }
    }
    if (fast()) wait = Math.min(wait, 900);
    return wait;
  }
  function bump(k, n) { const s = TT.store.d.stats; s[k] = (s[k] || 0) + (n || 1); TT.store.save(); }
  function chat(p, kind, prob) {
    if (!S().chatter || !M || !isBot(p)) return;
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

  // ---------- human input from the table ----------
  function playableSet() {
    if (!M || M.covered || M.humans === 0) return null;
    const st = M.state; const me = M.viewer; if (me < 0 || st.players[me].out) return null;
    const key = st.actionId + ':' + me + ':' + M.selected.size;
    if (M._pk === key) return M._ps;
    let set = new Set();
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
    if (!M || M.covered) return false;
    const st = M.state; const me = M.viewer;
    if (M.game === 'cc') return st.cur === me && st.phase === 'play';
    return st.phase === 'turn' && st.cur === me;
  }
  function canDraw() { if (!myTurn() || M.inputLocked) return false; return M.game === 'cc' ? M.state.drawn === null : true; }
  function activeSeats() {
    if (!M) return [];
    const st = M.state;
    if (M.game === 'bc') { if (st.phase === 'react') return [st.react.chain.length ? st.react.chain[st.react.chain.length - 1] : st.react.by]; if (st.phase === 'favor') return [st.favor.to]; }
    return st.phase === 'over' ? [] : [st.cur];
  }
  function onCardTap(id) {
    if (!M || M.covered || M.inputLocked) return;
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
    // Boom Cats: toggle multi-select
    if (st.phase === 'react') { const c = st.cards[id]; if (c.k === 'nope' && !st.react.passed[me]) act({ type: 'nope', p: me, card: id }); else sfx('deny'); return; }
    const c = st.cards[id];
    // every tap explains the card, so the rules are always one touch away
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
    if (!M || M.covered || M.inputLocked) return;
    if (M.game === 'cc') { if (TT.cc.canPlay(M.state, M.viewer, id)) playCC(id); else { sfx('deny'); toast('Không đánh được lá này lúc này'); } return; }
    const st = M.state;
    if (st.phase === 'react') return onCardTap(id);
    const ids = M.selected.has(id) ? [...M.selected] : [id];
    playBC(ids);
  }
  function onDeckTap() {
    if (!M || M.covered || M.inputLocked) return;
    if (!canDraw()) { if (M.game === 'cc' && myTurn() && M.state.drawn !== null) toast('Bạn đã rút rồi: đánh lá vừa rút hoặc bỏ lượt'); else { sfx('deny'); toast('Chưa tới lượt của bạn'); } return; }
    act({ type: 'draw', p: M.viewer });
  }
  function onSeatTap(p) {
    if (!M || M.covered) return;
    const st = M.state;
    if (M.game === 'cc' && st.unsafe === p && p !== M.viewer) { act({ type: 'catch', p: M.viewer, target: p }); return; }
    const s = M.seats[p]; const per = s.kind === 'bot' ? TT.persById(s.prof.pers) : null;
    toast(s.name + (per ? ' · ' + per.trait + ' · ' + TT.DIFF_NAME[s.prof.diff] : '') + ' · ' + st.players[p].hand.length + ' lá');
  }
  function onEmptyTap() { if (M && M.selected.size) { M.selected.clear(); renderHUD(); } hideInspect(); }

  // ---------- Color Clash plays ----------
  function playCC(id) {
    const st = M.state; const me = M.viewer; const c = st.cards[id];
    const finish = (color, target) => {
      const declare = st.players[me].hand.length === 2 && (M.declareArmed || S().autoDeclare);
      act({ type: 'play', p: me, card: id, color, target, declare });
    };
    const withTarget = (color) => {
      if (TT.cc.needsTarget(st, c) && st.players[me].hand.length > 1) targetDialog('Đổi bài với ai?', st.players.map((_, i) => i).filter((i) => i !== me), (t) => finish(color, t));
      else finish(color);
    };
    if (TT.cc.needsColor(c)) colorDialog((col) => withTarget(col)); else withTarget(undefined);
  }
  function challengeDialog() {
    const st = M.state; const by = st.w4 ? st.w4.by : null;
    const prev = st.w4 ? TT.COLOR_NAME[st.w4.prevColor] : '';
    dialog({
      title: 'Bị +4 Đổi Màu', modal: true,
      html: `<p><b>${esc(N(by))}</b> vừa đánh +4 Đổi Màu (màu trước đó: <b>${esc(prev)}</b>).</p><p>Nếu bạn nghĩ họ còn lá màu ${esc(prev)} trên tay, hãy thách đấu. Đúng: họ rút 4 và bạn được đánh tiếp. Sai: bạn rút 6.</p>`,
      buttons: [{ label: 'Nhận 4 lá', onClick: () => act({ type: 'accept', p: M.viewer }) }, { label: 'Thách đấu!', cls: 'primary', onClick: () => act({ type: 'challenge', p: M.viewer }) }],
    });
  }

  // ---------- Boom Cats plays ----------
  function playBC(ids) {
    const st = M.state; const me = M.viewer;
    if (!myTurn()) { sfx('deny'); return; }
    const kind = TT.bc.classify(st, ids);
    if (!kind) { sfx('deny'); toast(ids.length === 1 ? 'Lá mèo không dùng một mình: cần 2 lá giống nhau' : 'Chưa đánh được: cần 2 hoặc 3 lá mèo giống nhau, hoặc 5 lá khác loại'); return; }
    const go = (target, named) => act({ type: 'play', p: me, cards: ids, target, named });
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
      buttons: [{ label: 'Đặt ở vị trí đã chọn', cls: 'primary', onClick: () => act({ type: 'place', p: M.viewer, pos: +d.el.querySelector('#plR').value }) }],
    });
    const r = d.el.querySelector('#plR'); const v = d.el.querySelector('#plV');
    r.oninput = () => { v.textContent = +r.value === n ? 'dưới cùng' : 'lá thứ ' + (+r.value + 1) + ' tính từ trên'; };
    d.el.querySelectorAll('[data-pos]').forEach((b) => (b.onclick = () => { const pos = b.dataset.pos === 'rand' ? Math.floor(Math.random() * (n + 1)) : +b.dataset.pos; d.close(); act({ type: 'place', p: M.viewer, pos }); }));
  }
  function cardPickDialog(title, text, ids, onPick, modal) {
    const st = M.state;
    const d = dialog({ title, modal: modal !== false, html: `<p>${text}</p><div class="pick-grid"></div>`, buttons: modal === false ? [{ label: 'Đóng' }] : [] });
    const grid = d.el.querySelector('.pick-grid');
    ids.forEach((id) => {
      const c = st.cards[id]; const b = document.createElement('button'); b.className = 'pick-card';
      b.appendChild(TT.table.cardCanvas(M.game, c, 3)); const s = document.createElement('span'); s.textContent = TT.text.bcLabel(c); b.appendChild(s);
      if (onPick) b.onclick = () => { d.close(); onPick(id); }; else b.disabled = true;
      grid.appendChild(b);
    });
    return d;
  }
  function giveDialog() {
    const st = M.state; const me = M.viewer;
    cardPickDialog('Nũng Nịu', `<b>${esc(N(st.favor.by))}</b> nũng nịu xin bài. Chọn một lá để đưa:`, st.players[me].hand.slice(), (id) => act({ type: 'give', p: me, card: id }));
  }
  function pickDialog() {
    const st = M.state;
    cardPickDialog('Nhặt bài', 'Chọn 1 lá ở chồng bỏ để lấy về tay:', st.pick.options.slice(), (id) => act({ type: 'pick', p: M.viewer, card: id }));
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
    const d = TT.ui.modal(Object.assign({}, o, { onClose: () => { if (M) M.inputLocked = false; if (o.onClose) o.onClose(); } }));
    return d;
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
    $('#hudTitle').textContent = (M.game === 'cc' ? 'COLOR CLASH' : 'BOOM CATS') + ' · VÁN ' + M.series.n;
    let turn = '';
    const cur = activeSeats()[0];
    if (st.phase === 'over') turn = 'Ván đã kết thúc';
    else if (M.covered) turn = 'Đang chuyền máy...';
    else if (M.game === 'bc' && st.phase === 'react') turn = 'Cửa sổ Xù Lông';
    else if (cur === me) turn = 'Lượt của bạn' + (M.game === 'bc' && st.turns > 1 ? ' (còn ' + st.turns + ' lượt)' : '');
    else turn = 'Lượt của ' + N(cur);
    $('#hudTurn').textContent = turn;
    // prompt + actions
    const A = $('#actions'); A.innerHTML = '';
    const btn = (label, cls, fn, dis) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = label; b.disabled = !!dis; b.onclick = () => { if (M.inputLocked) return; fn(); }; A.appendChild(b); return b; };
    let prompt = '';
    const visible = !M.covered && me >= 0 && !st.players[me].out && st.phase !== 'over';
    if (visible && M.game === 'cc') {
      const mine = st.players[me].hand;
      if (myTurn()) {
        if (st.pending > 0) { prompt = `Bị cộng dồn +${st.pending}: đỡ bằng lá cộng, hoặc nhận bài.`; btn('Nhận +' + st.pending, 'warn', () => act({ type: 'draw', p: me })); }
        else if (st.drawn !== null) { prompt = 'Lá vừa rút đánh được. Đánh luôn hay giữ lại?'; btn('Đánh lá vừa rút', 'primary', () => playCC(st.drawn)); btn('Bỏ lượt', '', () => act({ type: 'pass', p: me })); }
        else { prompt = M.selected.size ? 'Chạm lá đã chọn lần nữa (hoặc bấm Đánh) để đánh.' : 'Chọn lá cùng màu hoặc cùng số. Không có thì bấm chồng bài để rút.'; btn('Rút bài', '', () => act({ type: 'draw', p: me })); }
        if (M.selected.size && st.drawn === null) { const id = [...M.selected][0]; btn('Đánh', 'primary', () => playCC(id)); }
        if (mine.length === 2 && !S().autoDeclare) { const b = btn(M.declareArmed ? 'ĐÃ BÁO MỘT LÁ' : 'MỘT LÁ!', M.declareArmed ? 'ok' : 'hot pulse', () => { M.declareArmed = !M.declareArmed; if (M.declareArmed) sfx('alert'); renderHUD(); }); b.title = 'Bấm trước khi đánh lá áp chót'; }
      } else if (st.phase === 'play') {
        prompt = st.rules.jumpIn ? 'Có lá giống hệt lá trên cùng thì chạm để chen lượt.' : '';
        if (M.selected.size) btn('Chen lượt!', 'primary', () => playCC([...M.selected][0]));
      }
      if (st.unsafe === me) btn('MỘT LÁ! (báo muộn)', 'hot pulse', () => act({ type: 'declare', p: me }));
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
        btn('Rút bài' + (st.turns > 1 ? ' (' + st.turns + ' lượt)' : ''), ids.length ? '' : 'warn', () => act({ type: 'draw', p: me }));
      } else if (st.phase !== 'react') prompt = '';
      if (st.players[me].hand.length > 1) btn('Xếp theo loại', 'ghost', () => sortHand());
      // the player's own private deck knowledge
      const k = st.know[me] || []; const shown = k.slice(0, 3);
      if (shown.some((x) => x != null)) prompt += (prompt ? ' ' : '') + 'Bạn biết: ' + shown.map((x, i) => (i + 1) + '. ' + (x ? TT.text.kindName(x) : '?')).join(', ') + '.';
    }
    if (M.covered) prompt = '';
    $('#prompt').textContent = prompt;
    $('#prompt').hidden = !prompt;
    renderFloaters();
  }
  function renderFloaters() {
    const F = $('#floaters'); F.innerHTML = '';
    if (!M || M.covered || M.game !== 'cc') return;
    const st = M.state; const me = M.viewer;
    if (st.unsafe != null && st.unsafe !== me && st.rules.lastPenalty && st.phase !== 'over' && me >= 0) {
      const p = st.unsafe; const b = document.createElement('button'); b.className = 'btn hot pulse floater'; b.textContent = 'BẮT LỖI!';
      b.dataset.seat = p; b.onclick = () => act({ type: 'catch', p: me, target: p }); F.appendChild(b);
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
  // per-frame: floaters follow seats, timers tick, layout vars
  let lastTick = 0;
  function onFrame() {
    if (!M) return;
    const L = TT.table.state.L;
    const hud = $('#hud'); const hv = Math.round(L.ch * 1.08 + 14) + 'px';
    if (hud.style.getPropertyValue('--hand-h') !== hv) hud.style.setProperty('--hand-h', hv);
    $('#floaters').querySelectorAll('[data-seat]').forEach((b) => { const s = TT.table.seatXY(+b.dataset.seat); b.style.left = s.x + 'px'; b.style.top = s.y - L.av * 0.95 + 'px'; });
    const t = now();
    // reaction countdown bar
    if (M.reactEnd) { const i = $('#react .bar i'); if (i) i.style.width = Math.max(0, (M.reactEnd - t) / M.reactDur * 100) + '%'; }
    // turn time limit (Color Clash)
    const tm = $('#timer');
    if (M.deadline && !M.paused && !M.inputLocked) {
      const left = Math.max(0, M.deadline - t); tm.hidden = false; tm.textContent = Math.ceil(left / 1000) + 's';
      tm.classList.toggle('hot', left < 5000);
      if (left < 5000 && Math.floor(left / 1000) !== lastTick) { lastTick = Math.floor(left / 1000); sfx('tick'); }
      if (left <= 0) { M.deadline = 0; timeUp(); }
    } else tm.hidden = true;
  }
  function timeUp() {
    const st = M.state; const me = M.viewer; if (st.cur !== me) return;
    toast('Hết giờ!'); TT.ui.closeAll();
    if (st.phase === 'challenge') return act({ type: 'accept', p: me });
    if (st.drawn !== null) return act({ type: 'pass', p: me });
    const ok = act({ type: 'draw', p: me });
    if (ok && M.state.cur === me && M.state.drawn !== null) act({ type: 'pass', p: me });
  }

  // ---------- card inspect (hover zoom / long press) ----------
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

  // ---------- card guide (pauses the table while open) ----------
  function openGuide() {
    if (!M || M.ended || document.querySelector('.modal-wrap')) return;
    hideInspect(); M.paused = true; clearTimers(); hideReact();
    TT.ui.guideDialog(M.game, () => { if (M && !M.ended) { M.paused = false; schedule(); } });
  }

  // ---------- pause ----------
  function pause() {
    if (!M || M.ended) return;
    M.paused = true; clearTimers(); hideReact();
    const r = M.state.rules; let rules = '';
    if (M.game === 'cc') {
      rules = TT.text.CC_RULES.filter((x) => r[x.k]).map((x) => x.name).join(', ') || 'Cổ điển, không luật thêm';
      rules += '. Phạt quên báo: ' + (r.lastPenalty ? r.lastPenalty + ' lá' : 'tắt') + '. Giới hạn giờ: ' + (r.timeLimit ? r.timeLimit + ' giây' : 'tắt') + '.';
    } else rules = r.combos === 'full' ? 'Đầy đủ combo (đôi, bộ ba, năm lá)' : 'Chỉ combo đôi';
    TT.ui.modal({
      title: 'Tạm dừng', modal: true,
      html: `<p class="dim">Luật đang chơi: ${esc(rules)}</p><p class="dim">Mã ván: <b>${M.seed}</b></p>`,
      buttons: [
        { label: 'Chơi tiếp', cls: 'primary', onClick: () => { if (M) { M.paused = false; schedule(); } } },
        { label: 'Cài đặt', onClick: () => TT.ui.settingsDialog(() => pause()) },
        { label: 'Cách chơi', onClick: () => TT.ui.howtoDialog(M.game, () => pause()) },
        { label: 'Các lá bài', onClick: () => TT.ui.guideDialog(M.game, () => pause()) },
        { label: 'Bỏ ván', cls: 'danger', onClick: () => TT.ui.confirm('Bỏ ván này?', 'Ván sẽ không được tính vào thống kê.', 'Bỏ ván', () => abandon(), () => pause()) },
      ],
    });
  }

  // ---------- end of match ----------
  function finish() {
    if (M.ended) return;
    M.ended = true; clearTimers(); hideReact(); $('#timer').hidden = true;
    const st = M.state; const w = st.winner; const solo = M.humans === 1; const me = M.seats.findIndex((s) => s.kind === 'human');
    const before = TT.store.unlockList().filter((u) => u.ok).map((u) => u.key);
    const sd = TT.store.d.stats; const mins = (Date.now() - M.t0) / 60000;
    M.series.wins[w] = (M.series.wins[w] || 0) + 1;
    if (solo) {
      const won = w === me;
      sd.games++; sd[M.game + 'Games']++; sd.minutes += mins;
      sd.cardsPlayed += st.stats[me].played;
      if (won) {
        sd.wins++; sd[M.game + 'Wins']++; sd.streak++; sd.bestStreak = Math.max(sd.bestStreak, sd.streak);
        const diffs = M.seats.filter((s) => s.kind === 'bot').map((s) => s.prof.diff);
        if (diffs.some((d) => d === 'hard' || d === 'expert')) sd.hardWins++;
        if (diffs.includes('expert')) sd.expertWins++;
      } else { sd.losses++; sd.streak = 0; }
    } else { sd.localGames++; sd.games++; sd[M.game + 'Games']++; sd.minutes += mins; }
    TT.store.d.save = null; TT.store.save(true);
    const after = TT.store.unlockList().filter((u) => u.ok);
    const fresh = after.filter((u) => !before.includes(u.key)).map((u) => u.name);
    const win = solo && w === me;
    setTimeout(() => sfx(solo ? (win ? 'victory' : 'defeat') : 'victory'), 500);
    setTimeout(() => endDialog(win, fresh, mins), fast() ? 900 : 1700);
  }
  function endDialog(win, fresh, mins) {
    if (!M) return;
    const st = M.state; const w = st.winner; const solo = M.humans === 1;
    const n = M.seats.length;
    let order;
    if (M.game === 'cc') order = M.seats.map((_, i) => i).sort((a, b) => (a === w ? -1 : b === w ? 1 : st.players[a].hand.length - st.players[b].hand.length));
    else order = [w, ...st.elim.slice().reverse()].concat(M.seats.map((_, i) => i).filter((i) => i !== w && !st.elim.includes(i)));
    const head = solo ? (win ? 'BẠN THẮNG!' : (M.game === 'bc' && st.players[M.viewer] && st.players[M.viewer].out ? 'BẠN BỊ LOẠI' : esc(N(w)) + ' THẮNG')) : esc(N(w)) + ' THẮNG!';
    const cols = M.game === 'cc' ? ['Còn', 'Đánh', 'Rút', 'Chức năng'] : ['Hạng', 'Đánh', 'Rút', 'Xù Lông', 'Dỗ mèo'];
    const rows = order.map((p, i) => {
      const s = st.stats[p]; const nm = esc(N(p)) + (M.seats[p].kind === 'bot' ? ` <small>${TT.DIFF_NAME[M.seats[p].prof.diff]}</small>` : '');
      const vals = M.game === 'cc' ? [st.players[p].hand.length + ' lá', s.played, s.drawn, s.actions] : ['#' + (i + 1), s.played, s.drawn, s.nopes, s.defused];
      return `<tr class="${p === w ? 'win' : ''}"><td>${nm}</td>${vals.map((v) => `<td>${v}</td>`).join('')}</tr>`;
    }).join('');
    const series = M.series.n > 1 || M.series.wins.some((x) => x > 1) ? `<p class="series">Tỉ số loạt trận (${M.series.n} ván): ${M.seats.map((s, i) => esc(s.name) + ' ' + (M.series.wins[i] || 0)).join(' · ')}</p>` : '';
    const unl = fresh.length ? `<div class="unlock">Mở khóa mới: ${fresh.map(esc).join(', ')}</div>` : '';
    const html = `<div class="end-head ${win ? 'good' : ''}">${head}</div><table class="stats"><tr><th>Người chơi</th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows}</table>${series}<p class="dim">${st.turn} lượt · ${Math.max(1, Math.round(mins))} phút · Mã ván ${M.seed}</p>${unl}`;
    const cfg = M.cfg; const ser = M.series;
    TT.ui.modal({
      title: 'Kết quả', modal: true, cls: 'end', html,
      buttons: [
        { label: 'Đấu lại', cls: 'primary', onClick: () => { const c2 = Object.assign({}, cfg, { seed: null }); start(c2, { n: ser.n + 1, wins: ser.wins.slice() }); } },
        { label: 'Đổi đối thủ', onClick: () => { stop(true); TT.ui.openSetup(cfg, 'players'); } },
        { label: 'Đổi luật', onClick: () => { stop(true); TT.ui.openSetup(cfg, 'rules'); } },
        { label: 'Về menu', onClick: () => stop() },
      ],
    });
  }

  // ---------- save ----------
  function autosave() {
    if (!M || M.ended) return;
    if (M.state.phase === 'over') { if (TT.store.d.save) { TT.store.d.save = null; TT.store.save(); } return; }
    TT.store.d.save = { v: 1, cfg: M.cfg, state: M.state, seed: M.seed, seats: M.seats, viewer: M.viewer, handOrder: M.handOrder, log: M.log.slice(-40), series: M.series, elapsed: Date.now() - M.t0, at: Date.now() };
    TT.store.save();
  }

  function toast(msg) { TT.ui.toast(msg); }

  document.addEventListener('visibilitychange', () => { if (document.hidden && M && !M.ended && !M.paused && !document.querySelector('.modal-wrap')) pause(); });
  G.addEventListener('keydown', (e) => {
    if (!M || M.ended) return;
    if (e.key === 'Escape') { if (!document.querySelector('.modal-wrap')) pause(); return; }
    if (document.querySelector('.modal-wrap') || M.covered || M.inputLocked) return;
    if (e.key === ' ' || e.key === 'd' || e.key === 'D') { e.preventDefault(); if (canDraw()) onDeckTap(); else if (M.game === 'cc' && myTurn() && M.state.drawn !== null) act({ type: 'pass', p: M.viewer }); }
    else if (e.key === 's' || e.key === 'S') sortHand();
    else if (e.key === 'Enter') { if (M.selected.size) { if (M.game === 'cc') playCC([...M.selected][0]); else playBC([...M.selected]); } }
    else if (e.key === 'u' || e.key === 'U') { if (M.game === 'cc') { if (M.state.unsafe === M.viewer) act({ type: 'declare', p: M.viewer }); else { M.declareArmed = !M.declareArmed; renderHUD(); } } }
    else if (e.key === 'n' || e.key === 'N') { if (M.game === 'bc' && M.state.phase === 'react') { const id = M.state.players[M.viewer].hand.find((x) => M.state.cards[x].k === 'nope'); if (id != null) act({ type: 'nope', p: M.viewer, card: id }); } }
    else if (/^[1-9]$/.test(e.key)) { const ord = M.handOrder[M.viewer] || []; const id = ord[+e.key - 1]; if (id != null) onCardTap(id); }
  });

  TT.match = {
    start, resume, stop, pause, get M() { return M; }, applyTheme,
    openGuide,
    callbacks: { onCardTap, onDrop, onDeckTap, onSeatTap, onEmptyTap, onInspect, onInspectEnd: hideInspect, playableSet, isMyTurn: myTurn, canDraw, activeSeats, canDrag: () => M && !M.covered && !M.inputLocked, onDragStart: () => { hideInspect(); sfx('select'); }, onFrame },
    renderHUD,
    hold(on) { if (!M) return; M.paused = !!on; if (!on) schedule(); },
  };
})(window);
