/* Xí ngầu nói dối: board, bid picker, reveal and guide. Dice are drawn here as inline SVG. */
(function (G) {
  const TT = G.TT;
  const E = () => TT.ld;
  // ---- dice art: rounded ivory die with slate pips; the 1 is a red ringed pip (it is the wild face) ----
  const PIPS = { 1: [[20, 20]], 2: [[11, 11], [29, 29]], 3: [[11, 11], [20, 20], [29, 29]], 4: [[11, 11], [29, 11], [11, 29], [29, 29]], 5: [[11, 11], [29, 11], [20, 20], [11, 29], [29, 29]], 6: [[11, 11], [29, 11], [11, 20], [29, 20], [11, 29], [29, 29]] };
  function die(face, px, cls) {
    const f = face | 0;
    let inner;
    if (!f) inner = '<rect class="ld-db" x="2" y="2" width="36" height="36" rx="10"/><path class="ld-mk" d="M20 11 L29 20 L20 29 L11 20 Z"/><circle class="ld-mk2" cx="20" cy="20" r="3"/>';
    else if (f === 1) inner = '<rect class="ld-db" x="2" y="2" width="36" height="36" rx="10"/><circle class="ld-ring" cx="20" cy="20" r="9"/><circle class="ld-pip one" cx="20" cy="20" r="5.5"/>';
    else inner = '<rect class="ld-db" x="2" y="2" width="36" height="36" rx="10"/>' + PIPS[f].map(([x, y]) => `<circle class="ld-pip" cx="${x}" cy="${y}" r="3.6"/>`).join('');
    return `<svg class="ld-die ${f ? 'f' + f : 'hid'} ${cls || ''}" viewBox="0 0 40 40" width="${px}" height="${px}" role="img" aria-label="${f ? 'mặt ' + f : 'úp'}">${inner}</svg>`;
  }
  const FACE = ['', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu'];
  const bidTxt = (b) => b.q + ' × mặt ' + b.f;
  const liveTotal = (v) => v.players.reduce((a, P) => a + (P.out ? 0 : P.left), 0);

  function board(v, K) {
    const Z = K.sizes(); const P = K.P; const n = v.players.length; const meS = P.covered ? -1 : P.viewer; const base = meS >= 0 ? meS : 0;
    const rev = v.rev || null; const wild = v.rules.wild;
    const order = []; for (let k = 1; k <= n; k++) { const i = (base + k) % n; if (i !== meS) order.push(i); }
    const dSmall = Z.small ? 13 : 17;
    const hitCls = (d) => (rev ? (E().matches(d, rev.bid.f, wild) ? 'hit' : 'miss') : '');
    const myBid = (i) => { const bs = (v.bids || []).filter((b) => b.p === i); return bs.length ? bs[bs.length - 1] : null; };
    const seat = (i, pos) => {
      const Q = v.players[i]; const lb = !rev ? myBid(i) : null;
      const shown = rev ? (rev.dice[i] || []) : Q.dice;
      const dice = Q.out && !(rev && shown.length) ? '<span class="ld-outtxt">Hết xúc xắc</span>' : shown.map((d) => die(d === '??' ? 0 : d, dSmall, hitCls(d))).join('');
      const delta = rev ? (rev.loser === i ? '<span class="ld-delta lost">−1</span>' : rev.gainer === i ? '<span class="ld-delta won">+1</span>' : '') : '';
      const isBidder = v.bid && v.bid.p === i && !rev; const wasBidder = rev && rev.bid.p === i; const caller = rev && rev.caller === i;
      return `<div class="pseat ld-seat ${i === v.cur ? 'turn' : ''} ${isBidder || wasBidder ? 'ld-bidder' : ''} ${Q.out && !rev ? 'dim' : ''}" data-seat="${i}" style="left:${pos.x}%;top:${pos.y}%">
        <div class="ps-head">${K.avSlot(i, Z.small ? 26 : 34)}<div class="ps-id"><b>${K.esc(K.N(i))}</b><span class="ld-left">${Q.out ? 'Đã rời bàn' : Q.left + ' viên'}</span></div></div>
        <div class="ld-row">${dice}</div>${delta}
        ${lb ? `<div class="ld-said">${lb.q} × ${die(lb.f, 13)}</div>` : ''}${caller ? `<div class="ld-said call">${rev.kind === 'exact' ? 'Đúng phóc!' : 'Xạo!'}</div>` : ''}</div>`;
    };
    const others = order.map((i, k) => seat(i, K.ovalPos(order.length, k, Z.small))).join('');
    const big = Z.small ? 40 : 56;
    let center;
    const b = rev ? rev.bid : v.bid;
    if (b) {
      let sub;
      if (rev) {
        const ok = rev.kind === 'exact' ? rev.hit : rev.truth;
        const verdict = rev.kind === 'exact' ? (rev.hit ? 'Đúng phóc!' : 'Trật rồi!') : rev.truth ? 'Thật đấy!' : 'Xạo thật!';
        sub = `<div class="ld-count ${ok ? 'ok' : 'bad'}">Có <b>${rev.count}</b> viên${wild && rev.bid.f !== 1 ? ' (tính cả mặt 1)' : ''} · ${verdict}</div>`;
      } else sub = `<small>${K.esc(K.N(b.p))} tố · trên bàn ${liveTotal(v)} viên</small>`;
      center = `<div class="pcenter ld-center"><div class="ld-bid"><span class="ld-q">${b.q}</span><span class="ld-x">×</span>${die(b.f, big, rev ? 'hit' : '')}</div>${sub}</div>`;
    } else {
      center = `<div class="pcenter ld-center"><div class="ld-cup">${die(0, Z.small ? 30 : 40)}${die(0, Z.small ? 30 : 40)}${die(0, Z.small ? 30 : 40)}</div><div class="ppot">Vòng ${v.round}<small>${v.phase === 'over' ? 'Ván đã kết thúc' : (v.cur >= 0 ? K.esc(K.N(v.cur)) + ' tố trước' : '') + ' · trên bàn ' + liveTotal(v) + ' viên'}${wild ? ' · mặt 1 là mặt đại' : ''}</small></div></div>`;
    }
    let mine = '';
    if (meS >= 0) {
      const Q = v.players[meS]; const shown = rev ? (rev.dice[meS] || []) : Q.dice;
      let hint = '';
      if (!rev && v.bid && !Q.out && Q.dice.length && Q.dice[0] !== '??') { const c = E().countFace(Q.dice, v.bid.f, wild); hint = `<span class="hn">Bạn góp ${c} viên cho mặt ${v.bid.f}</span>`; }
      const delta = rev ? (rev.loser === meS ? '<span class="lost">−1 viên</span>' : rev.gainer === meS ? '<span class="won">+1 viên</span>' : '') : '';
      mine = `<div class="pme ld-me ${meS === v.cur ? 'turn' : ''}" data-seat="${meS}"><div class="pme-cards ld-mine">${Q.out && !shown.length ? '<span class="dim">Bạn đã hết xúc xắc, đang xem</span>' : shown.map((d) => die(d === '??' ? 0 : d, Z.small ? 34 : 44, hitCls(d))).join('')}</div>
        <div class="pme-info"><b>${K.esc(K.N(meS))}</b><span class="ld-left">${Q.out ? 'đã rời bàn' : Q.left + ' viên'}</span>${hint}${delta}</div></div>`;
    }
    return `<div class="poval ld-oval">${others}${center}</div>${mine}`;
  }

  function actions(v, m, mine, btn, A, K) {
    if (!mine || v.cur !== m) return '';
    const wild = v.rules.wild; const total = liveTotal(v); const b = v.bid; const L = E();
    const legal = (q, f) => L.isRaise(b, q, f, wild, total);
    const qOk = (q) => [1, 2, 3, 4, 5, 6].some((f) => legal(q, f));
    let lo = 0; for (let q = 1; q <= total; q++) if (qOk(q)) { lo = q; break; }
    const U = K.ui; const key = v.actionId + ':' + m;
    if (U.key !== key) {
      U.key = key; U.q = b ? Math.max(lo, b.q) : Math.max(1, Math.min(total, Math.round(total / 6)));
      while (U.q < total && !qOk(U.q)) U.q++;
      U.f = null;
    }
    if (lo) {
      U.q = Math.max(lo, Math.min(total, U.q));
      if (!U.f || !legal(U.q, U.f)) {
        const myD = v.players[m].dice.filter((d) => typeof d === 'number');
        const fs = [6, 5, 4, 3, 2, 1].filter((f) => legal(U.q, f)).sort((x, y) => L.countFace(myD, y, wild) - L.countFace(myD, x, wild));
        U.f = fs.length ? fs[0] : null;
      }
      const box = document.createElement('div'); box.className = 'ld-pick';
      box.innerHTML = `<div class="ld-step"><button class="chip ld-minus" aria-label="Bớt một" ${U.q <= lo ? 'disabled' : ''}>−</button><b class="ld-qv">${U.q}</b><button class="chip ld-plus" aria-label="Thêm một" ${U.q >= total ? 'disabled' : ''}>+</button><span class="ld-x">×</span></div>
        <div class="ld-faces">${[1, 2, 3, 4, 5, 6].map((f) => `<button class="chip ld-face ${U.f === f ? 'on' : ''}" data-f="${f}" ${legal(U.q, f) ? '' : 'disabled'} aria-label="Mặt ${f}">${die(f, 26)}</button>`).join('')}</div>`;
      const go = (fn) => () => { if (!K.myMove()) return; fn(); K.sfx('select'); K.render(); };
      box.querySelector('.ld-minus').onclick = go(() => { let q = U.q - 1; while (q > lo && !qOk(q)) q--; U.q = Math.max(lo, q); });
      box.querySelector('.ld-plus').onclick = go(() => { let q = U.q + 1; while (q < total && !qOk(q)) q++; U.q = Math.min(total, q); });
      box.querySelectorAll('.ld-face').forEach((el) => (el.onclick = go(() => { U.f = +el.dataset.f; })));
      A.appendChild(box);
    }
    const can = lo && U.f && legal(U.q, U.f);
    btn(can ? 'Tố ' + U.q + ' × ' + U.f : 'Tố', 'primary', () => K.act({ type: 'bid', p: m, q: U.q, f: U.f }), !can);
    btn('Xạo!', 'danger', () => K.act({ type: 'call', p: m }), !b);
    if (v.rules.exact) btn('Đúng phóc', 'ok', () => K.act({ type: 'exact', p: m }), !b);
    if (!b) return 'Bạn mở vòng: đoán số viên của một mặt trên cả bàn' + (wild ? ' (không mở bằng mặt 1).' : '.');
    if (!lo) return 'Không thể tố cao hơn ' + bidTxt(b) + ': hô Xạo' + (v.rules.exact ? ' hoặc Đúng phóc.' : '.');
    return K.N(b.p) + ' tố ' + bidTxt(b) + '. Tố cao hơn hay hô Xạo?';
  }

  function event(e, prev, K) {
    if (e.t === 'round') { if (K.P.hold) setTimeout(() => K.sfx('shuffle'), K.fast() ? 900 : 1800); else K.sfx('shuffle'); return 0; }
    if (e.t === 'bid') { K.sfx('place'); return 0; }
    if (e.t === 'call') { K.sfx('select'); return 0; }
    if (e.t === 'timeout') { K.toast(K.N(e.p) + ' hết giờ: ' + (e.auto === 'bid' ? 'tự tố mức thấp nhất' : 'tự hô Xạo')); return 0; }
    if (e.t === 'out') { K.toast(K.N(e.p) + ' hết xúc xắc'); return 0; }
    if (e.t === 'reveal') {
      K.sfx('peek');
      const vw = K.P.covered ? -1 : K.P.viewer;
      const d = K.clone(prev.redacted ? prev : E().view(prev, vw));
      d.players.forEach((Q, i) => { Q.dice = (e.dice[i] || []).slice(); });
      d.cur = -1; d.rev = K.clone(e); d.bid = e.bid;
      const loser = e.loser >= 0 ? K.N(e.loser) + ' mất một viên' : '';
      if (e.kind === 'exact') K.banner(e.hit ? 'ĐÚNG PHÓC!' : 'TRẬT RỒI!', e.hit ? '#5ad19a' : '#ff8a4c', e.hit ? K.N(e.caller) + ' được thêm một viên' : loser);
      else K.banner(e.truth ? 'THẬT ĐẤY!' : 'XẠO THẬT!', e.truth ? '#7fd8ff' : '#ff8a4c', 'Có ' + e.count + ' viên mặt ' + e.bid.f + ' · ' + loser);
      return K.hold(d, K.fast() ? 1900 : 3800);
    }
    return 0;
  }

  function log(e, K) {
    const N = K.N;
    switch (e.t) {
      case 'round': return 'Vòng ' + e.n + ': lắc xúc xắc, ' + N(e.starter) + ' tố trước';
      case 'bid': return N(e.p) + ' tố ' + bidTxt(e);
      case 'call': return N(e.p) + (e.kind === 'exact' ? ' hô “Đúng phóc!”' : ' hô “Xạo!”') + ' với ' + bidTxt(e.bid);
      case 'reveal': return 'Lật: có ' + e.count + ' viên mặt ' + e.bid.f + (e.wild && e.bid.f !== 1 ? ' (tính cả mặt 1)' : '');
      case 'lose': return N(e.p) + ' mất một viên, còn ' + e.left;
      case 'gain': return e.got ? N(e.p) + ' được thêm một viên, còn ' + e.left : N(e.p) + ' đúng phóc, giữ nguyên ' + e.left + ' viên';
      case 'out': return N(e.p) + ' hết xúc xắc, rời bàn';
      case 'timeout': return N(e.p) + ' hết giờ';
      case 'over': return N(e.winner) + ' thắng ván';
      default: return '';
    }
  }

  const DIFF = () => TT.DIFF_NAME || {};
  TT.play.register('ld', {
    name: 'Xí ngầu nói dối', blurb: 'Tố số xúc xắc, bắt bài kẻ xạo', seats: 4, theme: 'felt', music: 'menu',
    howto: [
      ['Mục tiêu', 'Mỗi người có một bộ xúc xắc lắc kín, chỉ mình mình xem được. Thua một lần bắt bài là mất một viên. Hết xúc xắc thì rời bàn; người cuối cùng còn xúc xắc thắng.'],
      ['Tố', 'Tới lượt, bạn đoán về cả bàn: “trên bàn có ít nhất 4 viên mặt 5”. Người sau phải tố cao hơn: cùng mặt nhưng nhiều viên hơn, cùng số viên nhưng mặt lớn hơn, hoặc nhiều viên hơn với mặt nào cũng được.'],
      ['Xạo!', 'Thay vì tố, bạn có thể hô “Xạo!” với mức vừa tố. Cả bàn lật xúc xắc ra đếm: ít hơn mức tố thì người tố mất một viên, đủ hoặc dư thì người hô mất một viên. Người thua tố trước ở vòng sau.'],
      ['Mặt 1 là mặt đại', 'Khi bật luật này, mặt 1 được tính là mặt nào cũng được. Không được mở vòng bằng mặt 1. Muốn chuyển sang tố mặt 1 chỉ cần một nửa số viên (làm tròn lên); muốn rời mặt 1 phải tố gấp đôi cộng một.'],
      ['Đúng phóc', 'Luật thêm (tuỳ chọn): thay vì hô Xạo, bạn hô “Đúng phóc” nếu tin số viên đúng y mức tố. Trúng thì bạn được thêm một viên (không quá số ban đầu), trật thì bạn mất một viên.'],
      ['Đồng hồ', 'Nếu bật giờ mỗi lượt, hết giờ mà chưa chọn thì bạn tự tố mức thấp nhất được phép; không tố cao hơn được nữa thì tự hô Xạo.'],
    ],
    guideTitle: 'Cách tính xác suất',
    guideHtml() {
      return `<div class="guide ld-guide">
        <div class="ld-g"><div class="ld-grow">${die(2, 30)}${die(5, 30)}${die(5, 30)}${die(1, 30)}${die(6, 30)}</div><p><b>Đếm phần của mình trước.</b> Ví dụ bạn có 2, 5, 5, 1, 6 và mặt 1 là mặt đại: bạn chắc chắn góp 3 viên cho mặt 5 (hai viên 5 và viên 1).</p></div>
        <div class="ld-g"><p><b>Đoán phần người khác.</b> Mỗi viên chưa thấy ra một mặt cụ thể với cơ hội 1/6. Khi mặt 1 là mặt đại, cơ hội thành 1/3 cho các mặt 2–6 (vì viên 1 cũng tính), còn mặt 1 vẫn là 1/6.</p></div>
        <div class="ld-g"><p><b>Con số hay dùng:</b> mức “hợp lý” ≈ phần của bạn + số viên chưa thấy × 1/3 (có mặt đại) hoặc × 1/6 (không có). 15 viên chưa thấy với mặt đại ≈ 5 viên nữa.</p></div>
        <div class="ld-g"><p><b>Khi nào hô Xạo:</b> mức tố cao hơn mức hợp lý từ 2 viên trở lên thường là đáng hô. Tố sát mức hợp lý thì an toàn; tố vượt thì người sau dễ bắt.</p></div>
        <div class="ld-g"><div class="ld-grow">${die(1, 30)}<span class="ld-arrow">→</span>${die(4, 30)}</div><p><b>Chuyển qua lại mặt 1:</b> từ 5 × mặt 4 sang mặt 1 chỉ cần 3 × mặt 1; từ 3 × mặt 1 sang mặt khác phải 7 viên trở lên. Vòng mới không được mở bằng mặt 1.</p></div>
        <div class="ld-g"><p><b>Đọc người khác:</b> ai đổi hẳn sang một mặt mới thường đang có mặt đó. Nhưng cẩn thận: người giỏi cũng hay tố mặt mình không có để lừa.</p></div>
        <div class="ld-g"><p><b>Đúng phóc</b> chỉ đáng khi mức tố sát đúng mức hợp lý và bạn đang thiếu xúc xắc: trúng y số khó hơn nhiều so với đoán “đủ” hay “thiếu”.</p></div></div>`;
    },
    rulesText(R) { return R.dice + ' xúc xắc mỗi người' + (R.wild ? ', mặt 1 là mặt đại' : ', mặt 1 tính thường') + (R.exact ? ', có Đúng phóc' : '') + (R.timer ? ', ' + R.timer + ' giây mỗi lượt' : ', không giới hạn giờ'); },
    setupRules(R, n, S) {
      const N = E().normRules(R, n);
      return S.sel('dice', 'Số xúc xắc mỗi người', 'Ít xúc xắc thì ván nhanh hơn', [[3, '3 viên'], [4, '4 viên'], [5, '5 viên'], [6, '6 viên']], N.dice)
        + S.tog('wild', 'Mặt 1 là mặt đại', 'Mặt 1 tính như mặt nào cũng được; không mở vòng bằng mặt 1', N.wild)
        + S.tog('exact', 'Đúng phóc', 'Được hô “đúng y số”: trúng thì thêm một viên, trật thì mất một viên', N.exact)
        + S.sel('timer', 'Giờ mỗi lượt', 'Hết giờ thì tự tố mức thấp nhất hoặc hô Xạo', [[0, 'Tắt'], [20, '20 giây'], [30, '30 giây']], N.timer);
    },
    board, actions,
    turnText(v, m, W, K) {
      if (K.P.hold) return 'Lật xúc xắc';
      if (v.cur === m) return v.bid ? 'Lượt của bạn: tố hay hô Xạo?' : 'Lượt của bạn: mở vòng ' + v.round;
      return v.cur >= 0 ? 'Lượt của ' + K.N(v.cur) : '';
    },
    open(st) { return st.phase === 'over'; },
    think(st, p, diff, R) { return 800 + R() * 1100 + (st.bid ? 200 : 0); },
    event, log,
    timer(st) { return st.phase === 'bid' && st.rules.timer ? { key: 'ld' + st.actionId, ms: st.rules.timer * 1000, action: { type: 'timeout', p: -1 } } : null; },
    onSeat(i, K) {
      const s = K.P.seats[i]; const st = K.state; const per = s.kind === 'bot' && s.prof ? TT.persById(s.prof.pers) : null;
      K.toast(s.name + (per ? ' · ' + per.trait + ' · ' + DIFF()[s.prof.diff] : '') + ' · ' + (st.players[i].out ? 'đã rời bàn' : st.players[i].left + ' viên'));
    },
    endTable(st, K) {
      const order = st.result ? st.result.order : st.players.map((_, i) => i);
      return `<table class="stats"><tr><th>Hạng</th><th>Người chơi</th><th>Xúc xắc còn</th></tr>${order.map((i, k) => { const s = K.P.seats[i]; return `<tr class="${i === st.winner ? 'win' : ''}"><td>${k + 1}</td><td>${K.esc(K.N(i))}${s && s.kind === 'bot' && s.prof ? ` <small>${DIFF()[s.prof.diff] || ''}</small>` : ''}</td><td>${st.players[i].left ? st.players[i].left + ' viên' : 'Hết'}</td></tr>`; }).join('')}</table>`;
    },
    endNote: 'Xếp hạng theo số xúc xắc còn lại.',
  });
  TT.ldArt = { die };
})(window);
