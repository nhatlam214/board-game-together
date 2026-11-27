/* Tiến lên board: seats around the oval with card counts, the current trick in the middle, the viewer's hand fanned
   at the bottom (tap to pick cards), Đánh / Bỏ lượt / Gợi ý, banners for chặt, tới trắng and going out. */
(function (G) {
  const TT = G.TT; const T = TT.tl;
  const PLACE = ['nhất', 'nhì', 'ba', 'tư'];
  const placeName = (k, n) => (k === n && n > 2 ? 'bét' : PLACE[k - 1] || 'thứ ' + k);
  const cardsText = (cs) => cs.map(T.label).join(' ');
  const low = (a, b) => a.c.top - b.c.top || a.c.n - b.c.n;
  const kit = () => TT.play.kit;

  // the viewer's picked cards, kept per board and trimmed to what is still in the hand
  function pick(K, hand) { const u = K.ui; u.sel = (u.sel || []).filter((c) => hand.includes(c)); return u.sel; }
  function myHand(K) { const m = K.me(); const st = K.state; if (m < 0 || !st || !st.players[m]) return null; const h = st.players[m].hand; return h.length && h[0] !== '??' ? h : null; }
  // tapping a card in the hand (one listener for the page; the board is redrawn from strings)
  function toggle(el, refocus) {
    const P = TT.play.P; if (!P || P.game !== 'tl' || P.ended || P.covered || P.hold) return;
    const K = kit(); const hand = myHand(K); if (!hand) return;
    const c = el.dataset.tlc; if (!hand.includes(c)) return;
    const sel = pick(K, hand); K.ui.sel = sel.includes(c) ? sel.filter((x) => x !== c) : sel.concat([c]);
    K.sfx('select'); K.render();
    if (refocus) { const again = document.querySelector('#board [data-tlc="' + c + '"]'); if (again) again.focus(); }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => { const el = e.target && e.target.closest ? e.target.closest('[data-tlc]') : null; if (el) toggle(el, false); });
    document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target && e.target.closest ? e.target.closest('[data-tlc]') : null; if (!el) return; e.preventDefault(); toggle(el, true); });
  }
  // a later game in a series: the last winner leads (rules.lead), the first game goes by 3♠
  if (TT.match && TT.match.start) {
    const base = TT.match.start;
    TT.match.start = (cfg, series) => {
      if (cfg && cfg.game === 'tl') {
        const M = TT.match.M; const rules = Object.assign({}, cfg.rules || {}); delete rules.lead;
        if (series && series.n > 1 && M && M.game === 'tl' && M.state && M.state.phase === 'over' && M.state.winner >= 0 && M.seats && cfg.seats && M.seats.length === cfg.seats.length) rules.lead = M.state.winner;
        cfg = Object.assign({}, cfg, { rules });
      }
      return base(cfg, series);
    };
  }

  function trickHtml(K, cards, w, old) {
    const n = cards.length; const ov = n > 1 ? -Math.round(w * (n > 6 ? 0.62 : 0.45)) : 0;
    return `<div class="tl-trick ${old ? 'old' : ''}" style="--ov:${ov}px">${cards.map((c) => `<span class="tl-tc">${K.slot(c, w, true)}</span>`).join('')}</div>`;
  }
  function board(v, K) {
    const Z = K.sizes(); const n = v.players.length; const meS = K.me(); const base = meS >= 0 ? meS : 0; const N = K.N; const esc = K.esc;
    const order = []; for (let k = 1; k <= n; k++) { const i = (base + k) % n; if (i !== meS) order.push(i); }
    const over = v.phase === 'over';
    if (over && v.toi) { const key = (K.P.seed || 0) + ':' + v.actionId + ':' + v.toi.p; if (K.ui.toiKey !== key) { K.ui.toiKey = key; K.banner('TỚI TRẮNG!', '#ffe07a', N(v.toi.p) + ' · ' + v.toi.name); K.sfx('saved'); } }
    const seat = (i, pos) => {
      const Q = v.players[i]; const left = Q.hand.length;
      let st = '';
      if (Q.place) st = `<em class="tl-place">Về ${placeName(Q.place, n)}</em>`;
      else if (over) st = `<span class="ps-st">Còn ${left} lá</span>`;
      else if (Q.passed && v.table) st = '<span class="ps-st">Bỏ lượt</span>';
      else if (left <= 2) st = `<span class="ps-st tl-warn">Báo ${left} lá!</span>`;
      const shown = over && left ? `<div class="ps-cards tl-left">${Q.hand.map((c) => `<span class="tl-tc">${K.slot(c, Z.s, true)}</span>`).join('')}</div>` : '';
      return `<div class="pseat tl-seat ${i === v.cur ? 'turn' : ''} ${Q.out || (Q.passed && v.table) ? 'dim' : ''} ${Q.place === 1 ? 'winner' : ''}" data-seat="${i}" style="left:${pos.x}%;top:${pos.y}%">
        <div class="ps-head">${K.avSlot(i, Z.small ? 26 : 34)}<div class="ps-id"><b>${esc(N(i))}</b><span class="tl-cnt ${left && left <= 2 ? 'low' : ''}" title="Số lá còn lại"><i></i>${left}</span></div></div>${st}${shown}</div>`;
    };
    const others = order.map((i, k) => seat(i, K.ovalPos(order.length, k, Z.small))).join('');
    let mid = '';
    if (v.table) {
      const t = v.table;
      mid = trickHtml(K, t.cards, Z.m, false) + `<div class="ppot tl-what">${esc(T.comboName(t.c))}${t.chop ? ' <em class="tl-chop">chặt</em>' : ''}<small>${t.by === meS ? 'Bạn đánh' : esc(N(t.by)) + ' đánh'}</small></div>`;
    } else if (!over && v.cur >= 0) {
      const who = v.cur === meS ? 'Bạn' : N(v.cur);
      mid = (v.last ? trickHtml(K, v.last.cards, Z.s + 6, true) : '') + `<div class="ppot tl-what">${v.last ? 'Vòng mới' : 'Ván mới'}<small>${esc(who)} đánh trước${v.first ? ', phải có ' + T.label(v.first) : ''}</small></div>`;
    } else if (over) {
      mid = (v.last ? trickHtml(K, v.last.cards, Z.s + 6, true) : '') + `<div class="ppot tl-what">${v.toi ? 'Tới trắng' : 'Hết ván'}<small>${esc(N(v.winner))} về nhất</small></div>`;
    }
    const center = `<div class="pcenter tl-center">${mid}</div>`;
    let mine = '';
    if (meS >= 0 && v.players[meS]) {
      const Q = v.players[meS]; const hand = Q.hand.filter((c) => c !== '??'); const sel = pick(K, hand);
      const c = sel.length ? T.combo(sel) : null;
      const W = G.innerWidth || 1024; const avail = Math.min(W - 64, 720); const w = Z.l; const k = hand.length;
      const stepPx = k > 1 ? Math.max(14, Math.min(Math.round(w * 0.72), Math.floor((avail - w) / (k - 1)))) : w;
      const cards = hand.map((x, j) => `<span class="tl-c ${sel.includes(x) ? 'sel' : ''}" data-tlc="${x}" role="button" tabindex="0" aria-pressed="${sel.includes(x)}" aria-label="${esc(T.label(x))}" style="${j ? 'margin-left:' + (stepPx - w) + 'px' : ''}">${K.slot(x, w, true)}</span>`).join('');
      const info = Q.place ? `<span class="hn">Về ${placeName(Q.place, n)}</span>` : sel.length ? `<span class="hn ${c ? '' : 'tl-bad'}">${c ? esc(T.comboName(c)) : 'Chưa thành bộ'}</span>` : '';
      mine = `<div class="pme tl-me ${meS === v.cur ? 'turn' : ''}" data-seat="${meS}"><div class="pme-info"><b>${esc(N(meS))}</b><span class="tl-cnt"><i></i>${hand.length} lá</span>${info}</div>
        <div class="tl-hand">${hand.length ? cards : '<span class="dim">Bạn đã hết bài</span>'}</div></div>`;
    }
    return `<div class="poval tl-oval">${others}${center}</div>${mine}`;
  }
  function warnLine(v, m, K) {
    const lows = v.players.map((Q, i) => (i !== m && !Q.out && Q.hand.length <= 2 ? K.N(i) + ' còn ' + Q.hand.length + ' lá' : null)).filter(Boolean);
    return lows.length ? ' Chú ý: ' + lows.join(', ') + '!' : '';
  }
  function actions(v, m, mine, btn, A, K) {
    if (m < 0 || !v.players[m]) return '';
    const Q = v.players[m]; const n = v.players.length;
    if (Q.out) return 'Bạn về ' + placeName(Q.place, n) + '. Chờ mọi người đánh nốt.';
    const hand = Q.hand.filter((c) => c !== '??'); const sel = pick(K, hand);
    if (!mine || v.cur !== m) return v.cur >= 0 ? 'Chờ ' + K.N(v.cur) + ' đánh. Bạn có thể chọn sẵn bài.' + warnLine(v, m, K) : '';
    const a = { type: 'play', p: m, cards: sel.slice() };
    const ck = sel.length ? T.check(v, a) : { ok: false };
    btn('Gợi ý', 'ghost', () => hint(v, m, K));
    btn('Bỏ lượt', '', () => { K.ui.sel = []; K.act({ type: 'pass', p: m }); }, !v.table);
    btn('Đánh', 'primary', () => { if (K.act(a)) K.ui.sel = []; }, !ck.ok);
    if (sel.length && !ck.ok) return ck.err;
    if (sel.length) { const c = T.combo(sel); const chop = v.table && T.beats(v.table.c, c, v.rules, v.table.chop) === 2; return (chop ? 'Chặt bằng ' : 'Đánh ') + T.comboName(c) + ': ' + cardsText(T.sortHand(sel)) + '.'; }
    if (!v.table) return (v.first ? 'Bạn đánh trước. Lượt đầu phải có ' + T.label(v.first) + '.' : 'Bạn đánh trước: ra bộ nào cũng được.') + warnLine(v, m, K);
    return 'Chặn ' + T.comboName(v.table.c) + ' của ' + K.N(v.table.by) + ' hoặc bỏ lượt.' + warnLine(v, m, K);
  }
  function hint(v, m, K) {
    const L = TT.tlBot.legalPlays(v, m).sort(low);
    if (!L.length) { K.toast('Không có bài chặn được, bỏ lượt thôi'); K.sfx('deny'); return; }
    const u = K.ui; const key = v.actionId + ':' + m;
    if (u.hintKey !== key) {
      u.hintKey = key; u.hintI = -1; let best = null;
      try { best = TT.tlBot.hint(v, m); } catch (e) { best = null; }
      u.hintList = best ? [best].concat(L.map((x) => x.cards).filter((cs) => cs.join() !== T.sortHand(best).join())) : L.map((x) => x.cards);
      if (!best && v.table) K.toast('Gợi ý: bỏ lượt cũng được, giữ bài cho sau');
    }
    u.hintI = (u.hintI + 1) % u.hintList.length; u.sel = u.hintList[u.hintI].slice();
    K.sfx('select'); K.render();
  }
  function event(e, prev, K) {
    const N = K.N; const f = K.fast();
    switch (e.t) {
      case 'play':
        K.sfx('place');
        if (e.chop) { K.banner(e.chop.heo ? 'CHẶT HEO!' : e.chop.stack ? 'CHẶT CHỒNG!' : 'CHẶT!', '#ff7a2f', N(e.p) + ' chặt ' + e.chop.what + ' của ' + N(e.chop.victim)); return f ? 700 : 1300; }
        if (e.left === 1 && !e.chop) K.toast(N(e.p) + ' báo 1 lá!');
        return 0;
      case 'pass': K.sfx('select'); return 0;
      case 'round': K.sfx('deal'); return 0;
      case 'timeout': if (e.p === K.me()) K.toast('Hết giờ!'); return 0;
      case 'out': { const n = (K.state && K.state.players.length) || 4; K.banner('VỀ ' + placeName(e.place, n).toUpperCase() + '!', e.place === 1 ? '#ffe07a' : '#7ccf8a', N(e.p)); K.sfx(e.p === K.me() ? 'saved' : 'purr'); return f ? 600 : 1100; }
      case 'thoi': return 0;
    }
    return 0;
  }
  function log(e, K) {
    const N = K.N;
    switch (e.t) {
      case 'play': return e.chop ? N(e.p) + ' CHẶT ' + e.chop.what + ' của ' + N(e.chop.victim) + ' bằng ' + e.chop.with + ': ' + cardsText(e.cards) : N(e.p) + ' đánh ' + e.name + ': ' + cardsText(e.cards) + (e.left && e.left <= 2 ? ' (còn ' + e.left + ' lá)' : '');
      case 'pass': return N(e.p) + ' bỏ lượt';
      case 'round': return 'Vòng mới: ' + N(e.p) + ' đánh trước';
      case 'out': return N(e.p) + ' về ' + placeName(e.place, (K.state && K.state.players.length) || 4);
      case 'thoi': return N(e.p) + ' thối ' + e.cards.length + ' heo (' + cardsText(e.cards) + ')';
      case 'timeout': return N(e.p) + ' hết giờ';
      case 'over': return (e.why === 'end' ? 'Ván dừng. ' : '') + N(e.winner) + ' thắng ván';
    }
    return '';
  }
  function endTable(st, K) {
    const n = st.players.length; const order = st.result ? st.result.order : st.players.map((_, i) => i); const esc = K.esc;
    const rows = order.map((i, k) => {
      const Q = st.players[i]; const s = K.P && K.P.seats[i]; const heo = Q.hand.filter((c) => c[0] === '2').length;
      const left = Q.hand.length ? `${Q.hand.length} lá <small>${esc(cardsText(Q.hand))}</small>${heo && k > 0 ? ' · thối ' + heo + ' heo' : ''}` : st.toi && st.toi.p === i ? 'Tới trắng: ' + esc(st.toi.name) : 'Hết bài';
      return `<tr class="${k === 0 ? 'win' : ''}"><td>${placeName(k + 1, n).replace(/^./, (x) => x.toUpperCase())}</td><td>${esc(K.N(i))}${s && s.kind === 'bot' && s.prof ? ` <small>${TT.DIFF_NAME[s.prof.diff]}</small>` : ''}</td><td>${left}</td></tr>`;
    }).join('');
    return `<table class="stats tl-end"><tr><th>Hạng</th><th>Người chơi</th><th>Còn lại</th></tr>${rows}</table>`;
  }
  const GUIDE = [
    ['Thứ tự lá', '3 nhỏ nhất, 2 (heo) lớn nhất. Cùng số thì so chất: bích ♠ < chuồn ♣ < rô ♦ < cơ ♥.', ['3s', '7c', 'Jd', 'Ah', '2h']],
    ['Lá lẻ', 'Một lá bất kỳ. Chặn bằng một lá lớn hơn.', ['Kd']],
    ['Đôi', 'Hai lá cùng số. Đôi lớn hơn so lá cao nhất.', ['8c', '8h']],
    ['Sám cô', 'Ba lá cùng số.', ['Qs', 'Qd', 'Qh']],
    ['Sảnh', 'Từ 3 lá liên tiếp trở lên, không có 2. Chặn bằng sảnh cùng số lá, lá cuối lớn hơn.', ['5s', '6d', '7c', '8h', '9s']],
    ['3 đôi thông', 'Ba đôi liên tiếp. Chặt được một con heo.', ['4s', '4h', '5c', '5d', '6s', '6h']],
    ['Tứ quý', 'Bốn lá cùng số. Chặt được heo, đôi heo và 3 đôi thông.', ['7s', '7c', '7d', '7h']],
    ['4 đôi thông', 'Chặt được heo, đôi heo, tứ quý và 3 đôi thông.', ['9s', '9h', 'Ts', 'Th', 'Jc', 'Jd', 'Qs', 'Qh']],
    ['Tới trắng', 'Vừa chia đã có sảnh rồng (3 tới A), tứ quý heo, 5 đôi thông hoặc 6 đôi: thắng luôn.', ['2s', '2c', '2d', '2h']],
  ];
  TT.play.register('tl', {
    name: 'Tiến lên', blurb: 'Miền Nam: chặt heo, đôi thông, tới trắng', seats: 4, theme: 'felt', music: 'cc', cardGame: 'pk',
    howto: [
      ['Mục tiêu', 'Mỗi người 13 lá. Ai đánh hết bài trước thì về nhất, người còn cầm bài cuối cùng về bét.'],
      ['Thứ tự lá', '3 nhỏ nhất, rồi 4, 5… K, A và 2 (heo) lớn nhất. Cùng số thì so chất: bích ♠ < chuồn ♣ < rô ♦ < cơ ♥.'],
      ['Đánh và chặn', 'Người đánh trước ra một bộ: lá lẻ, đôi, sám cô, sảnh hoặc đôi thông. Người sau chặn bằng bộ cùng loại, cùng số lá và lớn hơn, hoặc bỏ lượt.'],
      ['Bỏ lượt', 'Đã bỏ thì ngồi chờ hết vòng. Khi mọi người đều bỏ, ai đánh sau cùng được ra bộ mới. Nếu người đó vừa hết bài, lượt chuyển cho người kế bên.'],
      ['Chặt heo', '3 đôi thông chặt được một con 2. Tứ quý chặt được 2, đôi 2 và 3 đôi thông. 4 đôi thông chặt được hết những bộ đó.'],
      ['Ván đầu, tới trắng', 'Ván đầu ai có 3♠ đánh trước và phải đánh kèm lá đó; ván sau người thắng đánh trước. Vừa chia đã có sảnh rồng, tứ quý heo, 5 đôi thông hoặc 6 đôi là thắng trắng.'],
    ],
    guideTitle: 'Các bộ bài',
    guideHtml: () => `<div class="guide">${GUIDE.map(([h, d, cs]) => `<div class="guide-row hands"><div class="mini-hand" data-hand="${cs.join(',')}"></div><div><b>${h}</b><p>${d}</p></div></div>`).join('')}</div>`,
    rulesText: (R) => [R.mode === 'first' ? 'Có người về nhất là hết ván' : 'Đánh tới khi xếp hạng đủ', R.toi ? 'có tới trắng' : 'không tới trắng', R.chong ? 'được chặt chồng' : 'không chặt chồng', R.timer ? R.timer + ' giây mỗi lượt' : 'không tính giờ'].join(', '),
    setupRules: (R, n, S) => [
      S.sel('mode', 'Kết thúc ván', 'Xếp hạng đủ: đánh tới khi còn một người. Về nhất: hết ván ngay, người khác xếp theo số lá còn lại.', [['full', 'Xếp hạng đủ'], ['first', 'Có người về nhất']], R.mode === 'first' ? 'first' : 'full'),
      S.tog('toi', 'Tới trắng', 'Chia ra sảnh rồng, tứ quý heo, 5 đôi thông hoặc 6 đôi là thắng luôn', R.toi !== false),
      S.tog('chong', 'Chặt chồng', 'Cho chặt đè lên bộ vừa chặt bằng bộ mạnh hơn', R.chong !== false),
      S.sel('timer', 'Thời gian mỗi lượt', 'Hết giờ thì tự bỏ lượt, hoặc đánh lá nhỏ nhất nếu đang đánh trước', [[0, 'Tắt'], [20, '20 giây'], [30, '30 giây']], R.timer == null ? 30 : R.timer),
    ].join(''),
    board, actions,
    turnText: (v, m, W, K) => (v.phase === 'over' ? '' : v.cur === m ? (v.table ? 'Lượt của bạn' : 'Bạn đánh trước') : v.cur >= 0 ? 'Lượt của ' + K.N(v.cur) : ''),
    open: () => false,
    think: (st, p, diff, R) => (st.table ? 550 + R() * 700 : 750 + R() * 800) + (diff === 'expert' ? 150 : 0),
    event, log,
    timer: (st) => {
      if (st.phase !== 'play' || !st.rules.timer || st.cur < 0) return null;
      const P = TT.play.P; if (P && P.seats[st.cur] && P.seats[st.cur].kind === 'bot') return null;
      return { key: 'tl' + st.actionId + ':' + st.cur, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } };
    },
    onSeat: (i, K) => { const s = K.P.seats[i]; const st = K.state; const Q = st.players[i]; const per = s.kind === 'bot' && s.prof ? TT.persById(s.prof.pers) : null; K.toast(s.name + (per ? ' · ' + per.trait + ' · ' + TT.DIFF_NAME[s.prof.diff] : '') + ' · ' + (Q.out ? 'đã về ' + placeName(Q.place, st.players.length) : 'còn ' + Q.hand.length + ' lá')); },
    endTable, endNote: 'Ai hết bài trước đứng trên; người còn bài xếp theo số lá còn lại, ít lá hơn đứng trên.',
  });
})(window);
