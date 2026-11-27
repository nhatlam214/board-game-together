/* Nối từ board: seats around the oval with hearts, the current word in the middle with the syllable to continue,
   the chain so far, a turn clock bar, and a typing dock for the player whose turn it is.
   The dock is one persistent element in #hud (not rebuilt on every render), so typing, focus and the phone
   keyboard survive re-renders; a spacer in #actions keeps the board clear of it. */
(function (G) {
  const TT = G.TT;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const K0 = () => TT.play.kit;
  const live = () => { const P = TT.play.P; return P && P.game === 'nt' && !P.ended ? P : null; };
  const hearts = (n, max) => `<span class="nt-hearts" aria-label="${n} mạng">${'♥'.repeat(Math.max(0, n))}${max > n ? `<s>${'♥'.repeat(max - Math.max(0, n))}</s>` : ''}</span>`;
  const word = (w) => { const k = w.indexOf(' '); return `<span class="nt-a">${esc(w.slice(0, k))}</span> <span class="nt-b">${esc(w.slice(k + 1))}</span>`; };

  // ---------- typing dock ----------
  let dockT = null; let vvOn = null;
  function dropDock() {
    const d = document.getElementById('ntDock'); if (d) d.remove();
    clearInterval(dockT); dockT = null;
    if (vvOn && G.visualViewport) { G.visualViewport.removeEventListener('resize', vvOn); G.visualViewport.removeEventListener('scroll', vvOn); }
    vvOn = null;
  }
  function getDock() {
    let d = document.getElementById('ntDock'); if (d) return d;
    d = document.createElement('div'); d.id = 'ntDock'; d.className = 'nt-dock'; d.hidden = true;
    d.innerHTML = `<div class="nt-row"><input id="ntIn" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" maxlength="40" aria-label="Gõ từ để nối"><button class="btn primary" id="ntGo" type="button">Nối</button><button class="btn ghost" id="ntPass" type="button">Chịu</button></div><div class="nt-dock-foot"><span class="nt-who"></span><span class="nt-err" aria-live="polite"></span></div>`;
    (document.getElementById('hud') || document.body).appendChild(d);
    const inp = d.querySelector('#ntIn');
    inp.addEventListener('input', () => { const K = K0(); if (!live()) return; K.ui.draft = inp.value; d.querySelector('.nt-err').textContent = ''; });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(0); } else if (e.key === 'Escape') inp.blur(); });
    d.querySelector('#ntGo').addEventListener('click', () => submit(0));
    d.querySelector('#ntPass').addEventListener('click', () => { const K = K0(); if (!live() || !K.myMove()) return; K.act({ type: 'pass', p: K.me() }); });
    // the page is gone or another game started: take the dock away
    dockT = setInterval(() => { if (!live()) dropDock(); }, 500);
    // keep the dock above the on-screen keyboard where the browser only shrinks the visual viewport
    if (G.visualViewport) {
      vvOn = () => { const V = G.visualViewport; const kb = Math.max(0, (G.innerHeight || 0) - V.height - V.offsetTop); d.style.transform = kb > 40 ? `translateY(${-Math.round(kb)}px)` : ''; };
      G.visualViewport.addEventListener('resize', vvOn); G.visualViewport.addEventListener('scroll', vvOn);
    }
    return d;
  }
  // Enter during a short pause (a banner after a chain change) is kept and sent as soon as the board unlocks
  let waitT = null;
  function submit(tries) {
    const K = K0(); const P = live(); if (!P) return;
    clearTimeout(waitT); waitT = null;
    if (!K.myMove()) {
      const m = K.me(); const key = K.ui.key;
      if (P.inputLocked && !P.paused && m >= 0 && K.state.cur === m && (tries || 0) < 40) waitT = setTimeout(() => { if (live() && K0().ui.key === key) submit((tries || 0) + 1); }, 150);
      return;
    }
    const d = getDock(); const inp = d.querySelector('#ntIn'); const raw = inp.value;
    const j = TT.nt.judge(K.state, raw);
    if (!j.ok) { d.querySelector('.nt-err').textContent = j.err; K.sfx('deny'); try { inp.focus(); } catch (e) { /* */ } return; }
    K.ui.draft = ''; K.act({ type: 'word', p: K.me(), w: j.w });
  }
  function syncDock(v, K) {
    const P = K.P; const m = K.me();
    const show = v.phase === 'play' && !P.hold && !P.covered && m >= 0 && v.cur === m && K.myMove();
    const d = show ? getDock() : document.getElementById('ntDock');
    if (!d) return;
    if (!show) { if (!d.hidden) { const a = document.activeElement; if (a && a.id === 'ntIn') a.blur(); d.hidden = true; } return; }
    const key = v.actionId + ':' + m; const inp = d.querySelector('#ntIn');
    d.querySelector('.nt-who').textContent = (P.local ? 'Lượt của ' + K.N(m) : 'Lượt của bạn') + (v.need ? ' · nối tiếp “' + v.need + '”' : ' · tự chọn từ mở màn');
    const fresh = K.ui.key !== key;
    if (fresh) { K.ui.key = key; K.ui.draft = v.need ? v.need + ' ' : ''; inp.value = K.ui.draft; d.querySelector('.nt-err').textContent = ''; }
    else if (inp.value !== K.ui.draft) inp.value = K.ui.draft || '';
    inp.placeholder = v.need ? v.need + ' …' : 'ví dụ: con mèo';
    d.hidden = false;
    if (fresh) { try { inp.focus({ preventScroll: true }); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) { /* */ } }
  }

  // ---------- board ----------
  function board(v, K) {
    syncDock(v, K);
    const Z = K.sizes(); const P = K.P; const n = v.players.length; const meS = P.covered ? -1 : P.viewer; const base = meS >= 0 ? meS : 0; const L = v.rules.lives;
    const order = []; for (let k = 1; k <= n; k++) { const i = (base + k) % n; if (i !== meS) order.push(i); }
    const saidBy = (i) => { for (let k = v.chain.length - 1; k >= 0; k--) if (v.chain[k].p === i) return v.chain[k].w; return ''; };
    const seat = (i, pos) => {
      const Q = v.players[i]; const said = saidBy(i);
      const st = Q.out ? 'Bị loại' : i === v.cur && v.phase === 'play' ? 'Đang nghĩ…' : Q.words + ' từ';
      return `<div class="pseat nt-seat ${i === v.cur ? 'turn' : ''} ${Q.out ? 'dim' : ''} ${v.phase === 'over' && i === v.winner ? 'winner' : ''}" data-seat="${i}" style="left:${pos.x}%;top:${pos.y}%">
        <div class="ps-head">${K.avSlot(i, Z.small ? 26 : 34)}<div class="ps-id"><b>${esc(K.N(i))}</b>${hearts(Q.lives, L)}</div></div>
        ${said ? `<div class="nt-said">“${esc(said)}”</div>` : ''}<div class="ps-st">${st}</div></div>`;
    };
    const others = order.map((i, k) => seat(i, K.ovalPos(order.length, k, Z.small))).join('');
    const ch = v.chain; const curW = ch.length ? ch[ch.length - 1] : null;
    const trail = ch.slice(-4, -1).map((x) => `<span>${esc(x.w)}</span><i>→</i>`).join('');
    const total = v.rules.timer * 1000; const left = v.phase === 'play' ? K.clockLeft : 0; const pct = total ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;
    const by = curW ? (curW.p < 0 ? 'Mở màn' : esc(K.N(curW.p))) : '';
    const center = `<div class="pcenter nt-center">
      <div class="nt-trail">${trail}</div>
      ${curW ? `<div class="nt-word" aria-live="polite">${word(curW.w)}</div><div class="nt-by">${by}</div>` : `<div class="nt-word nt-free">${v.phase === 'over' ? 'Hết ván' : 'Tự chọn từ mở màn'}</div>`}
      ${v.phase === 'play' ? `<div class="nt-need">${v.need ? `${v.cur >= 0 ? esc(K.N(v.cur)) + ' nối tiếp' : 'Nối tiếp'} <b>“${esc(v.need)}”</b>` : `${esc(K.N(v.cur))} chọn từ bất kỳ`}</div><div class="nt-clock ${left < 5000 ? 'hot' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}
      <div class="nt-meta">Chuỗi ${v.chainNo} · ${v.chainLen} từ · dài nhất ${v.best} · đã dùng ${v.used.length}</div></div>`;
    let mine = '';
    if (meS >= 0) {
      const Q = v.players[meS];
      mine = `<div class="pme nt-me ${meS === v.cur && v.phase === 'play' ? 'turn' : ''}" data-seat="${meS}"><div class="pme-info"><b>${esc(K.N(meS))}</b>${hearts(Q.lives, L)}<span>${Q.out ? 'Bị loại, đang xem' : Q.words + ' từ đã nối'}</span></div></div>`;
    }
    return `<div class="poval nt-oval">${others}${center}</div>${mine}`;
  }
  function actions(v, m, mine, btn, A, K) {
    if (mine && v.cur === m) {
      const d = document.getElementById('ntDock'); const sp = document.createElement('div'); sp.className = 'nt-spacer';
      if (d && d.offsetHeight) sp.style.height = d.offsetHeight + 'px';
      A.appendChild(sp); return '';
    }
    if (v.phase !== 'play') return '';
    const Q = m >= 0 ? v.players[m] : null;
    if (Q && Q.out) return 'Bạn đã bị loại. Xem mọi người nối tiếp nhé.';
    if (v.cur < 0) return '';
    return 'Chờ ' + K.N(v.cur) + (v.need ? ' nối tiếp “' + v.need + '”…' : ' chọn từ mở màn…');
  }
  function tick(left, K) {
    const el = document.querySelector('#board .nt-clock'); if (!el || !K.state) return;
    const total = K.state.rules.timer * 1000; const i = el.querySelector('i');
    if (i) i.style.width = Math.max(0, Math.min(100, (left / total) * 100)).toFixed(1) + '%';
    el.classList.toggle('hot', left < 5000);
  }

  // ---------- events and log ----------
  function event(e, prev, K) {
    const f = K.fast(); const N = K.N;
    switch (e.t) {
      case 'word': K.sfx('place'); return 0;
      case 'fail': K.ui.lastFail = e; K.ui.elimNow = false; K.banner(e.why === 'timeout' ? 'HẾT GIỜ!' : 'CHỊU!', '#ff9f7a', N(e.p) + (e.lives > 0 ? ' mất một mạng, còn ' + e.lives : ' hết mạng')); K.sfx('deny'); return f ? 700 : 1400;
      case 'elim': K.ui.elimNow = true; K.banner(N(e.p).toUpperCase() + ' BỊ LOẠI', '#e0464e', 'Hạng ' + e.place + (K.ui.lastFail && K.ui.lastFail.need ? ' · bí “' + K.ui.lastFail.need + '”' : '')); K.sfx('purr'); return f ? 900 : 1700;
      case 'chain':
        if (e.why === 'dead') { K.banner('CHUỖI MỚI', '#5fd3e8', e.w ? 'Hết từ để nối. Mở màn: ' + e.w : 'Hết từ để nối. ' + N(e.p) + ' tự chọn từ'); K.sfx('shuffle'); return f ? 700 : 1400; }
        if (e.why === 'fail') { // after the life-lost banner, announce the new chain
          const a = K.ui.elimNow ? (f ? 900 : 1700) : (f ? 700 : 1400); K.ui.elimNow = false; const n0 = K.P;
          setTimeout(() => { if (live() === n0) K.banner('CHUỖI MỚI', '#5fd3e8', e.w ? 'Mở màn: ' + e.w : N(e.p) + ' tự chọn từ'); }, a);
          return a + (f ? 500 : 900);
        }
        return 0;
      case 'exhausted': K.toast('Từ điển đã cạn từ để mở chuỗi mới'); return 0;
      case 'over': K.banner(N(e.winner).toUpperCase() + ' THẮNG!', '#ffe07a'); K.sfx('saved'); return 0;
    }
    return 0;
  }
  function log(e, K) {
    const N = K.N;
    switch (e.t) {
      case 'word': return N(e.p) + ': ' + e.w;
      case 'fail': return N(e.p) + (e.why === 'timeout' ? ' hết giờ' : ' chịu') + (e.need ? ' ở “' + e.need + '”' : '') + (e.lives > 0 ? ' (còn ' + e.lives + ' mạng)' : '');
      case 'elim': return N(e.p) + ' bị loại (hạng ' + e.place + ')';
      case 'dead': return 'Không còn từ nào bắt đầu bằng “' + e.need + '”';
      case 'chain': return e.why === 'start' ? '' : 'Chuỗi ' + e.n + ': ' + (e.w ? 'mở màn bằng “' + e.w + '”' : N(e.p) + ' tự chọn từ');
      case 'over': return 'Hết ván. ' + N(e.winner) + ' thắng';
    }
    return '';
  }

  // ---------- texts ----------
  function rulesText(R) { return R.timer + ' giây mỗi lượt, ' + R.lives + ' mạng, từ điển ' + (R.dict === 'loose' ? 'thoải mái' : 'chặt') + (R.freeStart ? ', tự chọn từ mở màn' : ''); }
  function setupRules(R, n, S) {
    return S.sel('timer', 'Thời gian mỗi lượt', 'Hết giờ là mất một mạng', TT.nt.TIMERS.map((t) => [t, t + ' giây']), R.timer)
      + S.sel('lives', 'Số mạng', 'Chịu hoặc hết giờ thì mất một mạng; hết mạng thì bị loại', [[1, '1 mạng'], [2, '2 mạng'], [3, '3 mạng']], R.lives)
      + S.sel('dict', 'Từ điển', 'Chặt: chỉ nhận từ có trong từ điển. Thoải mái: hai tiếng bất kỳ, bạn bè tự giám sát nhau', [['strict', 'Chặt'], ['loose', 'Thoải mái']], R.dict)
      + S.tog('freeStart', 'Tự chọn từ mở màn', 'Người đi đầu mỗi chuỗi tự nghĩ từ thay vì máy chọn', R.freeStart);
  }
  function turnText(v, m, W, K) {
    if (v.phase !== 'play' || v.cur < 0) return '';
    if (v.cur === m) return K.P.local ? 'Lượt của ' + K.N(m) : 'Lượt của bạn';
    return 'Lượt của ' + K.N(v.cur);
  }
  function endTable(st, K) {
    const order = st.result ? st.result.order : st.players.map((_, i) => i);
    const rows = order.map((i, k) => { const Q = st.players[i]; const s = K.P.seats[i]; const bot = s && s.kind === 'bot' && s.prof ? ` <small>${esc(TT.DIFF_NAME ? TT.DIFF_NAME[s.prof.diff] || '' : '')}</small>` : '';
      return `<tr class="${i === st.winner ? 'win' : ''}"><td>${k + 1}</td><td>${esc(K.N(i))}${bot}</td><td>${Q.words}</td><td>${Q.out ? 'Bị loại' : hearts(Q.lives, st.rules.lives)}</td></tr>`; }).join('');
    return `<table class="stats nt-end"><tr><th>Hạng</th><th>Người chơi</th><th>Từ</th><th>Mạng</th></tr>${rows}</table><p class="dim">Chuỗi dài nhất ${st.best} từ · đã dùng ${st.used.length} từ · ${st.chainNo} chuỗi</p>`;
  }
  const EXAMPLES = [
    ['con mèo', 'mèo mướp', 'mướp đắng', 'đắng cay', 'cay đắng'],
    ['học sinh', 'sinh viên', 'viên chức', 'chức năng', 'năng lực', 'lực lượng'],
    ['bàn tay', 'tay nghề', 'nghề nghiệp', 'nghiệp vụ', 'vụ mùa', 'mùa xuân'],
  ];
  function guideHtml() {
    const tips = [
      ['Đúng từng dấu', 'Tiếng phải trùng cả dấu: sau “ma” không nối bằng “mà …” hay “má …”. Chữ hoa, khoảng trắng thừa và cách bỏ dấu hòa/hoà không quan trọng.'],
      ['Gõ sai không sao', 'Từ không hợp lệ chỉ báo lỗi và cho gõ lại. Chỉ hết giờ hoặc bấm Chịu mới mất mạng, nên đừng vội bỏ cuộc.'],
      ['Gài bẫy', 'Chọn từ có tiếng cuối khó nối, như “ẩn náu” hay “bập bênh”: người sau sẽ bí. Ở chế độ Chặt, tiếng không còn từ nào nối được thì chuỗi mới bắt đầu, không ai bị phạt.'],
      ['Nhớ sẵn vài từ', 'Những tiếng hay gặp như “học”, “sinh”, “hành”, “nhân”, “động” có rất nhiều từ nối tiếp. Giữ vài từ trong đầu cho chúng.'],
      ['Bật bộ gõ tiếng Việt', 'Từ gõ không dấu là một từ khác. Dùng Telex hoặc VNI trên bàn phím điện thoại.'],
    ];
    return `<div class="guide nt-guide">${tips.map(([h, p]) => `<div class="guide-row nt-tip"><div><b>${esc(h)}</b><p>${esc(p)}</p></div></div>`).join('')}
      <div class="nt-ex"><b>Ví dụ chuỗi từ</b>${EXAMPLES.map((c) => `<p>${c.map(esc).join(' <i>→</i> ')}</p>`).join('')}</div></div>`;
  }
  TT.play.register('nt', {
    name: 'Nối từ', blurb: 'Nối từ ghép hai tiếng, ai bí là thua', seats: 4, theme: 'dusk', music: 'menu',
    howto: [
      ['Nối từ là gì', 'Mỗi người lần lượt nói một từ ghép hai tiếng. Tiếng đầu của từ mới phải trùng tiếng cuối của từ trước: con mèo → mèo mướp → mướp đắng.'],
      ['Đúng dấu, không lặp', 'Phải trùng cả dấu: sau “mèo” không được nói “meo …”. Chữ hoa, chữ thường và khoảng trắng thừa không quan trọng. Mỗi từ chỉ được dùng một lần trong cả ván.'],
      ['Từ điển', 'Chế độ Chặt chỉ nhận từ có trong từ điển của trò chơi (gần 10.000 từ thông dụng). Chế độ Thoải mái nhận mọi cặp hai tiếng viết bằng chữ tiếng Việt, hợp khi chơi với bạn bè tự giám sát nhau.'],
      ['Đồng hồ và mạng', 'Mỗi lượt có đồng hồ. Gõ sai thì được gõ lại, không mất gì. Hết giờ hoặc bấm Chịu thì mất một mạng và người kế tiếp bắt đầu chuỗi mới. Hết mạng thì bị loại.'],
      ['Chuỗi mới', 'Máy chọn từ mở màn cho mỗi chuỗi. Ở chế độ Chặt, khi không còn từ nào nối được, chuỗi mới tự bắt đầu và không ai bị phạt. Bật Tự chọn từ mở màn để người tới lượt tự nghĩ từ đầu.'],
      ['Thắng', 'Người cuối cùng còn trụ lại thắng. Dừng ván giữa chừng thì xếp hạng theo số mạng còn lại, rồi theo số từ đã nối.'],
    ],
    guideTitle: 'Mẹo chơi', guideHtml,
    rulesText, setupRules, board, actions, turnText, tick, event, log, endTable,
    open: () => true,
    think: (st, p, diff, R) => TT.ntBot.think(st, p, diff, R),
    timer: (st) => (st.phase === 'play' && st.cur >= 0 ? { key: 'nt' + st.actionId + ':' + st.cur, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } } : null),
    endNote: 'Xếp hạng theo số mạng còn lại, rồi theo số từ đã nối.',
  });
  TT.ntUi = { EXAMPLES, dropDock };
})(window);
