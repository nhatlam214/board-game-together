/* Server version: a copy of the artifact's play.js. Online it only renders: the game runs on the server
   (net.server), which also keeps the score and the coins, so the menu and end dialog come from net (srvplay.js).
   Board runner for Poker, Xì dách and Ma sói: drives the engines, bots, pass-and-play covers, online seats and a DOM
   table. It plugs into TT.match so the menu, setup and online code call one API for every game. */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GAMES = { pk: 1, xd: 1, ww: 1 };
  const NAME = { pk: 'Poker', xd: 'Xì dách', ww: 'Ma sói' };
  const THEME = { pk: 'felt', xd: 'felt', ww: 'dusk' };
  const MUSIC = { pk: 'menu', xd: 'cc', ww: 'bc' };
  const BOTS = { pk: () => TT.pkBot, xd: () => TT.xdBot, ww: () => TT.wwBot };
  // games that plug in from their own file: TT.play.register(id, def) (see GAMES.md for the contract)
  const EXT = {};
  const X = () => (P ? EXT[P.game] : null);
  let P = null;
  const now = () => performance.now();
  const S = () => TT.store.d.settings;
  const sfx = (n) => TT.audio.play(n);
  const toast = (m) => TT.ui.toast(m);
  const fast = () => S().fast || (P && P.cfg.speed === 'fast');
  const N = (p) => (P && P.seats[p] ? P.seats[p].name : '?');
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isBot = (p) => P.seats[p] && P.seats[p].kind === 'bot';
  const ROLE = (r) => (TT.ww.ROLES[r] ? TT.ww.ROLES[r].name : 'Chưa rõ');

  // ---------- lifecycle ----------
  function start(cfg, series) {
    stop(true);
    const E = TT[cfg.game];
    const seed = cfg.seed != null && cfg.seed !== '' ? (cfg.seed | 0) : ((Math.random() * 2147483646) | 0) + 1;
    const rules = cfg.game === 'ww' || EXT[cfg.game] ? E.normRules(cfg.rules, cfg.seats.length) : E.normRules(cfg.rules);
    const state = E.create({ players: cfg.seats.map((s) => ({ name: s.name })), rules, seed });
    build({ cfg: Object.assign({}, cfg, { rules }), state, seed, seats: cfg.seats.map((s) => Object.assign({}, s)), viewer: cfg.seats.findIndex((s) => s.kind === 'human'), log: [], elapsed: 0, series: series || { n: 1, wins: cfg.seats.map(() => 0) } });
    if (P.game === 'ww') { P.news = ['Đêm 1 buông xuống. Cả làng nhắm mắt.']; banner('ĐÊM 1', '#9fb4ff', 'Cả làng đi ngủ'); }
    addLog(EXT[P.game] ? NAME[P.game] + ': ' + rulesText(P.game, rules, cfg.seats.length) : P.game === 'ww' ? 'Ván Ma sói bắt đầu: ' + rolesLine(rules.roles, cfg.seats.length) : NAME[P.game] + ': mỗi người ' + num(rules.stack) + ' chip');
    autosave();
    if (P.net) P.net.push(P.state, []);
    sfx('shuffle');
    P.inputLocked = true;
    afterRaw(fast() ? 400 : 900, () => { P.inputLocked = false; schedule(); });
  }
  function resume(sv) { stop(true); build(sv); toast('Đã tải ván đang chơi dở'); schedule(); }
  function build(sv) {
    P = {
      cfg: sv.cfg, game: sv.cfg.game, E: TT[sv.cfg.game], state: sv.state, seed: sv.seed, seats: sv.seats, viewer: sv.viewer, actor: -1,
      covered: false, timers: [], botT: {}, log: sv.log || [], t0: Date.now() - (sv.elapsed || 0), series: sv.series,
      net: sv.cfg.net || null, online: !!sv.cfg.net, humans: sv.cfg.net ? 1 : sv.seats.filter((s) => s.kind === 'human').length,
      botRng: TT.core.makeRng((sv.seed ^ 0x2545f491) + (sv.state.actionId || 0) + 1),
      ended: false, paused: false, reveal: sv.reveal || [], pickReveal: false, inputLocked: false, sending: false, hold: null, sel: [], raise: null, betAmt: 0, news: sv.news || [], bubbles: {},
      reactEnd: 0, dayKey: null, dayT: null, dayLeft: 0, privNote: null, cueKey: '',
    };
    P.local = !P.online && P.humans > 1;
    if (P.local) P.viewer = -1;
    if (P.local && P.game === 'ww') { if (!sv.state.actionId && !sv.reveal) P.reveal = P.seats.map((s, i) => (s.kind === 'human' ? { p: i } : null)).filter(Boolean); }
    TT.table.setMatch(null);
    TT.ui.showScreen(null);
    const hud = $('#hud'); hud.hidden = false; hud.classList.add('board-mode'); hud.style.setProperty('--hand-h', '10px');
    const B = $('#board'); B.hidden = false; B.className = 'board-' + P.game; B.innerHTML = '';
    $('#btnGuide').textContent = P.game === 'ww' ? 'VAI' : 'LUẬT';
    applyTheme(); TT.audio.startMusic(MUSIC[P.game]);
    clearInterval(tickT); tickT = setInterval(tick, 250);
    renderLog(); render();
  }
  function applyTheme() { const t = S().theme; TT.bg.setTheme(t === 'auto' ? (P ? THEME[P.game] : 'menu') : t); }
  function stop(silent) {
    if (!P) return;
    clearAll(); P.ended = true; clearInterval(tickT);
    TT.ui.closeAll(); hideCover();
    P = null;
    const hud = $('#hud'); hud.hidden = true; hud.classList.remove('board-mode');
    const B = $('#board'); B.hidden = true; B.innerHTML = '';
    $('#actions').innerHTML = ''; $('#prompt').hidden = true; $('#timer').hidden = true; $('#btnGuide').textContent = 'LÁ BÀI';
    if (!silent) { TT.ui.showScreen('menu'); TT.bg.setTheme(S().theme === 'auto' ? 'menu' : S().theme); TT.audio.startMusic('menu'); }
  }
  function abandon() { if (TT.coins && P) TT.coins.leave(P); TT.store.d.save = null; TT.store.save(true); stop(); }

  // ---------- timers ----------
  let tickT = null;
  function after(ms, fn) { const id = setTimeout(() => { if (P && !P.paused && !P.ended) fn(); }, ms); P.timers.push(id); return id; }
  function afterRaw(ms, fn) { const id = setTimeout(() => { if (P && !P.ended) fn(); }, ms); P.timers.push(id); return id; }
  function clearTimers() { if (!P) return; P.timers.forEach(clearTimeout); P.timers = []; }
  function clearBots() { if (!P) return; for (const k in P.botT) clearTimeout(P.botT[k].id); P.botT = {}; }
  function stashDay() { if (P && P.dayT) { P.dayLeft = Math.max(500, P.reactEnd - now()); clearTimeout(P.dayT); P.dayT = null; } if (P && P.extT) { P.extLeft = Math.max(800, P.extEnd - now()); clearTimeout(P.extT); P.extT = null; } }
  function clearAll() { clearTimers(); clearBots(); stashDay(); }
  function think(p) {
    const st = P.state; const k = fast() ? 0.45 : 1; const R = P.botRng; const d = P.seats[p].prof && P.seats[p].prof.diff;
    let ms;
    if (EXT[P.game]) ms = EXT[P.game].think ? EXT[P.game].think(st, p, d, R) : 700 + R() * 900;
    else if (P.game === 'pk') ms = 900 + R() * 900 + (d === 'expert' ? 200 : 0);
    else if (P.game === 'xd') ms = st.phase === 'bet' ? 500 + R() * 1400 : 650 + R() * 700;
    else if (st.phase === 'night') ms = 1300 + R() * 2400;
    else if (st.phase === 'day') { const said = st.players[p].says; ms = said ? 1500 + R() * 4000 : 2000 + R() * Math.min(9000, Math.max(3000, (st.rules.talk || 40) * 250)); }
    else if (st.phase === 'vote') ms = 900 + R() * 2400;
    else ms = 1800 + R() * 800;
    return ms * k;
  }
  const phaseKey = (st) => [st.phase, st.step, st.night, st.day, st.handNo, st.round, st.street, st.cur].join('|');

  // ---------- applying actions ----------
  function act(a, quiet) {
    if (!P || P.ended) return false;
    if (P.net && P.net.role === 'guest') return guestSend(a, quiet);
    const prev = P.state;
    const r = P.E.step(P.state, a);
    if (!r.ok) { if (!quiet) { sfx('deny'); toast(r.err); } return false; }
    P.state = r.state;
    if (P.net) P.net.push(P.state, r.events);
    P.sel = []; P.raise = null;
    const wait = handleEvents(r.events, prev);
    if (P.privNote && P.local) {
      const t = P.privNote; P.privNote = null; P.inputLocked = true; clearBots(); render(); autosave();
      TT.ui.modal({ title: 'Chỉ mình bạn xem', modal: true, html: `<p class="big-note">${esc(t)}</p><p class="dim">Nhớ kỹ rồi bấm Xong. Màn hình sẽ che lại trước khi đưa máy cho người khác.</p>`, buttons: [{ label: 'Xong', cls: 'primary', onClick: () => { if (!P) return; P.inputLocked = false; P.covered = true; schedule(); } }] });
      return true;
    }
    render(); autosave();
    if (wait > 0) { P.inputLocked = true; clearTimers(); clearBots(); afterRaw(wait, () => { P.inputLocked = false; P.hold = null; schedule(); }); } else schedule();
    return true;
  }
  function botAct(p) {
    if (!P || P.ended || P.paused || P.inputLocked) return;
    const st = P.state; if (!isBot(p) || !P.E.waitingOn(st).includes(p)) { schedule(); return; }
    const v = P.E.view(st, p); v.me = p;
    let a = null;
    try { a = BOTS[P.game]().decide(v, P.seats[p].prof || { pers: 'miso', diff: 'normal' }, P.botRng); } catch (e) { a = null; }
    if (!a || !P.E.check(st, a).ok) {
      const L = P.E.legalActions(st, p);
      a = L.find((x) => x.type === 'check' || x.type === 'stand' || x.type === 'ready') || L.find((x) => x.type === 'call' || x.type === 'bet') || L[0];
    }
    if (!a || !act(a, true)) schedule();
  }

  // ---------- online ----------
  function guestSend(a, quiet) {
    if (P.sending) return false;
    let ck; try { ck = P.E.check(P.state, a); } catch (e) { ck = { ok: true }; }
    if (!ck.ok) { if (!quiet) { sfx('deny'); toast(ck.err); } return false; }
    P.net.send(a); P.sending = true; P.sel = []; P.raise = null;
    clearTimeout(P.lockT); P.lockT = setTimeout(() => { if (P && P.sending) { P.sending = false; render(); } }, 9000);
    render(); return true;
  }
  function remoteAct(p, a) {
    if (!P || P.ended || !P.net || P.net.role !== 'host' || !a || typeof a !== 'object') return false;
    const s = P.seats[p]; if (!s) return false;
    if (s.kind === 'bot' && s.uid && s.away) { s.kind = 'remote'; s.away = false; toast(s.name + ' đã quay lại'); }
    if (s.kind !== 'remote') return false;
    const b = clone(a); b.p = p;
    if (b.type === 'end' || b.type === 'startVote') return false;
    return act(b, true);
  }
  function startGuest(pl, net) {
    stop(true);
    const seats = pl.seats.map((s, i) => Object.assign({}, s, { kind: i === pl.seat ? 'human' : s.kind === 'human' ? 'remote' : s.kind }));
    const cfg = { game: pl.cfg.game, rules: pl.cfg.rules, speed: pl.cfg.speed, mode: 'online', net, seats };
    build({ cfg, state: TT.net.unpack(pl.state), seed: 0, seats, viewer: pl.seat, log: [], elapsed: 0, series: pl.series || { n: 1, wins: seats.map(() => 0) } });
    P.reactEnd = pl.reactLeft ? now() + pl.reactLeft : 0;
    sfx('shuffle'); schedule();
  }
  function netState(pl, evs) {
    if (!P || !P.net || P.net.role !== 'guest') return;
    clearTimeout(P.lockT); P.sending = false;
    const prev = P.state;
    P.state = TT.net.unpack(pl.state);
    P.seats.forEach((s, i) => { const t = pl.seats[i]; if (t && i !== P.viewer) { s.kind = t.kind === 'human' ? 'remote' : t.kind; s.name = t.name; s.prof = t.prof || s.prof; } });
    P.reactEnd = pl.reactLeft ? now() + pl.reactLeft : 0; if (pl.series) P.series = pl.series;
    if (P.ended) return;
    P.sel = P.sel.filter((t) => P.state.players[t] && P.state.players[t].alive !== false);
    const wait = handleEvents(evs, prev);
    render();
    if (wait > 0) { P.inputLocked = true; clearTimers(); afterRaw(wait, () => { P.inputLocked = false; P.hold = null; schedule(); }); } else if (!P.inputLocked) schedule();
  }
  function guestSchedule() {
    const st = P.state;
    if (st.phase === 'over') { finish(); return; }
    P.actor = P.viewer;
    if (P.E.waitingOn(st).includes(P.viewer)) cue();
    render();
  }
  function botFor(p) {
    const s = P && P.seats[p]; if (!s || s.kind !== 'remote') return;
    s.kind = 'bot'; s.away = true; s.prof = s.prof || { pers: 'miso', diff: 'normal' };
    toast('Máy chơi thay ' + s.name); P.net.push(P.state, []); schedule();
  }

  // ---------- scheduling ----------
  function schedule() {
    if (!P || P.ended || P.paused || P.inputLocked) return;
    if (P.net && P.net.role === 'guest') return guestSchedule();
    const st = P.state;
    if (st.phase === 'over') { clearBots(); finish(); return; }
    if (P.reveal.length) { clearBots(); showReveal(); return; }
    const W = P.E.waitingOn(st); const key = phaseKey(st);
    for (const k in P.botT) if (!W.includes(+k) || P.botT[k].key !== key) { clearTimeout(P.botT[k].id); delete P.botT[k]; }
    for (const p of W) if (isBot(p) && !P.botT[p]) { const id = setTimeout(() => { if (P) delete P.botT[p]; botAct(p); }, think(p)); P.botT[p] = { key, id }; }
    if (P.game === 'ww') dayClock();
    if (EXT[P.game]) extClock();
    humanTurn(W.filter((p) => P.seats[p].kind === 'human'));
    render(); autosave();
  }
  // a per-turn clock for plug-in games: the host (or the only device) fires the timeout action
  function extClock() {
    const T = X() && X().timer ? X().timer(P.state) : null;
    if (!T) { if (P.extT) { clearTimeout(P.extT); P.extT = null; } P.extKey = null; return; }
    if (P.extKey === T.key && P.extT) return;
    if (P.extT) clearTimeout(P.extT);
    const left = P.extKey === T.key && P.extLeft > 0 ? P.extLeft : T.ms;
    P.extKey = T.key; P.extLeft = 0; P.extEnd = now() + left;
    P.extT = setTimeout(() => { if (!P) return; P.extT = null; if (!P.ended && !P.paused && X() && X().timer) { const T2 = X().timer(P.state); if (T2 && T2.key === T.key) act(T2.action, true); } }, left);
  }
  function extSeen() { // guests: track the clock locally from when the turn changed
    const T = X() && X().timer ? X().timer(P.state) : null;
    if (!T) { P.extSeenKey = null; return; }
    if (P.extSeenKey !== T.key) { P.extSeenKey = T.key; if (!(P.net && P.net.role === 'host') && !(P.extKey === T.key)) P.extEnd = now() + T.ms; }
  }
  function dayClock() {
    const st = P.state;
    if (st.phase !== 'day') { if (P.dayKey) { clearTimeout(P.dayT); P.dayT = null; P.dayKey = null; P.dayLeft = 0; P.reactEnd = 0; } return; }
    if (!st.rules.talk) { P.reactEnd = 0; return; }
    const key = 'd' + st.day;
    if (P.dayKey === key && P.dayT) return;
    const left = P.dayKey === key && P.dayLeft > 0 ? P.dayLeft : st.rules.talk * 1000;
    P.dayKey = key; P.dayLeft = 0; P.reactEnd = now() + left;
    P.dayT = setTimeout(() => { if (!P) return; P.dayT = null; if (!P.ended && !P.paused && P.state.phase === 'day') { toast('Hết giờ thảo luận'); act({ type: 'startVote', p: -1 }, true); } }, left);
  }
  function humanTurn(W) {
    const st = P.state;
    if (!W.length) { if (P.online || P.humans === 1) P.actor = P.viewer; else { P.actor = -1; P.viewer = -1; P.covered = false; } return; }
    if (P.online || P.humans === 1) { P.actor = P.viewer; if (W.includes(P.viewer)) cue(); return; }
    // pass-and-play
    const open = EXT[P.game] ? !!(X().open && X().open(st)) : P.game === 'ww' ? ['day', 'vote', 'hunter'].includes(st.phase) : P.game === 'xd' && st.phase === 'bet';
    const p = W[0];
    if (open) { if (P.game === 'ww') P.viewer = -1; else P.viewer = p; P.covered = false; P.actor = p; cue(); return; }
    if (P.actor === p && P.viewer === p && !P.covered) return;
    P.actor = p; cover(p);
  }
  function cue() { const k = phaseKey(P.state) + ':' + P.actor; if (P.cueKey !== k) { P.cueKey = k; sfx('turn'); } }
  function cover(p) {
    P.covered = true; P.sel = []; P.raise = null;
    const el = $('#cover'); el.hidden = false;
    const ww = P.game === 'ww';
    const sub = ww ? 'Đưa máy cho ' + N(p) + '. Mọi người khác nhắm mắt hoặc quay đi chỗ khác nhé!' : 'Đưa máy cho ' + N(p) + '. Những người khác đừng nhìn trộm bài nhé!';
    el.innerHTML = `<div class="cover-card"><canvas class="pix av" width="112" height="112"></canvas><h2>${ww && P.state.phase === 'night' ? 'Đêm nay tới lượt' : 'Đến lượt'} ${esc(N(p))}</h2><p>${esc(sub)}</p><button class="btn primary big" id="coverGo">Tôi là ${esc(N(p))}, mở xem</button></div>`;
    el.querySelector('canvas').getContext('2d').drawImage(TT.table.avTex(P.seats[p].avatar), 0, 0, 112, 112);
    render();
    el.querySelector('#coverGo').onclick = () => { hideCover(); if (!P) return; P.viewer = p; P.actor = p; P.covered = false; cue(); render(); };
  }
  function showReveal() {
    const r = P.reveal[0]; const p = r.p;
    P.covered = true; P.viewer = -1; P.actor = -1; render();
    const el = $('#cover'); el.hidden = false;
    el.innerHTML = `<div class="cover-card"><canvas class="pix av" width="112" height="112"></canvas><h2>${esc(N(p))} xem vai</h2><p>Đưa máy cho ${esc(N(p))}. Mọi người khác đừng nhìn nhé!</p><button class="btn primary big" id="coverGo">Tôi là ${esc(N(p))}, xem vai</button></div>`;
    try { el.querySelector('canvas').getContext('2d').drawImage(TT.table.avTex(P.seats[p].avatar), 0, 0, 112, 112); } catch (e) { /* headless */ }
    el.querySelector('#coverGo').onclick = () => {
      hideCover(); if (!P) return;
      const role = P.state.players[p].role; const R = TT.ww.ROLES[role];
      const mates = role === 'soi' ? P.state.players.map((Q, i) => (Q.role === 'soi' && i !== p ? N(i) : null)).filter(Boolean) : [];
      const lover = P.state.players[p].lover;
      const rec = TT.ui.modal({ title: N(p) + ': vai của bạn', modal: true, cls: 'reveal',
        html: `<div class="reveal-card" data-role="${role}"></div><p class="big-note">${esc(R.name)} · ${R.team === 'wolf' ? 'Phe sói' : 'Phe làng'}</p><p>${esc(R.how)}</p>${mates.length ? `<p>Đồng bọn: <b>${esc(mates.join(', '))}</b></p>` : ''}${lover >= 0 ? `<p>Người yêu: <b>${esc(N(lover))}</b></p>` : ''}${r.note ? `<p><b>${esc(r.note)}</b></p>` : ''}<p class="dim">Nhớ kỹ rồi bấm Xong.</p>`,
        buttons: [{ label: 'Xong', cls: 'primary', onClick: () => { if (!P) return; P.reveal.shift(); P.covered = false; autosave(); schedule(); } }] });
      fillGuide(rec.el, 'ww');
    };
  }
  function hideCover() { const el = $('#cover'); if (el) { el.hidden = true; el.innerHTML = ''; } }
  function me() { if (!P) return -1; if (P.covered) return -1; return P.online || P.humans === 1 ? P.viewer : P.actor; }
  function myMove() { const m = me(); return m >= 0 && !P.inputLocked && !P.sending && !P.paused && P.E.waitingOn(P.state).includes(m); }

  // ---------- events ----------
  const STREET = { flop: 'Lật 3 lá chung', turn: 'Lá thứ tư', river: 'Lá cuối' };
  const WIN_TEAM = { village: 'PHE LÀNG THẮNG', wolf: 'PHE SÓI THẮNG', lovers: 'ĐÔI TÌNH NHÂN THẮNG', none: 'VÁN ĐÃ DỪNG' };
  const CAUSE = { wolf: 'bị sói cắn', poison: 'trúng độc', grief: 'chết theo người yêu', lynch: 'bị treo cổ', shot: 'trúng tên Thợ săn' };
  function deathText(d) { return N(d.p) + ' ' + (CAUSE[d.cause] || 'đã chết') + (d.role ? ' (' + ROLE(d.role) + ')' : ''); }
  function sayText(e) {
    const t = e.target >= 0 ? N(e.target) : '';
    if (e.kind === 'accuse') return `“Tôi nghi ${t} là sói!”`;
    if (e.kind === 'trust') return `“Tôi tin ${t}.”`;
    if (e.kind === 'clear') return `“${t} trong sạch đấy.”`;
    if (e.kind === 'claim') return e.target >= 0 ? (e.wolf ? `“Tôi là Tiên tri. ${t} là SÓI!”` : `“Tôi là Tiên tri. ${t} không phải sói.”`) : '“Tôi là dân lành, tin tôi đi.”';
    return '';
  }
  function handleEvents(evs, prev) {
    let wait = 0; const g = P.game; const st = P.state; const viewer = P.covered ? -1 : P.viewer;
    const news = [];
    for (const e of evs) {
      if (g === 'ww' && e.to && (P.local || !e.to.includes(viewer))) {
        if (P.local && e.t === 'peek' && P.seats[e.p].kind === 'human') P.privNote = N(e.target) + (e.wolf ? ' LÀ MA SÓI!' : ' không phải Ma sói.');
        if (P.local && e.t === 'lovers') {
          if (P.actor >= 0 && P.seats[P.actor].kind === 'human') P.privNote = 'Bạn đã ghép đôi ' + N(e.a) + ' và ' + N(e.b) + '.';
          [e.a, e.b].forEach((x) => { if (P.seats[x].kind === 'human' && x !== P.actor) P.reveal.push({ p: x, note: 'Đêm qua bạn được ghép đôi với ' + N(x === e.a ? e.b : e.a) + '. Một người chết thì người kia chết theo.' }); });
        }
        continue;
      }
      const line = logLine(e); if (line) addLog(line);
      if (EXT[g]) { if (EXT[g].event) wait = Math.max(wait, EXT[g].event(e, prev, kit) || 0); }
      else if (g === 'pk') {
        if (e.t === 'hand') { sfx('deal'); setTimeout(() => sfx('deal'), 120); }
        else if (e.t === 'act') { sfx(e.type === 'fold' ? 'select' : e.type === 'check' ? 'select' : 'place'); if (e.type === 'allin') banner('TẤT TAY!', '#ff7a2f', N(e.p)); }
        else if (e.t === 'board' || e.t === 'street') sfx('deal');
        else if (e.t === 'blinds') toast('Mù tăng lên ' + e.sb + '/' + e.bb);
        else if (e.t === 'bust') toast(N(e.p) + ' hết chip');
        else if (e.t === 'win') {
          const d = clone(prev.redacted ? prev : P.E.view(prev, viewer)); d.board = e.board.slice(); d.cur = -1;
          const nv = st.players;
          d.players.forEach((Q, i) => { if (e.shown && e.shown[i]) Q.hole = e.shown[i]; Q.stack = nv[i].stack; Q.bet = 0; Q.paid = e.paid[i] || 0; Q.hname = e.names && e.names[i]; });
          d.potShow = e.pots.reduce((a, x) => a + x.amt, 0);
          P.hold = { kind: 'pk', d, until: now() };
          const ws = [...new Set(e.pots.flatMap((x) => x.winners))];
          const w0 = ws[0]; banner(ws.map(N).join(', ') + ' ĂN HŨ', '#ffe07a', '+' + num(e.paid[w0] || 0) + (e.names && e.names[w0] ? ' · ' + e.names[w0] : ''));
          sfx(ws.includes(viewer) ? 'saved' : 'purr');
          wait = Math.max(wait, e.show ? (fast() ? 1800 : 3200) : (fast() ? 900 : 1500));
        }
      } else if (g === 'xd') {
        if (e.t === 'round') sfx('shuffle');
        else if (e.t === 'bet') sfx('place');
        else if (e.t === 'deal') { sfx('deal'); setTimeout(() => sfx('deal'), 140); }
        else if (e.t === 'hit') sfx('draw');
        else if (e.t === 'special') { banner(e.cls.name.toUpperCase() + '!', '#ffe07a', N(e.p)); sfx('saved'); wait = Math.max(wait, 900); }
        else if (e.t === 'check') sfx('peek');
        else if (e.t === 'settle') { if (e.p === viewer) toast(e.amt > 0 ? 'Bạn thắng ' + num(e.amt) : e.amt < 0 ? 'Bạn thua ' + num(-e.amt) : 'Hoà'); }
        else if (e.t === 'broke') toast(N(e.p) + ' hết chip');
        else if (e.t === 'roundEnd') {
          const d = clone(prev.redacted ? prev : P.E.view(prev, viewer)); d.banker = e.last.banker; d.phase = 'result'; d.cur = -1;
          d.players.forEach((Q, i) => { const h = e.last.hands[i]; if (h) { Q.hand = h.hand; Q.cls = h.cls; Q.res = h.res; Q.shown = true; Q.bet = h.bet; } Q.stack = st.players[i].stack; });
          P.hold = { kind: 'xd', d };
          banner(e.bankDelta >= 0 ? 'NHÀ CÁI +' + num(e.bankDelta) : 'NHÀ CÁI ' + num(e.bankDelta), e.bankDelta >= 0 ? '#ff9f7a' : '#7ccf8a', N(e.banker));
          wait = Math.max(wait, fast() ? 1500 : 2800);
        }
      } else {
        switch (e.t) {
          case 'night': news.push('Đêm ' + e.n + ' buông xuống. Cả làng nhắm mắt.'); banner('ĐÊM ' + e.n, '#9fb4ff', 'Cả làng đi ngủ'); sfx('peek'); wait = Math.max(wait, 1200); P.bubbles = {}; break;
          case 'dawn': {
            const ds = e.deaths.map(deathText);
            news.push('Trời sáng (ngày ' + e.day + ').', ds.length ? ds.join('. ') + '.' : 'Đêm qua bình yên, không ai chết.');
            banner('TRỜI SÁNG', '#ffd27a', ds.length ? ds.join(' · ') : 'Không ai chết'); sfx(ds.length ? 'boom' : 'saved'); wait = Math.max(wait, fast() ? 1400 : 2600); break;
          }
          case 'day': news.push(st.rules.talk ? 'Thảo luận ' + fmtTalk(st.rules.talk) + ', rồi bỏ phiếu.' : 'Thảo luận, chủ phòng bấm Bỏ phiếu khi xong.'); break;
          case 'voteStart': banner('BỎ PHIẾU', '#ff9f7a', 'Chọn người để treo cổ'); sfx('alert'); wait = Math.max(wait, 900); break;
          case 'vote': sfx('place'); break;
          case 'lynch': { const ds = e.deaths.map(deathText); news.push(ds.join('. ') + '.'); banner(N(e.p) + ' BỊ TREO', '#e0464e', e.role ? ROLE(e.role) : ''); sfx('boom'); wait = Math.max(wait, fast() ? 1400 : 2600); break; }
          case 'noLynch': news.push('Phiếu hoà hoặc không ai bị chọn: không ai bị treo.'); banner('KHÔNG AI BỊ TREO', '#ab9fc4'); wait = Math.max(wait, 1500); break;
          case 'fool': news.push(N(e.p) + ' là Thằng ngốc: được sống nhưng mất quyền bỏ phiếu.'); banner('THẰNG NGỐC!', '#ffd27a', N(e.p) + ' được tha'); sfx('purr'); wait = Math.max(wait, 2000); break;
          case 'hunterTurn': news.push(N(e.p) + ' là Thợ săn: được bắn theo một người.'); banner('THỢ SĂN', '#efb47d', N(e.p) + ' giương cung'); wait = Math.max(wait, 1200); break;
          case 'shot': if (e.p >= 0) { const ds = e.deaths.map(deathText); news.push(ds.join('. ') + '.'); banner('PHẬP!', '#e0464e', ds.join(' · ')); sfx('boom'); } else news.push(N(e.by) + ' không bắn ai.'); wait = Math.max(wait, 1500); break;
          case 'say': P.bubbles[e.p] = { text: sayText(e), until: now() + 6000 }; sfx('select'); break;
          case 'peek': toast('Bạn soi: ' + N(e.target) + (e.wolf ? ' LÀ MA SÓI!' : ' không phải sói')); sfx('peek'); break;
          case 'lovers': if (e.a === viewer || e.b === viewer) toast('Bạn được ghép đôi với ' + N(e.a === viewer ? e.b : e.a)); break;
          case 'over': banner(WIN_TEAM[e.team] || 'HẾT VÁN', e.team === 'wolf' ? '#e0464e' : '#7ccf8a'); break;
        }
      }
    }
    if (news.length) P.news = news;
    if (fast()) wait = Math.min(wait, 1800);
    return wait;
  }
  function fmtTalk(s) { return s >= 60 ? (s % 60 ? Math.floor(s / 60) + ' phút ' + (s % 60) + ' giây' : s / 60 + ' phút') : s + ' giây'; }
  function logLine(e) {
    const g = P.game;
    if (EXT[g]) return EXT[g].log ? EXT[g].log(e, kit) : '';
    if (g === 'pk') {
      switch (e.t) {
        case 'hand': return 'Ván ' + e.n + ': ' + N(e.dealer) + ' cầm nút, mù ' + e.sbAmt + '/' + e.bbAmt;
        case 'act': return N(e.p) + ({ fold: ' bỏ bài', check: ' xem bài', call: ' theo ' + e.amt, raise: ' tố lên ' + e.to, allin: ' tất tay (' + e.to + ')' }[e.type] || '');
        case 'street': return STREET[e.street] || '';
        case 'win': { const ws = [...new Set(e.pots.flatMap((x) => x.winners))]; return ws.map((i) => N(i) + ' ăn ' + num(e.paid[i] || 0) + (e.names && e.names[i] ? ' (' + e.names[i] + ')' : '')).join(', '); }
        case 'bust': return N(e.p) + ' hết chip';
        case 'blinds': return 'Mù tăng lên ' + e.sb + '/' + e.bb;
        case 'over': return 'Hết phiên. ' + N(e.winner) + ' nhiều chip nhất';
      }
      return '';
    }
    if (g === 'xd') {
      switch (e.t) {
        case 'round': return 'Vòng ' + e.n + ': ' + N(e.banker) + ' làm cái';
        case 'bet': return N(e.p) + ' cược ' + e.amount;
        case 'special': return N(e.p) + ' có ' + e.cls.name + '!';
        case 'stand': return N(e.p) + ' dằn (' + e.n + ' lá)';
        case 'check': return 'Nhà cái xét ' + N(e.target);
        case 'bankerStand': return 'Nhà cái xét hết';
        case 'settle': return N(e.p) + ' ' + (e.amt > 0 ? 'thắng ' + num(e.amt) : e.amt < 0 ? 'thua ' + num(-e.amt) : 'hoà') + ' (' + e.cls.name + ')';
        case 'roundEnd': return 'Nhà cái ' + (e.bankDelta >= 0 ? '+' : '') + num(e.bankDelta);
        case 'broke': return N(e.p) + ' hết chip';
        case 'over': return 'Hết phiên. ' + N(e.winner) + ' nhiều chip nhất';
      }
      return '';
    }
    switch (e.t) {
      case 'night': return 'Đêm ' + e.n;
      case 'dawn': return 'Sáng ngày ' + e.day + ': ' + (e.deaths.length ? e.deaths.map(deathText).join(', ') : 'không ai chết');
      case 'say': return N(e.p) + ': ' + sayText(e);
      case 'voteStart': return 'Bắt đầu bỏ phiếu';
      case 'vote': return N(e.p) + (e.target >= 0 ? ' bỏ phiếu treo ' + N(e.target) : ' bỏ phiếu trắng');
      case 'lynch': return e.deaths.map(deathText).join(', ');
      case 'noLynch': return 'Không ai bị treo';
      case 'fool': return N(e.p) + ' là Thằng ngốc, được tha';
      case 'shot': return e.p >= 0 ? N(e.by) + ' bắn ' + N(e.p) : N(e.by) + ' không bắn';
      case 'peek': return 'Bạn soi ' + N(e.target) + ': ' + (e.wolf ? 'Ma sói' : 'không phải sói');
      case 'lovers': return 'Thần tình yêu ghép đôi ' + N(e.a) + ' và ' + N(e.b);
      case 'wolfPick': return N(e.p) + ' muốn cắn ' + N(e.target);
      case 'over': return WIN_TEAM[e.team] || 'Hết ván';
    }
    return '';
  }
  function addLog(line) { if (!P) return; P.log.push(line); if (P.log.length > 80) P.log.shift(); renderLog(); }
  function renderLog() {
    const el = $('#logList'); if (!el || !P) return;
    el.innerHTML = P.log.slice(-40).map((l) => `<li>${esc(l)}</li>`).join(''); el.scrollTop = el.scrollHeight;
    const last = $('#logLast'); if (last) last.textContent = P.log.length ? P.log[P.log.length - 1] : '';
  }
  function banner(text, color, sub) {
    const B = $('#board'); if (!B || (S().motion === 'reduced' && !sub && false)) return;
    const el = document.createElement('div'); el.className = 'pbanner'; el.style.setProperty('--c', color || '#ffe07a');
    el.innerHTML = `<b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
    B.querySelectorAll('.pbanner').forEach((x) => x.remove());
    B.appendChild(el); setTimeout(() => el.remove(), fast() ? 1300 : 2200);
  }

  // ---------- drawing helpers ----------
  const cardCache = new Map();
  function cardCv(card, w, faceUp) {
    const g = EXT[P.game] && EXT[P.game].cardGame ? EXT[P.game].cardGame : P.game; const up = faceUp !== false && card && card !== '??';
    const back = TT.store.d.profile.back || 'classic';
    const dpr = Math.min(3, Math.max(1, G.devicePixelRatio || 1));
    const key = g + '|' + (up ? JSON.stringify(card) : 'back:' + back) + '|' + w;
    let src = cardCache.get(key);
    if (!src) { if (cardCache.size > 160) cardCache.clear(); src = TT.art.cardTex(g, up ? card : null, up, back, w * dpr); cardCache.set(key, src); }
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    try { c.getContext('2d').drawImage(src, 0, 0); } catch (e) { /* headless */ }
    c.className = 'pcard'; c.style.width = w + 'px'; c.style.height = Math.round(w * 1.4) + 'px';
    return c;
  }
  // placeholders in HTML strings, filled after innerHTML
  let slots = [];
  const slot = (card, w, up, cls) => { slots.push({ card, w, up }); return `<i class="cslot ${cls || ''}" data-slot="${slots.length - 1}"></i>`; };
  const avSlot = (p, size) => `<i class="avslot" data-av="${p}" style="width:${size}px;height:${size}px"></i>`;
  function fill(root) {
    root.querySelectorAll('[data-slot]').forEach((el) => { const s = slots[+el.dataset.slot]; el.replaceWith(cardCv(s.card, s.w, s.up)); });
    root.querySelectorAll('[data-av]').forEach((el) => {
      const p = +el.dataset.av; const size = parseInt(el.style.width, 10) || 40;
      const c = document.createElement('canvas'); c.width = size * 2; c.height = size * 2; c.className = 'pix av'; c.style.width = size + 'px'; c.style.height = size + 'px';
      try { c.getContext('2d').drawImage(TT.table.avTex(P.seats[p].avatar), 0, 0, size * 2, size * 2); } catch (e) { /* headless */ }
      el.replaceWith(c);
    });
    slots = [];
  }
  function sizes() { const w = G.innerWidth || 1024; const h = G.innerHeight || 768; const small = w < 600 || h < 560; return { s: small ? 26 : 38, m: small ? 44 : 60, l: small ? 60 : 82, small }; }
  // others around the top of an oval, in turn order starting left of the viewer
  function ovalPos(n, k, small) {
    const a0 = 160; const a1 = 380; const t = n <= 1 ? 0.5 : (k + 0.5) / n;
    const a = ((a0 + (a1 - a0) * t) * Math.PI) / 180;
    return { x: 50 + Math.cos(a) * (small ? 40 : 42), y: 46 + Math.sin(a) * (small ? 36 : 38) };
  }

  // ---------- render ----------
  function viewState() {
    const st = P.state; if (st.redacted) return st;
    return P.E.view(st, P.covered ? -1 : P.viewer);
  }
  function render() {
    if (!P) return;
    const v = viewState();
    renderTop(v);
    const B = $('#board'); slots = [];
    let html = '';
    if (EXT[P.game]) { extSeen(); html = EXT[P.game].board(P.hold && P.hold.kind === P.game ? P.hold.d : v, kit); }
    else if (P.game === 'pk') html = boardPK(P.hold && P.hold.kind === 'pk' ? P.hold.d : v);
    else if (P.game === 'xd') html = boardXD(P.hold && P.hold.kind === 'xd' ? P.hold.d : v);
    else html = boardWW(v);
    const keep = [...B.querySelectorAll('.pbanner')];
    B.innerHTML = html; fill(B); keep.forEach((x) => B.appendChild(x));
    B.querySelectorAll('[data-seat]').forEach((el) => (el.onclick = () => onSeat(+el.dataset.seat)));
    renderActions(v);
  }
  function renderTop(v) {
    $('#hudTitle').textContent = NAME[P.game].toUpperCase() + ' · VÁN ' + P.series.n + (P.online ? ' · TRỰC TUYẾN' : '');
    const st = v; let t = '';
    const m = me(); const W = P.E.waitingOn(P.state);
    if (st.phase === 'over') t = 'Ván đã kết thúc';
    else if (P.covered) t = 'Đang chuyền máy...';
    else if (EXT[P.game]) t = EXT[P.game].turnText ? EXT[P.game].turnText(st, m, W, kit) : (st.cur === m ? 'Lượt của bạn' : st.cur >= 0 ? 'Lượt của ' + N(st.cur) : '');
    else if (P.hold) t = P.game === 'pk' ? 'Lật bài' : 'Tính tiền';
    else if (P.game === 'pk') t = st.cur === m ? 'Lượt của bạn' : st.cur >= 0 ? 'Lượt của ' + N(st.cur) : '';
    else if (P.game === 'xd') t = st.phase === 'bet' ? (W.includes(m) ? 'Đặt cược' : 'Chờ mọi người đặt cược') : st.cur === m ? (st.phase === 'banker' ? 'Bạn làm cái: rút hoặc xét' : 'Lượt của bạn') : st.phase === 'banker' ? 'Nhà cái ' + N(st.cur) + ' đang rút' : 'Lượt của ' + N(st.cur);
    else t = st.phase === 'night' ? 'Đêm ' + st.night : st.phase === 'day' ? 'Ngày ' + st.day + ': thảo luận' : st.phase === 'vote' ? 'Bỏ phiếu' : st.phase === 'hunter' ? 'Thợ săn bắn' : '';
    $('#hudTurn').textContent = t;
  }
  function chips(n, cls) { return `<span class="chipv ${cls || ''}"><i></i>${num(n)}</span>`; }

  // Poker
  function boardPK(v) {
    const Z = sizes(); const n = v.players.length; const meS = P.covered ? -1 : P.viewer; const base = meS >= 0 ? meS : 0;
    const order = []; for (let k = 1; k <= n; k++) { const i = (base + k) % n; if (i !== meS) order.push(i); }
    const seat = (i, pos) => {
      const Q = v.players[i]; const tag = [];
      if (i === v.dealer) tag.push('<em class="tag d">D</em>');
      if (i === v.sbP && v.handNo) tag.push('<em class="tag">NM</em>'); if (i === v.bbP && v.handNo) tag.push('<em class="tag">ML</em>');
      const st = Q.out ? 'Hết chip' : Q.folded ? 'Bỏ bài' : Q.allin ? 'Tất tay' : '';
      const cards = Q.out ? '' : Q.hole.map((c) => slot(c, Z.s, c !== '??')).join('');
      const paid = Q.paid ? `<span class="won">+${num(Q.paid)}</span>` : '';
      return `<div class="pseat ${i === v.cur ? 'turn' : ''} ${Q.folded || Q.out ? 'dim' : ''} ${Q.paid ? 'winner' : ''}" data-seat="${i}" style="left:${pos.x}%;top:${pos.y}%">
        <div class="ps-head">${avSlot(i, Z.small ? 26 : 34)}<div class="ps-id"><b>${esc(N(i))}</b>${chips(Q.stack)}</div></div>
        <div class="ps-cards">${cards}</div>${tag.join('')}
        ${Q.bet ? `<div class="ps-bet">${chips(Q.bet, 'bet')}</div>` : ''}${st ? `<div class="ps-st">${st}</div>` : ''}${Q.hname ? `<div class="ps-hand">${esc(Q.hname)}</div>` : ''}${paid}</div>`;
    };
    const others = order.map((i, k) => seat(i, ovalPos(order.length, k, Z.small))).join('');
    const pot = v.potShow != null ? v.potShow : v.players.reduce((a, q) => a + q.total, 0);
    const board = []; for (let k = 0; k < 5; k++) board.push(v.board[k] ? slot(v.board[k], Z.m, true) : `<i class="cempty" style="width:${Z.m}px;height:${Math.round(Z.m * 1.4)}px"></i>`);
    const center = `<div class="pcenter"><div class="pboard">${board.join('')}</div><div class="ppot">Hũ ${chips(pot)}${v.street && !P.hold ? `<small>${({ preflop: 'Chưa lật bài', flop: 'Ba lá đầu', turn: 'Lá thứ tư', river: 'Lá cuối' })[v.street]}${v.handNo ? ' · Ván ' + v.handNo + (v.rules.hands ? '/' + v.rules.hands : '') : ''}</small>` : ''}</div></div>`;
    let mine = '';
    if (meS >= 0) {
      const Q = v.players[meS]; let hn = '';
      if (Q.hole.length === 2 && Q.hole[0] !== '??') { const all = Q.hole.concat(v.board); hn = all.length >= 5 ? TT.std.evaluate(all).name : Q.hole[0][0] === Q.hole[1][0] ? 'Đôi' : ''; }
      if (Q.hname) hn = Q.hname;
      mine = `<div class="pme ${meS === v.cur ? 'turn' : ''}" data-seat="${meS}"><div class="pme-cards">${Q.out ? '<span class="dim">Bạn đã hết chip, đang xem</span>' : Q.hole.map((c) => slot(c, Z.l, true)).join('')}</div>
        <div class="pme-info"><b>${esc(N(meS))}</b>${chips(Q.stack)}${Q.bet ? ' · cược ' + chips(Q.bet, 'bet') : ''}${Q.folded && !Q.out ? ' · <span class="dim">đã bỏ bài</span>' : ''}${hn ? `<span class="hn">${esc(hn)}</span>` : ''}${Q.paid ? `<span class="won">+${num(Q.paid)}</span>` : ''}${meS === v.dealer ? '<em class="tag d">D</em>' : ''}</div></div>`;
    }
    return `<div class="poval">${others}${center}</div>${mine}`;
  }

  // Xì dách
  function xdInfo(v, i) {
    const Q = v.players[i];
    if (!Q.hand.length || Q.hand[0] === '??') return '';
    const need = i === v.banker ? v.rules.bankerNeed : v.rules.playerNeed;
    const c = Q.cls || TT.xd.classify(Q.hand, need);
    return c.name;
  }
  function boardXD(v) {
    const Z = sizes(); const n = v.players.length; const meS = P.covered ? -1 : P.viewer; const base = meS >= 0 ? meS : 0;
    const order = []; for (let k = 1; k <= n; k++) { const i = (base + k) % n; if (i !== meS) order.push(i); }
    const stTxt = (Q, i) => (Q.out ? 'Hết chip' : i === v.banker ? 'Nhà cái' : ({ bet: 'Đang cược', ready: 'Đã cược', play: i === v.cur ? 'Đang rút' : 'Chờ', stood: 'Đã dằn', done: '' })[Q.st] || '');
    const seat = (i, pos) => {
      const Q = v.players[i]; const info = Q.shown || Q.cls ? xdInfo(v, i) : '';
      const res = Q.res != null && Q.st === 'done' || (Q.res != null && v.phase === 'result') ? `<span class="${Q.res > 0 ? 'won' : Q.res < 0 ? 'lost' : 'tie'}">${Q.res > 0 ? '+' + num(Q.res) : Q.res < 0 ? '−' + num(-Q.res) : 'hoà'}</span>` : '';
      return `<div class="pseat ${i === v.cur ? 'turn' : ''} ${Q.out ? 'dim' : ''} ${i === v.banker ? 'banker' : ''} ${P.sel.includes(i) ? 'sel' : ''}" data-seat="${i}" style="left:${pos.x}%;top:${pos.y}%">
        <div class="ps-head">${avSlot(i, Z.small ? 26 : 34)}<div class="ps-id"><b>${esc(N(i))}</b>${chips(Q.stack)}</div></div>
        <div class="ps-cards">${Q.hand.map((c) => slot(c, Z.s, c !== '??')).join('')}</div>
        ${i === v.banker ? '<em class="tag bank">CÁI</em>' : ''}${Q.bet ? `<div class="ps-bet">${chips(Q.bet, 'bet')}</div>` : ''}
        ${info ? `<div class="ps-hand">${esc(info)}</div>` : stTxt(Q, i) ? `<div class="ps-st">${stTxt(Q, i)}</div>` : ''}${res}</div>`;
    };
    const others = order.map((i, k) => seat(i, ovalPos(order.length, k, Z.small))).join('');
    const phaseTxt = v.phase === 'bet' ? 'Đặt cược' : v.phase === 'play' ? 'Người chơi rút bài' : v.phase === 'banker' ? 'Nhà cái rút và xét bài' : v.phase === 'result' ? 'Tính tiền' : '';
    const center = `<div class="pcenter"><div class="xdeck">${slot(null, Z.m, false)}</div><div class="ppot">Vòng ${v.round}${v.rules.rounds ? '/' + v.rules.rounds : ''}<small>${phaseTxt} · cược ${v.rules.minBet}–${v.rules.maxBet}</small></div></div>`;
    let mine = '';
    if (meS >= 0) {
      const Q = v.players[meS]; const info = Q.hand.length && Q.hand[0] !== '??' ? (meS === v.banker ? TT.xd.classify(Q.hand, v.rules.bankerNeed) : TT.xd.classify(Q.hand, v.rules.playerNeed)) : null;
      const pts = Q.hand.length && Q.hand[0] !== '??' ? TT.xd.points(Q.hand) : 0;
      const res = Q.res != null && (Q.st === 'done' || v.phase === 'result') ? `<span class="${Q.res > 0 ? 'won' : Q.res < 0 ? 'lost' : 'tie'}">${Q.res > 0 ? '+' + num(Q.res) : Q.res < 0 ? '−' + num(-Q.res) : 'hoà'}</span>` : '';
      mine = `<div class="pme ${meS === v.cur ? 'turn' : ''}" data-seat="${meS}"><div class="pme-cards">${Q.out ? '<span class="dim">Bạn đã hết chip, đang xem</span>' : Q.hand.length ? Q.hand.map((c) => slot(c, Z.l, true)).join('') : `<span class="dim">${meS === v.banker ? 'Bạn làm cái vòng này' : v.phase === 'bet' ? 'Đặt cược để nhận bài' : ''}</span>`}</div>
        <div class="pme-info"><b>${esc(N(meS))}</b>${chips(Q.stack)}${Q.bet ? ' · cược ' + chips(Q.bet, 'bet') : ''}${meS === v.banker ? '<em class="tag bank">CÁI</em>' : ''}${info ? `<span class="hn">${esc(info.rank >= 4 || info.k === 'quac' ? info.name : pts + ' điểm' + (info.k === 'non' ? ' (chưa đủ tuổi)' : ''))}</span>` : ''}${res}</div></div>`;
    }
    return `<div class="poval">${others}${center}</div>${mine}`;
  }

  // Ma sói
  function boardWW(v) {
    const Z = sizes(); const m = P.covered ? -1 : P.viewer; const Me = m >= 0 ? v.players[m] : null; const myRole = Me ? Me.role : null;
    const W = P.E.waitingOn(P.state); const t = now();
    const tally = {}; if (v.phase === 'vote') for (const k in v.votes || {}) if (v.votes[k] >= 0) tally[v.votes[k]] = (tally[v.votes[k]] || 0) + 1;
    const seen = (v.seen && m >= 0 && v.seen[m]) || {};
    const picks = {}; if (myRole === 'soi' && v.nv && v.nv.wolf) for (const w in v.nv.wolf) { const tg = v.nv.wolf[w]; if (tg >= 0) (picks[tg] = picks[tg] || []).push(N(+w)); }
    const tiles = v.players.map((Q, i) => {
      const marks = [];
      if (i === m) marks.push('<em class="mk me">BẠN</em>');
      if (Q.role !== '?' && i !== m && (Q.revealed || !Q.alive || v.phase === 'over' || myRole === 'soi')) marks.push(`<em class="mk ${Q.role === 'soi' ? 'wolf' : ''}">${esc(ROLE(Q.role))}</em>`);
      if (Me && (Me.lover === i || (v.lovers && v.lovers.includes(i) && i !== m))) marks.push('<em class="mk love">♥</em>');
      if (seen[i] != null) marks.push(`<em class="mk ${seen[i] ? 'wolf' : 'ok'}">${seen[i] ? 'SÓI' : 'KHÔNG PHẢI SÓI'}</em>`);
      if (picks[i]) marks.push(`<em class="mk wolf">${esc(picks[i].join(', '))} chọn</em>`);
      if (Q.revealed && Q.role === 'ngoc' && Q.alive) marks.push('<em class="mk">mất phiếu</em>');
      if (v.phase === 'vote' && tally[i]) marks.push(`<em class="mk vote">${tally[i]} phiếu</em>`);
      const state = !Q.alive ? 'Đã chết' : v.phase === 'day' && Q.ready ? 'Sẵn sàng' : v.phase === 'vote' && v.votes && v.votes[i] != null ? 'Đã bỏ phiếu' : W.includes(i) && v.phase !== 'night' ? '...' : '';
      const bub = P.bubbles[i] && P.bubbles[i].until > t ? `<div class="bubble">${esc(P.bubbles[i].text)}</div>` : '';
      return `<div class="wtile ${Q.alive ? '' : 'dead'} ${P.sel.includes(i) ? 'sel' : ''} ${i === m ? 'mine' : ''}" data-seat="${i}">${avSlot(i, Z.small ? 34 : 44)}<b>${esc(N(i))}</b>${state ? `<small>${state}</small>` : ''}<div class="mks">${marks.join('')}</div>${bub}</div>`;
    }).join('');
    const title = v.phase === 'night' ? 'ĐÊM ' + v.night : v.phase === 'day' ? 'NGÀY ' + v.day + ' · THẢO LUẬN' : v.phase === 'vote' ? 'NGÀY ' + v.day + ' · BỎ PHIẾU' : v.phase === 'hunter' ? 'THỢ SĂN' : v.phase === 'over' ? (WIN_TEAM[v.win] || 'HẾT VÁN') : '';
    const says = (v.pub || []).filter((e) => e.t === 'say' && e.day === v.day && (v.phase === 'day' || v.phase === 'vote')).slice(-6).map((e) => `<li><b>${esc(N(e.p))}:</b> ${esc(sayText(e))}</li>`).join('');
    const narr = `<div class="wnarr ${v.phase === 'night' ? 'night' : ''}"><h3>${esc(title)}</h3>${P.news.map((x) => `<p>${esc(x)}</p>`).join('')}${says ? `<ul class="says">${says}</ul>` : ''}</div>`;
    let mine = '';
    if (Me && myRole && myRole !== '?') {
      const R = TT.ww.ROLES[myRole]; const extra = [];
      if (myRole === 'soi') { const pack = v.players.map((Q, i) => (Q.role === 'soi' && i !== m ? N(i) : null)).filter(Boolean); extra.push(pack.length ? 'Đồng bọn: ' + pack.join(', ') : 'Bạn là con sói duy nhất'); }
      if (Me.lover >= 0) extra.push('Người yêu: ' + N(Me.lover) + ' (một người chết, người kia chết theo)');
      if (myRole === 'phu' && v.potions) extra.push('Bình cứu: ' + (v.potions.heal ? 'còn' : 'hết') + ' · Bình độc: ' + (v.potions.poison ? 'còn' : 'hết'));
      if (myRole === 'tien') { const ks = Object.keys(seen); if (ks.length) extra.push('Đã soi: ' + ks.map((k) => N(+k) + (seen[k] ? ' (sói)' : ' (không)')).join(', ')); }
      if (!Me.alive) extra.push('Bạn đã chết, giờ chỉ xem thôi. Đừng nhắc bài nhé!');
      mine = `<div class="wme" data-seat="${m}"><div class="wcard">${slot({ role: myRole }, Z.small ? 58 : 76, true)}</div><div class="wme-info"><b>${esc(N(m))}: ${esc(R.name)}</b><span class="${R.team === 'wolf' ? 'lost' : 'won'}">${R.team === 'wolf' ? 'Phe sói' : 'Phe làng'}</span><p>${esc(R.how)}</p>${extra.map((x) => `<p class="dim">${esc(x)}</p>`).join('')}</div></div>`;
    } else if (P.local && v.phase !== 'over') mine = '<div class="wme"><div class="wme-info"><p class="dim">Chơi chung một máy: vai của từng người chỉ hiện khi tới lượt họ ban đêm.</p></div></div>';
    return `${narr}<div class="wgrid">${tiles}</div>${mine}`;
  }

  // ---------- actions ----------
  function renderActions(v) {
    const A = $('#actions'); A.innerHTML = ''; const pr = $('#prompt'); let prompt = '';
    const btn = (label, cls, fn, dis) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = label; b.disabled = !!dis; b.onclick = () => { if (!P || P.inputLocked || P.sending) return; fn(); }; A.appendChild(b); return b; };
    if (P.covered || P.hold || v.phase === 'over') { pr.hidden = true; layoutBar(); return; }
    const m = me(); const mine = myMove();
    if (EXT[P.game]) prompt = EXT[P.game].actions(v, m, mine, btn, A, kit) || '';
    else if (P.game === 'pk') prompt = actionsPK(v, m, mine, btn, A);
    else if (P.game === 'xd') prompt = actionsXD(v, m, mine, btn, A);
    else prompt = actionsWW(v, m, mine, btn);
    if (P.sending) prompt = 'Đang gửi...';
    pr.textContent = prompt; pr.hidden = !prompt;
    layoutBar();
  }
  function layoutBar() { const h = $('#actions').offsetHeight || 0; const ph = $('#prompt').hidden ? 0 : ($('#prompt').offsetHeight || 0); $('#board').style.setProperty('--bar', h + ph + 22 + 'px'); $('#prompt').style.bottom = h + 18 + 'px'; }
  function actionsPK(v, m, mine, btn, A) {
    if (!mine || v.cur !== m) return m >= 0 && v.players[m] && !v.players[m].folded && !v.players[m].out ? '' : '';
    const Q = v.players[m]; const need = v.toCall - Q.bet; const max = Q.bet + Q.stack; const mn = Math.min(max, v.toCall + v.minRaise);
    const pot = v.players.reduce((a, q) => a + q.total, 0);
    btn('Bỏ bài', 'ghost', () => act({ type: 'fold', p: m }));
    if (need <= 0) btn('Xem', '', () => act({ type: 'check', p: m })); else btn(need >= Q.stack ? 'Theo hết ' + num(Q.stack) : 'Theo ' + num(need), 'ok', () => act({ type: 'call', p: m }));
    const canRaise = !Q.capped && max > v.toCall;
    if (canRaise) {
      if (!P.raise) btn(v.toCall > 0 ? 'Tố' : 'Cược', 'primary', () => { P.raise = mn; render(); });
      else {
        const clamp = (x) => Math.max(mn, Math.min(max, Math.round(x)));
        const box = document.createElement('div'); box.className = 'raise-box';
        const opts = [['Tối thiểu', mn], ['½ hũ', clamp(v.toCall + (pot + need) / 2)], ['1 hũ', clamp(v.toCall + pot + need)], ['Tất tay', max]];
        box.innerHTML = `<div class="raise-chips">${opts.map(([l, x]) => `<button class="chip" data-to="${x}">${l}</button>`).join('')}</div><input type="range" min="${mn}" max="${max}" step="1" value="${P.raise}" aria-label="Mức tố">`;
        box.querySelectorAll('[data-to]').forEach((b) => (b.onclick = () => { P.raise = +b.dataset.to; render(); }));
        const r = box.querySelector('input'); r.oninput = () => { P.raise = +r.value; const go = A.querySelector('.go'); if (go) go.textContent = (P.raise >= max ? 'Tất tay ' : (v.toCall > 0 ? 'Tố lên ' : 'Cược ')) + num(P.raise); };
        A.appendChild(box);
        const go = btn((P.raise >= max ? 'Tất tay ' : (v.toCall > 0 ? 'Tố lên ' : 'Cược ')) + num(P.raise), 'primary go', () => act({ type: 'raise', p: m, to: P.raise }));
        go.classList.add('go');
        btn('Thôi', 'ghost', () => { P.raise = null; render(); });
      }
    }
    return need > 0 ? 'Cần theo ' + num(need) + ' để chơi tiếp. Hũ đang có ' + num(pot) + '.' : 'Chưa ai cược vòng này: bạn có thể xem miễn phí.';
  }
  function actionsXD(v, m, mine, btn, A) {
    if (!mine) return v.phase === 'bet' && m >= 0 && m === v.banker ? 'Bạn làm cái: chờ mọi người đặt cược.' : '';
    const Q = v.players[m]; const R = v.rules;
    if (v.phase === 'bet') {
      const mx = TT.xd.maxBet(v, m); if (!P.betAmt || P.betAmt < R.minBet || P.betAmt > mx) P.betAmt = Math.min(mx, Math.max(R.minBet, Math.round((R.minBet + mx) / 3)));
      const amts = [...new Set([R.minBet, Math.round((R.minBet * 2 + mx) / 3), Math.round((R.minBet + mx * 2) / 3), mx])].filter((x) => x >= R.minBet && x <= mx);
      const box = document.createElement('div'); box.className = 'raise-box';
      box.innerHTML = `<div class="raise-chips">${amts.map((x) => `<button class="chip ${x === P.betAmt ? 'on' : ''}" data-to="${x}">${num(x)}</button>`).join('')}</div>${mx > R.minBet ? `<input type="range" min="${R.minBet}" max="${mx}" step="1" value="${P.betAmt}" aria-label="Mức cược">` : ''}`;
      box.querySelectorAll('[data-to]').forEach((b) => (b.onclick = () => { P.betAmt = +b.dataset.to; render(); }));
      const r = box.querySelector('input'); if (r) r.oninput = () => { P.betAmt = +r.value; const go = A.querySelector('.go'); if (go) go.textContent = 'Cược ' + num(P.betAmt); };
      A.appendChild(box);
      btn('Cược ' + num(P.betAmt), 'primary go', () => act({ type: 'bet', p: m, amount: P.betAmt }));
      return (P.local ? N(m) + ': ' : '') + 'Đặt cược từ ' + R.minBet + ' đến ' + mx + (mx < R.maxBet ? ' (giới hạn theo tiền nhà cái)' : '') + '.';
    }
    const pts = TT.xd.points(Q.hand); const n = Q.hand.length;
    if (v.phase === 'play') {
      if (n < 5) btn('Rút', pts >= R.playerNeed ? '' : 'primary', () => act({ type: 'hit', p: m }));
      btn(pts < R.playerNeed && n < 5 ? 'Dằn (non)' : 'Dằn', pts >= R.playerNeed ? 'primary' : 'warn', () => act({ type: 'stand', p: m }));
      return pts < R.playerNeed ? 'Bạn có ' + pts + ' điểm, cần ít nhất ' + R.playerNeed + '. Rút thêm nhé.' : 'Bạn có ' + pts + ' điểm. Rút thêm hay dằn?';
    }
    // banker
    const open = v.players.map((x, i) => (i !== m && x.st === 'stood' ? i : -1)).filter((i) => i >= 0);
    const ok = pts >= R.bankerNeed || n >= 5;
    if (n < 5) btn('Rút', ok ? '' : 'primary', () => act({ type: 'hit', p: m }));
    if (ok) {
      const sel = P.sel.find((i) => open.includes(i));
      if (sel != null) btn('Xét ' + N(sel), 'ok', () => act({ type: 'check', p: m, target: sel }));
      btn('Xét hết', 'primary', () => act({ type: 'stand', p: m }));
    }
    return ok ? 'Bạn có ' + pts + ' điểm. Chạm vào một người để xét riêng, hoặc xét hết.' : 'Nhà cái cần ít nhất ' + R.bankerNeed + ' điểm mới được xét (đang ' + pts + ').';
  }
  function actionsWW(v, m, mine, btn) {
    const st = P.state; const narrator = !P.online || P.net.role === 'host';
    const sel = P.sel; const Q = m >= 0 ? v.players[m] : null; const t0 = sel[0];
    if (P.local && v.phase !== 'over') btn(P.pickReveal ? 'Chạm vào tên người muốn xem' : 'Xem lại vai', 'ghost', () => { P.pickReveal = !P.pickReveal; render(); });
    if (v.phase === 'day') {
      if (narrator) btn('Bỏ phiếu ngay', 'ghost', () => act({ type: 'startVote', p: -1 }));
      if (P.local) return 'Cả làng thảo luận. Hết giờ hoặc bấm Bỏ phiếu ngay để bắt đầu bỏ phiếu.';
      if (!Q || !Q.alive) return 'Bạn đã chết, chỉ xem thôi.';
      if (Q.ready) return 'Bạn đã sẵn sàng. Chờ mọi người hoặc hết giờ.';
      const left = 3 - (Q.says || 0);
      if (t0 != null && t0 !== m && left > 0) {
        btn('Nghi ' + N(t0) + ' là sói', 'warn', () => act({ type: 'say', p: m, kind: 'accuse', target: t0 }));
        btn('Tin ' + N(t0), '', () => act({ type: 'say', p: m, kind: 'trust', target: t0 }));
        btn('Tiên tri: ' + N(t0) + ' là sói', '', () => act({ type: 'say', p: m, kind: 'claim', target: t0, wolf: true }));
        btn('Tiên tri: ' + N(t0) + ' không phải sói', '', () => act({ type: 'say', p: m, kind: 'claim', target: t0, wolf: false }));
      } else if (left > 0) btn('Tôi là dân lành', '', () => act({ type: 'say', p: m, kind: 'claim', target: null }));
      btn('Sẵn sàng bỏ phiếu', 'primary', () => act({ type: 'ready', p: m }));
      return left > 0 ? 'Chạm vào một người để lên tiếng về họ (còn ' + left + ' lần hôm nay).' : 'Bạn đã nói đủ hôm nay.';
    }
    if (!mine) {
      if (v.phase === 'night') return Q && Q.alive ? 'Đêm xuống. Chờ những người có chức năng...' : '';
      if (v.phase === 'vote') return Q && !Q.alive ? 'Bạn đã chết, chỉ xem thôi.' : Q && !Q.canVote ? 'Bạn không còn quyền bỏ phiếu.' : 'Chờ mọi người bỏ phiếu...';
      if (v.phase === 'hunter') return 'Chờ Thợ săn ' + N(st.hunter) + ' quyết định...';
      return '';
    }
    const who = P.local ? N(m) + ': ' : '';
    if (v.phase === 'vote') {
      if (t0 != null && t0 !== m) btn('Treo ' + N(t0), 'danger', () => act({ type: 'vote', p: m, target: t0 }));
      btn('Không treo ai', 'ghost', () => act({ type: 'vote', p: m, target: -1 }));
      return who + 'Chạm vào người bạn muốn treo cổ.';
    }
    if (v.phase === 'hunter') {
      if (t0 != null && t0 !== m) btn('Bắn ' + N(t0), 'danger', () => act({ type: 'shoot', p: m, target: t0 }));
      btn('Không bắn', 'ghost', () => act({ type: 'shoot', p: m, target: -1 }));
      return who + 'Bạn là Thợ săn và vừa chết. Chạm vào người để bắn theo.';
    }
    // night
    const r = Q.role;
    if (v.step === 2) {
      const victim = v.nv ? v.nv.victim : -1; const pot = v.potions || {};
      P.heal = !!P.heal && pot.heal;
      if (pot.heal && victim >= 0 && (victim !== m || v.rules.witchSelf)) btn(P.heal ? 'Bỏ cứu ' + N(victim) : 'Cứu ' + N(victim), P.heal ? 'ok' : '', () => { P.heal = !P.heal; render(); });
      const poison = pot.poison && t0 != null && t0 !== m ? t0 : -1;
      btn(poison >= 0 ? 'Xong, đầu độc ' + N(poison) : 'Xong', 'primary', () => { const h = P.heal; P.heal = false; act({ type: 'witch', p: m, heal: h, poison }); });
      return who + (victim >= 0 ? 'Đêm nay sói cắn ' + N(victim) + '. ' : 'Đêm nay không ai bị cắn. ') + (pot.poison ? 'Chạm vào một người nếu muốn đầu độc.' : '');
    }
    if (r === 'soi') { if (t0 != null) btn('Cắn ' + N(t0), 'danger', () => act({ type: 'kill', p: m, target: t0 })); return who + 'Chọn người để cả bầy cắn đêm nay.'; }
    if (r === 'bv') { if (t0 != null) btn('Bảo vệ ' + N(t0), 'primary', () => act({ type: 'guard', p: m, target: t0 })); return who + 'Chọn người để bảo vệ đêm nay' + (!v.rules.guardRepeat && v.lastGuard >= 0 ? ' (không được chọn lại ' + N(v.lastGuard) + ')' : '') + '.'; }
    if (r === 'tien') { if (t0 != null && t0 !== m) btn('Soi ' + N(t0), 'primary', () => act({ type: 'peek', p: m, target: t0 })); return who + 'Chọn một người để soi xem có phải sói không.'; }
    if (r === 'cupid') { if (sel.length === 2) btn('Ghép đôi ' + N(sel[0]) + ' và ' + N(sel[1]), 'primary', () => act({ type: 'link', p: m, a: sel[0], b: sel[1] })); return who + 'Chọn hai người để ghép đôi (có thể chọn cả bạn).'; }
    return '';
  }
  function onSeat(i) {
    if (!P || P.covered || P.hold) return;
    const st = P.state; const m = me();
    if (EXT[P.game]) { if (EXT[P.game].onSeat) EXT[P.game].onSeat(i, kit); else { const s = P.seats[i]; const per = s.kind === 'bot' ? TT.persById(s.prof.pers) : null; toast(s.name + (per ? ' · ' + per.trait + ' · ' + TT.DIFF_NAME[s.prof.diff] : '')); } return; }
    if (P.game === 'ww' && P.pickReveal) { P.pickReveal = false; if (P.seats[i].kind === 'human') { P.reveal.push({ p: i }); schedule(); } else toast(N(i) + ' là máy'); return; }
    if (P.game === 'ww') {
      const Q = st.players[i]; const canPick = myMove() || (st.phase === 'day' && !P.local && m >= 0 && st.players[m].alive);
      if (!canPick) { if (P.seats[i].kind === 'bot') toast(N(i) + ' · ' + TT.persById(P.seats[i].prof.pers).trait + ' · ' + TT.DIFF_NAME[P.seats[i].prof.diff]); return; }
      if (!Q.alive) { sfx('deny'); return; }
      const v = viewState();
      if (v.phase === 'night' && v.players[m] && v.players[m].role === 'cupid' && v.step === 1) { P.sel = P.sel.includes(i) ? P.sel.filter((x) => x !== i) : P.sel.concat([i]).slice(-2); }
      else P.sel = P.sel[0] === i ? [] : [i];
      sfx('select'); render(); return;
    }
    if (P.game === 'xd' && myMove() && st.phase === 'banker' && st.players[i].st === 'stood') { P.sel = P.sel[0] === i ? [] : [i]; sfx('select'); render(); return; }
    const s = P.seats[i]; const per = s.kind === 'bot' ? TT.persById(s.prof.pers) : null;
    toast(s.name + (per ? ' · ' + per.trait + ' · ' + TT.DIFF_NAME[s.prof.diff] : '') + ' · ' + num(st.players[i].stack != null ? st.players[i].stack : 0) + ' chip');
  }
  function tick() {
    if (!P) return;
    const tm = $('#timer');
    if (EXT[P.game] && P.extEnd && X().timer && X().timer(P.state) && !P.paused && P.state.phase !== 'over') {
      const left = Math.max(0, P.extEnd - now()); tm.hidden = false; tm.textContent = Math.ceil(left / 1000) + 's'; tm.classList.toggle('hot', left < 5000);
      if (X().tick) X().tick(left, kit);
    } else if (P.game === 'ww' && P.state.phase === 'day' && P.reactEnd && !P.paused) {
      const left = Math.max(0, P.reactEnd - now()); tm.hidden = false; tm.textContent = Math.floor(left / 60000) + ':' + String(Math.ceil(left / 1000) % 60).padStart(2, '0');
      tm.classList.toggle('hot', left < 10000);
    } else tm.hidden = true;
    if (P.game === 'ww' && Object.keys(P.bubbles).some((k) => P.bubbles[k].until < now())) { for (const k in P.bubbles) if (P.bubbles[k].until < now()) delete P.bubbles[k]; render(); }
  }

  // ---------- pause, guide ----------
  function rolesLine(roles, n) {
    const sp = Object.keys(roles).reduce((a, k) => a + (roles[k] | 0), 0);
    return TT.ww.ORDER.filter((k) => k !== 'dan' && roles[k]).map((k) => (roles[k] > 1 ? roles[k] + ' ' : '') + ROLE(k)).concat(n - sp > 0 ? [(n - sp) + ' Dân làng'] : []).join(', ');
  }
  function rulesText(game, r, n) {
    if (EXT[game]) return EXT[game].rulesText ? EXT[game].rulesText(TT[game].normRules(r, n), n) : '';
    if (game === 'pk') { const R = TT.pk.normRules(r); return 'Mỗi người ' + num(R.stack) + ' chip, mù ' + R.sb + '/' + R.bb + (R.blindUp ? ', tăng sau mỗi ' + R.blindUp + ' ván' : '') + ', ' + (R.hands ? R.hands + ' ván' : 'chơi tới khi còn một người'); }
    if (game === 'xd') { const R = TT.xd.normRules(r); return 'Mỗi người ' + num(R.stack) + ' chip, cược ' + R.minBet + '–' + R.maxBet + ', ' + (R.rounds ? R.rounds + ' vòng' : 'không giới hạn vòng') + (R.rotate ? ', đổi cái mỗi vòng' : ''); }
    if (game === 'ww') { const R = TT.ww.normRules(r, n || 8); return rolesLine(R.roles, n || 8) + '. Thảo luận ' + (R.talk ? fmtTalk(R.talk) : 'không giới hạn') + (R.reveal ? ', lộ vai người chết' : ', giấu vai người chết'); }
    return '';
  }
  function pause() {
    if (!P || P.ended) return;
    if (P.online) return onlineMenu();
    P.paused = true; clearAll();
    const endLabel = EXT[P.game] ? 'Dừng ván' : P.game === 'ww' ? 'Dừng ván, lật hết vai' : 'Chốt kết quả ngay';
    TT.ui.modal({
      title: 'Tạm dừng', modal: true,
      html: `<p class="dim">${esc(rulesText(P.game, P.state.rules, P.seats.length))}</p><p class="dim">Mã ván: <b>${P.seed}</b></p>`,
      buttons: [
        { label: 'Chơi tiếp', cls: 'primary', onClick: () => { if (P) { P.paused = false; schedule(); } } },
        { label: 'Cài đặt', onClick: () => TT.ui.settingsDialog(() => pause()) },
        { label: 'Cách chơi', onClick: () => TT.ui.howtoDialog(P.game, () => pause()) },
        { label: endLabel, onClick: () => TT.ui.confirm(endLabel + '?', EXT[P.game] ? (EXT[P.game].endNote || 'Xếp hạng theo tình hình hiện tại.') : P.game === 'ww' ? 'Ván dừng ở đây, không bên nào thắng.' : 'Ai nhiều chip nhất lúc này thắng phiên.', 'Đồng ý', () => { if (!P) return; P.paused = false; act({ type: 'end', p: -1 }); }, () => pause()) },
        { label: 'Bỏ ván', cls: 'danger', onClick: () => TT.ui.confirm('Bỏ ván này?', 'Ván sẽ không được tính vào thống kê.', 'Bỏ ván', () => abandon(), () => pause()) },
      ],
    });
  }
  function onlineMenu() {
    if (P.net.menu) return P.net.menu();
    const net = P.net; const code = TT.net.session ? TT.net.session.code : '';
    const away = net.role === 'host' ? P.seats.map((s, i) => (s.kind === 'remote' ? i : -1)).filter((i) => i >= 0) : [];
    const buttons = [{ label: 'Chơi tiếp', cls: 'primary' }, { label: 'Cài đặt', onClick: () => TT.ui.settingsDialog(() => onlineMenu()) }, { label: 'Cách chơi', onClick: () => TT.ui.howtoDialog(P.game, () => onlineMenu()) }];
    away.forEach((p) => buttons.push({ label: 'Cho máy chơi thay ' + P.seats[p].name, onClick: () => botFor(p) }));
    if (net.role === 'host') buttons.push({ label: P.game === 'ww' ? 'Dừng ván' : 'Chốt kết quả', onClick: () => TT.ui.confirm('Kết thúc ván cho cả phòng?', '', 'Kết thúc', () => act({ type: 'end', p: -1 }), () => onlineMenu()) });
    buttons.push(net.role === 'host'
      ? { label: 'Đóng phòng', cls: 'danger', onClick: () => TT.ui.confirm('Đóng phòng?', 'Ván đang chơi sẽ dừng với mọi người.', 'Đóng phòng', () => { net.leave(); stop(); }, () => onlineMenu()) }
      : { label: 'Rời phòng', cls: 'danger', onClick: () => TT.ui.confirm('Rời phòng?', 'Bạn có thể nhập lại mã ' + code + ' để vào lại chỗ cũ khi ván còn chạy.', 'Rời phòng', () => { net.leave(); stop(); }, () => onlineMenu()) });
    TT.ui.modal({ title: 'Phòng ' + code, html: '<p class="dim">Ván trực tuyến không tạm dừng được: mọi người vẫn đang chơi.</p>', buttons });
  }
  function guideHtml(game) {
    if (EXT[game]) return EXT[game].guideHtml ? EXT[game].guideHtml(kit) : '';
    if (game === 'pk') return `<div class="guide">${[['Thùng phá sảnh', 'Năm lá liên tiếp cùng chất', ['9h', 'Th', 'Jh', 'Qh', 'Kh']], ['Tứ quý', 'Bốn lá cùng số', ['7s', '7h', '7d', '7c', 'Ks']], ['Cù lũ', 'Ba lá cùng số và một đôi', ['Qs', 'Qh', 'Qd', '4c', '4s']], ['Thùng', 'Năm lá cùng chất', ['2d', '6d', '9d', 'Jd', 'Ad']], ['Sảnh', 'Năm lá liên tiếp', ['5c', '6h', '7s', '8d', '9c']], ['Sám cô', 'Ba lá cùng số', ['8s', '8h', '8c', '2d', 'Ks']], ['Thú', 'Hai đôi', ['Js', 'Jd', '3c', '3h', 'Ad']], ['Đôi', 'Hai lá cùng số', ['Ts', 'Th', '4d', '7c', 'Ks']], ['Mậu thầu', 'Không có gì, so lá cao nhất', ['As', '9d', '7c', '4h', '2s']]].map(([n, d, cs], i) => `<div class="guide-row hands"><div class="mini-hand" data-hand="${cs.join(',')}"></div><div><b>${i + 1}. ${n}</b><p>${d}</p></div></div>`).join('')}</div>`;
    if (game === 'xd') return `<div class="guide">${[['Xì bàng', 'Hai lá Át. Mạnh nhất, ăn gấp đôi.', ['As', 'Ah']], ['Xì dách', 'Át và một lá 10, J, Q hoặc K. Ăn gấp đôi.', ['Ad', 'Ks']], ['Ngũ linh', 'Năm lá mà không quá 21 điểm. Ăn gấp đôi.', ['2c', '3h', '4s', '5d', '6c']], ['Đủ tuổi', 'Từ 16 đến 21 điểm (nhà cái từ 15). So điểm cao hơn.', ['Th', '9c']], ['Non', 'Dằn khi chưa đủ 16 điểm: thua người đủ tuổi.', ['8d', '6s']], ['Quắc', 'Quá 21 điểm: thua.', ['Kh', '9s', '5c']]].map(([n, d, cs]) => `<div class="guide-row hands"><div class="mini-hand" data-hand="${cs.join(',')}"></div><div><b>${n}</b><p>${d}</p></div></div>`).join('')}</div>`;
    return `<div class="guide">${TT.ww.ORDER.map((k) => `<div class="guide-row"><div data-role="${k}"></div><div><span class="insp-role">${TT.ww.ROLES[k].team === 'wolf' ? 'PHE SÓI' : 'PHE LÀNG'}</span><b>${esc(ROLE(k))}</b><p>${esc(TT.ww.ROLES[k].how)}</p></div></div>`).join('')}</div>`;
  }
  function fillGuide(root, game) {
    const old = P; const fake = !P; if (fake) P = { game };
    try {
      root.querySelectorAll('[data-hand]').forEach((el) => el.dataset.hand.split(',').forEach((c) => el.appendChild(cardCv(c, 40, true))));
      root.querySelectorAll('[data-role]').forEach((el) => { P.game = 'ww'; el.appendChild(cardCv({ role: el.dataset.role }, 86, true)); });
    } finally { if (fake) P = old; else P.game = game; }
  }
  function guideDialog(game, back) {
    const rec = TT.ui.modal({ title: EXT[game] ? EXT[game].guideTitle || NAME[game] : game === 'ww' ? 'Các vai Ma sói' : game === 'pk' ? 'Thứ tự bài Poker' : 'Các loại bài Xì dách', html: guideHtml(game), buttons: [{ label: 'Đóng', cls: 'primary' }], onClose: back });
    fillGuide(rec.el, game); return rec;
  }
  function openGuide() {
    if (!P || P.ended || document.querySelector('.modal-wrap')) return;
    if (P.online) { guideDialog(P.game, () => {}); return; }
    P.paused = true; clearAll();
    guideDialog(P.game, () => { if (P && !P.ended) { P.paused = false; schedule(); } });
  }

  // ---------- end ----------
  function finish() {
    if (P.ended) return;
    P.ended = true; clearAll(); $('#timer').hidden = true;
    const st = P.state; const solo = P.humans === 1; const meS = P.online ? P.viewer : P.seats.findIndex((s) => s.kind === 'human');
    const winners = P.game === 'ww' ? (st.result ? st.result.winners : []) : [st.winner];
    if (!(P.net && P.net.server)) winners.forEach((w) => { if (w >= 0) P.series.wins[w] = (P.series.wins[w] || 0) + 1; }); // the server counts its own
    const sd = TT.store.d.stats; const mins = (Date.now() - P.t0) / 60000; const g = P.game;
    sd.games++; sd[g + 'Games'] = (sd[g + 'Games'] || 0) + 1; sd.minutes += mins;
    const win = solo && winners.includes(meS);
    if (solo && (P.game !== 'ww' || st.win !== 'none')) { if (win) { sd.wins++; sd[g + 'Wins'] = (sd[g + 'Wins'] || 0) + 1; sd.streak++; sd.bestStreak = Math.max(sd.bestStreak, sd.streak); } else { sd.losses++; sd.streak = 0; } }
    if (!solo) sd.localGames++;
    if (!P.online) TT.store.d.save = null;
    TT.store.save(true);
    if (TT.coins && TT.coins.onFinish) try { P.coinResult = TT.coins.onFinish(P, meS, winners); } catch (e) { P.coinResult = null; }
    setTimeout(() => sfx(solo ? (win ? 'victory' : 'defeat') : 'victory'), 500);
    setTimeout(() => endDialog(win, mins, meS), fast() ? 900 : 1700);
  }
  function endDialog(win, mins, meS) {
    if (!P) return;
    const st = P.state; const solo = P.humans === 1; let head; let table;
    if (P.game === 'ww') {
      const ws = st.result ? st.result.winners : [];
      head = st.win === 'none' ? 'VÁN ĐÃ DỪNG' : (solo ? (win ? 'BẠN THẮNG! ' : 'BẠN THUA. ') : '') + (WIN_TEAM[st.win] || '');
      table = `<table class="stats"><tr><th>Người chơi</th><th>Vai</th><th>Kết cục</th></tr>${st.players.map((Q, i) => `<tr class="${ws.includes(i) ? 'win' : ''}"><td>${esc(N(i))}</td><td>${esc(ROLE(st.result ? st.result.roles[i] : Q.role))}</td><td>${Q.alive ? 'Sống' : 'Chết'}${ws.includes(i) ? ' · thắng' : ''}</td></tr>`).join('')}</table>`;
    } else if (EXT[P.game]) {
      head = solo ? (win ? 'BẠN THẮNG!' : esc(N(st.winner)) + ' THẮNG') : esc(N(st.winner)) + ' THẮNG!';
      table = EXT[P.game].endTable ? EXT[P.game].endTable(st, kit) : '';
    } else {
      const order = st.result ? st.result.order : st.players.map((_, i) => i);
      const start = st.rules.stack;
      head = solo ? (win ? 'BẠN THẮNG!' : esc(N(st.winner)) + ' THẮNG') : esc(N(st.winner)) + ' THẮNG!';
      table = `<table class="stats"><tr><th>Người chơi</th><th>Chip</th><th>Lãi lỗ</th></tr>${order.map((i) => { const c = st.players[i].stack; const d = c - start; return `<tr class="${i === st.winner ? 'win' : ''}"><td>${esc(N(i))}${P.seats[i].kind === 'bot' && P.seats[i].prof ? ` <small>${TT.DIFF_NAME[P.seats[i].prof.diff]}</small>` : ''}</td><td>${num(c)}</td><td>${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d))}</td></tr>`; }).join('')}</table>`;
    }
    const series = P.series.n > 1 ? `<p class="series">Tỉ số sau ${P.series.n} ván: ${P.seats.map((s, i) => esc(s.name) + ' ' + (P.series.wins[i] || 0)).join(' · ')}</p>` : '';
    const coin = P.coinResult && P.coinResult.html ? P.coinResult.html : '';
    const html = `<div class="end-head ${win ? 'good' : ''}">${head}</div>${table}${series}${coin}<p class="dim">${Math.max(1, Math.round(mins))} phút · ${P.online ? 'Ván trực tuyến' : 'Mã ván ' + P.seed}</p>`;
    const cfg = P.cfg; const ser = P.series;
    if (P.online && P.net.endButtons) {
      TT.ui.modal({ title: 'Kết quả', modal: true, cls: 'end', html: html.replace('</div>', () => '</div>' + (P.net.endNote ? P.net.endNote() : '')), buttons: P.net.endButtons() });
      return;
    }
    if (P.online) {
      const net = P.net;
      const buttons = net.role === 'host' ? [
        { label: 'Ván mới', cls: 'primary', onClick: () => { const c2 = Object.assign({}, cfg, { seed: null, net: undefined }); TT.net.hostStart(c2, { n: ser.n + 1, wins: ser.wins.slice() }); } },
        { label: 'Về phòng chờ', onClick: () => { net.backToLobby(); stop(true); const S2 = TT.net.session; TT.ui.openSetup({ game: cfg.game, mode: 'online', rules: cfg.rules, speed: cfg.speed, seats: S2 ? S2.lobby.seats : cfg.seats }); } },
        { label: 'Đóng phòng', cls: 'danger', onClick: () => { net.leave(); stop(); } },
      ] : [{ label: 'Ở lại chờ', cls: 'primary' }, { label: 'Rời phòng', cls: 'danger', onClick: () => { net.leave(); stop(); } }];
      TT.ui.modal({ title: 'Kết quả', modal: true, cls: 'end', html: html + (net.role === 'guest' ? '<p class="dim">Chủ phòng sẽ bắt đầu ván mới hoặc đưa cả phòng về phòng chờ.</p>' : ''), buttons });
      return;
    }
    TT.ui.modal({
      title: 'Kết quả', modal: true, cls: 'end', html,
      buttons: [
        { label: 'Chơi lại', cls: 'primary', onClick: () => { const c2 = Object.assign({}, cfg, { seed: null }); TT.match.start(c2, { n: ser.n + 1, wins: ser.wins.slice() }); } },
        { label: 'Đổi người chơi', onClick: () => { stop(true); TT.ui.openSetup(cfg, 'players'); } },
        { label: 'Đổi luật', onClick: () => { stop(true); TT.ui.openSetup(cfg, 'rules'); } },
        { label: 'Về menu', onClick: () => stop() },
      ],
    });
  }

  // ---------- save ----------
  function autosave() {
    if (!P || P.ended) return;
    const sv = { v: 1, reveal: P.reveal, cfg: Object.assign({}, P.cfg, { net: undefined }), state: P.state, seed: P.seed, seats: P.seats, viewer: P.viewer, log: P.log.slice(-40), news: P.news, series: P.series, elapsed: Date.now() - P.t0, at: Date.now() };
    if (P.net) { if (P.net.role === 'host') P.net.save(sv); return; }
    if (P.state.phase === 'over') { if (TT.store.d.save) { TT.store.d.save = null; TT.store.save(); } return; }
    TT.store.d.save = sv; TT.store.save();
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && P && !P.online && !P.ended && !P.paused && !document.querySelector('.modal-wrap')) pause(); });
  G.addEventListener('keydown', (e) => { if (!P || P.ended) return; if (e.key === 'Escape' && !document.querySelector('.modal-wrap')) pause(); });
  G.addEventListener('resize', () => { if (P) render(); });

  // ---------- one API for every game ----------
  const base = {}; ['start', 'resume', 'stop', 'pause', 'remoteAct', 'startGuest', 'netState', 'act', 'botFor', 'openGuide', 'applyTheme', 'hold'].forEach((k) => { base[k] = TT.match[k]; });
  const mDesc = Object.getOwnPropertyDescriptor(TT.match, 'M');
  const baseM = () => (mDesc && mDesc.get ? mDesc.get.call(TT.match) : null);
  Object.defineProperty(TT.match, 'M', { get: () => P || baseM(), configurable: true, enumerable: true });
  Object.assign(TT.match, {
    start: (cfg, series) => (GAMES[cfg.game] ? (base.stop(true), start(cfg, series)) : (stop(true), base.start(cfg, series))),
    resume: (sv) => (GAMES[sv.cfg.game] ? (base.stop(true), resume(sv)) : (stop(true), base.resume(sv))),
    stop: (silent) => (P ? stop(silent) : base.stop(silent)),
    pause: () => (P ? pause() : base.pause()),
    remoteAct: (p, a) => (P ? remoteAct(p, a) : base.remoteAct(p, a)),
    startGuest: (pl, net) => (GAMES[pl.cfg.game] ? (base.stop(true), startGuest(pl, net)) : (stop(true), base.startGuest(pl, net))),
    netState: (pl, evs) => (P ? netState(pl, evs) : base.netState(pl, evs)),
    act: (a, q) => (P ? act(a, q) : base.act(a, q)),
    botFor: (p) => (P ? botFor(p) : base.botFor(p)),
    openGuide: () => (P ? openGuide() : base.openGuide()),
    applyTheme: () => (P ? applyTheme() : base.applyTheme()),
    hold: (on) => { if (!P) return base.hold(on); P.paused = !!on; if (on) clearAll(); else schedule(); },
  });
  // helpers a plug-in board may use
  const kit = {
    get P() { return P; }, get state() { return P && P.state; }, N, esc, num, act, render, sizes, slot, avSlot, chips, banner, sfx, toast, me, myMove, fast, clone, now, ovalPos,
    isBot, hold(d, ms) { P.hold = { kind: P.game, d, until: now() }; return ms; }, get sel() { return P.sel; }, set sel(x) { P.sel = x; }, get ui() { if (!P.ux) P.ux = {}; return P.ux; },
    get clockLeft() { return P && P.extEnd ? Math.max(0, P.extEnd - now()) : 0; },
  };
  function register(id, def) {
    EXT[id] = def; GAMES[id] = 1; NAME[id] = def.name; THEME[id] = def.theme || 'felt'; MUSIC[id] = def.music || 'menu';
    BOTS[id] = () => TT[id + 'Bot'];
  }
  TT.play = { register, EXT, kit, GAMES, NAME, rulesText, rolesLine, guideDialog, guideHtml, fillGuide, get P() { return P; }, render, schedule };
})(window);
