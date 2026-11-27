/* Online tables for Poker, Xì dách and Ma sói: a plain page layout (seats, cards, buttons) on top of the
   animated background. The server sends each player only what they may see; this file draws it and sends moves. */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m) => TT.ui.toast(m);
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');
  const GAMES = ['pk', 'xd', 'ww'];
  const NAME = { pk: 'Poker', xd: 'Xì dách', ww: 'Ma sói' };
  let M = null; // the running table
  let root = null;

  // ---------- small helpers ----------
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const cardName = (c) => (!c || c === '??' ? '?' : (c[0] === 'T' ? '10' : c[0]) + SUIT[c[1]]);
  const N = (p) => (M && M.seats[p] ? M.seats[p].name : '?');
  const sfx = (n) => { try { TT.audio.play(n); } catch (e) { /* ignore */ } };
  function card(game, c, k, up) { const cv = TT.table.cardCanvas(game, c === '??' ? null : c, k, up !== false && c !== '??'); cv.classList.add('scard'); cv.title = game === 'ww' ? ((TT.ww.ROLES[c] || {}).name || '') : cardName(c); return cv; }
  function avatar(key, size) { const c = document.createElement('canvas'); c.width = size; c.height = size; c.className = 'pix av'; c.getContext('2d').drawImage(TT.table.avTex(key), 0, 0, size, size); return c; }
  const me = () => (M ? M.viewer : -1);
  const E = () => TT[M.game];
  const legal = () => (M && M.state && M.state.phase !== 'over' && me() >= 0 ? E().legalActions(M.state, me()) : []);
  const myTurn = () => M && E().waitingOn(M.state).includes(me());

  function ensureRoot() {
    if (root) return root;
    root = document.createElement('div'); root.id = 'simple'; root.hidden = true;
    document.body.appendChild(root);
    return root;
  }

  // ---------- lifecycle ----------
  function onMatch(m) {
    if (!GAMES.includes(m.game)) { if (M) stop(true); return; }
    const same = M && M.seed === m.seed && M.game === m.game;
    if (TT.netmatch.M) TT.netmatch.stop(true);
    if (TT.match.M) TT.match.stop(true);
    if (!same || m.fresh) {
      M = { game: m.game, seed: m.seed, log: [], banner: null, sel: [], witch: { heal: false, poison: -1 }, endShown: false, raise: null, bet: null };
      sfx('shuffle');
    }
    Object.assign(M, { state: m.state, seats: m.seats, viewer: m.you, over: !!m.over, series: m.series, payout: m.payout || M.payout || null, timer: m.timer, speed: m.speed });
    TT.ui.closeAll(); TT.ui.showScreen(null);
    $('#hud').hidden = true; $('#btnChat').hidden = true;
    ensureRoot().hidden = false;
    TT.bg.setTheme(m.game === 'ww' ? 'dusk' : 'felt'); TT.audio.startMusic(m.game === 'ww' ? 'bc' : 'cc');
    if (!same && !m.fresh) toast('Đã vào lại ván đang chơi');
    render();
    if (M.over) finish();
  }
  function onUpdate(m) {
    if (!M || !GAMES.includes(M.game) || !m.state || m.state.game !== M.game) return;
    const prevPhase = M.state.phase;
    M.state = m.state; M.timer = m.timer; if (m.payout) M.payout = m.payout; if (m.series) M.series = m.series;
    if (M.state.phase !== prevPhase || m.by === me()) { M.sel = []; M.raise = null; M.bet = null; }
    for (const e of m.events || []) logEvent(e);
    render();
    if (m.over) { M.over = true; finish(); }
  }
  function onSeats(m) { if (!M) return; M.seats = m.seats; render(); }
  function onTimer(m) { if (!M || m.actionId !== M.state.actionId) return; M.timer = m.timer; renderTop(); }
  function onAck(m) { if (!M || m.ok) return; if (m.err !== 'stale') { sfx('deny'); toast(m.err); } }
  function onChat(m) { if (!M || !m.line || m.line.sys) return; addLog('💬 ' + m.line.name + ': ' + m.line.text); renderLog(); }
  function stop(silent) {
    if (!M) return;
    M = null; clearInterval(tick); tick = null;
    if (root) { root.hidden = true; root.innerHTML = ''; }
    TT.ui.closeAll();
    if (!silent) { TT.bg.setTheme('menu'); TT.audio.startMusic('menu'); }
  }
  function act(a) {
    if (!M || M.over) return;
    sfx('click');
    TT.net.act(a, M.state.actionId);
  }

  // ---------- event log ----------
  function addLog(t) { M.log.push(t); if (M.log.length > 60) M.log.shift(); }
  const ACT = { fold: 'bỏ bài', check: 'xem', call: 'theo', raise: 'tố', allin: 'tất tay' };
  function logEvent(e) {
    const g = M.game;
    if (g === 'pk') {
      if (e.t === 'hand') addLog('— Ván ' + (M.state.handNo || '') + ' —');
      if (e.t === 'act') { addLog(N(e.p) + ' ' + (ACT[e.type] || e.type) + (e.type === 'raise' || (e.type === 'allin' && !e.amt) ? ' lên ' + fmt(e.to) : e.amt ? ' ' + fmt(e.amt) : '')); if (e.p !== me()) sfx('place'); }
      if (e.t === 'board') sfx('draw');
      if (e.t === 'win') {
        const paid = e.paid || {}; const who = Object.keys(paid).filter((k) => paid[k] > 0).map((k) => N(+k) + ' ăn ' + fmt(paid[k])).join(', ');
        addLog('🏆 ' + who + (e.names ? ' · ' + Object.values(e.names).filter(Boolean)[0] : ''));
        if (e.show && e.shown) M.banner = { until: Date.now() + 4500, html: 'Lật bài: ' + Object.keys(e.shown).map((k) => `<b>${esc(N(+k))}</b> ${e.shown[k].map(cardName).join(' ')}`).join(' · ') + (who ? '<br>' + esc(who) : '') };
        else M.banner = { until: Date.now() + 2500, html: esc(who) };
        sfx(paid[me()] > 0 ? 'saved' : 'place');
      }
      if (e.t === 'bust') addLog(N(e.p) + ' hết chip');
      if (e.t === 'blinds') addLog('Mù tăng lên ' + fmt(e.sb) + '/' + fmt(e.bb));
    } else if (g === 'xd') {
      if (e.t === 'round') addLog('— Vòng ' + e.n + ' · nhà cái: ' + N(e.banker) + ' —');
      if (e.t === 'bet') addLog(N(e.p) + ' cược ' + fmt(e.amount));
      if (e.t === 'deal') { sfx('deal'); }
      if (e.t === 'hit') { addLog(N(e.p) + ' rút lá thứ ' + e.n); sfx('draw'); }
      if (e.t === 'stand' && !e.auto) addLog(N(e.p) + ' dằn');
      if (e.t === 'special') { addLog('✨ ' + N(e.p) + ': ' + e.cls.name); M.banner = { until: Date.now() + 2500, html: esc(N(e.p)) + ' có <b>' + esc(e.cls.name) + '</b>' }; }
      if (e.t === 'check') addLog(N(e.p) + ' xét ' + N(e.target));
      if (e.t === 'settle') { addLog(N(e.p) + ' (' + e.cls.name + '): ' + (e.amt > 0 ? '+' + fmt(e.amt) : e.amt < 0 ? '−' + fmt(-e.amt) : 'hòa')); if (e.p === me()) sfx(e.amt > 0 ? 'saved' : e.amt < 0 ? 'hiss' : 'place'); }
      if (e.t === 'bankerTurn') addLog('Tới lượt nhà cái');
      if (e.t === 'roundEnd') addLog('Nhà cái ' + (e.bankDelta >= 0 ? '+' : '−') + fmt(Math.abs(e.bankDelta)));
      if (e.t === 'broke') addLog(N(e.p) + ' hết chip');
    } else {
      const R = (k) => (TT.ww.ROLES[k] || {}).name || '';
      if (e.t === 'night') { addLog('🌙 Đêm ' + e.n); M.banner = { until: Date.now() + 2200, html: '🌙 Màn đêm buông xuống' }; sfx('purr'); }
      if (e.t === 'dawn') {
        const d = e.deaths || [];
        const txt = d.length ? d.map((x) => esc(N(x.p)) + (x.role ? ' (' + esc(R(x.role)) + ')' : '')).join(', ') + ' đã chết' : 'Đêm qua không ai chết';
        addLog('☀ Sáng ngày ' + e.day + ': ' + txt.replace(/<[^>]+>/g, '')); M.banner = { until: Date.now() + 3500, html: '☀ ' + txt }; sfx(d.length ? 'boom' : 'saved');
      }
      if (e.t === 'day') addLog('Thảo luận ' + e.talk + ' giây');
      if (e.t === 'say') addLog(sayText(e));
      if (e.t === 'ready') addLog(N(e.p) + ' sẵn sàng bỏ phiếu');
      if (e.t === 'voteStart') { addLog('🗳 Bỏ phiếu'); M.banner = { until: Date.now() + 1500, html: '🗳 Bỏ phiếu treo cổ' }; sfx('alert'); }
      if (e.t === 'vote') addLog(N(e.p) + ' → ' + (e.target >= 0 ? N(e.target) : 'bỏ trống'));
      if (e.t === 'lynch') { const t = N(e.p) + ' bị treo cổ' + (e.role ? ' (' + R(e.role) + ')' : ''); addLog('⚖ ' + t); M.banner = { until: Date.now() + 3200, html: '⚖ ' + esc(t) }; sfx('boom'); }
      if (e.t === 'noLynch') { addLog('Không ai bị treo'); M.banner = { until: Date.now() + 2500, html: 'Phiếu hòa, không ai bị treo' }; }
      if (e.t === 'fool') { addLog(N(e.p) + ' là Thằng ngốc: được sống nhưng mất quyền bỏ phiếu'); }
      if (e.t === 'hunterTurn') addLog('🏹 ' + N(e.p) + ' là Thợ săn, được bắn một người');
      if (e.t === 'shot') addLog('🏹 ' + N(e.by) + (e.p >= 0 ? ' bắn ' + N(e.p) : ' không bắn ai'));
      if (e.t === 'peek') addLog('🔮 Bạn soi ' + N(e.target) + ': ' + (e.wolf ? 'LÀ MA SÓI' : 'không phải sói'));
      if (e.t === 'lovers') addLog('💘 ' + N(e.a) + ' và ' + N(e.b) + ' là một đôi');
      if (e.t === 'wolfPick' && e.p !== me()) addLog('🐺 ' + N(e.p) + ' muốn cắn ' + N(e.target));
      if (e.t === 'witchTurn') addLog('🧪 ' + (e.victim >= 0 ? N(e.victim) + ' bị sói cắn đêm nay' : 'Đêm nay sói không cắn ai'));
    }
  }
  function sayText(e) {
    if (e.kind === 'accuse') return '🗣 ' + N(e.p) + ' tố ' + N(e.target) + ' là sói';
    if (e.kind === 'trust') return '🗣 ' + N(e.p) + ' tin ' + N(e.target);
    if (e.kind === 'clear') return '🗣 ' + N(e.p) + ' minh oan cho ' + N(e.target);
    if (e.kind === 'claim') return '🗣 ' + N(e.p) + ' nhận là Tiên tri' + (e.target >= 0 ? ': ' + N(e.target) + (e.wolf ? ' là sói' : ' không phải sói') : '');
    return '🗣 ' + N(e.p);
  }

  // ---------- drawing ----------
  let tick = null;
  function render() {
    if (!M) return;
    const r = ensureRoot();
    const chatDraft = r.querySelector('#sChatIn') ? r.querySelector('#sChatIn').value : '';
    r.className = 'simple-' + M.game;
    r.innerHTML = `<div class="s-top"></div><div class="s-main"><div class="s-table"><div class="s-seats"></div><div class="s-center"></div><div class="s-me"></div><div class="s-actions"></div></div>
      <aside class="s-side"><ul class="s-log"></ul><div class="chat-row"><input id="sChatIn" maxlength="160" placeholder="Nhắn cả bàn..."><button class="btn" id="sChatGo">Gửi</button></div></aside></div>`;
    renderTop(); renderSeats(); renderCenter(); renderMe(); renderActions(); renderLog();
    const ci = r.querySelector('#sChatIn'); ci.value = chatDraft;
    const send = () => { const v = ci.value.trim(); if (v) { TT.net.send({ t: 'chat', text: v }); ci.value = ''; } };
    r.querySelector('#sChatGo').onclick = send; ci.onkeydown = (e) => { if (e.key === 'Enter') send(); };
    if (!tick) tick = setInterval(() => { if (!M) return; renderTop(); const b = root.querySelector('.s-banner'); if (b && M.banner && Date.now() > M.banner.until) renderCenter(); }, 500);
  }
  function timerText() {
    const t = M.timer; if (!t) return '';
    const left = Math.max(0, Math.ceil((TT.net.toPerf(t.end) - performance.now()) / 1000));
    const mine = t.p == null ? E().waitingOn(M.state).includes(me()) : t.p === me();
    const what = t.kind === 'talk' ? 'Thảo luận' : t.kind === 'bet' ? 'Đặt cược' : mine ? 'Lượt bạn' : 'Lượt ' + (t.p != null ? N(t.p) : '');
    return `<span class="s-clock ${mine && left <= 5 ? 'hot' : ''}">⏱ ${what}: ${left}s</span>`;
  }
  function headline() {
    const st = M.state;
    if (M.game === 'pk') return `Ván ${st.handNo}${st.rules.hands ? '/' + st.rules.hands : ''} · mù ${fmt(st.sb)}/${fmt(st.bb)}`;
    if (M.game === 'xd') return `Vòng ${st.round}${st.rules.rounds ? '/' + st.rules.rounds : ''} · cược ${fmt(st.rules.minBet)}–${fmt(st.rules.maxBet)}`;
    const ph = { night: 'Đêm ' + st.night, day: 'Ngày ' + st.day + ' · thảo luận', vote: 'Ngày ' + st.day + ' · bỏ phiếu', hunter: 'Thợ săn bắn', dawn: 'Bình minh', over: 'Kết thúc' };
    return ph[st.phase] || '';
  }
  function renderTop() {
    if (!M || !root) return;
    const el = root.querySelector('.s-top'); if (!el) return;
    const host = TT.lobby.isHost();
    el.innerHTML = `<button class="btn ghost" id="sLeave">← Rời bàn</button><b class="s-title">${NAME[M.game]}</b><span class="dim">${esc(headline())}</span>${timerText()}<span class="s-grow"></span>${host && !M.over ? '<button class="btn ghost" id="sEnd">Kết thúc ván</button>' : ''}<button class="btn ghost" id="sHow">Cách chơi</button>`;
    el.querySelector('#sLeave').onclick = () => TT.ui.confirm('Rời bàn?', 'Máy sẽ chơi thay bạn ở ván này. Phí bàn không được trả lại.', 'Rời bàn', () => TT.lobby.leave());
    const en = el.querySelector('#sEnd'); if (en) en.onclick = () => TT.ui.confirm('Kết thúc ván ngay?', M.game === 'ww' ? 'Ván dừng không có người thắng, mọi người được trả lại phí bàn.' : 'Ai nhiều chip nhất lúc này thắng, phí bàn chia theo thứ hạng.', 'Kết thúc', () => TT.net.send({ t: 'endGame' }));
    el.querySelector('#sHow').onclick = () => howto(M.game);
  }
  function seatTags(i) {
    const st = M.state; const P = st.players[i]; const s = M.seats[i] || {}; const t = [];
    if (i === me()) t.push('<span class="tag">BẠN</span>');
    if (s.kind === 'bot') t.push('<span class="tag">MÁY</span>');
    else if (s.left) t.push('<span class="tag off">ĐÃ RỜI · MÁY CHƠI</span>');
    else if (s.auto) t.push('<span class="tag off">MÁY CHƠI THAY</span>');
    else if (s.online === false) t.push('<span class="tag off">MẤT KẾT NỐI</span>');
    if (M.game === 'pk') {
      if (i === st.dealer) t.push('<span class="tag host">D</span>');
      if (P.out) t.push('<span class="tag wait">HẾT CHIP</span>'); else if (P.folded) t.push('<span class="tag wait">BỎ</span>'); else if (P.allin) t.push('<span class="tag hot">TẤT TAY</span>');
    } else if (M.game === 'xd') {
      if (i === st.banker) t.push('<span class="tag host">NHÀ CÁI</span>');
      if (P.out) t.push('<span class="tag wait">HẾT CHIP</span>');
      if (P.res != null && P.st === 'done') t.push(`<span class="tag ${P.res > 0 ? 'ok' : P.res < 0 ? 'off' : ''}">${P.res > 0 ? '+' + fmt(P.res) : P.res < 0 ? '−' + fmt(-P.res) : 'HÒA'}</span>`);
      if (P.cls) t.push(`<span class="tag">${esc(P.cls.name)}</span>`);
    } else {
      if (!P.alive) t.push('<span class="tag off">ĐÃ CHẾT</span>');
      if (P.role && P.role !== '?' && i !== me()) t.push(`<span class="tag ${P.role === 'soi' ? 'off' : ''}">${esc(TT.ww.ROLES[P.role].name)}</span>`);
      if (st.lovers && st.lovers.includes(i) && i !== me()) t.push('<span class="tag">💘</span>');
      if (st.seen && st.seen[me()] && st.seen[me()][i] != null) t.push(`<span class="tag ${st.seen[me()][i] ? 'off' : 'ok'}">🔮 ${st.seen[me()][i] ? 'SÓI' : 'KHÔNG SÓI'}</span>`);
      if (st.phase === 'day' && P.ready) t.push('<span class="tag ok">SẴN SÀNG</span>');
      if (st.phase === 'vote' && st.votes && st.votes[i] != null) t.push(`<span class="tag">→ ${st.votes[i] >= 0 ? esc(N(st.votes[i])) : 'trống'}</span>`);
      if (!P.canVote && P.alive) t.push('<span class="tag wait">KHÔNG BỎ PHIẾU</span>');
      if (st.nv && st.nv.wolf && st.nv.wolf[i] != null && st.phase === 'night') t.push(`<span class="tag off">🐺 → ${esc(N(st.nv.wolf[i]))}</span>`);
    }
    return t.join('');
  }
  function renderSeats() {
    const el = root.querySelector('.s-seats'); const st = M.state;
    const waiting = st.phase === 'over' ? [] : E().waitingOn(st);
    const pick = pickTargets();
    st.players.forEach((P, i) => {
      if (i === me()) return;
      const s = M.seats[i] || {};
      const d = document.createElement('div');
      d.className = 'sseat' + (waiting.includes(i) && M.game !== 'ww' ? ' turn' : '') + ((M.game === 'ww' && !P.alive) || P.out || P.folded ? ' dim' : '') + (pick && pick.has(i) ? ' pickable' : '') + (M.sel.includes(i) ? ' picked' : '');
      d.appendChild(avatar(s.avatar || 'you', 40));
      const info = document.createElement('div'); info.className = 'sinfo';
      const chips = M.game === 'ww' ? '' : `<span class="chips"><i class="coin"></i>${fmt(P.stack)}${M.game === 'pk' && P.bet ? ` · cược ${fmt(P.bet)}` : M.game === 'xd' && P.bet ? ` · cược ${fmt(P.bet)}` : ''}</span>`;
      info.innerHTML = `<b>${esc(s.name || P.name)}</b>${chips}<div class="tags">${seatTags(i)}</div>`;
      d.appendChild(info);
      const hand = M.game === 'pk' ? P.hole : M.game === 'xd' ? P.hand : [];
      if (hand && hand.length) { const h = document.createElement('div'); h.className = 'shand'; hand.forEach((c) => h.appendChild(card(M.game, c, 1.1))); d.appendChild(h); }
      if (pick && pick.has(i)) d.onclick = () => onPick(i);
      el.appendChild(d);
    });
  }
  function renderCenter() {
    const el = root.querySelector('.s-center'); if (!el) return; el.innerHTML = '';
    const st = M.state;
    if (M.game === 'pk') {
      const pot = st.players.reduce((a, P) => a + P.total, 0);
      const b = document.createElement('div'); b.className = 'board';
      for (let k = 0; k < 5; k++) { if (st.board[k]) b.appendChild(card('pk', st.board[k], 1.6)); else { const ph = document.createElement('div'); ph.className = 'cslot'; b.appendChild(ph); } }
      el.appendChild(b);
      const p = document.createElement('div'); p.className = 's-pot'; p.innerHTML = `Tiền cược trên bàn: <b>${fmt(pot)}</b>${st.toCall ? ` · cần theo ${fmt(st.toCall)}` : ''}`; el.appendChild(p);
    } else if (M.game === 'xd') {
      const p = document.createElement('div'); p.className = 's-pot';
      p.innerHTML = st.phase === 'bet' ? 'Mọi người đặt cược. Nhà cái: <b>' + esc(N(st.banker)) + '</b>' : st.phase === 'play' ? 'Lượt <b>' + esc(N(st.cur)) + '</b>: rút thêm hoặc dằn (cần ít nhất ' + st.rules.playerNeed + ' điểm)' : st.phase === 'banker' ? 'Nhà cái <b>' + esc(N(st.banker)) + '</b> rút bài và xét (cần ít nhất ' + st.rules.bankerNeed + ' điểm)' : '';
      el.appendChild(p);
    } else {
      const p = document.createElement('div'); p.className = 's-pot';
      const alive = st.players.filter((P) => P.alive).length;
      p.innerHTML = `Còn sống: <b>${alive}</b>/${st.players.length}`; el.appendChild(p);
    }
    if (M.banner && Date.now() < M.banner.until) { const b = document.createElement('div'); b.className = 's-banner'; b.innerHTML = M.banner.html; el.appendChild(b); }
  }
  function renderMe() {
    const el = root.querySelector('.s-me'); const st = M.state; const i = me(); const P = st.players[i];
    if (!P) { el.innerHTML = '<p class="dim">Bạn đang xem. Bạn sẽ có ghế ở ván sau.</p>'; return; }
    const s = M.seats[i] || {};
    const top = document.createElement('div'); top.className = 'me-top';
    top.appendChild(avatar(s.avatar || TT.store.d.profile.avatar, 48));
    const info = document.createElement('div'); info.className = 'sinfo';
    info.innerHTML = `<b>${esc(s.name || P.name)} (bạn)</b>${M.game === 'ww' ? '' : `<span class="chips"><i class="coin"></i>${fmt(P.stack)} chip${P.bet ? ' · cược ' + fmt(P.bet) : ''}</span>`}<div class="tags">${seatTags(i)}</div>`;
    top.appendChild(info); el.appendChild(top);
    const h = document.createElement('div'); h.className = 'shand mine';
    if (M.game === 'pk') P.hole.forEach((c) => h.appendChild(card('pk', c, 2)));
    if (M.game === 'xd') {
      P.hand.forEach((c) => h.appendChild(card('xd', c, 2)));
      if (P.hand.length) { const t = document.createElement('div'); t.className = 'pts'; const c = TT.xd.classify(P.hand, i === st.banker ? st.rules.bankerNeed : st.rules.playerNeed); t.textContent = c.name; h.appendChild(t); }
    }
    if (M.game === 'ww' && P.role && P.role !== '?') {
      h.appendChild(card('ww', P.role, 2));
      const t = document.createElement('div'); t.className = 'role-how'; const R = TT.ww.ROLES[P.role];
      const pack = st.players.map((Q, k) => (k !== i && Q.role === 'soi' ? Q.name : null)).filter(Boolean);
      t.innerHTML = `<b>${esc(R.name)}</b><br>${esc(R.how)}${P.role === 'soi' && pack.length ? '<br>Đồng bọn: ' + esc(pack.join(', ')) : ''}${st.lovers ? '<br>💘 Người yêu: ' + esc(N(st.lovers.find((k) => k !== i))) : ''}${!P.alive ? '<br><b>Bạn đã chết.</b> Hãy xem tiếp nhưng đừng tiết lộ gì nhé.' : ''}`;
      h.appendChild(t);
    }
    el.appendChild(h);
  }
  function renderLog() {
    if (!root) return; const ul = root.querySelector('.s-log'); if (!ul) return;
    ul.innerHTML = M.log.slice(-40).map((l) => `<li>${esc(l)}</li>`).join('');
    ul.scrollTop = ul.scrollHeight;
  }

  // ---------- actions ----------
  function btn(label, cls, on) { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.innerHTML = label; b.onclick = on; return b; }
  function slider(min, max, val, onInput) {
    const w = document.createElement('label'); w.className = 'amt';
    w.innerHTML = `<input type="range" min="${min}" max="${max}" step="1" value="${val}"><b>${fmt(val)}</b>`;
    const i = w.querySelector('input'); i.oninput = () => { w.querySelector('b').textContent = fmt(+i.value); onInput(+i.value); };
    return w;
  }
  function renderActions() {
    const el = root.querySelector('.s-actions'); el.innerHTML = '';
    const st = M.state; if (st.phase === 'over' || M.over) return;
    const L = legal(); const i = me();
    const note = (t) => { const p = document.createElement('p'); p.className = 'dim'; p.innerHTML = t; el.appendChild(p); };
    if (!L.length) {
      if (M.game === 'ww' && st.phase === 'night') note(st.players[i] && st.players[i].alive ? 'Bạn đang ngủ. Chờ những người có phép làm việc...' : 'Đêm xuống...');
      else if (M.game === 'ww' && st.phase === 'day' && st.players[i] && st.players[i].ready) note('Bạn đã sẵn sàng. Chờ mọi người hoặc hết giờ thảo luận.');
      else if (M.game === 'xd' && st.phase === 'bet' && st.players[i] && st.players[i].st === 'ready') note('Đã đặt cược. Chờ mọi người...');
      else { const w = E().waitingOn(st); note(w.length ? 'Đang chờ ' + w.map((p) => esc(N(p))).join(', ') + '...' : 'Chờ chút...'); }
      return;
    }
    if (M.game === 'pk') {
      const P = st.players[i]; const need = Math.max(0, st.toCall - P.bet);
      el.appendChild(btn('Bỏ bài', 'ghost', () => act({ type: 'fold', p: i })));
      if (L.some((a) => a.type === 'check')) el.appendChild(btn('Xem', 'primary', () => act({ type: 'check', p: i })));
      if (L.some((a) => a.type === 'call')) el.appendChild(btn('Theo ' + fmt(Math.min(need, P.stack)), 'primary', () => act({ type: 'call', p: i })));
      const rs = L.filter((a) => a.type === 'raise');
      if (rs.length) {
        const mn = rs[0].to; const mx = rs[rs.length - 1].to;
        if (M.raise == null || M.raise < mn || M.raise > mx) M.raise = mn;
        const go = btn('Tố lên ' + fmt(M.raise), 'ok', () => act({ type: 'raise', p: i, to: M.raise }));
        if (mx > mn) el.appendChild(slider(mn, mx, M.raise, (v) => { M.raise = v; go.innerHTML = (v === mx ? 'Tất tay ' : 'Tố lên ') + fmt(v); }));
        el.appendChild(go);
      }
      return;
    }
    if (M.game === 'xd') {
      if (st.phase === 'bet') {
        const mn = st.rules.minBet; const mx = TT.xd.maxBet(st, i);
        if (M.bet == null || M.bet < mn || M.bet > mx) M.bet = mn;
        const go = btn('Đặt ' + fmt(M.bet), 'primary', () => act({ type: 'bet', p: i, amount: M.bet }));
        if (mx > mn) el.appendChild(slider(mn, mx, M.bet, (v) => { M.bet = v; go.innerHTML = 'Đặt ' + fmt(v); }));
        el.appendChild(go);
        return;
      }
      if (L.some((a) => a.type === 'hit')) el.appendChild(btn('Rút bài', 'primary', () => act({ type: 'hit', p: i })));
      if (L.some((a) => a.type === 'stand')) el.appendChild(btn(st.phase === 'banker' ? 'Xét tất cả' : 'Dằn', 'ok', () => act({ type: 'stand', p: i })));
      const checks = L.filter((a) => a.type === 'check');
      if (checks.length) note('Hoặc xét riêng từng người:');
      checks.forEach((a) => el.appendChild(btn('Xét ' + esc(N(a.target)), '', () => act({ type: 'check', p: i, target: a.target }))));
      if (st.phase === 'banker' && !L.some((a) => a.type === 'stand')) note('Nhà cái cần ít nhất ' + st.rules.bankerNeed + ' điểm mới được xét.');
      return;
    }
    wwActions(el, L, note);
  }

  // Ma sói: which seats can be clicked right now
  function pickTargets() {
    if (M.game !== 'ww' || M.over) return null;
    const L = legal(); if (!L.length) return null;
    const st = M.state; const out = new Set();
    for (const a of L) { if (a.target != null && a.target >= 0) out.add(a.target); }
    if (L.some((a) => a.type === 'link')) st.players.forEach((P, k) => { if (P.alive) out.add(k); });
    if (L.some((a) => a.type === 'witch') && st.potions && st.potions.poison) st.players.forEach((P, k) => { if (P.alive && k !== me()) out.add(k); });
    if (st.phase === 'day') st.players.forEach((P, k) => { if (P.alive && k !== me()) out.add(k); });
    return out.size ? out : null;
  }
  function onPick(i) {
    const L = legal(); const st = M.state;
    if (L.some((a) => a.type === 'link')) { M.sel = M.sel.includes(i) ? M.sel.filter((x) => x !== i) : M.sel.concat(i).slice(-2); }
    else if (L.some((a) => a.type === 'witch')) { M.witch.poison = M.witch.poison === i ? -1 : i; M.sel = M.witch.poison >= 0 ? [i] : []; }
    else if (st.phase === 'day') { M.sel = M.sel[0] === i ? [] : [i]; }
    else M.sel = M.sel[0] === i ? [] : [i];
    sfx('select'); render();
  }
  function wwActions(el, L, note) {
    const st = M.state; const i = me(); const t = M.sel[0];
    const kind = L[0].type;
    const T = (x) => (x == null || x < 0 ? '' : esc(N(x)));
    if (st.phase === 'night' && kind === 'witch') {
      const v = st.nv ? st.nv.victim : -1; const pot = st.potions || {};
      note(v >= 0 ? `Đêm nay sói cắn <b>${T(v)}</b>.` : 'Đêm nay sói không cắn ai.');
      if (pot.heal && v >= 0 && (st.rules.witchSelf || v !== i)) { const b = btn((M.witch.heal ? '✓ ' : '') + 'Dùng bình cứu', M.witch.heal ? 'ok' : '', () => { M.witch.heal = !M.witch.heal; render(); }); el.appendChild(b); }
      if (pot.poison) note(M.witch.poison >= 0 ? `Bình độc: <b>${T(M.witch.poison)}</b> (bấm lại để bỏ chọn)` : 'Bấm vào một người nếu muốn dùng bình độc.');
      el.appendChild(btn('Xong', 'primary', () => act({ type: 'witch', p: i, heal: !!M.witch.heal, poison: M.witch.poison })));
      return;
    }
    if (st.phase === 'night') {
      if (kind === 'link') {
        note('Chọn hai người để ghép đôi (có thể chọn chính bạn).' + (M.sel.length ? ' Đã chọn: ' + M.sel.map(T).join(' + ') : ''));
        if (M.sel.length === 2) el.appendChild(btn('Ghép đôi', 'primary', () => act({ type: 'link', p: i, a: M.sel[0], b: M.sel[1] })));
        return;
      }
      const verb = { kill: 'Cắn', guard: 'Bảo vệ', peek: 'Soi' }[kind];
      note({ kill: 'Bầy sói chọn người để cắn. Bấm vào một người.', guard: 'Chọn người để bảo vệ đêm nay.', peek: 'Chọn người để soi.' }[kind] || '');
      if (t != null && L.some((a) => a.target === t)) el.appendChild(btn(verb + ' ' + T(t), 'primary', () => act({ type: kind, p: i, target: t })));
      return;
    }
    if (st.phase === 'hunter') {
      note('Bạn là Thợ săn và vừa chết. Bấm vào một người để bắn theo, hoặc tha.');
      if (t != null) el.appendChild(btn('Bắn ' + T(t), 'danger', () => act({ type: 'shoot', p: i, target: t })));
      el.appendChild(btn('Không bắn', 'ghost', () => act({ type: 'shoot', p: i, target: -1 })));
      return;
    }
    if (st.phase === 'day') {
      const P = st.players[i]; const left = 3 - (P.says || 0);
      if (left > 0) {
        note(t != null ? `Nói gì về <b>${T(t)}</b>? (còn ${left} lần nói hôm nay)` : `Bấm vào một người để tố cáo, minh oan hoặc báo kết quả soi. Còn ${left} lần nói hôm nay.`);
        if (t != null) {
          el.appendChild(btn('Tố là sói', 'danger', () => act({ type: 'say', p: i, kind: 'accuse', target: t })));
          el.appendChild(btn('Tin người này', '', () => act({ type: 'say', p: i, kind: 'trust', target: t })));
          el.appendChild(btn('Nhận Tiên tri: là sói', '', () => act({ type: 'say', p: i, kind: 'claim', target: t, wolf: true })));
          el.appendChild(btn('Nhận Tiên tri: không phải sói', '', () => act({ type: 'say', p: i, kind: 'claim', target: t, wolf: false })));
        }
      }
      el.appendChild(btn('Sẵn sàng bỏ phiếu', 'primary', () => act({ type: 'ready', p: i })));
      return;
    }
    if (st.phase === 'vote') {
      note('Bấm vào người bạn muốn treo cổ, rồi xác nhận.');
      if (t != null) el.appendChild(btn('Treo ' + T(t), 'danger', () => act({ type: 'vote', p: i, target: t })));
      el.appendChild(btn('Bỏ phiếu trống', 'ghost', () => act({ type: 'vote', p: i, target: -1 })));
    }
  }

  // ---------- end of game ----------
  function finish() {
    if (!M || M.endShown) return;
    M.endShown = true;
    const st = M.state; const i = me();
    const sd = TT.store.d.stats; sd.games++; sd.onlineGames = (sd.onlineGames || 0) + 1;
    const won = M.game === 'ww' ? !!(st.result && st.result.winners && st.result.winners.includes(i)) : st.winner === i;
    if (won) { sd.wins++; sd.streak++; sd.bestStreak = Math.max(sd.bestStreak, sd.streak); } else { sd.losses++; sd.streak = 0; }
    TT.store.save(true);
    setTimeout(() => sfx(won ? 'victory' : 'defeat'), 400);
    setTimeout(endDialog, 1400);
  }
  function endDialog() {
    if (!M) return;
    const st = M.state; const i = me();
    let head; let rows;
    if (M.game === 'ww') {
      const team = st.result && st.result.team;
      head = team === 'wolf' ? 'MA SÓI THẮNG' : team === 'village' ? 'DÂN LÀNG THẮNG' : team === 'lovers' ? 'CẶP ĐÔI THẮNG' : 'VÁN DỪNG GIỮA CHỪNG';
      rows = st.players.map((P, k) => `<tr class="${st.result && st.result.winners && st.result.winners.includes(k) ? 'win' : ''}"><td>${esc(N(k))}${k === i ? ' <small>(bạn)</small>' : ''}</td><td>${esc((TT.ww.ROLES[P.role] || {}).name || '?')}</td><td>${P.alive ? 'Sống' : 'Chết'}</td></tr>`).join('');
      rows = '<tr><th>Người chơi</th><th>Vai</th><th></th></tr>' + rows;
    } else {
      const order = st.result ? st.result.order : st.players.map((_, k) => k);
      head = st.winner === i ? 'BẠN THẮNG!' : esc(N(st.winner)) + ' THẮNG';
      rows = '<tr><th>Hạng</th><th>Người chơi</th><th>Chip</th></tr>' + order.map((k, r) => `<tr class="${k === st.winner ? 'win' : ''}"><td>#${r + 1}</td><td>${esc(N(k))}${k === i ? ' <small>(bạn)</small>' : ''}</td><td>${fmt(st.players[k].stack)}</td></tr>`).join('');
    }
    const my = M.payout && M.payout[i]; const net = my ? my.got - my.fee : 0;
    const coins = my && my.fee ? `<p class="payout">${TT.econ.isChip(M.game) ? 'Vào bàn' : 'Phí bàn'} ${fmt(my.fee)} xu · nhận về ${fmt(my.got)} xu · <span class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : '−'}${fmt(Math.abs(net))} xu</span>${my.why ? '<br><small>' + esc(my.why) + '</small>' : ''}</p>` : '';
    const host = TT.lobby.isHost();
    const html = `<div class="end-head ${head === 'BẠN THẮNG!' ? 'good' : ''}">${head}</div>${coins}<table class="stats">${rows}</table>${host ? '' : '<p class="dim">Chờ chủ phòng chọn đấu lại hoặc về phòng chờ...</p>'}`;
    const buttons = host
      ? [{ label: 'Đấu lại', cls: 'primary', onClick: () => TT.net.send({ t: 'rematch' }) }, { label: 'Về phòng chờ', onClick: () => TT.net.send({ t: 'lobby' }) }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }]
      : [{ label: 'Xem bàn', cls: 'primary' }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }];
    TT.ui.modal({ title: 'Kết quả', modal: true, cls: 'end', html, buttons });
  }

  // ---------- how to play ----------
  const HOWTO = {
    pk: ['Mỗi người 2 lá riêng, 5 lá chung lật dần trên bàn (3, rồi 1, rồi 1).', 'Mỗi vòng cược: Xem (không cược thêm), Theo (bằng mức cao nhất), Tố (nâng mức) hoặc Bỏ bài.', 'Lật bài: ghép 5 lá đẹp nhất từ 2 lá riêng và 5 lá chung. Thùng phá sảnh > Tứ quý > Cù lũ > Thùng > Sảnh > Sám > Thú > Đôi > Mậu thầu.', 'Chip là chip của bàn. Hết phiên (hoặc chỉ còn một người có chip), ai nhiều chip nhất thắng.'],
    xd: ['Mỗi vòng một người làm nhà cái, những người khác đặt cược rồi nhận 2 lá.', 'Điểm: 2–9 theo số, 10 J Q K = 10, A = 1, 10 hoặc 11 (khi có 2 lá), 1 hoặc 10 (khi có 3 lá).', 'Xì bàng (2 lá A) > Xì dách (A + 10/J/Q/K) > Ngũ linh (5 lá không quá 21) > đủ điểm. Người chơi cần ít nhất 16 điểm, nhà cái 15. Quá 21 là Quắc.', 'Đến lượt: Rút thêm hoặc Dằn. Nhà cái rút cuối, rồi xét từng người hoặc xét tất cả. Xì bàng, xì dách, ngũ linh ăn gấp đôi.'],
    ww: ['Mỗi người nhận một vai bí mật. Phe sói thắng khi số sói bằng số người còn lại; dân làng thắng khi hết sói.', 'Ban đêm: sói chọn người để cắn, Bảo vệ che một người, Tiên tri soi một người, Phù thủy cứu hoặc đầu độc.', 'Ban ngày: mọi người thảo luận (tố cáo, minh oan, nhận vai), rồi bỏ phiếu treo cổ một người.', 'Máy chủ làm người dẫn: không ai, kể cả chủ phòng, xem được vai của người khác.'],
  };
  function howto(g) { TT.ui.modal({ title: 'Cách chơi ' + NAME[g], html: '<ul class="howto-list">' + HOWTO[g].map((l) => `<li>${esc(l)}</li>`).join('') + '</ul>', buttons: [{ label: 'Đã hiểu', cls: 'primary' }] }); }

  TT.net.on('match', onMatch);
  TT.net.on('update', onUpdate);
  TT.net.on('seats', onSeats);
  TT.net.on('timer', onTimer);
  TT.net.on('ack', onAck);
  TT.net.on('chat', onChat);
  TT.simple = { GAMES, NAME, stop, howto, get M() { return M; } };
})(window);
