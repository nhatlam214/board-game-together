/* Local persistence (this browser only), stats, unlocks and achievements. */
(function (G) {
  const TT = G.TT;
  const KEY = 'tabletogether.v1';
  const DEF = {
    settings: { master: 0.8, music: 0.35, sfx: 0.8, mute: false, crt: G.TT_LOOK === 'modern' ? 0 : 0.35, motion: 'full', fast: false, hints: true, chatter: true, autoDeclare: false, theme: 'auto', bgAnim: true },
    profile: { name: 'Bạn', avatar: 'you', back: 'classic' },
    stats: { games: 0, wins: 0, losses: 0, ccGames: 0, ccWins: 0, bcGames: 0, bcWins: 0, hardWins: 0, expertWins: 0, streak: 0, bestStreak: 0, cardsPlayed: 0, defused: 0, nopes: 0, catches: 0, challengesWon: 0, localGames: 0, minutes: 0 },
    last: { cc: null, bc: null },
    save: null,
    seenAch: {},
  };
  let D = null; let ok = true;
  function load() {
    let raw = null;
    try { raw = G.localStorage.getItem(KEY); } catch (e) { ok = false; }
    let d = {};
    try { d = raw ? JSON.parse(raw) : {}; } catch (e) { d = {}; }
    D = {
      settings: Object.assign({}, DEF.settings, d.settings || {}),
      profile: Object.assign({}, DEF.profile, d.profile || {}),
      stats: Object.assign({}, DEF.stats, d.stats || {}),
      last: Object.assign({}, DEF.last, d.last || {}),
      save: d.save || null,
      seenAch: Object.assign({}, d.seenAch || {}),
    };
    return D;
  }
  let pend = null;
  function save(now) {
    if (!D) return;
    const w = () => { pend = null; try { G.localStorage.setItem(KEY, JSON.stringify(D)); ok = true; } catch (e) { ok = false; } };
    if (now) { clearTimeout(pend); w(); } else if (!pend) pend = setTimeout(w, 400);
  }
  function reset() { try { G.localStorage.removeItem(KEY); } catch (e) { /* ignore */ } load(); save(true); }

  const statVal = (s) => (D ? D.stats[s] || 0 : 0);
  function unlocked(def) { return !def || statVal(def.stat) >= def.n; }

  const THEMES = {
    auto: { name: 'Theo trò chơi', unlock: null },
    felt: { name: 'Nỉ Xanh', unlock: null },
    dusk: { name: 'Hoàng Hôn', unlock: { stat: 'wins', n: 5, label: 'Thắng 5 ván' } },
    arcade: { name: 'Máy Thùng', unlock: { stat: 'games', n: 10, label: 'Chơi 10 ván' } },
  };

  const ACH = [
    { id: 'first', name: 'Ván Đầu Tiên', desc: 'Chơi xong 1 ván.', test: (s) => s.games >= 1 },
    { id: 'win1', name: 'Mở Hàng', desc: 'Thắng 1 ván.', test: (s) => s.wins >= 1 },
    { id: 'cc5', name: 'Thợ Pha Màu', desc: 'Thắng 5 ván Color Clash.', test: (s) => s.ccWins >= 5 },
    { id: 'bc5', name: 'Người Dỗ Mèo', desc: 'Thắng 5 ván Boom Cats.', test: (s) => s.bcWins >= 5 },
    { id: 'streak3', name: 'Đang Lên Tay', desc: 'Thắng 3 ván liên tiếp.', test: (s) => s.bestStreak >= 3 },
    { id: 'hard', name: 'Không Ngán Ai', desc: 'Thắng 1 ván có máy ở độ Khó trở lên.', test: (s) => s.hardWins >= 1 },
    { id: 'expert', name: 'Đại Kiện Tướng', desc: 'Thắng 1 ván có máy Chuyên Gia.', test: (s) => s.expertWins >= 1 },
    { id: 'defuse10', name: 'Cuộn Len Thần Kỳ', desc: 'Dỗ Mèo Bùm 10 lần.', test: (s) => s.defused >= 10 },
    { id: 'nope10', name: 'Lông Dựng Đứng', desc: 'Đánh Xù Lông 10 lần.', test: (s) => s.nopes >= 10 },
    { id: 'catch3', name: 'Mắt Diều Hâu', desc: 'Bắt lỗi quên báo 3 lần.', test: (s) => s.catches >= 3 },
    { id: 'challenge', name: 'Dám Nghi Ngờ', desc: 'Thách đấu +4 thành công.', test: (s) => s.challengesWon >= 1 },
    { id: 'local', name: 'Chung Một Bàn', desc: 'Chơi 1 ván chung một máy.', test: (s) => s.localGames >= 1 },
  ];
  // everything that can be unlocked (for the "new unlock" list after a match)
  function unlockList() {
    const out = [];
    for (const k in TT.art.BACKS) { const b = TT.art.BACKS[k]; if (b.unlock) out.push({ key: 'back:' + k, name: 'Lưng bài ' + b.name, ok: unlocked(b.unlock) }); }
    for (const k in TT.art.AVATARS) { const a = TT.art.AVATARS[k]; if (a.unlock) out.push({ key: 'av:' + k, name: 'Chân dung ' + a.name, ok: unlocked(a.unlock) }); }
    for (const k in THEMES) { const t = THEMES[k]; if (t.unlock) out.push({ key: 'th:' + k, name: 'Nền bàn ' + t.name, ok: unlocked(t.unlock) }); }
    for (const a of ACH) out.push({ key: 'ach:' + a.id, name: 'Thành tựu: ' + a.name, ok: a.test(D.stats) });
    return out;
  }

  TT.store = { load, save, reset, get d() { return D; }, get ok() { return ok; }, unlocked, THEMES, ACH, unlockList, statVal };
})(window);
