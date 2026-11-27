/* Vietnamese text: card labels, public log lines, bot chatter, rule descriptions. */
(function (G) {
  const TT = G.TT;
  TT.DIFF_LABEL = { easy: 'DỄ', normal: 'THƯỜNG', hard: 'KHÓ', expert: 'CHUYÊN GIA' };
  TT.DIFF_NAME = { easy: 'Dễ', normal: 'Thường', hard: 'Khó', expert: 'Chuyên gia' };
  const COL = { r: 'Đỏ', y: 'Vàng', g: 'Lục', b: 'Lam' };
  TT.COLOR_NAME = COL;
  const CCK = { skip: 'Cấm Lượt', rev: 'Đảo Chiều', d2: '+2', wild: 'Đổi Màu', w4: '+4 Đổi Màu', swap: 'Hoán Đổi' };
  function ccLabel(c) {
    if (!c || c.hidden) return 'một lá bài úp';
    if (c.k === 'n') return COL[c.c] + ' ' + c.v;
    if (c.c) return CCK[c.k] + ' ' + COL[c.c];
    return CCK[c.k];
  }
  const CC_DESC = {
    n: 'Lá số. Đánh khi cùng màu hoặc cùng số với lá trên cùng.',
    skip: 'Người kế tiếp mất lượt.',
    rev: 'Đảo chiều vòng chơi. Khi chỉ có 2 người, lá này như Cấm Lượt.',
    d2: 'Người kế tiếp rút 2 lá và mất lượt (hoặc chồng thêm nếu bật luật cộng dồn).',
    wild: 'Đánh lúc nào cũng được. Bạn chọn màu mới.',
    w4: 'Chọn màu mới, người kế tiếp rút 4 lá và mất lượt. Chỉ hợp lệ khi bạn không còn lá cùng màu đang chơi; người kế tiếp có thể thách đấu.',
    swap: 'Lá luật nhà: chọn màu mới và đổi cả bộ bài trên tay với một người.',
  };
  const CC_SHORT = { skip: 'CẤM LƯỢT', rev: 'ĐẢO CHIỀU', d2: '+2 LÁ', wild: 'ĐỔI MÀU', w4: '+4 ĐỔI MÀU', swap: 'HOÁN ĐỔI' };
  function ccShort(c) { return CC_SHORT[c.k] || ''; }
  function ccDesc(c, rules) {
    let d = CC_DESC[c.k] || '';
    if (c.k === 'n' && rules && rules.sevenO && c.v === 7) d += ' Luật 7-0: đổi bài với một người.';
    if (c.k === 'n' && rules && rules.sevenO && c.v === 0) d += ' Luật 7-0: mọi người chuyền bài theo chiều chơi.';
    return d;
  }
  function bcLabel(c) { return !c || c.hidden ? 'một lá bài úp' : TT.bc.cardName(c); }
  // what each card does, in plain words: role = the header word, eff = the short line on the card,
  // like = the familiar card type it plays as
  const BC_CARD = {
    bomb: { role: 'BOM!', eff: 'Rút trúng: thua', how: 'Rút trúng là bị loại, trừ khi có Cuộn Len.', like: 'Lá bom: rút trúng mà không gỡ được là bị loại.' },
    defuse: { role: 'GỠ BOM', eff: 'Cứu khỏi Mèo Bùm', how: 'Cứu bạn khi rút trúng bom. Rồi giấu bom lại.', like: 'Lá gỡ bom: tự dùng khi bạn rút trúng bom, rồi bạn giấu bom lại vào chồng bài.' },
    nope: { role: 'CHẶN', eff: 'Hủy lá vừa đánh', how: 'Đánh bất cứ lúc nào để hủy lá vừa đánh.', like: 'Lá chặn: hủy hành động vừa đánh. Chặn ngược một lá chặn cũng được.' },
    attack: { role: 'TẤN CÔNG', eff: 'Người sau 2 lượt', how: 'Khỏi rút bài. Người kế tiếp chơi 2 lượt.', like: 'Lá tấn công: bạn khỏi rút, người kế tiếp phải chơi 2 lượt.' },
    skip: { role: 'BỎ LƯỢT', eff: 'Khỏi rút bài', how: 'Kết thúc lượt mà không phải rút bài.', like: 'Lá bỏ lượt: kết thúc một lượt mà không rút bài.' },
    favor: { role: 'XIN BÀI', eff: 'Đòi 1 người 1 lá', how: 'Một người phải đưa bạn 1 lá do họ chọn.', like: 'Lá xin bài: một người phải đưa bạn 1 lá, họ tự chọn lá nào.' },
    shuffle: { role: 'XÁO BÀI', eff: 'Trộn chồng bài', how: 'Trộn lại chồng bài rút.', like: 'Lá xáo bài: trộn lại chồng bài rút.' },
    future: { role: 'XEM 3 LÁ', eff: 'Xem trước 3 lá', how: 'Bí mật xem 3 lá trên cùng chồng bài.', like: 'Lá xem trước: bí mật xem 3 lá trên cùng của chồng bài.' },
    cat: { role: 'LÁ MÈO', eff: 'Có đôi mới đánh', how: 'Không dùng một mình. Có 2 lá giống nhau thì đánh đôi để rút ngẫu nhiên 1 lá của người khác.', like: '' },
  };
  function bcCard(c, rules) {
    const b = BC_CARD[c.k]; if (c.k !== 'cat') return b;
    const full = !rules || rules.combos !== 'pairs';
    return Object.assign({}, b, { like: full ? 'Có 3 lá giống nhau thì đánh bộ ba: gọi tên một lá muốn lấy của người khác. Có 5 lá khác loại thì nhặt 1 lá bất kỳ ở chồng bỏ.' : '' });
  }
  function bcDesc(c) { return TT.bc.KINDS[c.k].desc; }
  const BC_PLAY = { attack: 'Vồ Mồi', skip: 'Ngủ Trưa', favor: 'Nũng Nịu', shuffle: 'Lộn Xộn', future: 'Ria Tiên Tri', pair: 'đôi mèo', triple: 'bộ ba mèo', five: 'năm lá khác nhau' };
  function kindName(key) { if (!key) return ''; if (key.startsWith('cat')) return TT.bc.CATS[+key.slice(3)]; return TT.bc.KINDS[key] ? TT.bc.KINDS[key].name : key; }

  // Public log line for an event (never private details), or null to skip.
  function logLine(M, e) {
    const N = (p) => (M.seats[p] ? M.seats[p].name : '?');
    const st = M.state;
    if (M.game === 'cc') {
      switch (e.t) {
        case 'play': { const c = st.cards[e.id]; let s = N(e.p) + ' đánh ' + ccLabel(c); if (!c.c) s += ' → ' + COL[e.color]; return s; }
        case 'draw': return N(e.p) + ' rút ' + e.n + ' lá';
        case 'reshuffle': return 'Hết bài rút: xáo lại chồng bỏ';
        case 'skipped': return N(e.p) + ' mất lượt';
        case 'reverse': return 'Đảo chiều!';
        case 'stack': return 'Cộng dồn: +' + e.n;
        case 'swap': return N(e.a) + ' đổi bài với ' + N(e.b);
        case 'rotate': return 'Mọi người chuyền bài';
        case 'jump': return N(e.p) + ' chen lượt!';
        case 'declare': return N(e.p) + ' báo MỘT LÁ';
        case 'caught': return N(e.p) + ' bắt lỗi ' + N(e.target) + ' quên báo: phạt ' + st.rules.lastPenalty + ' lá';
        case 'challenge': return e.ok ? N(e.p) + ' thách đấu đúng: ' + N(e.target) + ' rút 4' : N(e.p) + ' thách đấu sai: rút 6';
        case 'pass': return N(e.p) + ' bỏ lượt';
        case 'win': return N(e.p) + ' thắng ván!';
      }
      return null;
    }
    switch (e.t) {
      case 'play': {
        if (e.kind === 'pair' || e.kind === 'triple') return N(e.p) + ' đánh ' + BC_PLAY[e.kind] + ' nhắm vào ' + N(e.target) + (e.kind === 'triple' ? ', gọi tên ' + kindName(e.named) : '');
        if (e.kind === 'favor') return N(e.p) + ' đánh Nũng Nịu với ' + N(e.target);
        return N(e.p) + ' đánh ' + BC_PLAY[e.kind];
      }
      case 'nope': return N(e.p) + ' XÙ LÔNG!' + (e.n > 1 ? ' (lần ' + e.n + ')' : '');
      case 'noped': return 'Lá ' + BC_PLAY[e.kind] + ' bị chặn';
      case 'attacked': return N(e.p) + ' phải chơi ' + e.turns + ' lượt';
      case 'shuffled': return 'Chồng bài đã được xáo';
      case 'future': return N(e.p) + ' lén xem 3 lá trên cùng';
      case 'askFavor': return N(e.p) + ' nũng nịu xin bài ' + N(e.target);
      case 'steal': return N(e.to) + ' trộm 1 lá của ' + N(e.from);
      case 'named': return e.hit ? N(e.to) + ' lấy được ' + kindName(st.cards[e.id] ? TT.bc.kindKey(st.cards[e.id]) : e.kind) + ' của ' + N(e.from) : N(e.from) + ' không có lá được gọi tên';
      case 'pickStart': return N(e.p) + ' được nhặt 1 lá ở chồng bỏ';
      case 'empty': return N(e.p) + ' không còn lá nào';
      case 'draw': return N(e.p) + ' rút 1 lá';
      case 'bomb': return N(e.p) + ' rút trúng MÈO BÙM!';
      case 'defuse': return N(e.p) + ' dỗ mèo bằng Cuộn Len';
      case 'boom': return N(e.p) + ' bị loại!';
      case 'placed': return N(e.p) + ' lén nhét Mèo Bùm lại vào chồng bài';
      case 'give': return N(e.from) + ' đưa 1 lá cho ' + N(e.to);
      case 'pick': return N(e.p) + ' nhặt 1 lá từ chồng bỏ';
      case 'win': return N(e.p) + ' sống sót cuối cùng!';
    }
    return null;
  }

  // Bot chatter. Short, original, family-friendly.
  const CHAT = {
    miso: {
      start: ['Chơi chậm mà chắc nha.', 'Mình sẽ cẩn thận đó.'], action: ['Xin lỗi trước nha.', 'Bất đắc dĩ thôi...'], hit: ['Ối, nhẹ tay chút!', 'Biết ngay mà...'],
      last: ['Một lá thôi! Mình báo rồi nhé.'], win: ['Cẩn thận vẫn hơn!', 'Ván này êm ghê.'], lose: ['Lần sau mình kỹ hơn.'], saved: ['Phù... hú hồn.'], nope: ['Khoan đã!'], boom: ['Mình... đi trước nha.'],
    },
    mochi: {
      start: ['Bài đẹp thì để dành.', 'Mochi giữ bài kỹ lắm!'], action: ['Tiếc ghê, nhưng thôi đánh.'], hit: ['Thêm bài cho Mochi giữ!', 'Hehe, càng nhiều càng vui.'],
      last: ['Còn đúng một lá cưng!'], win: ['Giữ bài đúng lúc là thắng!'], lose: ['Để dành hơi lâu rồi...'], saved: ['May có cuộn len cất kỹ.'], nope: ['Không cho đâu!'], boom: ['Bùm mất rồi...'],
    },
    pixel: {
      start: ['Đã tính trước 3 nước.', 'Bắt đầu phân tích.'], action: ['Theo đúng kế hoạch.', 'Nước này tối ưu.'], hit: ['Biến số ngoài dự kiến.', 'Ghi nhận.'],
      last: ['Một lá. Xác suất thắng: cao.'], win: ['Kết quả như dự tính.'], lose: ['Cần chỉnh lại mô hình.'], saved: ['Đã tính tới tình huống này.'], nope: ['Phản đối!'], boom: ['Lỗi tính toán...'],
    },
    tofu: {
      start: ['Ai đụng là Tofu đáp trả!'], action: ['Nhận lấy nè!', 'Trả đũa nha!'], hit: ['Được lắm, chờ đó!', 'Nhớ mặt rồi nha!'],
      last: ['MỘT LÁ! Ai cản nổi?'], win: ['Phản công thành công!'], lose: ['Ván sau phục thù!'], saved: ['Chưa hạ được Tofu đâu!'], nope: ['XÙ LÔNG!', 'Đừng hòng!'], boom: ['Grừ... bùm!'],
    },
    nori: {
      start: ['Hôm nay Nori chơi kiểu mới!', 'Đoán xem Nori nghĩ gì?'], action: ['Bất ngờ chưa!', 'Tùy hứng thôi~'], hit: ['Ơ kìa?', 'Vui mà!'],
      last: ['Một lá... hay là hai?'], win: ['Nori cũng không ngờ!'], lose: ['Hihi, vẫn vui.'], saved: ['Ủa, sống rồi?'], nope: ['Không thích đó!'], boom: ['Bùm~ hay quá!'],
    },
    boba: {
      start: ['Bài chức năng là chân ái!'], action: ['Combo tới đây!', 'Đánh lá hay nhất!'], hit: ['Cũng được, lá chức năng đâu rồi...'],
      last: ['Một lá! Mà phải lá chức năng!'], win: ['Combo đẹp quá!'], lose: ['Thiếu mỗi một lá đẹp...'], saved: ['Cuộn len cũng là lá chức năng!'], nope: ['Xù Lông, lá yêu thích!'], boom: ['Ôi combo của mình...'],
    },
  };
  function chat(pers, kind, rand) { const P = CHAT[pers]; if (!P || !P[kind]) return null; const a = P[kind]; return a[Math.floor((rand ? rand() : Math.random()) * a.length)]; }

  const CC_RULES = [
    { k: 'challenge', name: 'Thách đấu +4', desc: 'Người bị +4 có thể nghi đánh sai. Đúng: người đánh rút 4. Sai: người thách rút 6.' },
    { k: 'stack2', name: 'Cộng dồn +2', desc: 'Đỡ +2 bằng một +2 khác, người cuối cùng rút hết.' },
    { k: 'stack4', name: 'Cộng dồn +4', desc: 'Đỡ +4 bằng +4. Bật luật này sẽ tắt Thách đấu +4.' },
    { k: 'stackMix', name: 'Cộng dồn chéo', desc: 'Cho phép +2 và +4 đỡ lẫn nhau (+2 phải đúng màu đang chơi). Tự bật cả hai luật cộng dồn.' },
    { k: 'jumpIn', name: 'Chen lượt', desc: 'Có lá giống hệt lá trên cùng (cùng màu, cùng số/loại) thì được đánh chen ngay, kể cả khi chưa tới lượt.' },
    { k: 'sevenO', name: 'Luật 7-0', desc: 'Đánh 7: đổi bài với người bạn chọn. Đánh 0: mọi người chuyền bài theo chiều chơi.' },
    { k: 'swapCards', name: 'Lá Hoán Đổi', desc: 'Thêm 2 lá Hoán Đổi: đổi màu và đổi cả tay bài với một người.' },
    { k: 'drawUntil', name: 'Rút tới khi đánh được', desc: 'Khi phải rút, cứ rút đến khi có lá đánh được.' },
  ];
  const CC_PRESETS = {
    classic: { challenge: true, stack2: false, stack4: false, stackMix: false, jumpIn: false, sevenO: false, swapCards: false, drawUntil: false, timeLimit: 0, lastPenalty: 2, handSize: 7 },
    party: { challenge: false, stack2: true, stack4: true, stackMix: false, jumpIn: true, sevenO: true, swapCards: true, drawUntil: false, timeLimit: 0, lastPenalty: 2, handSize: 7 },
  };

  const HOWTO = {
    cc: [
      ['Mục tiêu', 'Đánh hết bài trên tay trước mọi người.'],
      ['Đánh bài', 'Lá phải cùng màu hoặc cùng số/biểu tượng với lá trên cùng. Lá Đổi Màu đánh lúc nào cũng được.'],
      ['Không đánh được?', 'Bấm chồng bài để rút. Nếu lá vừa rút đánh được, bạn có thể đánh luôn hoặc bỏ lượt.'],
      ['Báo một lá', 'Khi đánh xuống còn 1 lá, bấm MỘT LÁ trước khi đánh. Quên báo mà bị bắt thì bị phạt rút bài.'],
      ['+4 Đổi Màu', 'Chỉ đúng luật khi bạn không còn lá nào cùng màu đang chơi. Người kế tiếp có thể thách đấu.'],
      ['Điều khiển', 'Chạm để chọn, chạm lần nữa để đánh. Kéo lá lên bàn để đánh, kéo ngang để sắp xếp. Giữ lâu hoặc rê chuột để phóng to.'],
    ],
    bc: [
      ['Mục tiêu', 'Là người cuối cùng chưa bị Mèo Bùm. Trong chồng bài luôn có (số người còn lại − 1) lá Mèo Bùm.'],
      ['Một lượt', 'Đánh bao nhiêu lá tùy ý (hoặc không đánh), rồi rút 1 lá để kết thúc lượt.'],
      ['Mèo Bùm & Cuộn Len', 'Rút trúng Mèo Bùm mà có Cuộn Len thì được cứu, rồi bí mật nhét Mèo Bùm lại vào chồng bài ở chỗ bạn chọn.'],
      ['Xù Lông', 'Mỗi khi ai đó đánh bài, mọi người có vài giây để Xù Lông chặn lại. Xù Lông có thể bị Xù Lông ngược.'],
      ['Lá mèo', 'Lá mèo không dùng một mình. Có 2 lá giống nhau thì đánh đôi để rút ngẫu nhiên 1 lá của người khác. Có 3 lá giống nhau thì đánh bộ ba và gọi tên lá muốn lấy. Có 5 lá khác loại thì nhặt 1 lá ở chồng bỏ.'],
      ['Điều khiển', 'Chạm để chọn một hoặc nhiều lá, rồi bấm nút Đánh. Bấm chồng bài để rút.'],
    ],
    pk: [
      ['Mục tiêu', 'Ăn chip của người khác. Hết số ván thì ai nhiều chip nhất thắng; ai hết chip thì ra ngoài xem.'],
      ['Một ván', 'Mỗi người có 2 lá riêng. Trên bàn lật dần 5 lá chung (3 lá, rồi 1 lá, rồi 1 lá). Ghép 5 lá tốt nhất từ 7 lá đó.'],
      ['Mù', 'Hai người bên trái nút D bỏ mù nhỏ và mù lớn trước khi chia, để hũ luôn có tiền. Mù có thể tăng dần.'],
      ['Mỗi vòng cược', 'Bỏ bài, Xem (khi chưa ai cược), Theo (bằng mức đang cược), Tố (nâng mức cược) hoặc Tất tay.'],
      ['Lật bài', 'Còn từ 2 người tới cuối thì lật bài so. Tay mạnh nhất ăn hũ; tất tay mà thiếu thì chỉ ăn phần hũ mình góp tới.'],
      ['Chung một máy', 'Màn che hiện ra mỗi lượt để chỉ người tới lượt xem bài của mình.'],
    ],
    xd: [
      ['Mục tiêu', 'Ăn tiền nhà cái. Hết số vòng thì ai nhiều chip nhất thắng.'],
      ['Điểm', '2–9 tính theo số, 10 J Q K tính 10. Át tính 1, 10 hoặc 11 khi có 2 lá; 1 hoặc 10 khi có 3 lá; 1 khi có 4–5 lá.'],
      ['Một vòng', 'Mọi người đặt cược cùng lúc, mỗi người nhận 2 lá. Lần lượt Rút thêm hoặc Dằn (dừng). Quá 21 điểm là quắc.'],
      ['Đủ tuổi', 'Người chơi phải có từ 16 điểm mới đủ tuổi, nhà cái từ 15. Dằn khi non thì thua người đủ tuổi.'],
      ['Bài đặc biệt', 'Xì bàng (2 Át), Xì dách (Át + 10/J/Q/K), Ngũ linh (5 lá không quá 21). Ăn gấp đôi. Xì bàng, xì dách lật ngay khi chia.'],
      ['Nhà cái', 'Rút sau cùng. Đủ tuổi thì được xét từng người hoặc xét hết. Nhà cái đổi người mỗi vòng (tuỳ luật).'],
    ],
    ww: [
      ['Mục tiêu', 'Phe làng treo cổ hết Ma sói. Phe sói thắng khi số sói bằng số người còn lại. Đôi tình nhân khác phe thắng khi chỉ còn hai người.'],
      ['Ban đêm', 'Cả làng nhắm mắt. Sói chọn người để cắn, Bảo vệ che một người, Tiên tri soi một người, đêm đầu Thần tình yêu ghép đôi. Sau đó Phù thuỷ biết ai bị cắn và có thể cứu hoặc đầu độc.'],
      ['Ban ngày', 'Trời sáng, ứng dụng báo ai chết. Mọi người thảo luận: nghi ai, tin ai, nhận mình là ai. Hết giờ hoặc khi cả làng sẵn sàng thì bỏ phiếu.'],
      ['Bỏ phiếu', 'Ai nhiều phiếu nhất bị treo cổ. Hoà phiếu thì không ai bị treo. Thằng ngốc bị treo thì được sống nhưng mất phiếu.'],
      ['Chủ phòng chọn vai', 'Ở phần Luật chơi, chủ phòng tăng giảm từng vai hoặc để theo gợi ý theo số người. Còn lại là Dân làng.'],
      ['Chung một máy', 'Đầu ván chuyền máy cho từng người xem vai. Ban đêm màn che hiện cho người có chức năng. Ban ngày mọi người nói chuyện trực tiếp, bỏ phiếu lần lượt.'],
    ],
  };

  TT.text = { ccLabel, ccDesc, ccShort, bcLabel, bcDesc, bcCard, BC_CARD, kindName, logLine, chat, CC_RULES, CC_PRESETS, HOWTO, BC_PLAY };
})(window);
