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
  let masterGain = null;
  let masterFilter = null;
  let noiseBuf = null;
  let themeName = 'none';
  let musicTimer = null;
  let musicStep = 0;
  let lastBlip = 0;
  let lastStep = 0;

  function ensure() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterFilter = ctx.createBiquadFilter();
        masterFilter.type = 'lowpass';
        masterFilter.frequency.value = 3400;
        masterFilter.Q.value = 0.6;
        masterGain = ctx.createGain();
        masterGain.gain.value = prefs.muted ? 0.0001 : 0.85;
        masterFilter.connect(masterGain);
        masterGain.connect(ctx.destination);
      } catch (_) { return null; }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function outNode(c) {
    return masterFilter || c.destination;
  }

  function getNoiseBuffer(c) {
    if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
    const len = Math.floor(c.sampleRate * 1.0);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  function savePrefs() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (_) {}
    if (masterGain && ctx) {
      masterGain.gain.setValueAtTime(prefs.muted ? 0.0001 : 0.85, ctx.currentTime);
    }
    if (typeof window !== 'undefined' && window.HorrorAudio) {
      window.HorrorAudio.muted = prefs.muted;
    }
  }

  function tone(f0, f1, dur, type, vol, delay, filterHz) {
    if (prefs.muted) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(Math.max(32, f0), t0);
      if (f1 && f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(32, f1), t0 + dur);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.06, t0 + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      if (filterHz) {
        const flt = c.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = filterHz;
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(outNode(c));
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (_) {}
  }

  function pad(freq, dur, vol, delay, filterHz) {
    if (prefs.muted || !freq) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      const t0 = c.currentTime + (delay || 0);
      const osc1 = c.createOscillator();
      const osc2 = c.createOscillator();
      const flt = c.createBiquadFilter();
      const gain = c.createGain();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, t0);
      osc2.frequency.setValueAtTime(freq * 1.004, t0);
      flt.type = 'lowpass';
      flt.frequency.value = filterHz || 700;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.02, t0 + Math.min(0.18, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc1.connect(flt);
      osc2.connect(flt);
      flt.connect(gain);
      gain.connect(outNode(c));
      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + dur + 0.05);
      osc2.stop(t0 + dur + 0.05);
    } catch (_) {}
  }

  function noise(dur, vol, freq, type, delay) {
    if (prefs.muted) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      const t0 = c.currentTime + (delay || 0);
      const src = c.createBufferSource();
      src.buffer = getNoiseBuffer(c);
      const filter = c.createBiquadFilter();
      filter.type = type || 'lowpass';
      filter.frequency.value = freq || 900;
      const gain = c.createGain();
      gain.gain.setValueAtTime(vol || 0.04, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(outNode(c));
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (_) {}
  }

  function kick(vol, delay) {
    tone(125, 38, 0.14, 'sine', vol || 0.06, delay || 0);
  }

  function hat(vol, delay) {
    noise(0.04, vol || 0.015, 4800, 'highpass', delay || 0);
  }

  function snare(vol, delay) {
    noise(0.11, vol || 0.024, 1700, 'bandpass', delay || 0);
    tone(190, 95, 0.06, 'triangle', (vol || 0.024) * 0.5, delay || 0);
  }

  const VOICES = {
    cabj: { f: 165, spread: 34, type: 'triangle' },
    repkine: { f: 255, spread: 42, type: 'square', vol: 0.022 },
    repkine_g: { f: 255, spread: 42, type: 'square', vol: 0.022 },
    gumus: { f: 205, spread: 38, type: 'triangle' },
    gumus_left: { f: 205, spread: 38, type: 'triangle' },
    gumus_p: { f: 205, spread: 38, type: 'triangle' },
    listr: { f: 295, spread: 48, type: 'triangle' },
    listr_sleep: { f: 145, spread: 18, type: 'sine', vol: 0.032 },
    listr_annoyed: { f: 245, spread: 36, type: 'sawtooth', vol: 0.02 },
    ded: { f: 138, spread: 24, type: 'sawtooth', vol: 0.02 },
    ded_indy: { f: 138, spread: 24, type: 'sawtooth', vol: 0.02 },
    ded_smile: { f: 158, spread: 26, type: 'triangle', vol: 0.028 },
    gosha: { f: 188, spread: 32, type: 'triangle', vol: 0.03 },
    gosha_panic: { f: 235, spread: 58, type: 'square', vol: 0.02 },
    cashier_lenta: { f: 162, spread: 22, type: 'square', vol: 0.018 },
    emilia: { f: 420, spread: 60, type: 'sine', vol: 0.034 },
    magzi: { f: 340, spread: 95, type: 'sawtooth', vol: 0.022 },
    magzi_g: { f: 340, spread: 95, type: 'sawtooth', vol: 0.022 },
    chaban: { f: 175, spread: 45, type: 'square', vol: 0.018 },
    chaban_angry: { f: 148, spread: 52, type: 'sawtooth', vol: 0.02 },
    alikhan: { f: 235, spread: 50, type: 'sawtooth', vol: 0.02 },
    arkady: { f: 120, spread: 36, type: 'sawtooth', vol: 0.019 }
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
    menu: {
      ms: 360, lp: 2400,
      bass: [110, 0, 0, 0, 87.3, 0, 0, 0, 98, 0, 0, 0, 82.4, 0, 0, 0],
      lead: [440, 0, 523.3, 659.3, 0, 587.3, 523.3, 0, 392, 0, 493.9, 587.3, 0, 523.3, 440, 329.6],
      pad:  [220, 0, 0, 0, 174.6, 0, 0, 0, 196, 0, 0, 0, 164.8, 0, 0, 0],
      leadType: 'triangle', leadVol: 0.022, bassType: 'sawtooth', bassVol: 0.014, padVol: 0.016,
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]
    },
    cabj: {
      ms: 340, lp: 1850,
      bass: [73.4, 0, 73.4, 0, 58.3, 0, 58.3, 0, 65.4, 0, 65.4, 0, 55, 0, 65.4, 0],
      lead: [293.7, 0, 349.2, 0, 440, 392, 0, 349.2, 329.6, 0, 293.7, 0, 261.6, 0, 293.7, 0],
      pad:  [146.8, 0, 0, 0, 116.5, 0, 0, 0, 130.8, 0, 0, 0, 110, 0, 0, 0],
      leadType: 'sine', leadVol: 0.026, bassType: 'triangle', bassVol: 0.024, padVol: 0.016,
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1]
    },
    field: {
      ms: 360, lp: 2000,
      bass: [98, 0, 0, 0, 82.4, 0, 0, 0, 73.4, 0, 0, 0, 82.4, 0, 0, 0],
      lead: [392, 0, 493.9, 0, 440, 0, 392, 329.6, 293.7, 0, 329.6, 0, 392, 0, 0, 0],
      pad:  [196, 0, 0, 0, 164.8, 0, 0, 0, 146.8, 0, 0, 0, 164.8, 0, 0, 0],
      leadType: 'sine', leadVol: 0.022, bassType: 'triangle', bassVol: 0.02, padVol: 0.014,
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]
    },
    horror: {
      ms: 520, lp: 1150,
      bass: [55, 0, 0, 0, 58.3, 0, 0, 0, 49, 0, 0, 0, 46.2, 0, 0, 0],
      lead: [220, 0, 0, 233.1, 0, 0, 196, 0, 0, 0, 207.7, 0, 0, 164.8, 0, 0],
      pad:  [110, 0, 0, 0, 116.5, 0, 0, 0, 98, 0, 0, 0, 92.5, 0, 0, 0],
      leadType: 'triangle', leadVol: 0.017, bassType: 'sawtooth', bassVol: 0.013, padVol: 0.018,
      kick: [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0]
    },
    boss: {
      ms: 175, lp: 2800,
      bass: [82.4, 82.4, 164.8, 82.4, 82.4, 82.4, 146.8, 82.4, 73.4, 73.4, 146.8, 73.4, 65.4, 65.4, 123.5, 73.4],
      lead: [329.6, 0, 392, 0, 440, 392, 329.6, 0, 293.7, 0, 349.2, 392, 440, 0, 493.9, 392],
      pad:  [164.8, 0, 0, 0, 0, 0, 0, 0, 146.8, 0, 0, 0, 0, 0, 0, 0],
      leadType: 'sawtooth', leadVol: 0.014, bassType: 'sawtooth', bassVol: 0.018, padVol: 0.014,
      kick: [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      snare:[0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
      hat:  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
    },
    drive: {
      ms: 190, lp: 3100,
      bass: [110, 110, 110, 220, 87.3, 87.3, 87.3, 174.6, 98, 98, 98, 196, 82.4, 82.4, 164.8, 146.8],
      lead: [440, 0, 523.3, 0, 659.3, 587.3, 523.3, 440, 392, 0, 493.9, 0, 587.3, 523.3, 493.9, 392],
      pad:  [220, 0, 0, 0, 174.6, 0, 0, 0, 196, 0, 0, 0, 164.8, 0, 0, 0],
      leadType: 'triangle', leadVol: 0.022, bassType: 'sawtooth', bassVol: 0.017, padVol: 0.014,
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1]
    },
    steppe: {
      ms: 220, lp: 2300,
      bass: [73.4, 0, 110, 73.4, 73.4, 0, 110, 87.3, 82.4, 0, 123.5, 82.4, 65.4, 0, 98, 73.4],
      lead: [293.7, 349.2, 440, 0, 392, 349.2, 293.7, 0, 329.6, 392, 493.9, 0, 440, 392, 329.6, 293.7],
      pad:  [146.8, 0, 0, 0, 0, 0, 0, 0, 164.8, 0, 0, 0, 130.8, 0, 0, 0],
      leadType: 'triangle', leadVol: 0.022, bassType: 'sawtooth', bassVol: 0.015, padVol: 0.013,
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0]
    },
    gosha: {
      ms: 205, lp: 2900,
      bass: [98, 0, 196, 98, 116.5, 0, 174.6, 0, 130.8, 0, 196, 130.8, 110, 0, 146.8, 116.5],
      lead: [392, 466.2, 0, 587.3, 523.3, 0, 466.2, 392, 523.3, 0, 622.3, 587.3, 466.2, 0, 392, 440],
      pad:  [196, 0, 0, 0, 233.1, 0, 0, 0, 261.6, 0, 0, 0, 220, 0, 0, 0],
      leadType: 'square', leadVol: 0.011, bassType: 'triangle', bassVol: 0.022, padVol: 0.012,
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      snare:[0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1]
    },
    secret_vhs: {
      ms: 330, lp: 2200,
      bass: [130.8, 0, 0, 0, 110, 0, 0, 0, 87.3, 0, 0, 0, 98, 0, 0, 0],
      lead: [523.3, 659.3, 784, 659.3, 587.3, 0, 523.3, 440, 523.3, 659.3, 698.5, 659.3, 587.3, 0, 493.9, 392],
      pad:  [261.6, 0, 0, 0, 220, 0, 0, 0, 174.6, 0, 0, 0, 196, 0, 0, 0],
      leadType: 'sine', leadVol: 0.024, bassType: 'triangle', bassVol: 0.018, padVol: 0.018,
      hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]
    }
  };

  function stopMusicLoop() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  function startMusicLoop() {
    stopMusicLoop();
    if (prefs.muted || !prefs.music || themeName === 'none') return;
    const t = THEMES[themeName];
    if (!t) return;
    if (masterFilter && ctx) {
      masterFilter.frequency.setValueAtTime(t.lp || 2600, ctx.currentTime);
    }
    musicTimer = setInterval(() => {
      if (prefs.muted || !prefs.music || document.hidden) return;
      if (!ctx || ctx.state !== 'running') return;
      const i = musicStep % 16;
      musicStep++;
      const stepSec = t.ms / 1000;
      if (t.bass && t.bass[i] > 0) tone(t.bass[i], t.bass[i], stepSec * 0.92, t.bassType || 'triangle', t.bassVol || 0.02, 0, 420);
      if (t.lead && t.lead[i] > 0) tone(t.lead[i], t.lead[i] * 0.996, stepSec * 1.15, t.leadType || 'triangle', t.leadVol || 0.02);
      if (t.pad && t.pad[i] > 0) pad(t.pad[i], stepSec * 3.8, t.padVol || 0.014, 0, 680);
      if (t.kick && t.kick[i]) kick(0.042, 0);
      if (t.snare && t.snare[i]) snare(0.02, 0);
      if (t.hat && t.hat[i]) hat(0.012, 0);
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
    switchChar: () => { tone(390, 520, 0.055, 'triangle', 0.04); tone(580, 740, 0.06, 'sine', 0.035, 0.04); },
    dash: () => { noise(0.14, 0.055, 1600, 'bandpass'); tone(190, 82, 0.12, 'triangle', 0.048); },
    combo: (m) => {
      const base = 440 + Math.min(8, Math.max(1, m || 1)) * 68;
      tone(base, base * 1.25, 0.085, 'triangle', 0.045);
      tone(base * 1.5, base * 1.5, 0.1, 'sine', 0.03, 0.045);
    },
    chapterCard: () => {
      pad(110, 1.8, 0.038, 0, 600);
      pad(164.8, 1.6, 0.026, 0.08, 720);
      tone(220, 220, 0.9, 'triangle', 0.032, 0.12);
      tone(329.6, 329.6, 1.0, 'sine', 0.026, 0.24);
    },
    firework: () => {
      tone(420, 1180, 0.22, 'sine', 0.018, 0);
      noise(0.28, 0.045, 2200, 'bandpass', 0.22);
      noise(0.22, 0.03, 3800, 'highpass', 0.27);
    },
    doorOpen: () => { tone(135, 92, 0.16, 'sawtooth', 0.025); noise(0.12, 0.03, 420); },
    shutter: () => { noise(0.045, 0.05, 3200, 'highpass'); tone(620, 260, 0.04, 'square', 0.02); },
    pickup: () => { tone(523, 659, 0.08, 'triangle', 0.06); tone(784, 988, 0.11, 'triangle', 0.05, 0.06); },
    energy: () => {
      tone(523, 523, 0.08, 'square', 0.035);
      tone(659, 659, 0.08, 'square', 0.035, 0.07);
      tone(784, 1046, 0.18, 'triangle', 0.06, 0.14);
    },
    smoke: () => noise(0.32, 0.055, 680),
    smarcha: () => tone(240, 92, 0.18, 'sawtooth', 0.045),
    blast: () => { noise(0.38, 0.11, 420); tone(140, 40, 0.34, 'sawtooth', 0.07); },
    shot: () => { noise(0.11, 0.09, 1100); tone(320, 95, 0.09, 'sawtooth', 0.06); },
    hit: () => tone(780, 1120, 0.055, 'triangle', 0.05),
    reload: () => { tone(420, 560, 0.06, 'square', 0.03); tone(620, 780, 0.07, 'square', 0.03, 0.12); },
    horn: () => { tone(330, 326, 0.24, 'sawtooth', 0.045); tone(415, 412, 0.24, 'sawtooth', 0.04, 0.01); },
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
