/* Online screens: join/create a room, and the room lobby (seats, bots, rules, ready, chat). */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = () => TT.store.d;
  const toast = (m) => TT.ui.toast(m);
  const L = { room: null, me: null, wantJoin: null };

  function avatarCanvas(key, size) { const c = document.createElement('canvas'); c.width = size; c.height = size; c.className = 'pix av'; c.getContext('2d').drawImage(TT.table.avTex(key), 0, 0, size, size); return c; }
  const NM = () => (TT.simple && TT.simple.M ? TT.simple : TT.srvplay && TT.srvplay.M ? TT.srvplay : TT.netmatch);
  const isHost = () => !!(L.room && L.room.host === TT.net.pid);
  const GAME_NAME = { cc: 'Color Clash', bc: 'Boom Cats', pk: 'Poker', xd: 'Xì dách', ww: 'Ma sói', tl: 'Tiến lên', nt: 'Nối từ', ld: 'Xí ngầu nói dối' };
  const GAME_LIST = ['cc', 'bc', 'tl', 'pk', 'xd', 'ld', 'nt', 'ww'];

  // ---------- home: name, avatar, create or join ----------
  function onlineScreen(el, code) {
    const p = D().profile;
    el.innerHTML = `<button class="btn ghost back" data-go="menu">← Menu</button><h1>Chơi trực tuyến</h1>
      <p class="dim">Tạo phòng rồi gửi mã hoặc đường link cho bạn bè. Ai cũng vào bằng trình duyệt, không cần tài khoản.</p>
      ${TT.wallet.bar()}
      <h3>Bạn là ai?</h3>
      <div class="profile-top"><div id="oAv"></div><label class="row"><span>Tên hiển thị</span><input id="oName" maxlength="14" value="${esc(p.name === 'Bạn' ? '' : p.name)}" placeholder="Nhập tên của bạn"></label></div>
      <div class="grid av-grid" id="oAvs"></div>
      <h3>Vào phòng của bạn bè</h3>
      <div class="join-row"><input id="oCode" maxlength="8" placeholder="MÃ PHÒNG" value="${esc(code || '')}" autocapitalize="characters" autocomplete="off"><button class="btn primary" id="oJoin">Vào phòng</button></div>
      <h3>Hoặc tự mở phòng</h3>
      <div class="menu-row new-rooms"><button class="btn big game-cc" id="oNewCC" data-new="cc">Color Clash <small>2–10 người</small></button><button class="btn big game-bc" id="oNewBC" data-new="bc">Boom Cats <small>2–5 người</small></button><button class="btn big" data-new="pk">Poker <small>Texas Hold'em · 2–8 người</small></button><button class="btn big" data-new="xd">Xì dách <small>2–8 người</small></button><button class="btn big" data-new="ww">Ma sói <small>5–16 người, thiếu thì thêm máy</small></button><button class="btn big" data-new="tl">Tiến lên <small>Miền Nam · 2–4 người</small></button><button class="btn big" data-new="nt">Nối từ <small>2–8 người</small></button><button class="btn big" data-new="ld">Xí ngầu nói dối <small>2–6 người</small></button></div>
      <p class="dim small" id="oStatus">${TT.net.open ? 'Đã kết nối máy chủ.' : 'Đang kết nối máy chủ...'}</p>`;
    el.querySelector('[data-go]').onclick = () => TT.ui.showScreen('menu');
    TT.wallet.wire(el);
    const drawAv = () => { const b = el.querySelector('#oAv'); b.innerHTML = ''; b.appendChild(avatarCanvas(p.avatar, 96)); };
    drawAv();
    const g = el.querySelector('#oAvs');
    for (const k in TT.art.AVATARS) {
      const A = TT.art.AVATARS[k]; if (!A.name) continue;
      const ok = TT.store.unlocked(A.unlock);
      const b = document.createElement('button'); b.className = 'tile' + (p.avatar === k ? ' sel' : '') + (ok ? '' : ' locked');
      b.appendChild(avatarCanvas(k, 56)); const sp = document.createElement('span'); sp.textContent = ok ? A.name : '🔒 ' + A.unlock.label; b.appendChild(sp);
      b.onclick = () => { if (!ok) { TT.audio.play('deny'); toast('Chưa mở khóa: ' + A.unlock.label); return; } p.avatar = k; TT.store.save(); g.querySelectorAll('.tile').forEach((t) => t.classList.remove('sel')); b.classList.add('sel'); drawAv(); };
      g.appendChild(b);
    }
    const nameOk = () => {
      const v = TT.ui.cleanNick(el.querySelector('#oName').value);
      if (TT.ui.badNick(v)) { toast('Tên cần ít nhất 2 ký tự'); el.querySelector('#oName').focus(); return false; }
      p.name = v; TT.store.save(); return true;
    };
    const prof = () => ({ name: p.name, avatar: p.avatar });
    el.querySelector('#oJoin').onclick = () => {
      if (!nameOk()) return;
      const c = el.querySelector('#oCode').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (c.length < 4) { toast('Mã phòng có 5 ký tự'); return; }
      TT.net.send(Object.assign({ t: 'join', code: c }, prof()));
    };
    el.querySelector('#oCode').onkeydown = (e) => { if (e.key === 'Enter') el.querySelector('#oJoin').click(); };
    el.querySelectorAll('[data-new]').forEach((b) => (b.onclick = () => { if (nameOk()) TT.net.send(Object.assign({ t: 'create', game: b.dataset.new }, prof())); }));
    TT.net.connect();
  }

  // ---------- room lobby ----------
  function rulesHtml(R, game, can) {
    const dis = can ? '' : 'disabled';
    if (game === 'cc') {
      const preset = ['classic', 'party'].find((k) => { const P = TT.text.CC_PRESETS[k]; return Object.keys(P).every((x) => P[x] === R[x]); }) || 'custom';
      return `${can ? `<div class="seg presets">${[['classic', 'Cổ điển'], ['party', 'Tiệc tùng'], ['custom', 'Tự chọn']].map(([k, l]) => `<button class="${preset === k ? 'on' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>` : ''}
        <div class="rules">${TT.text.CC_RULES.map((r) => {
          const forced = (r.k === 'stack2' || r.k === 'stack4') && R.stackMix; const blocked = r.k === 'challenge' && (R.stack4 || R.stackMix);
          const on = forced ? true : blocked ? false : !!R[r.k];
          return `<label class="row tog ${forced || blocked ? 'locked' : ''}"><span>${esc(r.name)}<small>${esc(r.desc)}</small></span><input type="checkbox" data-rule="${r.k}" ${on ? 'checked' : ''} ${forced || blocked || !can ? 'disabled' : ''}><i></i></label>`;
        }).join('')}
        <label class="row"><span>Phạt quên báo MỘT LÁ</span><select data-rsel="lastPenalty" ${dis}>${[[0, 'Tắt'], [2, 'Rút 2 lá'], [4, 'Rút 4 lá']].map(([v, l]) => `<option value="${v}" ${R.lastPenalty === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="row"><span>Giới hạn giờ mỗi lượt<small>Hết giờ thì tự rút bài. Nên bật khi chơi online.</small></span><select data-rsel="timeLimit" ${dis}>${[0, 15, 30, 60].map((t) => `<option value="${t}" ${R.timeLimit === t ? 'selected' : ''}>${t ? t + ' giây' : 'Tắt'}</option>`).join('')}</select></label>
        <label class="row"><span>Số lá chia đầu ván</span><select data-rsel="handSize" ${dis}>${[5, 7, 10].map((t) => `<option value="${t}" ${R.handSize === t ? 'selected' : ''}>${t} lá</option>`).join('')}</select></label></div>`;
    }
    const sel = (k, label, opts, hint) => `<label class="row"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><select data-rsel="${k}" ${dis}>${opts.map(([v, l]) => `<option value="${v}" ${R[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    const tog = (k, label, hint) => `<label class="row tog"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" data-rule="${k}" ${R[k] ? 'checked' : ''} ${dis}><i></i></label>`;
    const X = TT.play && TT.play.EXT[game];
    if (X) {
      const kit = {
        esc,
        sel: (key, label, help, opts, cur) => `<label class="row"><span>${esc(label)}${help ? `<small>${esc(help)}</small>` : ''}</span><select data-rsel="${key}" ${dis}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`,
        tog: (key, label, help, on) => `<label class="row tog"><span>${esc(label)}${help ? `<small>${esc(help)}</small>` : ''}</span><input type="checkbox" data-rule="${key}" ${on ? 'checked' : ''} ${dis}><i></i></label>`,
      };
      return X.setupRules ? `<div class="rules">${X.setupRules(R, (L.room && L.room.seats.length) || 4, kit)}</div>` : '';
    }
    const clock = (list) => sel('timeLimit', 'Giới hạn giờ mỗi lượt', list.map((t) => [t, t ? t + ' giây' : 'Tắt']), 'Hết giờ thì tự chọn nước an toàn.');
    if (game === 'pk') {
      return `<div class="rules">${sel('stack', 'Chip mỗi người', [100, 200, 500, 1000].map((v) => [v, v]))}
        ${sel('bb', 'Mù nhỏ / mù lớn', [2, 4, 10, 20].map((v) => [v, Math.floor(v / 2) + ' / ' + v]))}
        ${sel('hands', 'Số ván', [[10, '10 ván'], [20, '20 ván'], [40, '40 ván'], [0, 'Không giới hạn']], 'Không giới hạn: chơi tới khi chỉ còn một người có chip, hoặc chủ phòng bấm Kết thúc.')}
        ${sel('blindUp', 'Tăng mù', [[0, 'Không tăng'], [4, 'Mỗi 4 ván'], [6, 'Mỗi 6 ván'], [10, 'Mỗi 10 ván']])}
        ${clock([0, 15, 30, 60])}</div>`;
    }
    if (game === 'xd') {
      return `<div class="rules">${sel('stack', 'Chip mỗi người', [100, 200, 500].map((v) => [v, v]))}
        ${sel('minBet', 'Mức cược mỗi vòng', [[5, '5 – 25'], [10, '10 – 50'], [20, '20 – 100']])}
        ${sel('rounds', 'Số vòng', [[6, '6 vòng'], [12, '12 vòng'], [24, '24 vòng'], [0, 'Không giới hạn']])}
        ${tog('rotate', 'Đổi nhà cái mỗi vòng', 'Tắt: một người làm cái tới khi hết chip.')}
        ${clock([0, 15, 30, 60])}</div>`;
    }
    if (game === 'ww') {
      const n = (L.room && L.room.seats.length) || 8;
      const roles = R.roles || TT.ww.suggest(n);
      const keys = TT.ww.ORDER.filter((k) => k !== 'dan');
      const specials = keys.reduce((a, k) => a + (roles[k] | 0), 0);
      const prob = TT.ww.deckProblem(roles, n);
      const roleRows = keys.map((k) => {
        const Rl = TT.ww.ROLES[k];
        const ctl = k === 'soi'
          ? `<select data-role="soi" ${dis}>${[1, 2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${roles.soi === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`
          : `<input type="checkbox" data-role="${k}" ${roles[k] ? 'checked' : ''} ${dis}><i></i>`;
        return `<label class="row ${k === 'soi' ? '' : 'tog'}"><span>${esc(Rl.name)}<small>${esc(Rl.how)}</small></span>${ctl}</label>`;
      }).join('');
      return `<div class="rules"><p class="dim small">Vai: ${R.roles ? 'chủ phòng tự chọn' : 'tự động theo số người'} · ${specials} vai đặc biệt, ${Math.max(0, n - specials)} Dân làng cho ${n} người.${prob ? ` <b class="warn">${esc(prob)}</b>` : ''}${can && R.roles ? ' <button class="chip" data-roles-auto>Về tự động</button>' : ''}</p>
        ${roleRows}
        ${sel('talk', 'Thời gian thảo luận ban ngày', [30, 60, 90, 120, 180, 300].map((v) => [v, v < 60 ? v + ' giây' : v / 60 + ' phút']))}
        ${sel('timeLimit', 'Giờ cho mỗi lần chọn (đêm, bỏ phiếu)', [30, 60, 90].map((v) => [v, v + ' giây']), 'Hết giờ: máy chọn giúp vào ban đêm, bỏ phiếu trống khi bỏ phiếu.')}
        ${tog('reveal', 'Lật vai người chết')}${tog('guardRepeat', 'Bảo vệ được che một người hai đêm liền')}${tog('witchSelf', 'Phù thủy được tự cứu mình')}</div>`;
    }
    return `<div class="rules"><label class="row"><span>Cách đánh lá mèo<small>Đầy đủ: đôi, bộ ba (gọi tên lá) và năm lá khác loại. Chỉ đánh đôi: dễ hơn cho người mới.</small></span><select data-rsel="combos" ${dis}><option value="full" ${R.combos === 'full' ? 'selected' : ''}>Đầy đủ</option><option value="pairs" ${R.combos === 'pairs' ? 'selected' : ''}>Chỉ đánh đôi</option></select></label>
      <label class="row"><span>Số lá chia đầu ván<small>Cộng thêm 1 Cuộn Len cho mỗi người</small></span><select data-rsel="handSize" ${dis}>${[4, 7].map((t) => `<option value="${t}" ${R.handSize === t ? 'selected' : ''}>${t} lá</option>`).join('')}</select></label></div>`;
  }

  function tierHtml(R, can) {
    const E = TT.econ; const T = E.tier(R.tier); const f = TT.wallet.fmt; const chip = E.isChip(R.game);
    const segs = `<div class="seg">${E.TIERS.map((t) => { const v = E.entry(R.game, t.id); return `<button class="${t.id === T.id ? 'on' : ''}" data-tier="${t.id}" ${can ? '' : 'disabled'}>${t.name}${v ? ' · ' + f(v) : ''}</button>`; }).join('')}</div>`;
    const n = R.seats ? R.seats.length : 2;
    const info = !T.fee ? 'Không mất xu. Chơi cho vui.'
      : chip ? `Mỗi người mua <b>${f(T.buy)} xu</b> chip khi vào bàn. Hết ván hoặc rời bàn thì đổi chip còn lại ra xu, ít nhất được ${Math.round(E.FLOOR * 100)}% tiền vào bàn.`
      : R.game === 'ww' ? `Mỗi người trả <b>${f(T.fee)} xu</b>. Phe thắng nhận ${f(Math.floor(T.fee * E.TEAM))}, phe thua được hoàn ${Math.round(E.REFUND * 100)}%.`
      : `Mỗi người trả <b>${f(T.fee)} xu</b>. Hạng nhất nhận ${f(Math.floor(T.fee * E.winMult(n)))}${n >= 3 ? ', hạng nhì hoà vốn' : ''}, các hạng sau được hoàn ${Math.round(E.REFUND * 100)}%.`;
    return `<div class="tier-row">${segs}</div><p class="dim small">${info}</p>`;
  }

  function roomScreen(el) {
    const R = L.room; if (!R) return TT.ui.showScreen('online');
    const me = TT.net.pid; const host = isHost();
    const keepChat = el.querySelector('#chatIn'); const draft = keepChat ? keepChat.value : ''; const focused = keepChat && document.activeElement === keepChat;
    const scroll = el.scrollTop;
    const mySeat = R.seats.find((s) => s.pid === me);
    const waiting = R.waiting.some((w) => w.pid === me);
    const humans = R.seats.filter((s) => s.kind === 'human');
    const seatRow = (s, i) => {
      if (s.kind === 'human') {
        const tags = [s.pid === R.host ? '<span class="tag host">CHỦ PHÒNG</span>' : '', s.pid === me ? '<span class="tag">BẠN</span>' : '', !s.online ? '<span class="tag off">MẤT KẾT NỐI</span>' : '', R.fee ? `<span class="tag ${s.coins < R.fee ? 'off' : ''}"><i class="coin"></i>${TT.wallet.fmt(s.coins)}</span>` : '', s.pid !== R.host ? (s.ready ? '<span class="tag ok">SẴN SÀNG</span>' : '<span class="tag wait">CHƯA SẴN SÀNG</span>') : ''].join('');
        const ctl = host && s.pid !== me && R.status === 'lobby' ? `<button class="btn ghost small-btn" data-host="${esc(s.pid)}" title="Trao quyền chủ phòng">Trao chủ phòng</button><button class="btn ghost x" data-kick="${esc(s.pid)}" aria-label="Mời ra">×</button>` : '';
        return `<div class="seat human" data-i="${i}"><div class="av-slot"></div><div class="bot-info"><b>${esc(s.name)}</b><div class="tags">${tags}</div></div>${ctl}</div>`;
      }
      const P = TT.persById(s.prof.pers);
      if (!host || R.status !== 'lobby') return `<div class="seat bot" data-i="${i}"><div class="av-slot"></div><div class="bot-info"><b>${esc(s.name)}</b><div class="tags"><span class="tag">MÁY · ${esc(P.trait)}</span><span class="tag">${TT.DIFF_NAME[s.prof.diff]}</span></div></div></div>`;
      return `<div class="seat bot" data-i="${i}"><div class="av-slot"></div><div class="bot-info"><select data-pers="${i}">${TT.PERSONALITIES.map((q) => `<option value="${q.id}" ${q.id === s.prof.pers ? 'selected' : ''}>${q.name} · ${q.trait}</option>`).join('')}</select>
        <div class="seg" role="group" aria-label="Độ khó">${['easy', 'normal', 'hard', 'expert'].map((d) => `<button class="${s.prof.diff === d ? 'on' : ''}" data-diff="${i}:${d}">${TT.DIFF_NAME[d]}</button>`).join('')}</div></div>
        <button class="btn ghost x" data-rm="${i}" aria-label="Bỏ máy">×</button></div>`;
    };
    const link = TT.net.inviteUrl(R.code);
    const notReady = humans.filter((s) => s.pid !== R.host && !s.ready).length;
    let bar;
    if (R.status === 'playing') bar = `<p class="dim">${waiting ? 'Phòng đang chơi. Bạn sẽ có ghế ở ván sau.' : 'Phòng đang chơi.'}</p>`;
    else if (host) bar = `<button class="btn primary big" id="rStart" ${R.seats.length < R.min ? 'disabled' : ''}>Bắt đầu <small>${R.seats.length < R.min ? 'Cần ít nhất ' + R.min + ' người (thêm máy nếu thiếu)' : notReady ? notReady + ' người chưa sẵn sàng' : 'Mọi người đã sẵn sàng'}${R.fee ? ' · phí ' + TT.wallet.fmt(R.fee) + ' xu' : ''}</small></button>`;
    else if (mySeat) bar = `<button class="btn ${mySeat.ready ? 'ok' : 'primary'} big" id="rReady">${mySeat.ready ? 'Đã sẵn sàng' : 'Sẵn sàng'} <small>${mySeat.ready ? 'Bấm lần nữa để hủy' : 'Chờ chủ phòng bắt đầu'}</small></button>`;
    else bar = '';
    el.innerHTML = `<button class="btn ghost back" id="rLeave">← Rời phòng</button>
      <h1>Phòng <span class="code">${esc(R.code)}</span></h1>
      <div class="invite"><input id="rLink" readonly value="${esc(link)}"><button class="btn" id="rCopy">Sao chép link</button>${navigator.share ? '<button class="btn" id="rShare">Chia sẻ</button>' : ''}</div>
      <p class="dim small">Gửi link (hoặc mã <b>${esc(R.code)}</b>) cho bạn bè. Họ mở bằng trình duyệt là vào được.</p>
      <div class="tabs">${GAME_LIST.map((g) => `<button class="btn ${R.game === g ? 'primary' : 'ghost'}" data-game="${g}" ${host && R.status === 'lobby' ? '' : 'disabled'}>${GAME_NAME[g]}</button>`).join('')}</div>
      ${TT.wallet.bar()}
      <section><h3>Mức cược ${host ? '' : '<small>(chủ phòng chọn)</small>'}</h3>${tierHtml(R, host && R.status === 'lobby')}</section>
      <section><h3>Người chơi <small>${R.seats.length}/${R.max}</small></h3>
        <div class="seats">${R.seats.map(seatRow).join('')}</div>
        ${host && R.status === 'lobby' ? `<div class="add-row">${R.seats.length < R.max ? '<button class="btn" id="addBot">+ Thêm máy</button>' : ''}${R.seats.some((s) => s.kind === 'bot') ? `<span class="all-diff">Tất cả máy: ${['easy', 'normal', 'hard', 'expert'].map((d) => `<button class="chip" data-all="${d}">${TT.DIFF_NAME[d]}</button>`).join('')}</span>` : ''}</div>` : ''}
        ${R.waiting.length ? `<p class="dim">Đang chờ ván sau: ${R.waiting.map((w) => esc(w.name)).join(', ')}</p>` : ''}
      </section>
      <section><h3>Luật chơi ${host ? '' : '<small>(chủ phòng chọn)</small>'}</h3>${rulesHtml(R.rules, R.game, host && R.status === 'lobby')}
        <label class="row"><span>Tốc độ máy</span><select id="rSpeed" ${host && R.status === 'lobby' ? '' : 'disabled'}><option value="normal" ${R.speed === 'normal' ? 'selected' : ''}>Bình thường</option><option value="fast" ${R.speed === 'fast' ? 'selected' : ''}>Nhanh</option></select></label>
      </section>
      <section><h3>Trò chuyện</h3><ul class="chat" id="chatList">${R.chat.map((c) => `<li class="${c.sys ? 'sys' : ''}">${c.sys ? esc(c.text) : `<b>${esc(c.name)}:</b> ${esc(c.text)}`}</li>`).join('')}</ul>
        <div class="chat-row"><input id="chatIn" maxlength="160" placeholder="Nhắn cả phòng..."><button class="btn" id="chatGo">Gửi</button></div></section>
      <div class="start-bar">${R.status === 'playing' && R.matchOver && host ? '<button class="btn" id="rLobby">Về phòng chờ</button>' : ''}<button class="btn ghost" id="rHow">Cách chơi</button>${bar}</div>`;
    TT.wallet.wire(el);
    el.querySelectorAll('[data-tier]').forEach((b) => (b.onclick = () => send({ t: 'tier', tier: b.dataset.tier })));
    el.querySelectorAll('.seat').forEach((row) => { const s = R.seats[+row.dataset.i]; row.querySelector('.av-slot').appendChild(avatarCanvas(s.avatar, 48)); });
    const send = (m) => TT.net.send(m);
    el.querySelector('#rLeave').onclick = () => TT.ui.confirm('Rời phòng?', R.status === 'playing' ? 'Máy sẽ chơi thay bạn ở ván này.' : 'Bạn có thể vào lại bằng mã phòng.', 'Rời phòng', leave);
    el.querySelector('#rCopy').onclick = () => copy(link);
    const sh = el.querySelector('#rShare'); if (sh) sh.onclick = () => navigator.share({ title: 'TableTogether', text: 'Vào chơi bài với mình! Mã phòng ' + R.code, url: link }).catch(() => {});
    el.querySelectorAll('[data-game]').forEach((b) => (b.onclick = () => send({ t: 'game', game: b.dataset.game })));
    el.querySelectorAll('[data-pers]').forEach((s) => (s.onchange = () => send({ t: 'setBot', seat: +s.dataset.pers, pers: s.value })));
    el.querySelectorAll('[data-diff]').forEach((b) => (b.onclick = () => { const [i, d] = b.dataset.diff.split(':'); send({ t: 'setBot', seat: +i, diff: d }); }));
    el.querySelectorAll('[data-all]').forEach((b) => (b.onclick = () => { const i = R.seats.findIndex((s) => s.kind === 'bot'); send({ t: 'setBot', seat: i, diff: b.dataset.all, all: true }); }));
    el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => send({ t: 'removeSeat', seat: +b.dataset.rm })));
    el.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => { const s = R.seats.find((x) => x.pid === b.dataset.kick); TT.ui.confirm('Mời ' + (s ? s.name : '') + ' ra khỏi phòng?', 'Họ có thể vào lại bằng mã phòng.', 'Mời ra', () => send({ t: 'kick', pid: b.dataset.kick })); }));
    el.querySelectorAll('[data-host]').forEach((b) => (b.onclick = () => send({ t: 'host', pid: b.dataset.host })));
    const ab = el.querySelector('#addBot'); if (ab) ab.onclick = () => { const last = R.seats.filter((s) => s.kind === 'bot').pop(); send({ t: 'addBot', diff: last ? last.prof.diff : 'normal' }); };
    const rules = Object.assign({}, R.rules);
    const pushRules = () => send({ t: 'rules', rules });
    el.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => { if (b.dataset.preset !== 'custom') { Object.assign(rules, TT.text.CC_PRESETS[b.dataset.preset]); pushRules(); } }));
    el.querySelectorAll('[data-rule]').forEach((c) => (c.onchange = () => {
      const k = c.dataset.rule; rules[k] = c.checked;
      if (k === 'stackMix' && c.checked) { rules.stack2 = true; rules.stack4 = true; }
      if ((k === 'stack4' || k === 'stackMix') && c.checked) rules.challenge = false;
      pushRules();
    }));
    el.querySelectorAll('[data-rsel]').forEach((s) => (s.onchange = () => { const k = s.dataset.rsel; rules[k] = /^-?\d+(\.\d+)?$/.test(s.value) ? +s.value : s.value; pushRules(); }));
    el.querySelectorAll('[data-role]').forEach((c) => (c.onchange = () => {
      const roles = Object.assign({}, rules.roles || TT.ww.suggest(R.seats.length));
      roles[c.dataset.role] = c.type === 'checkbox' ? (c.checked ? 1 : 0) : +c.value;
      rules.roles = roles; pushRules();
    }));
    const ra = el.querySelector('[data-roles-auto]'); if (ra) ra.onclick = (e) => { e.preventDefault(); rules.roles = null; pushRules(); };
    el.querySelector('#rSpeed').onchange = (e) => send({ t: 'speed', speed: e.target.value });
    el.querySelector('#rHow').onclick = () => TT.ui.howtoDialog(R.game);
    const st = el.querySelector('#rStart'); if (st) st.onclick = () => { TT.audio.resume(); send({ t: 'start' }); };
    const rd = el.querySelector('#rReady'); if (rd) rd.onclick = () => { TT.audio.resume(); send({ t: 'ready', ready: !mySeat.ready }); };
    const lb = el.querySelector('#rLobby'); if (lb) lb.onclick = () => send({ t: 'lobby' });
    const ci = el.querySelector('#chatIn');
    const sendChat = () => { const v = ci.value.trim(); if (v) { send({ t: 'chat', text: v }); ci.value = ''; } };
    el.querySelector('#chatGo').onclick = sendChat;
    ci.onkeydown = (e) => { if (e.key === 'Enter') sendChat(); };
    ci.value = draft; if (focused) ci.focus();
    const cl = el.querySelector('#chatList'); cl.scrollTop = cl.scrollHeight;
    el.scrollTop = scroll;
  }
  function copy(text) {
    const ok = () => toast('Đã sao chép link mời');
    if (navigator.clipboard && G.isSecureContext) navigator.clipboard.writeText(text).then(ok, () => fallback());
    else fallback();
    function fallback() { const i = $('#rLink'); if (i) { i.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast('Hãy tự sao chép link ở ô trên'); } } }
  }
  function leave() {
    TT.net.send({ t: 'leave' });
    L.room = null;
    if (NM().M) NM().stop(false);
    TT.ui.showScreen('online');
  }

  // ---------- messages ----------
  TT.net.on('room', (m) => {
    const prev = L.room; L.room = m.room;
    try { history.replaceState(null, '', '/r/' + m.room.code); } catch (e) { /* ignore */ }
    const M = NM().M;
    if (m.room.status === 'lobby' && M) NM().stop(false);
    if (m.room.status === 'lobby' || !NM().M) {
      if (TT.ui.screen === 'room') roomScreen($('#screen'));
      else if (!NM().M && TT.ui.screen !== 'shop') TT.ui.showScreen('room');
    }
    if (prev && prev.host !== m.room.host && m.room.host === TT.net.pid) toast('Bạn giờ là chủ phòng');
  });
  TT.net.on('chat', (m) => {
    if (!L.room) return;
    L.room.chat.push(m.line); if (L.room.chat.length > 30) L.room.chat.shift();
    if (TT.ui.screen === 'room') { const ul = $('#chatList'); if (ul) { const li = document.createElement('li'); li.innerHTML = `<b>${esc(m.line.name)}:</b> ${esc(m.line.text)}`; ul.appendChild(li); ul.scrollTop = ul.scrollHeight; } }
  });
  TT.net.on('error', (m) => {
    toast(m.msg);
    if (m.code === 'noroom') { L.room = null; try { history.replaceState(null, '', '/'); } catch (e) { /* ignore */ } if (TT.ui.screen !== 'online' && !NM().M) TT.ui.showScreen('online'); }
  });
  TT.net.on('left', () => { L.room = null; try { history.replaceState(null, '', '/'); } catch (e) { /* ignore */ } });
  TT.net.on('kicked', () => { L.room = null; if (NM().M) NM().stop(false); try { history.replaceState(null, '', '/'); } catch (e) { /* ignore */ } TT.ui.showScreen('online'); TT.ui.modal({ title: 'Bạn đã được mời ra', html: '<p>Chủ phòng đã mời bạn ra khỏi phòng.</p>', buttons: [{ label: 'Đã hiểu', cls: 'primary' }] }); });
  TT.net.on('replacedClose', () => { TT.ui.modal({ title: 'Đang mở ở tab khác', modal: true, html: '<p>Bạn vừa mở TableTogether ở một tab hoặc máy khác, nên tab này tạm dừng.</p>', buttons: [{ label: 'Dùng tab này', cls: 'primary', onClick: () => TT.net.retryNow() }] }); });
  TT.net.on('up', () => { const s = $('#oStatus'); if (s) s.textContent = 'Đã kết nối máy chủ.'; });
  TT.net.on('down', () => { const s = $('#oStatus'); if (s) s.textContent = 'Mất kết nối, đang nối lại...'; if (!NM().M) toast('Mất kết nối máy chủ, đang nối lại...'); });

  TT.ui.SCREENS.online = onlineScreen;
  TT.ui.SCREENS.room = roomScreen;
  TT.lobby = { get room() { return L.room; }, isHost, leave, open(code) { TT.ui.showScreen('online', code); } };
})(window);
