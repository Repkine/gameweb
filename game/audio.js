'use strict';

(function () {
  const STORE_KEY = 'gameweb_audio_v1';
  let prefs = { muted: false, music: true };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      prefs.muted = Boolean(parsed.muted);
      prefs.music = parsed.music !== false;
    }
  } catch (_) {}

  let ctx = null;
  let themeName = 'none';
  let musicTimer = null;
  let musicStep = 0;
  let lastBlip = 0;
  let lastStep = 0;

  function savePrefs() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (_) {}
    if (typeof window !== 'undefined' && window.HorrorAudio) {
      window.HorrorAudio.muted = prefs.muted;
    }
  }

  function ensure() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (_) { return null; }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(f0, f1, dur, type, vol, delay) {
    if (prefs.muted) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(Math.max(40, f0), t0);
      if (f1 && f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.06, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (_) {}
  }

  function noise(dur, vol, freq) {
    if (prefs.muted) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq || 900;
      const gain = c.createGain();
      gain.gain.setValueAtTime(vol || 0.04, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      src.start();
    } catch (_) {}
  }

  const VOICES = {
    cabj: { f: 165, spread: 34, type: 'triangle' },
    repkine: { f: 255, spread: 42, type: 'square', vol: 0.024 },
    repkine_g: { f: 255, spread: 42, type: 'square', vol: 0.024 },
    gumus: { f: 205, spread: 38, type: 'triangle' },
    gumus_left: { f: 205, spread: 38, type: 'triangle' },
    gumus_p: { f: 205, spread: 38, type: 'triangle' },
    listr: { f: 295, spread: 48, type: 'triangle' },
    listr_sleep: { f: 145, spread: 18, type: 'sine', vol: 0.032 },
    ded: { f: 138, spread: 24, type: 'sawtooth', vol: 0.02 },
    ded_indy: { f: 138, spread: 24, type: 'sawtooth', vol: 0.02 },
    emilia: { f: 420, spread: 60, type: 'sine', vol: 0.034 },
    magzi: { f: 340, spread: 95, type: 'sawtooth', vol: 0.022 },
    magzi_g: { f: 340, spread: 95, type: 'sawtooth', vol: 0.022 },
    chaban: { f: 175, spread: 45, type: 'square', vol: 0.018 },
    alikhan: { f: 235, spread: 50, type: 'sawtooth', vol: 0.02 }
  };

  function voiceBlip(speakerId) {
    if (prefs.muted) return;
    const now = performance.now();
    if (now - lastBlip < 48) return;
    lastBlip = now;
    const v = VOICES[speakerId] || { f: 220, spread: 40, type: 'triangle', vol: 0.03 };
    const pitch = v.f + (Math.random() - 0.5) * v.spread;
    tone(pitch, pitch * 0.94, 0.042, v.type, v.vol || 0.034);
  }

  const THEMES = {
    menu: { ms: 460, type: 'triangle', vol: 0.024, notes: [220, 261.6, 329.6, 293.7, 196, 246.9, 293.7, 261.6] },
    field: { ms: 620, type: 'sine', vol: 0.02, notes: [196, 0, 246.9, 0, 220, 0, 261.6, 196] },
    horror: { ms: 900, type: 'sawtooth', vol: 0.012, notes: [98, 0, 103.8, 0, 82.4, 0, 0, 92.5] },
    drive: { ms: 260, type: 'triangle', vol: 0.022, notes: [110, 110, 164.8, 130.8, 110, 146.8, 130.8, 98] },
    steppe: { ms: 520, type: 'triangle', vol: 0.02, notes: [146.8, 0, 220, 196, 174.6, 0, 146.8, 130.8] }
  };

  function stopMusicLoop() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  function startMusicLoop() {
    stopMusicLoop();
    if (prefs.muted || !prefs.music || themeName === 'none') return;
    const t = THEMES[themeName];
    if (!t) return;
    musicTimer = setInterval(() => {
      if (prefs.muted || !prefs.music || document.hidden) return;
      if (!ctx || ctx.state !== 'running') return;
      const n = t.notes[musicStep % t.notes.length];
      musicStep++;
      if (n > 0) tone(n, n, Math.min(0.45, t.ms / 1200), t.type, t.vol);
    }, t.ms);
  }

  function setTheme(name) {
    const next = THEMES[name] ? name : 'none';
    if (next === themeName && musicTimer) return;
    themeName = next;
    musicStep = 0;
    startMusicLoop();
  }

  function toggleMute() {
    prefs.muted = !prefs.muted;
    savePrefs();
    if (prefs.muted) stopMusicLoop();
    else { ensure(); startMusicLoop(); }
    return prefs.muted;
  }

  function unlock() {
    ensure();
    if (!musicTimer && !prefs.muted && prefs.music && themeName !== 'none') startMusicLoop();
  }

  if (typeof document !== 'undefined') {
    ['pointerdown', 'keydown'].forEach((ev) => {
      document.addEventListener(ev, unlock, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopMusicLoop();
      else startMusicLoop();
    });
  }

  window.GameAudio = {
    ensure,
    tone,
    voiceBlip,
    setTheme,
    toggleMute,
    isMuted: () => prefs.muted,
    click: () => tone(520, 410, 0.055, 'triangle', 0.05),
    hover: () => tone(640, 680, 0.03, 'sine', 0.02),
    pickup: () => { tone(523, 659, 0.08, 'triangle', 0.06); tone(784, 988, 0.11, 'triangle', 0.05, 0.06); },
    energy: () => {
      tone(523, 523, 0.08, 'square', 0.035);
      tone(659, 659, 0.08, 'square', 0.035, 0.07);
      tone(784, 1046, 0.18, 'triangle', 0.06, 0.14);
    },
    smoke: () => noise(0.32, 0.055, 680),
    smarcha: () => tone(240, 92, 0.18, 'sawtooth', 0.045),
    blast: () => { noise(0.38, 0.11, 420); tone(140, 40, 0.34, 'sawtooth', 0.07); },
    step: () => {
      const now = performance.now();
      if (now - lastStep < 170) return;
      lastStep = now;
      noise(0.035, 0.015, 500);
    },
    win: () => {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.055, i * 0.08));
    },
    fail: () => {
      tone(220, 146, 0.18, 'sawtooth', 0.055);
      tone(146, 82, 0.28, 'sawtooth', 0.055, 0.14);
    },
    achieve: () => {
      [587, 740, 880, 1175].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.06, i * 0.07));
    }
  };
})();
