/* Original chiptune sound effects + a small procedural music loop, all synthesized with Web Audio. */
(function (G) {
  const TT = G.TT;
  const A = { ctx: null, master: null, sfxBus: null, musicBus: null, vol: { master: 0.8, music: 0.35, sfx: 0.8, mute: false }, musicOn: false, musicTimer: null, theme: 'menu', lastHover: 0 };
  function init() {
    if (A.ctx) return true;
    const AC = G.AudioContext || G.webkitAudioContext; if (!AC) return false;
    try {
      A.ctx = new AC();
      A.master = A.ctx.createGain(); A.master.connect(A.ctx.destination);
      A.sfxBus = A.ctx.createGain(); A.sfxBus.connect(A.master);
      A.musicBus = A.ctx.createGain(); A.musicBus.connect(A.master);
      const n = A.ctx.sampleRate; const buf = A.ctx.createBuffer(1, n, n); const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      A.noise = buf;
      apply();
      return true;
    } catch (e) { A.ctx = null; return false; }
  }
  function apply() {
    if (!A.ctx) return;
    const t = A.ctx.currentTime;
    A.master.gain.setTargetAtTime(A.vol.mute ? 0 : A.vol.master, t, 0.02);
    A.sfxBus.gain.setTargetAtTime(A.vol.sfx, t, 0.02);
    A.musicBus.gain.setTargetAtTime(A.vol.music * 0.5, t, 0.05);
  }
  function setVolume(v) { Object.assign(A.vol, v); apply(); if (A.ctx && A.vol.music > 0 && A.musicOn && !A.musicTimer) startMusic(A.theme); }
  function resume() { if (!init()) return; if (A.ctx.state === 'suspended') A.ctx.resume(); }

  function tone(freq, dur, type, vol, opts) {
    if (!A.ctx) return; opts = opts || {};
    const t0 = A.ctx.currentTime + (opts.delay || 0);
    const o = A.ctx.createOscillator(); const g = A.ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t0);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(opts.bus || A.sfxBus); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, opts) {
    if (!A.ctx) return; opts = opts || {};
    const t0 = A.ctx.currentTime + (opts.delay || 0);
    const s = A.ctx.createBufferSource(); s.buffer = A.noise;
    const f = A.ctx.createBiquadFilter(); f.type = opts.type || 'bandpass'; f.frequency.setValueAtTime(opts.freq || 2000, t0);
    if (opts.sweep) f.frequency.exponentialRampToValueAtTime(opts.sweep, t0 + dur);
    f.Q.value = opts.q || 1;
    const g = A.ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(A.sfxBus); s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
  }
  const SFX = {
    click() { tone(660, 0.05, 'square', 0.08); tone(990, 0.04, 'square', 0.05, { delay: 0.03 }); },
    hover() { const now = performance.now(); if (now - A.lastHover < 45) return; A.lastHover = now; tone(1320 + Math.random() * 120, 0.025, 'triangle', 0.03); },
    select() { tone(880, 0.06, 'square', 0.07, { slide: 1180 }); },
    deny() { tone(180, 0.12, 'square', 0.08, { slide: 120 }); },
    draw() { noise(0.09, 0.18, { freq: 3500, sweep: 1500, q: 0.8 }); tone(520, 0.05, 'triangle', 0.05, { delay: 0.04 }); },
    place() { noise(0.06, 0.25, { freq: 1200, type: 'lowpass' }); tone(196, 0.08, 'square', 0.08, { slide: 130 }); },
    shuffle() { for (let i = 0; i < 9; i++) noise(0.05, 0.14, { freq: 2500 + Math.random() * 1500, delay: i * 0.045, q: 1.5 }); },
    deal() { noise(0.05, 0.12, { freq: 4200, q: 0.9 }); },
    reverse() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.07, 'square', 0.06, { delay: i * 0.05 })); [1046, 784].forEach((f, i) => tone(f, 0.07, 'triangle', 0.05, { delay: 0.22 + i * 0.05 })); },
    skip() { tone(440, 0.07, 'square', 0.08); tone(220, 0.14, 'square', 0.08, { delay: 0.07, slide: 140 }); },
    plus() { [330, 392, 494].forEach((f, i) => tone(f, 0.08, 'sawtooth', 0.05, { delay: i * 0.06 })); },
    wild() { [523, 659, 784, 988, 1175].forEach((f, i) => tone(f, 0.09, 'triangle', 0.06, { delay: i * 0.04 })); },
    turn() { tone(784, 0.07, 'triangle', 0.07); tone(1175, 0.1, 'triangle', 0.06, { delay: 0.07 }); },
    alert() { tone(988, 0.08, 'square', 0.07); tone(988, 0.08, 'square', 0.07, { delay: 0.12 }); },
    reaction() { tone(300, 0.05, 'square', 0.09, { slide: 900 }); noise(0.12, 0.2, { freq: 1800, sweep: 600 }); tone(600, 0.1, 'square', 0.06, { delay: 0.08, slide: 200 }); },
    hiss() { noise(0.35, 0.3, { freq: 5000, type: 'highpass', q: 0.5 }); tone(140, 0.2, 'sawtooth', 0.05, { slide: 90 }); },
    purr() { for (let i = 0; i < 6; i++) tone(70 + (i % 2) * 6, 0.06, 'sawtooth', 0.05, { delay: i * 0.06 }); },
    peek() { [880, 1320, 1760].forEach((f, i) => tone(f, 0.12, 'sine', 0.06, { delay: i * 0.07 })); },
    fuse() { noise(0.6, 0.12, { freq: 6000, type: 'highpass', q: 0.3 }); },
    boom() { noise(0.9, 0.55, { freq: 900, type: 'lowpass', sweep: 80, q: 0.7 }); tone(110, 0.6, 'sawtooth', 0.12, { slide: 35 }); tone(660, 0.12, 'square', 0.05, { delay: 0.35, slide: 1320 }); },
    saved() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.08, 'triangle', 0.07, { delay: i * 0.06 })); },
    victory() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, i === 6 ? 0.4 : 0.11, 'square', 0.07, { delay: i * 0.11 })); [262, 330, 392].forEach((f, i) => tone(f, 0.5, 'triangle', 0.06, { delay: 0.66 + i * 0.02 })); },
    defeat() { [392, 370, 349, 330].forEach((f, i) => tone(f, i === 3 ? 0.5 : 0.18, 'triangle', 0.08, { delay: i * 0.2 })); },
    tick() { tone(1500, 0.02, 'square', 0.04); },
  };
  function play(name) { if (!A.ctx || A.vol.mute) return; const f = SFX[name]; if (f) try { f(); } catch (e) { /* ignore */ } }

  // ----- music: 16-step loop, bass + arpeggio + soft hat, key changes by theme -----
  const THEMES = {
    menu: { root: 57, prog: [0, 5, 3, 7], tempo: 108, arp: [0, 7, 12, 16] },
    cc: { root: 60, prog: [0, 9, 5, 7], tempo: 126, arp: [0, 4, 7, 12] },
    bc: { root: 55, prog: [0, 3, 8, 7], tempo: 116, arp: [0, 3, 7, 10] },
  };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function startMusic(theme) {
    A.theme = theme || A.theme; A.musicOn = true;
    if (!A.ctx || A.vol.music <= 0) return;
    stopMusicTimer();
    const T = THEMES[A.theme] || THEMES.menu; const stepDur = 60 / T.tempo / 2;
    let stepN = 0; let next = A.ctx.currentTime + 0.1;
    const sched = () => {
      if (!A.ctx) return;
      while (next < A.ctx.currentTime + 0.25) {
        const bar = Math.floor(stepN / 16) % 4; const s = stepN % 16; const chord = T.root + T.prog[bar];
        const at = next - A.ctx.currentTime;
        if (s % 4 === 0) tone(mtof(chord - 24), stepDur * 1.8, 'triangle', 0.16, { delay: at, bus: A.musicBus });
        if (s % 2 === 0) tone(mtof(chord + T.arp[(s / 2) % 4]), stepDur * 0.9, 'square', 0.035, { delay: at, bus: A.musicBus });
        if (s % 4 === 2 && A.noise) { const t0 = next; const src = A.ctx.createBufferSource(); src.buffer = A.noise; const f = A.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = A.ctx.createGain(); g.gain.setValueAtTime(0.05, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04); src.connect(f); f.connect(g); g.connect(A.musicBus); src.start(t0); src.stop(t0 + 0.05); }
        next += stepDur; stepN++;
      }
    };
    sched(); A.musicTimer = setInterval(sched, 90);
  }
  function stopMusicTimer() { if (A.musicTimer) clearInterval(A.musicTimer); A.musicTimer = null; }
  function stopMusic() { A.musicOn = false; stopMusicTimer(); }
  TT.audio = { init, resume, play, setVolume, startMusic, stopMusic, state: A };
})(typeof window !== 'undefined' ? window : globalThis);
