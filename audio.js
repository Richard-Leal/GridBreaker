// audio.js — Chiptune procedural con Web Audio API: efectos, música y silencio (tecla M) — Fase 3
// Sin archivos de audio: todo son osciladores y ruido blanco filtrado.

const LS_KEY = 'cyberInvaders.muted';
const VOLUME = 0.5;

let ac = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem(LS_KEY) === '1'; } catch { /* sin almacenamiento */ }

const lastAt = {};
let xpStep = 0, xpLast = -9;

// El AudioContext solo puede arrancar tras un gesto del usuario: main.js llama a init() en teclas/clics
function ensure() {
  if (!ac) {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try { ac = new AC(); } catch { ac = null; return false; }
    const comp = ac.createDynamicsCompressor();
    master = ac.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(comp);
    comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); }
  return true;
}

// Nota: onda (square/triangle/sawtooth/sine) con deslizamiento opcional de frecuencia f -> f2
function tone(f, dur, { f2 = f, type = 'square', vol = 0.15, delay = 0, at = null } = {}) {
  const t = (at === null ? ac.currentTime : at) + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.03);
}

// Ruido blanco filtrado con barrido de frecuencia f -> f2 (explosiones, disparos de escopeta...)
function noise(dur, { vol = 0.2, f = 3000, f2 = 300, type = 'lowpass', delay = 0, at = null } = {}) {
  const t = (at === null ? ac.currentTime : at) + delay;
  const s = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true;
  flt.type = type;
  flt.frequency.setValueAtTime(f, t);
  flt.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(flt); flt.connect(g); g.connect(master);
  s.start(t); s.stop(t + dur + 0.03);
}

const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// gap = separación mínima (s) entre dos reproducciones del mismo efecto
const SFX = {
  shoot_pulse:   { gap: 0.045, fn: () => tone(1250, 0.07, { f2: 520, vol: 0.045 }) },
  shoot_shotgun: { gap: 0.1,   fn: () => { noise(0.1, { vol: 0.12, f: 4000, f2: 600 }); tone(240, 0.12, { f2: 70, type: 'sawtooth', vol: 0.08 }); } },
  shoot_missile: { gap: 0.08,  fn: () => { noise(0.18, { vol: 0.08, f: 1800, f2: 5000, type: 'bandpass' }); tone(260, 0.2, { f2: 620, type: 'triangle', vol: 0.07 }); } },
  shoot_drone:   { gap: 0.08,  fn: () => tone(1500, 0.04, { f2: 900, vol: 0.03 }) },
  tesla:         { gap: 0.08,  fn: () => { tone(2000, 0.16, { f2: 200, type: 'sawtooth', vol: 0.06 }); tone(1400, 0.1, { f2: 3000, vol: 0.035, delay: 0.02 }); noise(0.12, { vol: 0.05, f: 6000, f2: 1500, type: 'highpass' }); } },
  singularity:   { gap: 0.3,   fn: () => { tone(90, 0.7, { f2: 35, type: 'sine', vol: 0.25 }); tone(300, 0.5, { f2: 60, type: 'sawtooth', vol: 0.05 }); } },
  hit:           { gap: 0.03,  fn: () => tone(220 + Math.random() * 90, 0.035, { f2: 120, vol: 0.03 }) },
  kill:          { gap: 0.02,  fn: () => { noise(0.22, { vol: 0.2, f: 2800, f2: 200 }); tone(150, 0.18, { f2: 45, vol: 0.1 }); } },
  boom:          { gap: 0.05,  fn: () => { noise(0.35, { vol: 0.26, f: 2200, f2: 120 }); tone(110, 0.3, { f2: 35, type: 'sawtooth', vol: 0.13 }); } },
  hurt:          { gap: 0.1,   fn: () => { noise(0.45, { vol: 0.3, f: 3500, f2: 150 }); tone(300, 0.4, { f2: 50, type: 'sawtooth', vol: 0.18 }); } },
  levelup:       { gap: 0,     fn: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { tone(f, 0.16, { vol: 0.08, delay: i * 0.07 }); tone(f / 2, 0.16, { type: 'triangle', vol: 0.06, delay: i * 0.07 }); }) },
  select:        { gap: 0,     fn: () => { tone(880, 0.07, { vol: 0.1 }); tone(1320, 0.12, { vol: 0.1, delay: 0.07 }); } },
  blip:          { gap: 0.04,  fn: () => tone(660, 0.04, { vol: 0.06 }) },
  wave:          { gap: 0,     fn: () => [392, 523, 659].forEach((f, i) => tone(f, 0.12, { vol: 0.08, delay: i * 0.09 })) },
  gameover:      { gap: 0,     fn: () => { [440, 370, 311, 262, 196].forEach((f, i) => tone(f, 0.28, { type: 'sawtooth', vol: 0.1, delay: i * 0.2 })); noise(0.9, { vol: 0.12, f: 1500, f2: 80, delay: 0.2 }); } },

  // ---------- Fase 3 ----------
  // Pulso de escudo al recibir daño: barrido ascendente brillante + chasquido de aire
  pulse:         { gap: 0.1,   fn: () => { tone(260, 0.34, { f2: 1500, type: 'sine', vol: 0.14 }); tone(520, 0.3, { f2: 2400, type: 'triangle', vol: 0.06, delay: 0.02 }); noise(0.3, { vol: 0.1, f: 1500, f2: 7000, type: 'bandpass' }); } },
  // Aviso corto de enemigo (Kamikaze / Francotirador): doble pitido de alarma
  warn:          { gap: 0.12,  fn: () => { tone(980, 0.07, { vol: 0.07 }); tone(740, 0.07, { vol: 0.07, delay: 0.09 }); } },
  // Francotirador: carga ascendente al fijar la mira y disparo seco
  snipe:         { gap: 0.4,   fn: () => { tone(320, 1.2, { f2: 2400, type: 'sine', vol: 0.045 }); tone(640, 1.2, { f2: 3200, type: 'triangle', vol: 0.02 }); } },
  snipeshot:     { gap: 0.1,   fn: () => { noise(0.14, { vol: 0.2, f: 6000, f2: 400, type: 'highpass' }); tone(1800, 0.14, { f2: 140, type: 'sawtooth', vol: 0.12 }); } },
  // Alerta de jefe: sirena de 4 ciclos + golpe grave
  bossalert:     { gap: 0,     fn: () => { for (let i = 0; i < 4; i++) { tone(880, 0.3, { f2: 560, type: 'square', vol: 0.09, delay: i * 0.6 }); tone(560, 0.3, { f2: 880, type: 'square', vol: 0.09, delay: i * 0.6 + 0.3 }); } tone(70, 1.0, { f2: 30, type: 'sawtooth', vol: 0.2 }); noise(1.2, { vol: 0.1, f: 400, f2: 80 }); } },
  // Ataques especiales del jefe
  laserwarn:     { gap: 0.18,  fn: () => { tone(1200, 0.06, { vol: 0.05 }); } },
  laser:         { gap: 0.06,  fn: () => { tone(1900, 0.45, { f2: 180, type: 'sawtooth', vol: 0.11 }); tone(120, 0.5, { f2: 60, type: 'square', vol: 0.1 }); noise(0.45, { vol: 0.12, f: 5000, f2: 400, type: 'bandpass' }); } },
  charge:        { gap: 0.3,   fn: () => { tone(120, 0.7, { f2: 900, type: 'sawtooth', vol: 0.07 }); noise(0.7, { vol: 0.06, f: 300, f2: 4000, type: 'bandpass' }); } },
  bossshot:      { gap: 0.12,  fn: () => tone(520, 0.05, { f2: 300, type: 'triangle', vol: 0.045 }) },
  // Cambio de fase Sobrevivir / Atacar y furia
  phase:         { gap: 0,     fn: () => { [330, 392, 494, 659].forEach((f, i) => tone(f, 0.12, { type: 'square', vol: 0.08, delay: i * 0.07 })); noise(0.25, { vol: 0.08, f: 3000, f2: 300 }); } },
  sector:        { gap: 0,     fn: () => { [262, 330, 392, 523, 392, 523, 659, 784].forEach((f, i) => { tone(f, 0.18, { vol: 0.08, delay: i * 0.1 }); tone(f / 2, 0.18, { type: 'triangle', vol: 0.06, delay: i * 0.1 }); }); } },
  bossdie:       { gap: 0,     fn: () => { for (let i = 0; i < 7; i++) { noise(0.5, { vol: 0.25, f: 3000, f2: 100, delay: i * 0.17 }); tone(160 - i * 14, 0.4, { f2: 30, type: 'sawtooth', vol: 0.12, delay: i * 0.17 }); } [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { vol: 0.09, delay: 1.3 + i * 0.12 })); } },
};

// Recolección de XP: cada cristal seguido sube una nota de la escala pentatónica
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
function xp() {
  if (!ensure()) return;
  const t = ac.currentTime;
  if (t - xpLast > 0.45) xpStep = 0;
  if (t - xpLast < 0.02) return;
  xpLast = t;
  const f = 660 * Math.pow(2, PENTA[Math.min(xpStep, PENTA.length - 1)] / 12);
  xpStep++;
  tone(f, 0.09, { vol: 0.05 });
  tone(f * 2, 0.06, { type: 'triangle', vol: 0.025, delay: 0.02 });
}

function play(name) {
  const s = SFX[name];
  if (!s || (!ac && !ensure())) return;
  const t = ac.currentTime;
  if (t - (lastAt[name] ?? -9) < s.gap) return;
  lastAt[name] = t;
  s.fn();
}

// ---------- Música: bajo + arpegio + percusión, bucle de 32 pasos ----------
// Modo normal: Am - F - C - G a 132 bpm · Modo jefe: Dm - Bb - C - A a 152 bpm, más tenso
const MODES = {
  normal: { step: 60 / 132 / 2, bass: [45, 41, 48, 43], arp: [[69, 72, 76, 72], [65, 69, 72, 69], [72, 76, 79, 76], [67, 71, 74, 71]] },
  boss:   { step: 60 / 152 / 2, bass: [38, 34, 36, 33], arp: [[62, 65, 69, 74], [58, 62, 65, 70], [60, 64, 67, 72], [57, 61, 64, 69]] },
};
const music = { on: false, step: 0, next: 0, timer: null, mode: 'normal' };

function playStep(step, at) {
  const M = MODES[music.mode], bar = (step >> 3) & 3, s = step & 7, boss = music.mode === 'boss';
  if (s === 0 || s === 3 || s === 4 || s === 6) tone(midi(M.bass[bar] + (s === 3 || s === 6 ? 12 : 0)), M.step * 1.6, { type: boss ? 'sawtooth' : 'triangle', vol: boss ? 0.06 : 0.07, at });
  tone(midi(M.arp[bar][s & 3]), M.step * 0.8, { vol: boss ? 0.024 : 0.018, at });
  if (s === 0 || s === 4 || (boss && s === 6)) tone(150, 0.1, { f2: 40, vol: 0.1, at });
  if (boss && (s === 2 || s === 6)) noise(0.08, { vol: 0.05, f: 2500, f2: 900, type: 'bandpass', at });
  if (s & 1) noise(0.03, { vol: 0.03, f: 9000, f2: 6000, type: 'highpass', at });
}
function schedule() {
  while (music.next < ac.currentTime + 0.25) {
    playStep(music.step, music.next);
    music.next += MODES[music.mode].step;
    music.step = (music.step + 1) & 31;
  }
}
// mode: 'normal' | 'boss' (cambia en caliente sin reiniciar el bucle)
function setMusic(on, mode = 'normal') {
  music.mode = mode;
  if (on === music.on) return;
  if (on) {
    if (!ac) return;
    music.on = true; music.next = ac.currentTime + 0.05;
    music.timer = setInterval(schedule, 60);
  } else {
    music.on = false; clearInterval(music.timer);
  }
}

function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(LS_KEY, muted ? '1' : '0'); } catch { /* sin almacenamiento */ }
  if (master) master.gain.value = muted ? 0 : VOLUME;
  return muted;
}

export const sfx = {
  init: ensure, play, xp, setMusic, toggleMute,
  get muted() { return muted; },
};
