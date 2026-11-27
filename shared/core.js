/* TableTogether core: seeded RNG + small helpers. Pure, no DOM. */
(function (G) {
  const TT = G.TT || (G.TT = {});
  TT.retro = G.TT_LOOK === 'retro'; // style A: pixel frames, readable text, illustrated cards
  TT.modern = G.TT_LOOK === 'modern'; // set by `node build.js modern`: smooth look, no pixel art
  // mulberry32 over an integer kept in an object so state stays JSON-serializable
  function rnd(holder) {
    let t = (holder.rng = (holder.rng + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rint(holder, n) { return Math.floor(rnd(holder) * n); }
  function shuffle(holder, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = rint(holder, i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  // A standalone RNG for bots / UI so they never touch engine randomness
  function makeRng(seed) {
    const h = { rng: seed | 0 };
    const f = () => rnd(h);
    f.int = (n) => Math.floor(rnd(h) * n);
    f.pick = (a) => a[Math.floor(rnd(h) * a.length)];
    f.chance = (p) => rnd(h) < p;
    f.state = h;
    return f;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  TT.core = { rnd, rint, shuffle, makeRng, clone };

  // Bot personalities shared by both games. Weights nudge choices, never break rules.
  TT.PERSONALITIES = [
    { id: 'miso', name: 'Miso', trait: 'Thận trọng', color: '#e9c46a', w: { caution: 0.35, hoard: 0.1, aggro: -0.1, chaos: 0, action: 0 } },
    { id: 'mochi', name: 'Mochi', trait: 'Thích giữ bài', color: '#f4a6c1', w: { caution: 0.1, hoard: 0.4, aggro: 0, chaos: 0, action: -0.2 } },
    { id: 'pixel', name: 'Pixel', trait: 'Chiến thuật', color: '#5fd3e8', w: { caution: 0.15, hoard: 0.15, aggro: 0.1, chaos: -0.1, action: 0 } },
    { id: 'tofu', name: 'Tofu', trait: 'Thích phản công', color: '#f2efe4', w: { caution: 0, hoard: 0, aggro: 0.4, chaos: 0, action: 0.1 } },
    { id: 'nori', name: 'Nori', trait: 'Khó đoán', color: '#7ccf8a', w: { caution: 0, hoard: 0, aggro: 0, chaos: 0.35, action: 0 } },
    { id: 'boba', name: 'Boba', trait: 'Mê bài chức năng', color: '#c58b5a', w: { caution: -0.1, hoard: -0.2, aggro: 0.1, chaos: 0, action: 0.45 } },
  ];
  TT.persById = (id) => TT.PERSONALITIES.find((p) => p.id === id) || TT.PERSONALITIES[0];
})(typeof window !== 'undefined' ? window : globalThis);
