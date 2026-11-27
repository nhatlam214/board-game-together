// Room + match manager. The server owns every game state; clients only send intents.
'use strict';
const crypto = require('crypto');
const TT = require('./engine');
const GAMES = require('./games');
const { Wallets } = require('./wallets');
const ECON = TT.econ;

const DIFFS = ['easy', 'normal', 'hard', 'expert'];
const PERS = TT.PERSONALITIES.map((p) => p.id);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

const rid = (n) => crypto.randomBytes(n).toString('base64url');
const cleanName = (s, fb) => {
  const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return t.length >= 2 && !/^(bạn|người \d+|người chơi)$/i.test(t) ? t : fb; // same rule as the page's name prompt
};
const cleanAvatar = (s) => (/^[a-z]{1,12}$/.test(String(s)) ? String(s) : 'you');
const int = (x) => (Number.isInteger(x) ? x : null);

// Only fields the engines understand get through, with the right types.
function sanitizeAction(a) {
  if (!a || typeof a !== 'object') return null;
  const out = {};
  if (typeof a.type !== 'string' || a.type.length > 16) return null;
  out.type = a.type;
  if (a.card != null) { if (int(a.card) == null) return null; out.card = a.card; }
  // card ids (numbers) or standard cards like 'Td' (Tiến lên plays up to 13 at once)
  if (a.cards != null) { if (!Array.isArray(a.cards) || a.cards.length > 13 || !a.cards.every((x) => int(x) != null || (typeof x === 'string' && /^[2-9TJQKA][shdc]$/.test(x)))) return null; out.cards = a.cards.slice(); }
  if (a.target != null) { if (int(a.target) == null) return null; out.target = a.target; }
  if (a.pos != null) { if (int(a.pos) == null) return null; out.pos = a.pos; }
  if (a.color != null) { if (typeof a.color !== 'string' || a.color.length > 2) return null; out.color = a.color; }
  if (a.named != null) { if (typeof a.named !== 'string' || a.named.length > 12) return null; out.named = a.named; }
  if (a.declare != null) out.declare = !!a.declare;
  if (a.to != null) { if (int(a.to) == null) return null; out.to = a.to; }
  if (a.amount != null) { if (int(a.amount) == null) return null; out.amount = a.amount; }
  if (a.a != null) { if (int(a.a) == null) return null; out.a = a.a; }
  if (a.b != null) { if (int(a.b) == null) return null; out.b = a.b; }
  if (a.poison != null) { if (int(a.poison) == null) return null; out.poison = a.poison; }
  if (a.heal != null) out.heal = !!a.heal;
  if (a.wolf != null) out.wolf = !!a.wolf;
  if (a.kind != null) { if (typeof a.kind !== 'string' || a.kind.length > 8) return null; out.kind = a.kind; }
  if (a.w != null) { if (typeof a.w !== 'string' || a.w.length > 40) return null; out.w = a.w; } // Nối từ: a word
  if (a.q != null) { if (int(a.q) == null) return null; out.q = a.q; } // Xí ngầu: how many
  if (a.f != null) { if (int(a.f) == null) return null; out.f = a.f; } // Xí ngầu: which face
  return out;
}

class Hub {
  constructor(opts = {}) {
    this.opts = Object.assign({
      graceMs: 30000, // a disconnected player keeps their seat this long before a bot plays for them
      lobbyGraceMs: 60000,
      hostGraceMs: 15000, // the host role moves on if the host is gone this long // ... or before they lose their lobby seat
      roomTtlMs: 10 * 60 * 1000, // a room with nobody connected is deleted after this
      maxRooms: 300,
      timeScale: 1, // tests run the bots and timers faster
      log: () => {},
    }, opts);
    this.players = new Map(); // pid -> player
    this.byToken = new Map(); // token -> player
    this.rooms = new Map(); // code -> room
    this.wallets = this.opts.wallets || new Wallets({ dir: this.opts.dataDir, log: this.opts.log });
    this.sweeper = setInterval(() => this.sweep(), 5000);
    if (this.sweeper.unref) this.sweeper.unref();
  }
  close() {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) this.clearTimers(r);
    for (const p of this.players.values()) clearTimeout(p.graceT);
    this.wallets.flush();
  }

  // ---------- connections ----------
  attach(ws, ip) {
    const conn = { ws, ip: ip || '', player: null, bucket: 40, last: Date.now() };
    ws.on('message', (data) => {
      const t = Date.now(); conn.bucket = Math.min(40, conn.bucket + ((t - conn.last) / 1000) * 20); conn.last = t;
      if (conn.bucket < 1) return; // flood guard: ~20 messages a second
      conn.bucket -= 1;
      let msg; try { msg = JSON.parse(data); } catch (e) { return; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      try { this.onMessage(conn, msg); } catch (e) { this.opts.log('handler error', e); this.send(ws, { t: 'error', msg: 'Lỗi máy chủ' }); }
    });
    ws.on('close', () => { if (conn.player && conn.player.ws === ws) this.onDisconnect(conn.player); });
    ws.on('error', () => {});
  }
  send(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  sendP(p, m) { if (p && p.ws) this.send(p.ws, m); }
  err(conn, msg, extra) { this.send(conn.ws, Object.assign({ t: 'error', msg }, extra || {})); }

  onMessage(conn, m) {
    if (m.t === 'ping') return this.send(conn.ws, { t: 'pong', now: Date.now() });
    if (m.t === 'hello') return this.hello(conn, m);
    const P = conn.player;
    if (!P) return this.err(conn, 'Chưa chào máy chủ');
    if (m.t === 'profile') { P.name = cleanName(m.name, P.name); P.avatar = cleanAvatar(m.avatar); if (P.w) this.wallets.touch(P.w, P.name, P.avatar); const r = this.roomOf(P); if (r) { if (r.match) this.syncMatchSeats(r); this.pushRoom(r); } return; }
    if (m.t === 'wallet') return this.sendWallet(P);
    if (m.t === 'checkin') { const r = this.wallets.checkin(P.w); if (!r.ok) return this.err(conn, r.err); this.sendWallet(P, { checkedIn: r.amount }); return this.pushRoomOf(P); }
    if (m.t === 'buy') { const r = this.wallets.buy(P.w, String(m.item || '')); if (!r.ok) return this.err(conn, r.err); this.sendWallet(P, { bought: r.item.key }); return this.pushRoomOf(P); }
    if (m.t === 'create') return this.create(conn, m);
    if (m.t === 'join') return this.join(conn, m);
    const room = this.roomOf(P);
    if (!room) return this.err(conn, 'Bạn chưa ở trong phòng nào');
    switch (m.t) {
      case 'leave': return this.leave(P, room);
      case 'ready': return this.setReady(P, room, !!m.ready);
      case 'act': return this.onAct(conn, P, room, m);
      case 'chat': return this.chat(P, room, m);
      default: break;
    }
    // host-only from here
    if (room.host !== P.pid) return this.err(conn, 'Chỉ chủ phòng làm được việc này');
    switch (m.t) {
      case 'game': return this.setGame(conn, room, m.game);
      case 'rules': if (room.status !== 'lobby') return; room.rules[room.game] = GAMES[room.game].normalizeRules(m.rules); return this.pushRoom(room);
      case 'tier': if (room.status !== 'lobby') return; room.tier = ECON.tier(m.tier).id; room.seats.forEach((s) => { if (s.kind === 'human' && s.pid !== room.host) s.ready = false; }); return this.pushRoom(room);
      case 'speed': if (room.status !== 'lobby') return; room.speed = m.speed === 'fast' ? 'fast' : 'normal'; return this.pushRoom(room);
      case 'addBot': return this.addBot(conn, room, m);
      case 'setBot': return this.setBot(room, m);
      case 'removeSeat': return this.removeSeat(conn, room, m.seat);
      case 'kick': return this.kick(conn, room, m.pid);
      case 'host': return this.transferHost(conn, room, m.pid);
      case 'start': return this.start(conn, room, false);
      case 'rematch': return this.start(conn, room, true);
      case 'lobby': return this.toLobby(room);
      case 'endGame': { // sessions with no fixed length (poker, xì dách, ma sói): the host closes the books
        const M = room.match; if (!M || M.over || !M.G.endAction) return;
        return this.apply(room, M.G.endAction(M.state));
      }
      default: return this.err(conn, 'Lệnh lạ');
    }
  }

  hello(conn, m) {
    const token = typeof m.token === 'string' && m.token.length <= 64 ? m.token : null;
    let P = token ? this.byToken.get(token) : null;
    if (P) {
      if (P.ws && P.ws !== conn.ws) { this.send(P.ws, { t: 'replaced' }); try { P.ws.close(4000, 'replaced'); } catch (e) { /* ignore */ } }
    } else {
      const rec = this.wallets.find(token); // known from before a restart
      P = { pid: rec ? rec.pid : rid(9), token: rec ? token : rid(24), name: cleanName(m.name, rec ? rec.name : 'Khách'), avatar: cleanAvatar(m.avatar || (rec && rec.avatar)), ws: null, room: null, offlineSince: 0, lastAid: null };
      P.w = rec || this.wallets.create(P.pid, P.token, P.name, P.avatar, conn.ip);
      this.players.set(P.pid, P); this.byToken.set(P.token, P);
    }
    if (m.name) P.name = cleanName(m.name, P.name);
    if (m.avatar) P.avatar = cleanAvatar(m.avatar);
    P.ws = conn.ws; conn.player = P; P.offlineSince = 0; clearTimeout(P.graceT);
    this.wallets.touch(P.w, P.name, P.avatar);
    this.send(conn.ws, { t: 'welcome', pid: P.pid, token: P.token, name: P.name, avatar: P.avatar, now: Date.now() });
    this.sendWallet(P);
    const room = this.roomOf(P);
    if (room) {
      this.onReconnect(P, room);
    }
  }

  onDisconnect(P) {
    P.ws = null; P.offlineSince = Date.now();
    const room = this.roomOf(P);
    if (!room) return;
    this.pushRoom(room);
    if (room.match) {
      const i = room.match.seats.findIndex((s) => s.pid === P.pid);
      if (i >= 0) {
        this.syncMatchSeats(room);
        clearTimeout(P.graceT);
        P.graceT = setTimeout(() => {
          if (P.ws || !room.match) return;
          const s = room.match.seats.find((x) => x.pid === P.pid);
          if (s && !s.auto) { s.auto = true; this.syncMatchSeats(room); this.schedule(room); }
        }, this.opts.graceMs);
      }
    }
  }
  onReconnect(P, room) {
    this.pushRoom(room);
    const M = room.match;
    if (!M) return;
    const s = M.seats.find((x) => x.pid === P.pid && !x.left);
    if (s) {
      if (s.auto) { s.auto = false; this.schedule(room); }
      this.syncMatchSeats(room);
      this.sendMatch(room, P, false);
    }
  }

  // ---------- rooms ----------
  roomOf(P) { return P && P.room ? this.rooms.get(P.room) || null : null; }
  newCode() {
    for (let tries = 0; tries < 50; tries++) {
      let c = ''; const b = crypto.randomBytes(5);
      for (let i = 0; i < 5; i++) c += CODE_CHARS[b[i] % CODE_CHARS.length];
      if (!this.rooms.has(c)) return c;
    }
    return null;
  }
  create(conn, m) {
    const P = conn.player;
    if (P.room) this.leave(P, this.roomOf(P), true);
    if (this.rooms.size >= this.opts.maxRooms) return this.err(conn, 'Máy chủ đang quá nhiều phòng, thử lại sau');
    const code = this.newCode(); if (!code) return this.err(conn, 'Không tạo được mã phòng');
    if (m.name) P.name = cleanName(m.name, P.name);
    if (m.avatar) P.avatar = cleanAvatar(m.avatar);
    const game = GAMES[m.game] ? m.game : 'cc';
    const room = {
      code, host: P.pid, game, speed: 'normal', status: 'lobby',
      rules: Object.fromEntries(Object.keys(GAMES).map((g) => [g, GAMES[g].normalizeRules({})])),
      seats: [{ kind: 'human', pid: P.pid, ready: true }], waiting: [], match: null, chat: [],
      emptySince: 0, series: null, tier: ECON.tier(m.tier).id,
    };
    this.rooms.set(code, room); P.room = code;
    this.opts.log('room created', code);
    this.pushRoom(room);
  }
  join(conn, m) {
    const P = conn.player;
    const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const room = this.rooms.get(code);
    if (!room) return this.err(conn, 'Không tìm thấy phòng ' + (code || ''), { code: 'noroom' });
    if (m.name) P.name = cleanName(m.name, P.name);
    if (m.avatar) P.avatar = cleanAvatar(m.avatar);
    if (P.room === code) return this.onReconnect(P, room);
    if (P.room) this.leave(P, this.roomOf(P), true);
    const G = GAMES[room.game];
    const humans = room.seats.filter((s) => s.kind === 'human').length + room.waiting.length;
    if (humans >= 10) return this.err(conn, 'Phòng đã đủ người');
    P.room = code;
    if (room.status === 'lobby') {
      if (room.seats.length >= G.max) {
        // make room by dropping a bot, if there is one
        const bi = room.seats.map((s) => s.kind).lastIndexOf('bot');
        if (bi < 0) { P.room = null; return this.err(conn, 'Phòng đã đủ người'); }
        room.seats.splice(bi, 1);
      }
      room.seats.push({ kind: 'human', pid: P.pid, ready: false });
    } else room.waiting.push(P.pid);
    this.sysChat(room, P.name + ' vào phòng');
    this.pushRoom(room);
  }
  leave(P, room, silent) {
    if (!room) return;
    const si = room.seats.findIndex((s) => s.pid === P.pid);
    if (si >= 0) room.seats.splice(si, 1);
    room.waiting = room.waiting.filter((x) => x !== P.pid);
    P.room = null; clearTimeout(P.graceT);
    if (room.match) {
      const s = room.match.seats.find((x) => x.pid === P.pid);
      if (s) { this.payLeaver(room, room.match.seats.indexOf(s)); s.auto = true; s.left = true; this.syncMatchSeats(room); this.schedule(room); }
    }
    if (!silent) this.sendP(P, { t: 'left' });
    this.sysChat(room, P.name + ' rời phòng');
    if (room.host === P.pid) this.pickHost(room, false);
    if (!this.humanPids(room).length) return this.deleteRoom(room);
    this.pushRoom(room);
  }
  humanPids(room) {
    const s = new Set(room.seats.filter((x) => x.kind === 'human').map((x) => x.pid));
    room.waiting.forEach((x) => s.add(x));
    if (room.match) room.match.seats.forEach((x) => { if (x.pid && !x.left) s.add(x.pid); });
    return [...s].filter((pid) => { const p = this.players.get(pid); return p && p.room === room.code; });
  }
  pickHost(room, onlyIfOffline) {
    const cur = this.players.get(room.host);
    if (onlyIfOffline && cur && cur.ws && cur.room === room.code) return;
    const next = this.humanPids(room).map((x) => this.players.get(x)).find((p) => p.ws && p.pid !== room.host);
    if (next) { room.host = next.pid; this.sysChat(room, next.name + ' giờ là chủ phòng'); this.pushRoom(room); }
  }
  deleteRoom(room) {
    this.refundFees(room);
    this.clearTimers(room);
    for (const pid of this.humanPids(room)) { const p = this.players.get(pid); if (p) p.room = null; }
    this.rooms.delete(room.code);
    this.opts.log('room deleted', room.code);
  }
  sweep() {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      const pids = this.humanPids(room);
      const online = pids.filter((x) => { const p = this.players.get(x); return p && p.ws; });
      if (!online.length) {
        if (!room.emptySince) room.emptySince = now;
        if (now - room.emptySince > this.opts.roomTtlMs) this.deleteRoom(room);
        continue;
      }
      room.emptySince = 0;
      // a host who stays away hands the room to someone who is here
      const host = this.players.get(room.host);
      if (!host || host.room !== room.code || (!host.ws && host.offlineSince && now - host.offlineSince > this.opts.hostGraceMs)) this.pickHost(room, false);
      // lobby seats of players gone too long are freed
      if (room.status === 'lobby') {
        let changed = false;
        for (const pid of pids) {
          const p = this.players.get(pid);
          if (!p.ws && p.offlineSince && now - p.offlineSince > this.opts.lobbyGraceMs) { this.leave(p, room, true); changed = true; }
        }
        if (changed && this.rooms.has(room.code)) this.pushRoom(room);
      }
    }
    // forget players that are in no room and gone for an hour
    for (const p of [...this.players.values()]) {
      if (!p.ws && !p.room && p.offlineSince && now - p.offlineSince > 3600 * 1000) { this.players.delete(p.pid); this.byToken.delete(p.token); }
    }
  }

  roomView(room, P) {
    const G = GAMES[room.game];
    const pl = (pid) => this.players.get(pid) || { name: '?', avatar: 'you' };
    const online = (pid) => { const p = this.players.get(pid); return !!(p && p.ws); };
    return {
      t: 'room', now: Date.now(),
      room: {
        code: room.code, host: room.host, game: room.game, speed: room.speed, status: room.status, tier: room.tier, fee: ECON.entry(room.game, room.tier),
        rules: room.rules[room.game], min: G.min, max: G.max,
        seats: room.seats.map((s) => (s.kind === 'bot'
          ? { kind: 'bot', name: s.name, avatar: s.avatar, prof: s.prof }
          : { kind: 'human', pid: s.pid, name: pl(s.pid).name, avatar: pl(s.pid).avatar, ready: s.pid === room.host || s.ready, online: online(s.pid), coins: this.coins(s.pid) })),
        waiting: room.waiting.map((pid) => ({ pid, name: pl(pid).name, avatar: pl(pid).avatar, online: online(pid) })),
        matchOver: !!(room.match && room.match.over),
        chat: room.chat.slice(-30),
      },
      you: P ? P.pid : null,
    };
  }
  pushRoom(room) {
    for (const pid of this.humanPids(room)) { const p = this.players.get(pid); if (p && p.ws) this.send(p.ws, this.roomView(room, p)); }
  }
  sysChat(room, text) { room.chat.push({ sys: true, text, at: Date.now() }); if (room.chat.length > 60) room.chat.shift(); }
  chat(P, room, m) {
    const text = String(m.text || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160);
    if (!text) return;
    room.chat.push({ name: P.name, pid: P.pid, text, at: Date.now() }); if (room.chat.length > 60) room.chat.shift();
    for (const pid of this.humanPids(room)) this.sendP(this.players.get(pid), { t: 'chat', line: room.chat[room.chat.length - 1] });
  }

  // ---------- lobby (host) ----------
  setReady(P, room, ready) {
    const s = room.seats.find((x) => x.pid === P.pid); if (!s) return;
    const fee = ECON.entry(room.game, room.tier);
    if (ready && fee > this.coins(P.pid)) return this.sendP(P, { t: 'error', msg: 'Bạn không đủ ' + fee + ' xu cho bàn ' + ECON.tier(room.tier).name });
    s.ready = ready; this.pushRoom(room);
  }
  coins(pid) { const p = this.players.get(pid); return p && p.w ? p.w.coins : 0; }
  sendWallet(P, extra) { if (P && P.w) this.sendP(P, Object.assign({ t: 'wallet' }, this.wallets.view(P.w), extra || {})); }
  pushRoomOf(P) { const r = this.roomOf(P); if (r) this.pushRoom(r); }
  // a game that ends without a result gives every fee back (seats that already left were paid when they left)
  refundFees(room, ended) {
    const M = room.match; if (!M || (M.over && !ended) || !M.fees) return;
    M.seats.forEach((s, i) => { const p = s.pid && this.players.get(s.pid); if (p && M.fees[i] && !M.leftPay[i]) { this.wallets.add(p.w, M.fees[i]); this.sendWallet(p, { refund: M.fees[i] }); } });
    if (ended) M.payout = M.seats.map((s, i) => ({ fee: M.fees[i] || 0, got: M.leftPay[i] ? M.leftPay[i].pay : M.fees[i] || 0, why: M.leftPay[i] ? M.leftPay[i].why : 'Ván dừng: hoàn đủ phí' }));
    M.fees = null;
  }
  // a player who leaves a paid game early is settled right away: chips cashed out, or part of the fee back
  payLeaver(room, i) {
    const M = room.match; if (!M || M.over || !M.fees || i < 0 || !M.fees[i] || M.leftPay[i]) return;
    const st = M.state; const chips = st && st.players && st.players[i] ? st.players[i].stack : 0;
    const r = ECON.leaveRefund(room.game, M.fees[i], chips); M.leftPay[i] = r;
    const p = M.seats[i].pid && this.players.get(M.seats[i].pid);
    if (p && r.pay) { this.wallets.add(p.w, r.pay); this.sendWallet(p, { refund: r.pay }); }
  }
  payout(room) {
    const M = room.match; if (!M || !M.fees) return;
    const seats = M.seats.map((s, i) => ({ human: !!s.pid, paid: M.fees[i] || 0, left: !!M.leftPay[i] }));
    let got;
    if (M.G.teamWinners) {
      const W = M.G.teamWinners(M.state);
      if (!W) return this.refundFees(room, true); // ended with no result: everyone gets their fee back
      got = ECON.settleTeam(seats, W);
    } else if (ECON.isChip(room.game)) got = ECON.settleChips(seats, M.state.players.map((pl) => pl.stack));
    else got = ECON.settle(seats, M.G.ranking(M.state));
    M.payout = M.seats.map((s, i) => { const g = M.leftPay[i] || got[i]; return { fee: M.fees[i] || 0, got: g ? g.pay : 0, why: g ? g.why : '' }; });
    M.seats.forEach((s, i) => { const p = s.pid && this.players.get(s.pid); if (p && got[i] && got[i].pay) this.wallets.add(p.w, got[i].pay); if (p) this.sendWallet(p); });
    M.fees = null;
  }
  setGame(conn, room, game) {
    if (room.status !== 'lobby' || !GAMES[game]) return;
    const G = GAMES[game];
    if (room.seats.filter((s) => s.kind === 'human').length > G.max) return this.err(conn, G.name + ' chỉ cho tối đa ' + G.max + ' người');
    while (room.seats.length > G.max) { const bi = room.seats.map((s) => s.kind).lastIndexOf('bot'); room.seats.splice(bi, 1); }
    room.game = game; this.renameBots(room); this.pushRoom(room);
  }
  renameBots(room) {
    const cnt = {};
    room.seats.forEach((s) => {
      if (s.kind !== 'bot') return;
      const n = TT.persById(s.prof.pers).name; cnt[n] = (cnt[n] || 0) + 1;
      s.name = cnt[n] > 1 ? n + ' ' + cnt[n] : n; s.avatar = s.prof.pers;
    });
  }
  addBot(conn, room, m) {
    if (room.status !== 'lobby') return;
    const G = GAMES[room.game];
    if (room.seats.length >= G.max) return this.err(conn, 'Bàn đã đủ ' + G.max + ' chỗ');
    const used = room.seats.filter((s) => s.kind === 'bot').map((s) => s.prof.pers);
    const pers = PERS.includes(m.pers) ? m.pers : (PERS.find((p) => !used.includes(p)) || PERS[room.seats.length % PERS.length]);
    const diff = DIFFS.includes(m.diff) ? m.diff : 'normal';
    room.seats.push({ kind: 'bot', prof: { pers, diff } });
    this.renameBots(room); this.pushRoom(room);
  }
  setBot(room, m) {
    if (room.status !== 'lobby') return;
    const s = room.seats[m.seat]; if (!s || s.kind !== 'bot') return;
    if (PERS.includes(m.pers)) s.prof.pers = m.pers;
    if (DIFFS.includes(m.diff)) s.prof.diff = m.diff;
    if (m.all && DIFFS.includes(m.diff)) room.seats.forEach((x) => { if (x.kind === 'bot') x.prof.diff = m.diff; });
    this.renameBots(room); this.pushRoom(room);
  }
  removeSeat(conn, room, i) {
    if (room.status !== 'lobby') return;
    const s = room.seats[i]; if (!s) return;
    if (s.kind === 'human') return this.kick(conn, room, s.pid);
    room.seats.splice(i, 1); this.renameBots(room); this.pushRoom(room);
  }
  kick(conn, room, pid) {
    const P = this.players.get(pid);
    if (!P || P.room !== room.code || pid === room.host) return;
    this.sendP(P, { t: 'kicked' });
    this.leave(P, room, true);
  }
  transferHost(conn, room, pid) {
    const P = this.players.get(pid);
    if (!P || P.room !== room.code) return;
    room.host = pid; this.sysChat(room, P.name + ' giờ là chủ phòng'); this.pushRoom(room);
  }
  toLobby(room) {
    if (room.status === 'lobby') return;
    this.refundFees(room);
    this.clearTimers(room);
    room.match = null; room.status = 'lobby';
    this.seatWaiting(room);
    room.seats.forEach((s) => { if (s.kind === 'human' && s.pid !== room.host) s.ready = false; });
    this.pushRoom(room);
  }
  seatWaiting(room) {
    const G = GAMES[room.game];
    const still = [];
    for (const pid of room.waiting) {
      if (room.seats.length >= G.max) { const bi = room.seats.map((s) => s.kind).lastIndexOf('bot'); if (bi >= 0) room.seats.splice(bi, 1); }
      if (room.seats.length < G.max) room.seats.push({ kind: 'human', pid, ready: false }); else still.push(pid);
    }
    room.waiting = still;
  }

  // ---------- matches ----------
  start(conn, room, rematch) {
    if (rematch) {
      if (!room.match || !room.match.over) return this.err(conn, 'Ván chưa kết thúc');
    } else if (room.status !== 'lobby') return this.err(conn, 'Phòng đang chơi');
    if (rematch) { this.clearTimers(room); this.seatWaiting(room); }
    const G = GAMES[room.game];
    if (room.seats.length < G.min) return this.err(conn, 'Cần ít nhất ' + G.min + ' người chơi (thêm máy nếu thiếu người)');
    if (room.seats.length > G.max) return this.err(conn, G.name + ' tối đa ' + G.max + ' người');
    if (!rematch) {
      const notReady = room.seats.filter((s) => s.kind === 'human' && s.pid !== room.host && !s.ready).map((s) => this.players.get(s.pid).name);
      if (notReady.length) return this.err(conn, 'Chưa sẵn sàng: ' + notReady.join(', '));
    }
    if (G.startError) { const e = G.startError(room.rules[room.game], room.seats.length); if (e) return this.err(conn, e); }
    const fee = ECON.entry(room.game, room.tier);
    if (fee) {
      const poor = room.seats.filter((s) => s.kind === 'human' && this.coins(s.pid) < fee).map((s) => this.players.get(s.pid).name);
      if (poor.length) return this.err(conn, 'Không đủ ' + fee + ' xu: ' + poor.join(', ') + '. Hạ mức cược hoặc chờ họ điểm danh.');
    }
    const seats = room.seats.map((s) => (s.kind === 'bot'
      ? { kind: 'bot', name: s.name, avatar: s.avatar, prof: Object.assign({}, s.prof) }
      : { kind: 'human', pid: s.pid, name: this.players.get(s.pid).name, avatar: this.players.get(s.pid).avatar, prof: { pers: 'pixel', diff: 'normal' }, auto: false, left: false }));
    // keep the running score when the same table plays again
    const sig = seats.map((s) => s.pid || 'bot:' + s.name).join('|');
    if (!room.series || room.series.sig !== sig || room.series.game !== room.game) room.series = { sig, game: room.game, n: 0, wins: seats.map(() => 0) };
    room.series.n++;
    const seed = (crypto.randomBytes(4).readUInt32BE(0) % 2147483646) + 1;
    // a paid poker or xì dách table plays with the buy-in as chips
    const rules = Object.assign({}, room.rules[room.game], ECON.tableRules(room.game, room.tier));
    const state = G.create(seats.map((s) => ({ name: s.name })), rules, seed);
    room.status = 'playing';
    // entry fees are taken now and paid out by finishing order when the game ends
    const fees = seats.map((s) => (s.pid && fee && this.wallets.charge(this.players.get(s.pid).w, fee) ? fee : 0));
    room.match = {
      fees, leftPay: [], tier: room.tier, payout: null, due: new Map(),
      G, state, seats, seed, timers: [], win: null, expired: null, over: false, holdUntil: 0,
      rng: TT.core.makeRng((seed ^ 0x5bd1e995) | 0), fast: room.speed === 'fast', startedAt: Date.now(),
    };
    // seats of players offline right now start the grace clock
    for (const s of seats) {
      const p = s.pid && this.players.get(s.pid);
      if (p && !p.ws) { clearTimeout(p.graceT); p.graceT = setTimeout(() => { if (!p.ws && room.match && room.match.seats.includes(s)) { s.auto = true; this.syncMatchSeats(room); this.schedule(room); } }, this.opts.graceMs); }
    }
    const dealt = G.dealt ? G.dealt(state) : state.players.reduce((n, pl) => n + pl.hand.length, 0) + state.discard.length;
    room.match.holdUntil = Date.now() + (Math.min(5000, dealt * 50) + 600) * this.opts.timeScale; // let the deal animation play
    this.pushRoom(room);
    for (const s of seats) if (s.pid) { const p = this.players.get(s.pid); this.sendMatch(room, p, true); if (fee) this.sendWallet(p); }
    this.schedule(room);
  }
  seatsFor(room) {
    const M = room.match;
    return M.seats.map((s) => {
      if (s.kind === 'bot') return { kind: 'bot', name: s.name, avatar: s.avatar, prof: s.prof };
      const p = this.players.get(s.pid);
      return { kind: 'remote', pid: s.pid, name: s.name, avatar: s.avatar, online: !!(p && p.ws && p.room === room.code), auto: s.auto, left: s.left };
    });
  }
  timerInfo(M) { return M.win ? { kind: M.win.kind, p: M.win.p, end: M.win.end, ms: M.win.ms } : null; }
  sendMatch(room, P, fresh) {
    const M = room.match; if (!M || !P) return;
    const v = M.seats.findIndex((s) => s.pid === P.pid && !s.left);
    if (v < 0) return;
    this.sendP(P, {
      t: 'match', fresh, game: M.G.id, you: v, seats: this.seatsFor(room), state: M.G.mask(M.state, v),
      series: { n: room.series.n, wins: room.series.wins.slice() }, payout: M.over ? M.payout : undefined, tier: M.tier, seed: M.seed, speed: room.speed, timer: this.timerInfo(M), over: M.over, now: Date.now(),
    });
  }
  syncMatchSeats(room) {
    const M = room.match; if (!M) return;
    // names follow profile changes
    M.seats.forEach((s) => { if (s.pid) { const p = this.players.get(s.pid); if (p) { s.name = p.name; s.avatar = p.avatar; } } });
    const seats = this.seatsFor(room);
    for (const s of M.seats) if (s.pid && !s.left) this.sendP(this.players.get(s.pid), { t: 'seats', seats, now: Date.now() });
  }

  onAct(conn, P, room, m) {
    const M = room.match;
    const ack = (ok, err) => this.send(conn.ws, { t: 'ack', aid: m.aid == null ? null : m.aid, ok, err });
    if (!M || M.over) return ack(false, 'Không có ván nào đang chơi');
    const seat = M.seats.findIndex((s) => s.pid === P.pid && !s.left);
    if (seat < 0) return ack(false, 'Bạn đang xem, chưa có ghế trong ván này');
    if (m.aid != null && P.lastAid === m.aid) return this.send(conn.ws, { t: 'ack', aid: m.aid, ok: true, dup: true });
    const a = sanitizeAction(m.a);
    if (!a) return ack(false, 'Hành động không hợp lệ');
    a.p = seat;
    // every action names the state version it was made against; a late click on an old table is refused
    if (a.type !== 'declare' && !(M.G.loose && M.G.loose(M.state)) && m.v !== M.state.actionId) {
      ack(false, 'stale');
      return this.sendMatch(room, P, false);
    }
    if (M.seats[seat].auto && !M.seats[seat].left) { M.seats[seat].auto = false; this.syncMatchSeats(room); }
    const res = this.apply(room, a);
    if (!res.ok) return ack(false, res.err);
    P.lastAid = m.aid;
    ack(true);
  }

  // The single place a state changes.
  apply(room, a, batch) {
    const M = room.match;
    if (!M || M.over) return { ok: false, err: 'Ván đã kết thúc' };
    const r = M.G.step(M.state, a);
    if (!r.ok) return r;
    M.state = r.state;
    const wait = M.G.eventWait(r.events, M.fast) * this.opts.timeScale;
    if (wait) M.holdUntil = Math.max(M.holdUntil, Date.now() + wait);
    if (M.state.phase === 'over' && !M.over) {
      M.over = true; this.clearTimers(room); M.win = null;
      const w = M.G.winner(M.state);
      if (w != null && w >= 0 && room.series) room.series.wins[w] = (room.series.wins[w] || 0) + 1;
      this.payout(room);
    } else if (!batch) this.schedule(room, true);
    this.broadcast(room, r.events, a);
    if (M.over) this.pushRoom(room);
    return { ok: true, state: M.state };
  }
  broadcast(room, events, a) {
    const M = room.match; const now = Date.now();
    M.seats.forEach((s, v) => {
      if (!s.pid || s.left) return;
      const P = this.players.get(s.pid); if (!P || !P.ws) return;
      this.send(P.ws, {
        t: 'update', by: a ? a.p : null, kind: a ? a.type : null, state: M.G.mask(M.state, v), events: M.G.filterEvents(events, v, M.state),
        timer: this.timerInfo(M), over: M.over, series: M.over ? { n: room.series.n, wins: room.series.wins.slice() } : undefined, payout: M.over ? M.payout : undefined, now,
      });
    });
  }
  pushTimer(room) {
    const M = room.match; if (!M) return;
    const m = { t: 'timer', timer: this.timerInfo(M), actionId: M.state.actionId, now: Date.now() };
    for (const s of M.seats) if (s.pid && !s.left) this.sendP(this.players.get(s.pid), m);
  }
  clearTimers(room) { const M = room.match; if (!M) return; M.timers.forEach(clearTimeout); M.timers = []; }

  // Plan bots and timers for the current state (re-run after every change).
  schedule(room, quiet) {
    const M = room.match; if (!M || M.over) return;
    this.clearTimers(room);
    const now = Date.now();
    if (now < M.holdUntil) {
      if (M.win) { M.win = null; if (!quiet) this.pushTimer(room); }
      M.timers.push(setTimeout(() => this.schedule(room), M.holdUntil - now));
      return;
    }
    const st = M.state;
    const ctx = {
      fast: M.fast, rng: M.rng,
      isBot: (p) => M.seats[p].kind === 'bot' || M.seats[p].auto,
      prof: (p) => M.seats[p].prof || { pers: 'pixel', diff: 'normal' },
      humans: M.seats.filter((s) => s.kind === 'human' && !s.auto).length,
      // a bot's think time is fixed when first planned, so re-planning after other moves does not push it back
      due: (key, ms) => { if (!M.due.has(key)) { if (M.due.size > 500) M.due.clear(); M.due.set(key, now + ms * this.opts.timeScale); } return Math.max(0, (M.due.get(key) - now) / this.opts.timeScale); },
      windowLeft: (key, ms) => (M.win && M.win.key === key ? (M.win.end - now) / this.opts.timeScale : ms),
    };
    const plan = M.G.plan(st, ctx);
    const before = M.win ? M.win.key + ':' + M.win.end : '';
    if (plan.window && plan.window.key !== M.expired) {
      const w = plan.window;
      const end = M.win && M.win.key === w.key ? M.win.end : now + w.ms * this.opts.timeScale;
      M.win = { key: w.key, end, ms: w.ms, kind: w.kind, p: w.p == null ? null : w.p };
      M.timers.push(setTimeout(() => {
        if (room.match !== M || M.over) return;
        M.expired = w.key; M.win = null;
        const v0 = M.state.actionId;
        w.expire(M.state, (a) => { const r = this.apply(room, a, true); return r.ok ? r.state : null; });
        if (M.state.actionId === v0) this.pushTimer(room);
        this.schedule(room);
      }, Math.max(0, end - now)));
    } else M.win = null;
    for (const b of plan.bots) {
      M.timers.push(setTimeout(() => {
        if (room.match !== M || M.over) return;
        let a = b.decide(M.state);
        let r = a ? this.apply(room, a) : null;
        if (r && !r.ok) {
          // never let a confused bot stall the table: fall back to a safe legal move
          this.opts.log('bot action refused', a, r.err);
          if (M.G.waitingOn(M.state).includes(b.p)) {
            const L = M.G.legalActions(M.state, b.p);
            a = L.find((x) => x.type === 'draw' || x.type === 'pass' || x.type === 'accept') || L[0];
            if (a && a.type === 'play' && M.G.id === 'cc' && !a.color) a.color = 'r';
            if (a) r = this.apply(room, a);
          }
        }
      }, Math.max(0, b.delay * this.opts.timeScale)));
    }
    const after = M.win ? M.win.key + ':' + M.win.end : '';
    if (!quiet && before !== after) this.pushTimer(room);
  }
}

module.exports = { Hub, sanitizeAction };
