/* TableTogether coins ("xu"): play money only, never bought or cashed out, no random rewards.
   Pure rules, no DOM and no storage: the server keeps balances and calls these functions.
   Same numbers as the artifact's coins.js:

   - A new player gets START once. No free top-ups: a player at 0 earns coins back with the daily
     check-in or by winning.
   - A room has a stake tier. Giao hữu is free practice with no reward.
   - Ranked games (Color Clash, Boom Cats, Tiến lên, Nối từ, Xí ngầu nói dối): every human pays the fee.
     1st gets fee x winMult(n), 2nd gets the fee back (3+ players), everyone else gets REFUND of it back.
   - Team game (Ma sói): the winning side gets fee x TEAM, the losing side REFUND. A stopped game refunds in full.
   - Chip games (Poker, Xì dách): xu are the chips. You buy in for the tier's buy-in and cash out what you hold,
     never less than FLOOR of the buy-in.
   - Leaving a paid game early: chip games cash out what you hold (at least the floor), others get REFUND.
   - Daily check-in: once per day (Vietnam time). CHECKIN_BASE, plus CHECKIN_STEP for each earlier check-in
     up to the 7th. Missing a day pauses the bonus; it never resets.
   - Cosmetics have fixed prices. */
(function (G) {
  const TT = G.TT = G.TT || {};

  const START = 1000;
  const TIERS = [
    { id: 'free', name: 'Giao hữu', fee: 0, buy: 0 },
    { id: 'bronze', name: 'Đồng', fee: 50, buy: 200 },
    { id: 'silver', name: 'Bạc', fee: 200, buy: 800 },
    { id: 'gold', name: 'Vàng', fee: 1000, buy: 4000 },
  ];
  const REFUND = 0.3; const EDGE = 0.05; const TEAM = 1.4; const FLOOR = 0.2;
  const CHIP = { pk: 1, xd: 1 };
  const CHECKIN_BASE = 100; const CHECKIN_STEP = 25; const CHECKIN_DAYS = 7; // 1st: 100 ... 7th and later: 250
  const TZ_OFFSET_MIN = 7 * 60; // check-in days roll over at midnight Vietnam/Bangkok time

  // fixed-price cosmetics; keys match the client's art and theme tables
  const SHOP = [
    { key: 'av:astro', kind: 'avatar', id: 'astro', name: 'Mèo Phi Hành', price: 300 },
    { key: 'av:party', kind: 'avatar', id: 'party', name: 'Mèo Tiệc Tùng', price: 500 },
    { key: 'av:wizard', kind: 'avatar', id: 'wizard', name: 'Mèo Phù Thủy', price: 500 },
    { key: 'av:shades', kind: 'avatar', id: 'shades', name: 'Mèo Ngầu', price: 800 },
    { key: 'back:crimson', kind: 'back', id: 'crimson', name: 'Lưng bài Nhung Đỏ', price: 400 },
    { key: 'back:forest', kind: 'back', id: 'forest', name: 'Lưng bài Rừng Rêu', price: 600 },
    { key: 'back:void', kind: 'back', id: 'void', name: 'Lưng bài Hư Không', price: 600 },
    { key: 'back:gold', kind: 'back', id: 'gold', name: 'Lưng bài Hoàng Kim', price: 1500 },
    { key: 'th:dusk', kind: 'theme', id: 'dusk', name: 'Nền bàn Hoàng Hôn', price: 500 },
    { key: 'th:arcade', kind: 'theme', id: 'arcade', name: 'Nền bàn Máy Thùng', price: 500 },
  ];

  const tier = (id) => TIERS.find((t) => t.id === id) || TIERS[0];
  const item = (key) => SHOP.find((s) => s.key === key) || null;

  const isChip = (game) => !!CHIP[game];
  // what a human pays to sit down: the buy-in at chip games, the fee elsewhere
  const entry = (game, tierId) => { const t = tier(tierId); return CHIP[game] ? t.buy : t.fee; };
  // a paid chip table plays with the buy-in as chips, and blinds or bets scaled to it
  function tableRules(game, tierId) {
    const t = tier(tierId); if (!t.buy) return {};
    if (game === 'pk') return { stack: t.buy, bb: t.buy / 50, sb: t.buy / 100 };
    if (game === 'xd') return { stack: t.buy, minBet: t.buy / 40, maxBet: t.buy / 8 };
    return {};
  }
  // winner's multiple of the fee in a ranked game of n seats (about a 5% edge for an even table)
  const winMult = (n) => (n <= 2 ? 2 - REFUND - 2 * EDGE : n - 1 - (n - 2) * REFUND - n * EDGE);
  const why = (pay, text) => ({ pay: Math.max(0, Math.floor(pay + 1e-9)), why: text }); // the epsilon keeps 100 x 1.55 at 155

  // Coins each seat receives when the game ends (entry was taken at the start).
  // seats: [{ human, paid, left }] (a seat that left was already paid when it left)
  // Ranked game: order = seat indexes best first.
  function settle(seats, order) {
    const n = seats.length;
    return seats.map((s, i) => {
      if (!s || !s.human || !s.paid || s.left) return null;
      const k = order.indexOf(i); const place = k < 0 ? n : k + 1;
      if (place === 1) return why(s.paid * winMult(n), 'Hạng nhất');
      if (place === 2 && n >= 3) return why(s.paid, 'Hạng nhì: hoà vốn');
      return why(s.paid * REFUND, 'Hạng ' + place + ': hoàn ' + Math.round(REFUND * 100) + '% phí');
    });
  }
  // Team game (Ma sói): winners = seat indexes on the winning side; null = stopped with no winner (full refund).
  function settleTeam(seats, winners) {
    return seats.map((s, i) => {
      if (!s || !s.human || !s.paid || s.left) return null;
      if (!winners) return why(s.paid, 'Ván dừng giữa chừng: hoàn đủ phí');
      return winners.includes(i) ? why(s.paid * TEAM, 'Phe bạn thắng') : why(s.paid * REFUND, 'Phe bạn thua: hoàn ' + Math.round(REFUND * 100) + '% phí');
    });
  }
  // Chip game: stacks = chips each seat holds at the end
  function settleChips(seats, stacks) {
    return seats.map((s, i) => (!s || !s.human || !s.paid || s.left ? null : cashOut(s.paid, stacks[i])));
  }
  function cashOut(paid, chips) {
    chips = Math.max(0, Math.floor(chips || 0)); const low = Math.floor(paid * FLOOR);
    return chips >= low ? why(chips, 'Đổi ' + chips + ' chip ra xu') : why(low, 'Được hoàn ' + Math.round(FLOOR * 100) + '% tiền vào bàn');
  }
  // leaving a paid game before it ends
  function leaveRefund(game, paid, chips) {
    if (!paid) return why(0, '');
    return CHIP[game] ? cashOut(paid, chips) : why(paid * REFUND, 'Rời ván: hoàn ' + Math.round(REFUND * 100) + '% phí');
  }

  // Calendar day number for check-ins (days since 1970 in the check-in time zone).
  const dayOf = (ms) => Math.floor((ms + TZ_OFFSET_MIN * 60000) / 86400000);
  // ci: { last: day number or null, n: check-ins so far } (older records kept a streak; it counts the same)
  function checkinInfo(ci, now) {
    const today = dayOf(now); ci = ci || { last: null, n: 0 };
    const done = ci.n != null ? ci.n : (ci.streak || 0);
    const can = ci.last !== today;
    const nth = can ? done + 1 : done;
    const amount = CHECKIN_BASE + CHECKIN_STEP * (Math.min(Math.max(nth, 1), CHECKIN_DAYS) - 1);
    const next = CHECKIN_BASE + CHECKIN_STEP * (Math.min(nth + (can ? 0 : 1), CHECKIN_DAYS) - 1);
    // ms until the next check-in opens
    const nextIn = (today + 1) * 86400000 - TZ_OFFSET_MIN * 60000 - now;
    return { can, today, nth, streak: nth, amount, next, nextIn };
  }
  function checkin(ci, now) {
    const info = checkinInfo(ci, now);
    if (!info.can) return { ok: false, err: 'Hôm nay bạn đã điểm danh rồi', info };
    return { ok: true, amount: info.amount, ci: { last: info.today, n: info.nth }, info };
  }

  TT.econ = { START, TIERS, SHOP, REFUND, EDGE, TEAM, FLOOR, CHIP, CHECKIN_BASE, CHECKIN_STEP, CHECKIN_DAYS, tier, item, isChip, entry, tableRules, winMult, settle, settleTeam, settleChips, cashOut, leaveRefund, checkinInfo, checkin, dayOf };
})(typeof window !== 'undefined' ? window : globalThis);
