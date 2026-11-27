// Coins: pure rules, and the server keeping balances, fees, payouts, check-in, shop and persistence.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { startServer, Client, legalFor, sleep, TT } = require('./helpers');
const E = TT.econ;

test('settle: 1st takes fee x winMult, 2nd breaks even (3+ seats), the rest get 30% back', () => {
  const H = (paid, left) => ({ human: true, paid, left: !!left }); const B = { human: false, paid: 0 };
  const P = (g) => g.map((x) => (x ? x.pay : null));
  assert.deepEqual(P(E.settle([H(200), H(200)], [1, 0])), [60, 320]);
  // 3 seats with a bot: 1st x1.55, 2nd gets the fee back
  assert.deepEqual(P(E.settle([H(100), B, H(100)], [2, 0, 1])), [100, null, 155]);
  // 4 seats
  assert.deepEqual(P(E.settle([H(100), H(100), H(100), H(100)], [2, 0, 3, 1])), [100, 30, 220, 30]);
  // a seat that left was paid when it left
  assert.deepEqual(P(E.settle([H(100), H(100, true), H(100)], [0, 2, 1])), [155, null, 100]);
  assert.deepEqual(P(E.settle([H(0), H(0)], [0, 1])), [null, null], 'free table');
  // an even table of people loses about 5% to the house, never more than it paid in
  for (let n = 2; n <= 8; n++) {
    const seats = Array.from({ length: n }, () => H(100)); const order = seats.map((_, i) => i);
    const total = E.settle(seats, order).reduce((t, x) => t + x.pay, 0);
    assert.ok(total <= 100 * n && total >= 100 * n * 0.9, n + ' seats pay ' + total);
  }
});

test('team, chips and leaving', () => {
  const H = (paid) => ({ human: true, paid });
  assert.deepEqual(E.settleTeam([H(100), H(100)], [1]).map((x) => x.pay), [30, 140]);
  assert.deepEqual(E.settleTeam([H(100), H(100)], null).map((x) => x.pay), [100, 100], 'stopped game: full refund');
  assert.deepEqual(E.settleChips([H(200), H(200)], [370, 30]).map((x) => x.pay), [370, 40], 'cash out, floor 20%');
  assert.equal(E.leaveRefund('cc', 200).pay, 60);
  assert.equal(E.leaveRefund('pk', 200, 150).pay, 150);
  assert.equal(E.leaveRefund('xd', 200, 0).pay, 40);
  assert.equal(E.entry('pk', 'bronze'), 200); assert.equal(E.entry('tl', 'bronze'), 50); assert.equal(E.entry('nt', 'free'), 0);
  assert.deepEqual(E.tableRules('pk', 'silver'), { stack: 800, bb: 16, sb: 8 });
  assert.deepEqual(E.tableRules('xd', 'bronze'), { stack: 200, minBet: 5, maxBet: 25 });
  assert.deepEqual(E.tableRules('cc', 'gold'), {});
});

test('check-in: once a day (Vietnam time), grows to 250 by the 7th and never resets', () => {
  const day = 86400000; const t0 = Date.UTC(2026, 10, 27, 3, 0); // 10:00 in Vietnam
  let ci = null; const got = [];
  for (let d = 0; d < 9; d++) { const r = E.checkin(ci, t0 + d * day); assert.ok(r.ok); got.push(r.amount); ci = r.ci; }
  assert.deepEqual(got, [100, 125, 150, 175, 200, 225, 250, 250, 250]);
  assert.equal(E.checkin(ci, t0 + 8 * day + 3600000).ok, false, 'twice the same day');
  assert.equal(E.checkin(ci, t0 + 12 * day).amount, 250, 'a missed day keeps the level');
  assert.equal(E.checkin({ last: 1, streak: 3 }, t0).amount, 175, 'older records count their streak');
  const a = E.checkin(null, Date.UTC(2026, 10, 27, 16, 59)); const b = E.checkin(a.ci, Date.UTC(2026, 10, 27, 17, 1));
  assert.ok(b.ok, 'new day after midnight in Vietnam');
});

async function twoInRoom(S, tier) {
  const a = await new Client(S.url, 'An').connect(); const b = await new Client(S.url, 'Bình').connect();
  a.send({ t: 'create', game: 'cc', tier });
  await a.wait((m) => m.t === 'room');
  b.send({ t: 'join', code: a.room.code });
  await a.wait((m) => m.t === 'room' && m.room.seats.length === 2);
  return { a, b };
}
const coins = (c) => [...c.msgs].reverse().find((m) => m.t === 'wallet').coins;

test('server: starting coins, check-in, shop, paid table pays by place, balances survive a restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
  let S = await startServer({ dataDir: dir });
  const { a, b } = await twoInRoom(S, 'silver');
  try {
    await a.got((m) => m.t === 'wallet'); await b.got((m) => m.t === 'wallet');
    assert.equal(coins(a), E.START); assert.equal(a.room.tier, 'silver'); assert.equal(a.room.fee, 200);

    a.send({ t: 'checkin' });
    const w1 = await a.wait((m) => m.t === 'wallet' && m.checkedIn === 100);
    assert.equal(w1.coins, E.START + 100);
    a.send({ t: 'checkin' }); await a.wait((m) => m.t === 'error');

    a.send({ t: 'buy', item: 'av:astro' });
    const w2 = await a.wait((m) => m.t === 'wallet' && m.bought === 'av:astro');
    assert.equal(w2.coins, E.START + 100 - 300); assert.ok(w2.owned.includes('av:astro'));
    a.send({ t: 'buy', item: 'av:astro' }); await a.wait((m) => m.t === 'error');
    a.send({ t: 'buy', item: 'back:gold' }); const e = await a.wait((m) => m.t === 'error'); assert.match(e.msg, /không đủ xu/i);

    const before = coins(a) + coins(b);
    b.send({ t: 'ready', ready: true });
    await a.wait((m) => m.t === 'room' && m.room.seats[1].ready);
    a.send({ t: 'start' });
    await Promise.all([a.wait((m) => m.t === 'match'), b.wait((m) => m.t === 'match')]);
    await sleep(30);
    assert.equal(coins(a), w2.coins - 200, 'fee taken from the host'); assert.equal(coins(b), E.START - 200, 'fee taken from the guest');
    // play it out
    const t0 = Date.now();
    while (!(a.over && b.over) && Date.now() - t0 < 30000) {
      for (const c of [a, b]) { const st = c.state; if (st && st.phase !== 'over' && TT.cc.waitingOn(st).includes(c.you)) { const L = legalFor(c); if (L.length) await c.act(L.find((x) => x.type === 'play') || L[0]).catch(() => null); } }
      await sleep(25); // stay under the server's ~20 messages a second flood guard
    }
    assert.ok(a.over);
    const up = a.msgs.find((m) => m.t === 'update' && m.over);
    assert.ok(up.payout, 'payout sent with the result');
    await sleep(50);
    assert.equal(coins(a) + coins(b), before - 400 + 380, 'winner 320, loser 60');
    const winner = up.state.winner;
    assert.equal(up.payout[winner].got, 320); assert.equal(up.payout[1 - winner].got, 60);

    // restart: same file, same browser tokens
    const keep = { a: coins(a), b: coins(b), ta: a.token };
    a.close(); b.close(); await S.close();
    S = await startServer({ dataDir: dir });
    const a2 = new Client(S.url, 'An'); await a2.connect(keep.ta);
    const w = await a2.got((m) => m.t === 'wallet');
    assert.equal(w.coins, keep.a); assert.ok(w.owned.includes('av:astro')); assert.equal(w.checkin.can, false, 'check-in remembered');
    assert.equal(a2.pid, a.pid, 'same player id after restart');
    a2.close();
  } finally { a.close(); b.close(); await S.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('server: cannot ready or start without the fee; a game the host abandons refunds everyone', async () => {
  const S = await startServer();
  const { a, b } = await twoInRoom(S, 'gold');
  try {
    // 1000 each: exactly enough for gold once
    b.send({ t: 'ready', ready: true }); await a.wait((m) => m.t === 'room' && m.room.seats[1].ready);
    a.send({ t: 'start' }); await b.wait((m) => m.t === 'match');
    await sleep(30); assert.equal(coins(b), 0);
    a.send({ t: 'lobby' }); // host abandons the game
    await b.wait((m) => m.t === 'wallet' && m.refund === 1000);
    assert.equal(coins(b), 1000); await sleep(20); assert.equal(coins(a), 1000);

    // spend the guest's coins so they cannot pay
    b.send({ t: 'buy', item: 'av:shades' }); await b.wait((m) => m.t === 'wallet' && m.bought);
    b.send({ t: 'ready', ready: true });
    const e = await b.wait((m) => m.t === 'error'); assert.match(e.msg, /không đủ/i);
    // free table still works for them
    a.send({ t: 'tier', tier: 'free' }); await b.wait((m) => m.t === 'room' && m.room.tier === 'free');
    b.send({ t: 'ready', ready: true }); await a.wait((m) => m.t === 'room' && m.room.seats[1].ready);
    a.send({ t: 'start' }); await b.wait((m) => m.t === 'match' && m.fresh);
  } finally { a.close(); b.close(); await S.close(); }
});

test('server: leaving a paid game early gives 30% back at once; a paid poker table plays with the buy-in', async () => {
  const S = await startServer();
  const { a, b } = await twoInRoom(S, 'bronze');
  try {
    b.send({ t: 'ready', ready: true }); await a.wait((m) => m.t === 'room' && m.room.seats[1].ready);
    a.send({ t: 'start' }); await b.wait((m) => m.t === 'match'); await sleep(30);
    assert.equal(coins(b), 950);
    b.send({ t: 'leave' }); await b.wait((m) => m.t === 'wallet' && m.refund === 15);
    assert.equal(coins(b), 965);
    // poker at bronze: 200 xu buy-in, chips = 200
    a.send({ t: 'lobby' }); await a.wait((m) => m.t === 'room' && m.room.status === 'lobby');
    a.send({ t: 'game', game: 'pk' }); a.send({ t: 'addBot' });
    await a.wait((m) => m.t === 'room' && m.room.game === 'pk' && m.room.seats.length === 2);
    assert.equal(a.room.fee, 200);
    const c0 = coins(a); a.send({ t: 'start' });
    const mm = await a.wait((m) => m.t === 'match' && m.state.game === 'pk');
    assert.equal(mm.state.rules.stack, 200); assert.equal(mm.state.rules.bb, 4);
    await sleep(30); assert.equal(coins(a), c0 - 200);
  } finally { a.close(); b.close(); await S.close(); }
});

test('server: starting coins are limited per address per day (no farming by clearing the browser)', async () => {
  const S = await startServer();
  const cs = [];
  try {
    for (let i = 0; i < 7; i++) { const c = await new Client(S.url, 'K' + i).connect(); cs.push(c); await c.got((m) => m.t === 'wallet'); }
    const got = cs.map(coins);
    assert.deepEqual(got.slice(0, 5), [1000, 1000, 1000, 1000, 1000]);
    assert.deepEqual(got.slice(5), [0, 0]);
  } finally { cs.forEach((c) => c.close()); await S.close(); }
});
