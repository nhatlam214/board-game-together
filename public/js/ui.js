/* Screens (menu, setup, settings, profile, collection, how-to), modals, toasts and boot. */
(function (G) {
  const TT = G.TT; const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = () => TT.store.d;
  const sfx = (n) => TT.audio.play(n);
  // the local match or the online one, whichever is on the table
  const activeM = () => (TT.netmatch && TT.netmatch.M) || TT.match.M;
  const ctl = () => (TT.netmatch && TT.netmatch.M ? TT.netmatch : TT.match);

  // ---------- modal / toast / confirm ----------
  const open = [];
  function modal(o) {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${o.cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(o.title || '')}">${o.title ? `<h2>${esc(o.title)}</h2>` : ''}<div class="modal-body">${o.html || ''}</div><div class="modal-btns"></div></div>`;
    const rec = { el: wrap, closed: false, close: () => { if (rec.closed) return; rec.closed = true; wrap.remove(); open.splice(open.indexOf(rec), 1); if (o.onClose) o.onClose(); } };
    const bb = wrap.querySelector('.modal-btns');
    (o.buttons || []).forEach((b) => {
      const el = document.createElement('button'); el.className = 'btn ' + (b.cls || ''); el.textContent = b.label;
      el.onclick = () => { if (b.check && !b.check()) return; rec.close(); if (b.onClick) b.onClick(); };
      if (b.id) el.id = b.id;
      bb.appendChild(el);
    });
    if (!o.buttons || !o.buttons.length) bb.remove();
    if (!o.modal) wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) rec.close(); });
    $('#modals').appendChild(wrap); open.push(rec);
    const f = wrap.querySelector('.modal-btns .primary') || wrap.querySelector('button'); if (f && matchMedia('(pointer:fine)').matches) f.focus({ preventScroll: true });
    return rec;
  }
  function closeAll() { open.slice().forEach((r) => r.close()); }
  function confirm(title, text, okLabel, onOk, onCancel) {
    modal({ title, modal: true, html: `<p>${esc(text)}</p>`, buttons: [{ label: 'Thôi', onClick: onCancel }, { label: okLabel, cls: 'danger', onClick: onOk }] });
  }
  function toast(msg) {
    const box = $('#toasts'); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2600);
  }

  // ---------- settings ----------
  function applySettings() {
    const s = D().settings;
    TT.audio.setVolume({ master: s.master, music: s.music, sfx: s.sfx, mute: s.mute });
    document.documentElement.style.setProperty('--crt', s.crt);
    document.body.classList.toggle('crt-off', s.crt <= 0.01);
    document.body.classList.toggle('reduced', s.motion === 'reduced');
    Object.assign(TT.table.opts, { motion: s.motion, hints: s.hints, fast: s.fast, back: D().profile.back });
    TT.table.texClear();
    TT.bg.setAnimated(s.bgAnim && s.motion !== 'reduced');
    if (activeM()) ctl().applyTheme(); else TT.bg.setTheme(s.theme === 'auto' ? 'menu' : s.theme);
    const mb = $('#btnSound'); if (mb) { mb.innerHTML = (s.mute ? SPK_OFF : SPK_ON) + `<span class="wide-only">${s.mute ? ' TẮT' : ' BẬT'}</span>`; mb.setAttribute('aria-label', s.mute ? 'Âm thanh đang tắt' : 'Âm thanh đang bật'); mb.setAttribute('aria-pressed', s.mute ? 'false' : 'true'); }
  }
  const SPK = '<path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>';
  const SPK_ON = `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">${SPK}<path d="M11 5c1 1 1 5 0 6M13 3c2 2 2 8 0 10" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>`;
  const SPK_OFF = `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">${SPK}<path d="M11 5l4 6M15 5l-4 6" stroke="currentColor" stroke-width="1.6"/></svg>`;
  function settingsForm() {
    const s = D().settings;
    const sl = (k, label) => `<label class="row"><span>${label}</span><input type="range" min="0" max="1" step="0.05" data-k="${k}" value="${s[k]}"><b data-v="${k}">${Math.round(s[k] * 100)}%</b></label>`;
    const tg = (k, label, hint) => `<label class="row tog"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`;
    const themes = Object.entries(TT.store.THEMES).map(([k, t]) => { const ok = TT.store.unlocked(t.unlock); return `<option value="${k}" ${s.theme === k ? 'selected' : ''} ${ok ? '' : 'disabled'}>${esc(t.name)}${ok ? '' : ' (khóa: ' + esc(t.unlock.label) + ')'}</option>`; }).join('');
    return `<div class="form">
      <h3>Âm thanh</h3>${sl('master', 'Tổng')}${sl('music', 'Nhạc')}${sl('sfx', 'Hiệu ứng')}${tg('mute', 'Tắt tiếng')}
      <h3>Hình ảnh</h3>${sl('crt', 'Hiệu ứng CRT')}
      <label class="row"><span>Nền bàn</span><select data-k="theme">${themes}</select></label>
      ${tg('bgAnim', 'Nền chuyển động')}
      <label class="row tog"><span>Giảm chuyển động<small>Ít rung lắc, bài di chuyển nhanh gọn</small></span><input type="checkbox" data-k="motion" ${s.motion === 'reduced' ? 'checked' : ''}><i></i></label>
      <h3>Chơi</h3>${tg('fast', 'Chế độ nhanh', 'Máy suy nghĩ và hiệu ứng nhanh hơn')}${tg('hints', 'Gợi ý lá đánh được')}${tg('chatter', 'Máy nói chuyện')}${tg('autoDeclare', 'Tự báo MỘT LÁ', 'Color Clash: tự báo khi đánh lá áp chót')}
      <p class="dim small">${TT.store.ok ? 'Cài đặt và thống kê được lưu trong trình duyệt này (không đồng bộ sang máy khác).' : 'Trình duyệt này không cho lưu dữ liệu, nên cài đặt sẽ mất khi tải lại trang.'}</p>
    </div>`;
  }
  function bindSettings(root) {
    root.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      const upd = () => {
        const s = D().settings;
        if (el.type === 'range') { s[k] = +el.value; const v = root.querySelector(`[data-v="${k}"]`); if (v) v.textContent = Math.round(s[k] * 100) + '%'; }
        else if (el.type === 'checkbox') s[k] = k === 'motion' ? (el.checked ? 'reduced' : 'full') : el.checked;
        else s[k] = el.value;
        applySettings(); TT.store.save();
        if (k === 'music' || k === 'master' || k === 'mute') TT.audio.resume();
      };
      el.addEventListener(el.type === 'range' ? 'input' : 'change', upd);
      if (el.type === 'range' && k === 'sfx') el.addEventListener('change', () => sfx('select'));
    });
  }
  function settingsDialog(back) {
    const d = modal({ title: 'Cài đặt', html: settingsForm(), buttons: [{ label: 'Xong', cls: 'primary', onClick: back }] });
    bindSettings(d.el);
  }
  function howtoHtml(game) {
    return `<div class="howto">${TT.text.HOWTO[game].map(([h, p]) => `<div class="how"><b>${esc(h)}</b><p>${esc(p)}</p></div>`).join('')}</div>`;
  }
  // card guide: every card with its picture, what it does in plain words, and how many are in the deck
  function guideItems(game) {
    if (game === 'bc') return ['bomb', 'defuse', 'nope', 'attack', 'skip', 'favor', 'shuffle', 'future'].map((k) => ({ k })).concat([0, 1, 2, 3, 4].map((c) => ({ k: 'cat', cat: c })));
    return [{ k: 'n', c: 'r', v: 7 }, { k: 'skip', c: 'y' }, { k: 'rev', c: 'g' }, { k: 'd2', c: 'b' }, { k: 'wild' }, { k: 'w4' }, { k: 'swap' }];
  }
  function guideHtml(game) {
    const M = activeM(); const live = M && M.game === game ? M.state : null;
    const count = (c) => {
      if (!live) return '';
      const n = live.cards.filter((x) => (game === 'bc' ? TT.bc.kindKey(x) === TT.bc.kindKey(c) : x.k === c.k)).length;
      return n ? `<span class="dim">${n} lá trong bộ bài ván này</span>` : '<span class="dim">Không có trong ván này</span>';
    };
    return `<div class="guide">${guideItems(game).map((c, i) => {
      let head; let body;
      if (game === 'bc') {
        const info = TT.text.bcCard(c, live ? live.rules : null);
        head = `<span class="insp-role">${esc(info.role)}</span><b>${esc(TT.bc.cardName(c))}</b>`;
        body = `<p>${esc(info.how)}</p><p class="dim">${esc(info.like)}</p>`;
      } else {
        head = `<b>${esc(c.k === 'n' ? 'Lá số 0 đến 9' : TT.text.ccLabel(c).replace(/ (Đỏ|Vàng|Lục|Lam)$/, ''))}</b>`;
        body = `<p>${esc(TT.text.ccDesc(c, live ? live.rules : null))}</p>`;
      }
      return `<div class="guide-row"><div data-cv="${i}"></div><div>${head}${body}${count(c)}</div></div>`;
    }).join('')}</div>`;
  }
  function fillGuide(root, game) { guideItems(game).forEach((c, i) => { const h = root.querySelector(`[data-cv="${i}"]`); if (h) h.appendChild(TT.table.cardCanvas(game, c, 3)); }); }
  function guideDialog(game, back) {
    const rec = modal({ title: 'Các lá bài ' + (game === 'cc' ? 'Color Clash' : 'Boom Cats'), html: guideHtml(game), buttons: [{ label: 'Đóng', cls: 'primary' }], onClose: back });
    fillGuide(rec.el, game);
    return rec;
  }
  function howtoDialog(game, back) {
    const X = TT.play && TT.play.EXT[game];
    if (X) { modal({ title: 'Cách chơi ' + X.name, html: `<div class="howto">${X.howto.map(([h, t]) => `<div class="how"><b>${esc(h)}</b><p>${esc(t)}</p></div>`).join('')}</div>`, buttons: [{ label: X.guideTitle || 'Luật', onClick: () => TT.play.guideDialog(game, back) }, { label: 'Đã hiểu', cls: 'primary', onClick: back }] }); return; }
    if (game !== 'cc' && game !== 'bc' && TT.simple && TT.simple.howto) { TT.simple.howto(game); return; }
    modal({ title: 'Cách chơi ' + (game === 'cc' ? 'Color Clash' : 'Boom Cats'), html: howtoHtml(game), buttons: [{ label: 'Các lá bài', onClick: () => guideDialog(game, back) }, { label: 'Đã hiểu', cls: 'primary', onClick: back }] }); }

  // ---------- nickname: everyone needs a real name before sitting down ----------
  const cleanNick = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  const badNick = (v) => v.length < 2 || /^(bạn|người \d+|người chơi)$/i.test(v);
  const hasNick = () => !badNick(cleanNick(D().profile.name));
  function askNick(then) {
    if (hasNick()) { then(); return; }
    const p = D().profile;
    const m = modal({ title: 'Bạn tên gì?', modal: true, cls: 'nick', html: `<p>Đặt tên trước khi vào bàn để mọi người nhận ra bạn. Đổi lại được trong Hồ sơ.</p>
      <input id="nickIn" maxlength="14" autocomplete="nickname" placeholder="Tên của bạn"><p class="note" id="nickErr" hidden>Tên cần ít nhất 2 ký tự.</p>`,
    buttons: [{ label: 'Thôi' }, { label: 'Vào chơi', cls: 'primary', id: 'nickOk', check: () => valid(), onClick: () => done() }] });
    const inp = m.el.querySelector('#nickIn');
    inp.value = cleanNick(p.name) !== 'Bạn' ? cleanNick(p.name) : '';
    function valid() { if (!badNick(cleanNick(inp.value))) return true; m.el.querySelector('#nickErr').hidden = false; inp.focus(); return false; }
    function done() { p.name = cleanNick(inp.value); TT.store.save(); if (TT.net.open) TT.net.send({ t: 'profile', name: p.name, avatar: p.avatar }); then(); }
    inp.onkeydown = (e) => { if (e.key === 'Enter') m.el.querySelector('#nickOk').click(); };
    setTimeout(() => inp.focus(), 40);
  }

  // ---------- screens ----------
  let cur = null;
  function showScreen(name, arg) {
    if (name === 'online' && !hasNick()) { askNick(() => showScreen(name, arg)); return; }
    const el = $('#screen'); cur = name;
    if (!name) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; el.scrollTop = 0;
    el.className = 'screen screen-' + name;
    SCREENS[name](el, arg);
  }
  const back = '<button class="btn ghost back" data-go="menu">← Menu</button>';
  function wireGo(el) { el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => showScreen(b.dataset.go))); }
  function pixCanvas(px, k, cls) { const c = px.toCanvas(k); c.className = 'pix ' + (cls || ''); return c; }
  function avatarCanvas(key, size) { const c = document.createElement('canvas'); c.width = size; c.height = size; c.className = 'pix av'; c.getContext('2d').drawImage(TT.table.avTex(key), 0, 0, size, size); return c; }

  const SCREENS = {
    menu(el) {
      const sv = D().save; const st = D().stats;
      el.innerHTML = `<div class="menu-wrap">
        <div class="logo"><span class="l1">TABLE</span><span class="l2">TOGETHER</span><small>Bàn bài pixel · chơi online với bạn bè hoặc với máy</small></div>
        <div class="menu-art" id="menuArt"></div>
        <div class="menu-btns">
          ${sv ? `<button class="btn primary big" id="mResume">Tiếp tục ván dở <small>${sv.cfg.game === 'cc' ? 'Color Clash' : 'Boom Cats'} · ${new Date(sv.at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</small></button>` : ''}
          <button class="btn ${sv ? '' : 'primary'} big" id="mOnline">Chơi trực tuyến với bạn bè <small>Tạo phòng, gửi link mời, mỗi người một máy</small></button>
          <button class="btn big game-cc" id="mCC">Color Clash với máy <small>Khớp màu, khớp số, đánh hết bài · 2–10 người</small></button>
          <button class="btn big game-bc" id="mBC">Boom Cats với máy <small>Né Mèo Bùm, chặn bằng Xù Lông · 2–5 người</small></button>
          <button class="btn" id="mLocal">Chơi chung một máy</button>
          <div class="menu-row"><button class="btn ghost" data-go="howto">Cách chơi</button><button class="btn ghost" data-go="collection">Bộ sưu tập</button><button class="btn ghost" data-go="profile">Hồ sơ</button><button class="btn ghost" data-go="settings">Cài đặt</button></div>
        </div>
        <p class="foot">Thắng ${st.wins}/${st.games} ván · Thống kê và cài đặt lưu trên trình duyệt này</p>
      </div>`;
      wireGo(el);
      const art = el.querySelector('#menuArt');
      const fan = [{ g: 'cc', c: { c: 'r', k: 'n', v: 7 } }, { g: 'cc', c: { c: null, k: 'wild', v: -1 } }, { g: 'bc', c: { k: 'defuse', cat: -1 } }, { g: 'bc', c: { k: 'bomb', cat: -1 } }, { g: 'cc', c: { c: 'b', k: 'rev', v: -1 } }];
      fan.forEach((f, i) => { const c = TT.table.cardCanvas(f.g, f.c, 3); c.style.setProperty('--i', i - 2); art.appendChild(c); });
      ['miso', 'tofu', 'nori'].forEach((k, i) => { const a = avatarCanvas(k, 84); a.classList.add('menu-cat'); a.style.setProperty('--i', i); art.appendChild(a); });
      if (sv) el.querySelector('#mResume').onclick = () => { try { TT.match.resume(sv); } catch (e) { D().save = null; TT.store.save(true); toast('Không tải được ván cũ'); showScreen('menu'); } };
      el.querySelector('#mOnline').onclick = () => { if (TT.lobby.room) showScreen('room'); else showScreen('online'); };
      el.querySelector('#mCC').onclick = () => openSetup(D().last.cc || { game: 'cc' });
      el.querySelector('#mBC').onclick = () => openSetup(D().last.bc || { game: 'bc' });
      el.querySelector('#mLocal').onclick = () => openSetup(Object.assign({}, D().last.cc || { game: 'cc' }, { mode: 'local', seats: null }));
    },
    setup(el, a) { renderSetup(el, a); },
    settings(el) { el.innerHTML = `${back}<h1>Cài đặt</h1>${settingsForm()}<div class="center"><button class="btn danger" id="reset">Xóa toàn bộ dữ liệu</button></div>`; wireGo(el); bindSettings(el); el.querySelector('#reset').onclick = () => confirm('Xóa toàn bộ dữ liệu?', 'Cài đặt, hồ sơ, thống kê, mở khóa và ván dở trên trình duyệt này sẽ bị xóa. Không hoàn tác được.', 'Xóa hết', () => { TT.store.reset(); applySettings(); toast('Đã xóa dữ liệu'); showScreen('settings'); }); },
    profile(el) {
      const p = D().profile; const s = D().stats;
      const pct = s.games ? Math.round((s.wins / Math.max(1, s.games - s.localGames)) * 100) : 0;
      const box = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
      el.innerHTML = `${back}<h1>Hồ sơ</h1>
        <div class="profile-top"><div id="pAv"></div><label class="row"><span>Tên hiển thị</span><input id="pName" maxlength="14" value="${esc(p.name)}"></label></div>
        <h3>Chân dung</h3><div class="grid av-grid" id="avGrid"></div>
        <h3>Thống kê</h3><div class="stats-grid">${box(s.games, 'Ván đã chơi')}${box(s.wins, 'Ván thắng')}${box(pct + '%', 'Tỉ lệ thắng (với máy)')}${box(s.bestStreak, 'Chuỗi thắng dài nhất')}${box(s.ccWins + '/' + s.ccGames, 'Color Clash thắng')}${box(s.bcWins + '/' + s.bcGames, 'Boom Cats thắng')}${box(s.hardWins, 'Thắng máy Khó+')}${box(s.cardsPlayed, 'Lá đã đánh')}${box(s.defused, 'Lần dỗ Mèo Bùm')}${box(s.nopes, 'Lần Xù Lông')}${box(s.catches, 'Lần bắt lỗi')}${box(Math.round(s.minutes), 'Phút đã chơi')}</div>
        <h3>Thành tựu</h3><div class="ach-list">${TT.store.ACH.map((a) => { const ok = a.test(s); return `<div class="ach ${ok ? 'ok' : ''}"><b>${ok ? '★' : '☆'} ${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`; }).join('')}</div>
        <p class="dim small">Ván chơi chung một máy chỉ tính vào số ván đã chơi, không tính thắng thua.</p>`;
      wireGo(el);
      const draw = () => { const b = el.querySelector('#pAv'); b.innerHTML = ''; b.appendChild(avatarCanvas(p.avatar, 96)); };
      draw();
      el.querySelector('#pName').onchange = (e) => { const v = cleanNick(e.target.value); if (badNick(v)) { toast('Tên cần ít nhất 2 ký tự'); e.target.value = p.name; return; } p.name = v; e.target.value = v; TT.store.save(); if (TT.net.open) TT.net.send({ t: 'profile', name: v, avatar: p.avatar }); };
      const g = el.querySelector('#avGrid');
      for (const k in TT.art.AVATARS) {
        const A = TT.art.AVATARS[k]; if (!A.name) continue;
        const ok = TT.store.unlocked(A.unlock);
        const b = document.createElement('button'); b.className = 'tile' + (p.avatar === k ? ' sel' : '') + (ok ? '' : ' locked');
        b.appendChild(avatarCanvas(k, 64)); const sp = document.createElement('span'); sp.textContent = ok ? A.name : '🔒 ' + A.unlock.label; b.appendChild(sp);
        b.onclick = () => { if (!ok) { sfx('deny'); toast('Chưa mở khóa: ' + A.unlock.label); return; } p.avatar = k; TT.store.save(); showScreen('profile'); };
        g.appendChild(b);
      }
    },
    collection(el) {
      const p = D().profile;
      el.innerHTML = `${back}<h1>Bộ sưu tập</h1><p class="dim">Đồ trang trí, không ảnh hưởng thắng thua. Mở khóa bằng cách chơi.</p>
        <h3>Lưng bài</h3><div class="grid back-grid" id="backs"></div>
        <h3>Nền bàn</h3><div class="grid theme-grid" id="themes"></div>
        <h3>Lá Color Clash</h3><div class="grid card-grid" id="ccCards"></div>
        <h3>Lá Boom Cats</h3><div class="grid card-grid bc" id="bcCards"></div>`;
      wireGo(el);
      const bg = el.querySelector('#backs');
      for (const k in TT.art.BACKS) {
        const B = TT.art.BACKS[k]; const ok = TT.store.unlocked(B.unlock);
        const b = document.createElement('button'); b.className = 'tile' + (p.back === k ? ' sel' : '') + (ok ? '' : ' locked');
        b.appendChild(TT.table.cardCanvas('cc', null, 2, false, k)); const s = document.createElement('span'); s.textContent = ok ? B.name : '🔒 ' + B.unlock.label; b.appendChild(s);
        b.onclick = () => { if (!ok) { sfx('deny'); toast('Chưa mở khóa: ' + B.unlock.label); return; } p.back = k; TT.store.save(); applySettings(); showScreen('collection'); };
        bg.appendChild(b);
      }
      const tg = el.querySelector('#themes');
      for (const k in TT.store.THEMES) {
        const t = TT.store.THEMES[k]; const ok = TT.store.unlocked(t.unlock);
        const b = document.createElement('button'); b.className = 'tile theme' + (D().settings.theme === k ? ' sel' : '') + (ok ? '' : ' locked');
        const pal = TT.bg.THEMES[k === 'auto' ? 'cc' : k] || TT.bg.THEMES.menu;
        b.innerHTML = `<i class="swatch">${pal.map((c) => `<em style="background:rgb(${c.map((x) => Math.round(x * 255)).join(',')})"></em>`).join('')}</i><span>${ok ? esc(t.name) : '🔒 ' + esc(t.unlock.label)}</span>`;
        b.onclick = () => { if (!ok) { sfx('deny'); toast('Chưa mở khóa: ' + t.unlock.label); return; } D().settings.theme = k; TT.store.save(); applySettings(); showScreen('collection'); };
        tg.appendChild(b);
      }
      const cc = el.querySelector('#ccCards');
      [{ c: 'r', k: 'n', v: 0 }, { c: 'y', k: 'n', v: 5 }, { c: 'g', k: 'n', v: 9 }, { c: 'b', k: 'skip', v: -1 }, { c: 'r', k: 'rev', v: -1 }, { c: 'g', k: 'd2', v: -1 }, { c: null, k: 'wild', v: -1 }, { c: null, k: 'w4', v: -1 }, { c: null, k: 'swap', v: -1 }]
        .forEach((c) => { const t = document.createElement('div'); t.className = 'tile card'; t.appendChild(TT.table.cardCanvas('cc', c, 2)); const s = document.createElement('span'); s.innerHTML = `<b>${esc(TT.text.ccLabel(c))}</b>${esc(TT.text.ccDesc(c))}`; t.appendChild(s); cc.appendChild(t); });
      const bc = el.querySelector('#bcCards');
      ['bomb', 'defuse', 'nope', 'attack', 'skip', 'favor', 'shuffle', 'future'].map((k) => ({ k, cat: -1 })).concat([0, 1, 2, 3, 4].map((i) => ({ k: 'cat', cat: i })))
        .forEach((c) => { const t = document.createElement('div'); t.className = 'tile card'; t.appendChild(TT.table.cardCanvas('bc', c, 2)); const s = document.createElement('span'); s.innerHTML = `<b>${esc(TT.text.bcLabel(c))}</b>${esc(TT.text.bcDesc(c))}`; t.appendChild(s); bc.appendChild(t); });
    },
    howto(el, game) {
      game = game || 'cc';
      el.innerHTML = `${back}<h1>Cách chơi</h1><div class="tabs"><button class="btn ${game === 'cc' ? 'primary' : 'ghost'}" data-g="cc">Color Clash</button><button class="btn ${game === 'bc' ? 'primary' : 'ghost'}" data-g="bc">Boom Cats</button></div>${howtoHtml(game)}
      <div class="how"><b>Phím tắt</b><p>Space/D: rút bài · Enter: đánh lá đã chọn · 1–9: chọn lá · S: xếp bài · U: báo một lá · N: Xù Lông · Esc: tạm dừng</p></div>
      <h2 class="guide-h">Các lá bài</h2>${guideHtml(game)}`;
      fillGuide(el, game);
      wireGo(el);
      el.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => showScreen('howto', b.dataset.g)));
    },
  };

  // ---------- setup ----------
  const LIM = { cc: [2, 10], bc: [2, 5] };
  function defaultSeats(game, mode) {
    const p = D().profile;
    if (mode === 'local') return [{ kind: 'human', name: 'Người 1', avatar: p.avatar }, { kind: 'human', name: 'Người 2', avatar: 'chef' }];
    return [{ kind: 'human', name: p.name, avatar: p.avatar }, botSeat('miso', 'normal'), botSeat('pixel', 'normal'), botSeat('tofu', 'normal')].slice(0, game === 'bc' ? 4 : 4);
  }
  function botSeat(pers, diff) { const P = TT.persById(pers); return { kind: 'bot', name: P.name, avatar: pers, prof: { pers, diff } }; }
  let SU = null;
  function openSetup(cfg, focus) {
    const game = cfg.game || 'cc'; const mode = cfg.mode || 'bots';
    SU = {
      game, mode, speed: cfg.speed || 'normal', seed: '',
      seats: cfg.seats && cfg.seats.length ? cfg.seats.map((s) => Object.assign({}, s, s.prof ? { prof: Object.assign({}, s.prof) } : {})) : defaultSeats(game, mode),
      rules: Object.assign({}, game === 'cc' ? TT.text.CC_PRESETS.classic : TT.bc.DEFAULT_RULES, cfg.rules || {}),
      focus,
    };
    if (mode === 'bots') { const me = SU.seats.find((s) => s.kind === 'human'); if (me) { me.name = D().profile.name; me.avatar = D().profile.avatar; } }
    showScreen('setup');
  }
  function renameBots() {
    const cnt = {};
    SU.seats.forEach((s) => { if (s.kind !== 'bot') return; const n = TT.persById(s.prof.pers).name; cnt[n] = (cnt[n] || 0) + 1; s.name = cnt[n] > 1 ? n + ' ' + cnt[n] : n; s.avatar = s.prof.pers; });
  }
  function renderSetup(el) {
    const g = SU.game; const [mn, mx] = LIM[g];
    if (SU.seats.length > mx) SU.seats = SU.seats.slice(0, mx);
    renameBots();
    const humans = SU.seats.filter((s) => s.kind === 'human').length;
    const seatRow = (s, i) => {
      if (s.kind === 'human') {
        return `<div class="seat human" data-i="${i}"><div class="av-slot"></div>${SU.mode === 'local' ? `<input class="hname" data-i="${i}" maxlength="12" value="${esc(s.name)}">` : `<b>${esc(s.name)} <small>(bạn)</small></b>`}${SU.mode === 'local' && humans > 2 ? `<button class="btn ghost x" data-rm="${i}" aria-label="Bỏ người chơi">×</button>` : ''}</div>`;
      }
      const P = TT.persById(s.prof.pers);
      return `<div class="seat bot" data-i="${i}"><div class="av-slot"></div><div class="bot-info"><select data-pers="${i}">${TT.PERSONALITIES.map((q) => `<option value="${q.id}" ${q.id === s.prof.pers ? 'selected' : ''}>${q.name} · ${q.trait}</option>`).join('')}</select>
        <div class="seg" role="group" aria-label="Độ khó">${['easy', 'normal', 'hard', 'expert'].map((d) => `<button class="${s.prof.diff === d ? 'on' : ''}" data-diff="${i}:${d}">${TT.DIFF_NAME[d]}</button>`).join('')}</div></div>
        ${SU.seats.length > mn && (SU.mode === 'local' || SU.seats.filter((x) => x.kind === 'bot').length > 1) ? `<button class="btn ghost x" data-rm="${i}" aria-label="Bỏ máy">×</button>` : ''}</div>`;
    };
    const R = SU.rules;
    let rulesHtml = '';
    if (g === 'cc') {
      const norm = TT.cc.normalizeRules(R);
      const preset = ['classic', 'party'].find((k) => { const P = TT.text.CC_PRESETS[k]; return Object.keys(P).every((x) => P[x] === R[x]); }) || 'custom';
      rulesHtml = `<div class="seg presets">${[['classic', 'Cổ điển'], ['party', 'Tiệc tùng'], ['custom', 'Tự chọn']].map(([k, l]) => `<button class="${preset === k ? 'on' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>
        <div class="rules">${TT.text.CC_RULES.map((r) => {
          const forced = (r.k === 'stack2' || r.k === 'stack4') && R.stackMix; const blocked = r.k === 'challenge' && (R.stack4 || R.stackMix);
          const on = forced ? true : blocked ? false : !!R[r.k];
          return `<label class="row tog ${forced || blocked ? 'locked' : ''}"><span>${esc(r.name)}<small>${esc(r.desc)}${forced ? ' (đang bật do Cộng dồn chéo)' : ''}${blocked ? ' (tắt vì đang cộng dồn +4)' : ''}</small></span><input type="checkbox" data-rule="${r.k}" ${on ? 'checked' : ''} ${forced || blocked ? 'disabled' : ''}><i></i></label>`;
        }).join('')}
        <label class="row"><span>Phạt quên báo MỘT LÁ</span><select data-rsel="lastPenalty"><option value="0" ${R.lastPenalty === 0 ? 'selected' : ''}>Tắt</option><option value="2" ${R.lastPenalty === 2 ? 'selected' : ''}>Rút 2 lá</option><option value="4" ${R.lastPenalty === 4 ? 'selected' : ''}>Rút 4 lá</option></select></label>
        <label class="row"><span>Giới hạn giờ mỗi lượt (người)</span><select data-rsel="timeLimit">${[0, 15, 30, 60].map((t) => `<option value="${t}" ${R.timeLimit === t ? 'selected' : ''}>${t ? t + ' giây' : 'Tắt'}</option>`).join('')}</select></label>
        <label class="row"><span>Số lá chia đầu ván</span><select data-rsel="handSize">${[5, 7, 10].map((t) => `<option value="${t}" ${R.handSize === t ? 'selected' : ''}>${t} lá</option>`).join('')}</select></label>
        ${norm.notes.length ? `<p class="note">${norm.notes.map(esc).join(' ')}</p>` : ''}</div>`;
    } else {
      rulesHtml = `<div class="rules"><label class="row"><span>Cách đánh lá mèo<small>Đầy đủ: đôi, bộ ba (gọi tên lá) và năm lá khác loại. Chỉ đánh đôi: dễ hơn cho người mới.</small></span><select data-rsel="combos"><option value="full" ${R.combos === 'full' ? 'selected' : ''}>Đầy đủ</option><option value="pairs" ${R.combos === 'pairs' ? 'selected' : ''}>Chỉ đánh đôi</option></select></label>
        <label class="row"><span>Số lá chia đầu ván<small>Cộng thêm 1 Cuộn Len cho mỗi người</small></span><select data-rsel="handSize">${[4, 7].map((t) => `<option value="${t}" ${R.handSize === t ? 'selected' : ''}>${t} lá</option>`).join('')}</select></label></div>`;
    }
    el.innerHTML = `<button class="btn ghost back" id="suBack">← Menu</button><h1>${g === 'cc' ? 'Color Clash' : 'Boom Cats'}</h1>
      <div class="tabs"><button class="btn ${g === 'cc' ? 'primary' : 'ghost'}" data-game="cc">Color Clash</button><button class="btn ${g === 'bc' ? 'primary' : 'ghost'}" data-game="bc">Boom Cats</button></div>
      <div class="seg mode"><button class="${SU.mode === 'bots' ? 'on' : ''}" data-mode="bots">Đấu với máy</button><button class="${SU.mode === 'local' ? 'on' : ''}" data-mode="local">Chung một máy</button></div>
      <section id="secPlayers"><h3>Người chơi <small>${SU.seats.length}/${mx}</small></h3>
        ${SU.mode === 'local' ? '<p class="dim small">Chuyền máy cho nhau mỗi lượt. Màn che sẽ hiện ra để không ai nhìn trộm bài.</p>' : ''}
        <div class="seats">${SU.seats.map(seatRow).join('')}</div>
        <div class="add-row">${SU.seats.length < mx ? `<button class="btn" id="addBot">+ Thêm máy</button>` : ''}${SU.mode === 'local' && SU.seats.length < mx ? `<button class="btn" id="addHuman">+ Thêm người</button>` : ''}
        ${SU.seats.some((s) => s.kind === 'bot') ? `<span class="all-diff">Tất cả: ${['easy', 'normal', 'hard', 'expert'].map((d) => `<button class="chip" data-all="${d}">${TT.DIFF_NAME[d]}</button>`).join('')}</span>` : ''}</div>
      </section>
      <section id="secRules"><h3>Luật chơi</h3>${rulesHtml}</section>
      <section><h3>Khác</h3><div class="rules">
        <label class="row"><span>Tốc độ máy</span><select id="suSpeed"><option value="normal" ${SU.speed === 'normal' ? 'selected' : ''}>Bình thường</option><option value="fast" ${SU.speed === 'fast' ? 'selected' : ''}>Nhanh</option></select></label>
        <label class="row"><span>Mã ván<small>Để trống để chia ngẫu nhiên. Cùng mã + cùng thiết lập = cùng cách chia bài.</small></span><input id="suSeed" inputmode="numeric" maxlength="10" placeholder="ngẫu nhiên" value="${esc(SU.seed)}"></label>
      </div></section>
      <div class="start-bar"><button class="btn ghost" id="suHow">Cách chơi</button><button class="btn primary big" id="suStart">Bắt đầu</button></div>`;
    el.querySelectorAll('.seat').forEach((row) => { const s = SU.seats[+row.dataset.i]; row.querySelector('.av-slot').appendChild(avatarCanvas(s.avatar, 48)); });
    el.querySelector('#suBack').onclick = () => showScreen('menu');
    el.querySelectorAll('[data-game]').forEach((b) => (b.onclick = () => { if (b.dataset.game === SU.game) return; const ng = b.dataset.game; SU.game = ng; SU.rules = Object.assign({}, ng === 'cc' ? TT.text.CC_PRESETS.classic : TT.bc.DEFAULT_RULES, (D().last[ng] || {}).rules || {}); if (SU.seats.length > LIM[ng][1]) SU.seats = SU.seats.slice(0, LIM[ng][1]); renderSetup(el); }));
    el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { if (SU.mode === b.dataset.mode) return; SU.mode = b.dataset.mode; SU.seats = defaultSeats(SU.game, SU.mode); renderSetup(el); }));
    el.querySelectorAll('[data-pers]').forEach((s) => (s.onchange = () => { SU.seats[+s.dataset.pers].prof.pers = s.value; renderSetup(el); }));
    el.querySelectorAll('[data-diff]').forEach((b) => (b.onclick = () => { const [i, d] = b.dataset.diff.split(':'); SU.seats[+i].prof.diff = d; renderSetup(el); }));
    el.querySelectorAll('[data-all]').forEach((b) => (b.onclick = () => { SU.seats.forEach((s) => { if (s.kind === 'bot') s.prof.diff = b.dataset.all; }); renderSetup(el); }));
    el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { SU.seats.splice(+b.dataset.rm, 1); renderSetup(el); }));
    el.querySelectorAll('.hname').forEach((inp) => (inp.onchange = () => { SU.seats[+inp.dataset.i].name = inp.value.trim().slice(0, 12) || 'Người ' + (+inp.dataset.i + 1); }));
    const ab = el.querySelector('#addBot');
    if (ab) ab.onclick = () => { const used = SU.seats.filter((s) => s.kind === 'bot').map((s) => s.prof.pers); const free = TT.PERSONALITIES.find((p) => !used.includes(p.id)) || TT.PERSONALITIES[SU.seats.length % 6]; const last = SU.seats.filter((s) => s.kind === 'bot').pop(); SU.seats.push(botSeat(free.id, last ? last.prof.diff : 'normal')); renderSetup(el); };
    const ah = el.querySelector('#addHuman');
    if (ah) ah.onclick = () => { const n = SU.seats.filter((s) => s.kind === 'human').length + 1; const avs = ['you', 'chef', 'astro', 'wizard', 'party', 'shades', 'miso', 'mochi', 'pixel', 'tofu']; SU.seats.splice(n - 1, 0, { kind: 'human', name: 'Người ' + n, avatar: avs[(n - 1) % avs.length] }); renderSetup(el); };
    el.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => { if (b.dataset.preset !== 'custom') Object.assign(SU.rules, TT.text.CC_PRESETS[b.dataset.preset]); renderSetup(el); }));
    el.querySelectorAll('[data-rule]').forEach((c) => (c.onchange = () => {
      const k = c.dataset.rule; SU.rules[k] = c.checked;
      if (k === 'stackMix' && !c.checked) { /* leave stack2/4 as they were */ }
      if (k === 'stackMix' && c.checked) { SU.rules.stack2 = true; SU.rules.stack4 = true; }
      if ((k === 'stack4' || k === 'stackMix') && c.checked) SU.rules.challenge = false;
      renderSetup(el);
    }));
    el.querySelectorAll('[data-rsel]').forEach((s) => (s.onchange = () => { const k = s.dataset.rsel; SU.rules[k] = k === 'combos' ? s.value : +s.value; renderSetup(el); }));
    el.querySelector('#suSpeed').onchange = (e) => { SU.speed = e.target.value; };
    el.querySelector('#suSeed').oninput = (e) => { SU.seed = e.target.value.replace(/[^0-9]/g, ''); e.target.value = SU.seed; };
    el.querySelector('#suHow').onclick = () => howtoDialog(SU.game);
    el.querySelector('#suStart').onclick = () => {
      if (SU.seats.length < mn) { toast('Cần ít nhất ' + mn + ' người chơi'); return; }
      const rules = Object.assign({}, SU.rules);
      if (g === 'cc') { const n = TT.cc.normalizeRules(rules); Object.assign(rules, n.rules); }
      const cfg = { game: g, mode: SU.mode, speed: SU.speed, seed: SU.seed ? +SU.seed : null, rules, seats: SU.seats.map((s) => Object.assign({}, s)) };
      if (SU.mode === 'bots') D().last[g] = { game: g, mode: 'bots', speed: SU.speed, rules, seats: cfg.seats };
      TT.store.save();
      TT.audio.resume();
      TT.match.start(cfg);
    };
    if (SU.focus) { const t = el.querySelector(SU.focus === 'rules' ? '#secRules' : '#secPlayers'); SU.focus = null; if (t) setTimeout(() => t.scrollIntoView({ block: 'start' }), 30); }
  }

  // ---------- boot ----------
  function boot() {
    TT.store.load();
    TT.bg.init($('#bg'));
    const cbs = {};
    Object.keys(TT.match.callbacks).forEach((k) => { cbs[k] = (...a) => { const c = ctl().callbacks[k]; return c ? c(...a) : undefined; }; });
    TT.table.init($('#table'), cbs);
    applySettings();
    const inv = /^\/r\/([A-Za-z0-9]{3,8})\/?$/.exec(location.pathname);
    if (inv) { const code = inv[1].toUpperCase(); const go = () => { showScreen('online', code); TT.net.send({ t: 'join', code, name: D().profile.name, avatar: D().profile.avatar }); }; if (hasNick()) go(); else { showScreen('menu'); askNick(go); } }
    else showScreen('menu');
    TT.net.connect();
    const first = () => { TT.audio.resume(); TT.audio.startMusic(activeM() ? activeM().game : 'menu'); G.removeEventListener('pointerdown', first); G.removeEventListener('keydown', first); };
    G.addEventListener('pointerdown', first); G.addEventListener('keydown', first);
    document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) sfx('click'); });
    document.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('.btn,.tile,.seg button'); if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget)) sfx('hover'); });
    $('#btnPause').onclick = () => ctl().pause();
    $('#btnGuide').onclick = () => ctl().openGuide();
    $('#btnChat').onclick = () => (TT.srvplay && TT.srvplay.M ? TT.srvplay : TT.netmatch).chatPrompt();
    $('#btnLog').onclick = () => { const p = $('#logPanel'); p.hidden = !p.hidden; };
    $('#btnSound').onclick = () => { const s = D().settings; s.mute = !s.mute; applySettings(); TT.store.save(); };
    if (!TT.store.ok) toast('Trình duyệt không cho lưu dữ liệu: tiến trình sẽ mất khi tải lại trang');
  }

  TT.ui = { hasNick, askNick, cleanNick, badNick, SCREENS, modal, closeAll, confirm, toast, showScreen, openSetup, settingsDialog, howtoDialog, guideDialog, applySettings, boot, get screen() { return cur; } };
})(window);
