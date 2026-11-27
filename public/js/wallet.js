/* Coins ("xu") in the browser: balance bar, daily check-in, cosmetic shop.
   The server owns every balance; this file only shows it and sends requests. Play money only. */
(function (G) {
  const TT = G.TT;
  const E = TT.econ;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m) => TT.ui.toast(m);
  const W = { coins: null, owned: [], checkin: null, at: 0 };
  const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

  // where each shop item lives in the client's tables, and its original (stats-based) unlock
  const table = (it) => (it.kind === 'avatar' ? TT.art.AVATARS : it.kind === 'back' ? TT.art.BACKS : TT.store.THEMES);
  const ORIG = {};
  E.SHOP.forEach((it) => { const t = table(it)[it.id]; ORIG[it.key] = t ? t.unlock : null; });
  const owned = (key) => W.owned.includes(key);
  const statOk = (key) => TT.store.unlocked(ORIG[key]);
  function applyOwned() { E.SHOP.forEach((it) => { const t = table(it)[it.id]; if (t) t.unlock = owned(it.key) ? null : ORIG[it.key]; }); }

  function hours(ms) { const h = Math.floor(ms / 3600000); const m = Math.ceil((ms % 3600000) / 60000); return h ? h + ' giờ ' + m + ' phút' : m + ' phút'; }
  function nextIn() { return W.checkin ? Math.max(0, W.checkin.nextIn - (Date.now() - W.at)) : 0; }

  // the strip shown on the online and room screens
  function bar() {
    if (W.coins == null) return '<div class="wallet-bar"><span class="coins">… xu</span></div>';
    const ci = W.checkin;
    const ciBtn = ci && ci.can
      ? `<button class="btn ok" data-w="checkin">Điểm danh +${ci.amount} <small>Lần ${ci.n || ci.streak}</small></button>`
      : `<button class="btn ghost" disabled>Đã điểm danh <small>Mở lại sau ${hours(nextIn())}</small></button>`;
    return `<div class="wallet-bar"><span class="coins" title="Xu chỉ để chơi, không mua bằng tiền thật"><i class="coin"></i>${fmt(W.coins)} xu</span>${ciBtn}<button class="btn" data-w="shop">Cửa hàng</button></div>`;
  }
  function wire(el) {
    el.querySelectorAll('[data-w="checkin"]').forEach((b) => (b.onclick = () => { TT.audio.resume(); TT.net.send({ t: 'checkin' }); }));
    el.querySelectorAll('[data-w="shop"]').forEach((b) => (b.onclick = () => TT.ui.showScreen('shop', TT.ui.screen)));
  }
  function refreshBars() {
    document.querySelectorAll('.wallet-bar').forEach((b) => { const d = document.createElement('div'); d.innerHTML = bar(); const n = d.firstChild; b.replaceWith(n); wire(n.parentNode || document); });
  }

  // ---------- shop ----------
  let shopBack = 'online';
  function preview(it) {
    if (it.kind === 'avatar') { const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.className = 'pix av'; c.getContext('2d').drawImage(TT.table.avTex(it.id), 0, 0, 64, 64); return c; }
    if (it.kind === 'back') return TT.table.cardCanvas('cc', null, 2, false, it.id);
    const pal = TT.bg.THEMES[it.id] || TT.bg.THEMES.menu; const c = document.createElement('div'); c.className = 'theme-sw';
    const rgb = (v) => `rgb(${v.map((x) => Math.round(x * 255)).join(',')})`;
    c.style.background = `linear-gradient(135deg, ${rgb(pal[0])}, ${rgb(pal[2])})`; c.style.borderColor = rgb(pal[3]);
    return c;
  }
  function shopScreen(el, from) {
    if (from && from !== 'shop') shopBack = from;
    const groups = [['avatar', 'Chân dung'], ['back', 'Lưng bài'], ['theme', 'Nền bàn']];
    el.innerHTML = `<button class="btn ghost back" id="shBack">← Quay lại</button><h1>Cửa hàng</h1>
      <p class="dim">Đổi xu lấy đồ trang trí. Giá cố định, không có hộp quà may rủi. Xu chỉ để chơi: không nạp bằng tiền thật và không đổi ra tiền.</p>
      ${bar()}
      ${groups.map(([k, label]) => `<h3>${label}</h3><div class="grid av-grid shop-grid" data-kind="${k}"></div>`).join('')}
      <h3>Kiếm xu thế nào?</h3>
      <p class="dim small">Người mới được ${fmt(E.START)} xu. Điểm danh mỗi ngày được ${E.CHECKIN_BASE} xu, mỗi lần sau thêm ${E.CHECKIN_STEP} xu (tối đa ${E.CHECKIN_BASE + E.CHECKIN_STEP * (E.CHECKIN_DAYS - 1)} xu); lỡ một ngày không bị mất mức đã lên. Bàn có phí: hạng nhất ăn đậm, hạng nhì hoà vốn, các hạng sau được hoàn ${Math.round(E.REFUND * 100)}% phí. Poker và Xì dách: xu là chip, rời bàn thì đổi chip ra xu.</p>`;
    el.querySelector('#shBack').onclick = () => TT.ui.showScreen(TT.lobby.room && shopBack === 'room' ? 'room' : 'online');
    wire(el);
    for (const it of E.SHOP) {
      const g = el.querySelector(`[data-kind="${it.kind}"]`); if (!g) continue;
      const mine = owned(it.key); const free = !mine && statOk(it.key);
      const b = document.createElement('div'); b.className = 'tile shop-item' + (mine || free ? ' sel' : '');
      b.appendChild(preview(it));
      const sp = document.createElement('span'); sp.textContent = it.name.replace(/^(Lưng bài|Nền bàn) /, ''); b.appendChild(sp);
      const btn = document.createElement('button');
      if (mine) { btn.className = 'btn ghost'; btn.disabled = true; btn.textContent = 'Đã có'; }
      else if (free) { btn.className = 'btn ghost'; btn.disabled = true; btn.textContent = 'Đã mở bằng thành tích'; }
      else {
        const can = W.coins != null && W.coins >= it.price;
        btn.className = 'btn ' + (can ? 'primary' : 'ghost'); btn.innerHTML = `<i class="coin"></i>${fmt(it.price)}`;
        btn.onclick = () => {
          if (!can) { TT.audio.play('deny'); toast('Chưa đủ xu: cần ' + fmt(it.price) + ', bạn có ' + fmt(W.coins)); return; }
          TT.ui.confirm('Mua ' + it.name + '?', 'Trừ ' + fmt(it.price) + ' xu. Còn lại ' + fmt(W.coins - it.price) + ' xu.', 'Mua', () => TT.net.send({ t: 'buy', item: it.key }));
        };
      }
      b.appendChild(btn); g.appendChild(b);
    }
    TT.net.connect();
  }

  // ---------- messages ----------
  TT.net.on('wallet', (m) => {
    W.coins = m.coins; W.owned = m.owned || []; W.checkin = m.checkin || null; W.at = Date.now();
    applyOwned();
    if (m.checkedIn) { TT.audio.play('saved'); toast('Điểm danh: +' + fmt(m.checkedIn) + ' xu'); }
    if (m.bought) { TT.audio.play('saved'); const it = E.item(m.bought); toast('Đã mua ' + (it ? it.name : '') + '. Chọn nó trong Hồ sơ hoặc Cài đặt.'); }
    if (m.refund) toast('Nhận lại ' + fmt(m.refund) + ' xu');
    if (TT.ui.screen === 'shop') shopScreen(document.querySelector('#screen'));
    else refreshBars();
  });

  TT.ui.SCREENS.shop = shopScreen;
  TT.wallet = { bar, wire, refresh: refreshBars, get coins() { return W.coins; }, owned, fmt };
})(window);
