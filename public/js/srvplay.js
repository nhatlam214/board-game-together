/* Online tables for Tiến lên, Nối từ and Xí ngầu nói dối: the artifact's board runner (play.js) in guest mode.
   The server runs the game and the bots and sends each player only what they may see; this file hands that to
   play.js, sends moves back, and supplies the online menu and the end of game (rematch, coins). */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GAMES = ['tl', 'nt', 'ld'];
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');
  let S = null; // { game, seed, payout, net }
  const P = () => TT.play.P;

  function seatsOf(m) {
    return m.seats.map((s) => ({
      kind: s.kind === 'bot' ? 'bot' : 'human', name: s.name, avatar: s.avatar,
      prof: s.prof || { pers: 'pixel', diff: 'normal' }, online: s.online, auto: s.auto, left: s.left, pid: s.pid,
    }));
  }
  function plOf(m) {
    return { seat: S.you, seats: seatsOf(m), cfg: { game: S.game, rules: m.state.rules, speed: S.speed }, state: m.state, series: m.series || S.series };
  }
  // the server's turn clock replaces play.js's local guess
  function clock(t) {
    const p = P(); if (!p) return;
    if (t && t.kind === 'turn' && t.end) p.extEnd = TT.net.toPerf(t.end);
  }

  function onMatch(m) {
    if (!GAMES.includes(m.game)) { if (S) stop(true); return; }
    if (TT.netmatch && TT.netmatch.M) TT.netmatch.stop(true);
    if (TT.simple && TT.simple.M) TT.simple.stop(true);
    const same = S && P() && S.seed === m.seed && S.game === m.game && !m.fresh;
    if (!same) {
      S = { game: m.game, seed: m.seed, you: m.you, speed: m.speed, series: m.series, payout: m.payout || null, seats: m.seats };
      S.net = net();
      TT.ui.closeAll();
      TT.match.startGuest(plOf(m), S.net);
      $('#btnChat').hidden = false;
    } else {
      S.you = m.you; S.seats = m.seats; if (m.payout) S.payout = m.payout;
      TT.match.netState(plOf(m), []);
    }
    clock(m.timer);
  }
  function onUpdate(m) {
    if (!S || !P()) return;
    if (m.payout) S.payout = m.payout; if (m.series) S.series = m.series;
    TT.match.netState(plOf(Object.assign({ seats: S.seats }, m)), m.events || []);
    clock(m.timer);
  }
  function onSeats(m) {
    if (!S || !P()) return;
    S.seats = m.seats;
    const p = P();
    m.seats.forEach((t, i) => { const s = p.seats[i]; if (s && i !== p.viewer) { s.name = t.name; s.online = t.online; s.auto = t.auto; s.left = t.left; } });
    TT.play.render();
  }
  function onTimer(m) { if (S && P() && m.actionId === P().state.actionId) clock(m.timer); }
  function onAck(m) {
    const p = P(); if (!S || !p || m.aid !== S.aid) return;
    if (!m.ok) { p.sending = false; if (m.err !== 'stale') { TT.audio.play('deny'); TT.ui.toast(m.err); } TT.play.render(); }
  }
  function onChat(m) {
    const p = P(); if (!S || !p || !m.line || m.line.sys) return;
    const i = S.seats.findIndex((s) => s.pid === m.line.pid);
    if (i >= 0) { p.bubbles[i] = { text: m.line.text.slice(0, 60), until: performance.now() + 6000 }; }
    p.log.push(m.line.name + ': ' + m.line.text); if (p.log.length > 80) p.log.shift();
    TT.play.render();
  }

  // what play.js calls in guest mode
  function net() {
    return {
      role: 'guest', server: true,
      send(a) { S.aid = TT.net.act(a, P().state.actionId); },
      push() {},
      leave() { TT.lobby.leave(); },
      menu() {
        const host = TT.lobby.isHost(); const code = TT.lobby.room ? TT.lobby.room.code : '';
        const buttons = [{ label: 'Chơi tiếp', cls: 'primary' }, { label: 'Nhắn cả bàn', onClick: () => chatPrompt() }, { label: 'Cài đặt', onClick: () => TT.ui.settingsDialog(() => S && S.net.menu()) }, { label: 'Luật chơi', onClick: () => TT.play.guideDialog(S.game, () => S && S.net.menu()) }];
        if (host) buttons.push({ label: 'Chốt kết quả', onClick: () => TT.ui.confirm('Kết thúc ván cho cả phòng?', 'Xếp hạng theo tình hình hiện tại.', 'Kết thúc', () => TT.net.send({ t: 'endGame' }), () => S && S.net.menu()) });
        if (host) buttons.push({ label: 'Về phòng chờ', onClick: () => TT.ui.confirm('Dừng ván, về phòng chờ?', 'Ván dừng với mọi người; bàn có phí thì hoàn đủ phí.', 'Về phòng chờ', () => TT.net.send({ t: 'lobby' }), () => S && S.net.menu()) });
        buttons.push({ label: 'Rời phòng', cls: 'danger', onClick: () => TT.ui.confirm('Rời phòng?', 'Máy sẽ chơi thay bạn ở ván này.', 'Rời phòng', () => TT.lobby.leave(), () => S && S.net.menu()) });
        TT.ui.modal({ title: 'Phòng ' + code, html: '<p class="dim">Ván trực tuyến không tạm dừng được: mọi người vẫn đang chơi.</p>', buttons });
      },
      endNote() {
        const my = S.payout && S.payout[S.you]; if (!my || !my.fee) return '';
        const d = my.got - my.fee;
        return `<p class="payout">Phí ${fmt(my.fee)} xu · nhận về ${fmt(my.got)} xu · <span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))} xu</span>${my.why ? '<br><small>' + esc(my.why) + '</small>' : ''}</p>`;
      },
      endButtons() {
        return TT.lobby.isHost()
          ? [{ label: 'Đấu lại', cls: 'primary', onClick: () => TT.net.send({ t: 'rematch' }) }, { label: 'Về phòng chờ', onClick: () => TT.net.send({ t: 'lobby' }) }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }]
          : [{ label: 'Xem bàn', cls: 'primary' }, { label: 'Rời phòng', onClick: () => TT.lobby.leave() }];
      },
    };
  }
  function chatPrompt() {
    if (!S) return;
    const d = TT.ui.modal({ title: 'Nhắn cả bàn', html: '<div class="chat-row"><input id="chatIn" maxlength="160" placeholder="Nhập tin nhắn..."></div>', buttons: [{ label: 'Thôi' }, { label: 'Gửi', cls: 'primary', onClick: () => { const v = inp.value.trim(); if (v) TT.net.send({ t: 'chat', text: v }); } }] });
    const inp = d.el.querySelector('#chatIn'); inp.focus();
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const v = inp.value.trim(); if (v) TT.net.send({ t: 'chat', text: v }); d.close(); } };
  }
  function stop(silent) {
    if (!S) return;
    S = null;
    if (P()) TT.match.stop(silent);
    $('#btnChat').hidden = true;
  }

  TT.net.on('match', onMatch);
  TT.net.on('update', onUpdate);
  TT.net.on('seats', onSeats);
  TT.net.on('timer', onTimer);
  TT.net.on('ack', onAck);
  TT.net.on('chat', onChat);
  TT.srvplay = { GAMES, stop, chatPrompt, get M() { return S && P() ? P() : null; } };
})(window);
