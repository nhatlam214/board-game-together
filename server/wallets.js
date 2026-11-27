// Player records that survive a restart: id, name, avatar, coins, owned cosmetics, check-in count.
// Kept in one JSON file (DATA_DIR/players.json), written atomically a moment after each change.
// The browser token is never stored, only its SHA-256.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const TT = require('./engine');

const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

class Wallets {
  constructor(opts = {}) {
    this.file = opts.dir ? path.join(opts.dir, 'players.json') : null;
    this.byHash = new Map(); this.byPid = new Map();
    this.grantsPerIp = opts.grantsPerIp == null ? 5 : opts.grantsPerIp; // new players per address per day that get the starting coins
    this.ipDay = new Map();
    this.log = opts.log || (() => {});
    this.now = opts.now || (() => Date.now());
    if (this.file) this.load();
  }
  load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const r of data.players || []) { this.byHash.set(r.th, r); this.byPid.set(r.pid, r); }
      this.log('loaded', this.byPid.size, 'players');
    } catch (e) { if (e.code !== 'ENOENT') this.log('could not read', this.file, e.message); }
  }
  save() {
    if (!this.file || this.pend) return;
    this.pend = setTimeout(() => this.flush(), 500);
    if (this.pend.unref) this.pend.unref();
  }
  flush() {
    clearTimeout(this.pend); this.pend = null;
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, players: [...this.byPid.values()] }));
      fs.renameSync(tmp, this.file);
    } catch (e) { this.log('could not save', e.message); }
  }

  find(token) { return token ? this.byHash.get(hash(token)) || null : null; }
  get(pid) { return this.byPid.get(pid) || null; }
  create(pid, token, name, avatar, ip) {
    const day = TT.econ.dayOf(this.now()); const k = day + '|' + (ip || '?');
    const n = this.ipDay.get(k) || 0; this.ipDay.set(k, n + 1);
    if (this.ipDay.size > 5000) this.ipDay.clear();
    const grant = n < this.grantsPerIp ? TT.econ.START : 0;
    const r = { pid, th: hash(token), name, avatar, coins: grant, owned: [], ci: { last: null, n: 0 }, created: this.now(), games: 0 };
    this.byHash.set(r.th, r); this.byPid.set(pid, r); this.save();
    return r;
  }
  touch(r, name, avatar) { if (r.name !== name || r.avatar !== avatar) { r.name = name; r.avatar = avatar; this.save(); } }

  // every coin change goes through here
  add(r, delta) { r.coins = Math.max(0, r.coins + (delta | 0)); this.save(); return r.coins; }
  charge(r, amount) { if (r.coins < amount) return false; r.coins -= amount; this.save(); return true; }

  checkin(r) {
    const res = TT.econ.checkin(r.ci, this.now());
    if (res.ok) { r.ci = res.ci; r.coins += res.amount; this.save(); }
    return res;
  }
  buy(r, key) {
    const it = TT.econ.item(key);
    if (!it) return { ok: false, err: 'Không có món này' };
    if (r.owned.includes(key)) return { ok: false, err: 'Bạn đã có món này' };
    if (r.coins < it.price) return { ok: false, err: 'Không đủ xu' };
    r.coins -= it.price; r.owned.push(key); this.save();
    return { ok: true, item: it };
  }
  view(r) {
    const ci = TT.econ.checkinInfo(r.ci, this.now());
    return { coins: r.coins, owned: r.owned.slice(), checkin: { can: ci.can, n: ci.nth, streak: ci.nth, amount: ci.amount, next: ci.next, nextIn: ci.nextIn } };
  }
}

module.exports = { Wallets, hash };
