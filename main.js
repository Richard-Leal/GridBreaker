// main.js — GRIDBREAKER: bucle principal, entrada, oleadas, Sectores, Jefes, colisiones, cartas, HUD, pausa con inventario y audio (Fase 3 + mejoras Parte 1)

import { drawText, textWidth, SPRITES } from './sprites.js';
import { Player, Enemy, Formation, Particle, FloatingText, Background, XpCrystal, ShieldPulse, explode, rand, clamp, sectorInfo } from './entities.js';
import { Arsenal, WEAPONS, MAX_LEVEL } from './weapons.js';
import { getChoices, RARITY, recordPerk, describePerk } from './upgrades.js';
import { Boss, BOSS_EVERY } from './bosses.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
document.title = 'GRIDBREAKER';

// Resolución lógica: Z (entero) = píxeles reales por píxel lógico → pixel-art nítido
let Z = 3, W = 640, H = 360, DPR = 1;

// Las claves de localStorage conservan el prefijo antiguo para no perder el récord guardado
const loadBest = () => { try { return +localStorage.getItem('cyberInvaders.best') || 0; } catch { return 0; } };
const G = {
  state: 'title', // title | play | paused | levelup | gameover
  time: 0, tick: 0, score: 0, best: loadBest(),
  level: 1, xp: 0, xpNeed: 10, wave: 0,
  shake: 0, flash: 0, banner: 0, autoFire: true,
  waveActive: false, nextWaveIn: 0, diveTimer: 0, overAt: 0,
  pending: 0, sel: 0, lvlAt: 0, // subidas de nivel pendientes, carta resaltada, instante en que se abrió
  sector: sectorInfo(1), sectorStart: true, waveT: 0, specials: [], kamiTimer: Infinity,
  perks: [], psel: 0, // inventario de perks obtenidos (cartas no-arma) y elemento resaltado en la pausa
};
let player = null, arsenal = null, formation = null, boss = null;
let enemies = [], pBullets = [], eBullets = [], particles = [], texts = [], crystals = [], choices = [], pulses = [];
const bg = new Background(W, H);

// ---------------------------------------------------------------------
// Pantalla completa responsiva
// ---------------------------------------------------------------------
function resize() {
  DPR = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * DPR);
  canvas.height = Math.floor(window.innerHeight * DPR);
  Z = Math.max(1, Math.round(Math.min(canvas.width, canvas.height) / 360));
  W = Math.ceil(canvas.width / Z);
  H = Math.ceil(canvas.height / Z);
  ctx.imageSmoothingEnabled = false; // se reinicia al cambiar el tamaño del canvas
  bg.resize(W, H);
  if (player) { player.x = Math.min(player.x, W - 12); player.y = Math.min(player.y, H - 14); }
}
window.addEventListener('resize', resize);
resize();

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } else if (document.exitFullscreen) document.exitFullscreen();
}

// ---------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------
const keys = new Set();
const mouse = { l: false, r: false, x: 0, y: 0 };
const fsBtn = () => ({ x: W - 18, y: 5, w: 14, h: 14 });

function logical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (canvas.width / r.width) / Z, y: (e.clientY - r.top) * (canvas.height / r.height) / Z };
}

function startGameIfIdle() {
  if (G.state === 'title') startGame();
  else if (G.state === 'gameover' && G.time - G.overAt > 0.6) startGame();
}

function onKeyPress(code) {
  if (code === 'KeyF') { toggleFullscreen(); return; }
  if (code === 'KeyM') { sfx.toggleMute(); return; }
  if (G.state === 'levelup') { levelUpKey(code); return; }
  if (G.state === 'paused' && pauseNavKey(code)) return;
  if (code === 'Enter' || code === 'Space') startGameIfIdle();
  else if (code === 'KeyP' || code === 'Escape') {
    if (G.state === 'play') { G.state = 'paused'; G.psel = 0; }
    else if (G.state === 'paused') G.state = 'play';
  } else if (code === 'KeyQ') G.autoFire = !G.autoFire;
}

window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  sfx.init(); // el audio solo arranca tras un gesto del usuario
  const first = !keys.has(e.code);
  keys.add(e.code);
  if (first) onKeyPress(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.l = mouse.r = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') { G.state = 'paused'; G.psel = 0; } });

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousemove', e => {
  const m = logical(e); mouse.x = m.x; mouse.y = m.y;
  if (G.state === 'levelup') {
    const i = cardAt(m.x, m.y);
    if (i >= 0 && i !== G.sel) { G.sel = i; sfx.play('blip'); }
  } else if (G.state === 'paused') {
    const i = pauseTileAt(m.x, m.y);
    if (i >= 0 && i !== G.psel) { G.psel = i; sfx.play('blip'); }
  }
});
canvas.addEventListener('mousedown', e => {
  sfx.init();
  if (e.button === 2) { mouse.r = true; return; }
  const m = logical(e), b = fsBtn();
  if (m.x >= b.x - 2 && m.x <= b.x + b.w + 2 && m.y >= b.y - 2 && m.y <= b.y + b.h + 2) { toggleFullscreen(); return; }
  if (G.state === 'levelup') { const i = cardAt(m.x, m.y); if (i >= 0) pickCard(i); return; }
  if (G.state === 'paused') { const i = pauseTileAt(m.x, m.y); if (i >= 0) G.psel = i; return; }
  mouse.l = true;
  startGameIfIdle();
});
window.addEventListener('mouseup', e => { if (e.button === 2) mouse.r = false; else if (e.button === 0) mouse.l = false; });

function getInput() {
  const k = c => keys.has(c);
  return {
    dx: (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0),
    dy: (k('ArrowDown') || k('KeyS') ? 1 : 0) - (k('ArrowUp') || k('KeyW') ? 1 : 0),
    firing: G.autoFire || k('Space') || mouse.l, // gobierna las armas "manuales" (Láser, Escopeta)
    focus: k('ShiftLeft') || k('ShiftRight') || mouse.r,
  };
}

// ---------------------------------------------------------------------
// Partida, oleadas y sectores
// Sector = 5 oleadas (la 5ª es un jefe). Cada sector cambia la paleta de la rejilla y sube vida/cadencia/velocidad.
// ---------------------------------------------------------------------
function startGame() {
  enemies = []; pBullets = []; eBullets = []; particles = []; texts = []; crystals = []; choices = []; pulses = [];
  boss = null; formation = null;
  player = new Player(W, H);
  arsenal = new Arsenal(player);
  player.arsenal = arsenal;
  arsenal.add('pulse'); // arma inicial
  Object.assign(G, { score: 0, level: 1, xp: 0, xpNeed: 10, wave: 0, shake: 0, flash: 0, pending: 0, sel: 0, perks: [], psel: 0, state: 'play' });
  startWave(1);
}

function startWave(n) {
  const S = sectorInfo(n);
  G.wave = n; G.sector = S; G.waveActive = true; G.nextWaveIn = 0; G.waveT = 0;
  G.specials = []; G.kamiTimer = Infinity; G.diveTimer = Infinity;
  G.sectorStart = (n - 1) % BOSS_EVERY === 0;
  formation = null; boss = null;
  bg.setSector(S.idx);

  // Oleada de jefe: sin formación, solo el jefe y su caja de esquiva
  if (n % BOSS_EVERY === 0) {
    G.banner = 0;
    boss = new Boss(S.idx, n, W, H, { hpMul: S.hp });
    enemies.push(boss);
    sfx.play('bossalert');
    return;
  }

  G.banner = G.sectorStart ? 3 : 2.4;
  if (n > 1) sfx.play(G.sectorStart ? 'sector' : 'wave');

  const rows = Math.min(3 + Math.floor((n - 1) / 3), 5);
  const cols = Math.min(5 + n, 10);
  formation = new Formation(W, W / 2, 46, (18 + Math.min(n, 12) * 3) * S.speed);
  formation.total = rows * cols;
  formation.limitY = H - 76; // el bloque deja de descender aquí
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const type = n >= 2 && r === 0 ? 'spider' : (n >= 4 && r === 1 && c % 3 === 1 ? 'gunner' : 'crab');
      enemies.push(new Enemy(type, {
        form: formation, fx: (c - (cols - 1) / 2) * 26, fy: r * 22,
        delay: (r * cols + c) * 0.035, hpBonus: Math.floor((n - 1) / 8), hpMul: S.hp,
      }));
    }
  }
  G.diveTimer = n >= 3 ? 3 : Infinity;   // avispas en picado
  G.kamiTimer = n >= 2 ? 6 : Infinity;   // kamikazes
  if (n >= 3 && n % 2 === 1) G.specials.push({ at: 1.5, type: 'tank' });
  if (n >= 8) G.specials.push({ at: 6, type: 'tank' });
  if (n >= 4) G.specials.push({ at: 3, type: 'sniper' });
  if (n >= 9) G.specials.push({ at: 8, type: 'sniper' });
}

// Enemigos sueltos (no pertenecen a la formación)
function spawnSpecial(type) {
  const o = { hpMul: G.sector.hp };
  if (type === 'tank') enemies.push(new Enemy('tank', { x: rand(70, W - 70), y: -24, hy: rand(60, 100), ...o }));
  else if (type === 'sniper') enemies.push(new Enemy('sniper', { x: rand(60, W - 60), y: -24, hy: rand(40, 60), ...o }));
  else enemies.push(new Enemy('kamikaze', { x: rand(30, W - 30), y: -18, hy: rand(50, 86), ...o }));
}

// SCREEN SHAKE CONTROLADO: solo se llama desde tres sitios (recibir daño, implosión de Singularidad, muerte de jefe).
// Los impactos de misiles, balas explosivas, perforación y las muertes normales NO sacuden la pantalla.
// El valor acumulado nunca supera SHAKE_MAX (px de desplazamiento máximo).
const SHAKE_MAX = 6;
const SHAKE_HIT = 5, SHAKE_SINGULARITY = 3, SHAKE_BOSS = 6;
function addShake(v) { G.shake = Math.min(SHAKE_MAX, G.shake + v); }

// La XP se gana al recoger cristales; cada nivel queda "pendiente" y abre la pantalla de cartas
function addXp(v) {
  G.xp += v * player.xpMul;
  while (G.xp >= G.xpNeed) {
    G.xp -= G.xpNeed; G.level++; G.pending++;
    G.xpNeed = Math.round(G.xpNeed * 1.35 + 4);
    texts.push(new FloatingText(player.x, player.y - 26, 'NIVEL ' + G.level, '#39FF14', { scale: 2, life: 1.2 }));
  }
}

function onKill(e) {
  if (e.isBoss) { bossDown(e); return; }
  explode(particles, e.x, e.y, e.T.colors, 18);
  crystals.push(new XpCrystal(e.x, e.y, e.T.xp));
  G.score += e.T.score;
  sfx.play('kill'); // sin screen shake
}

// Jefe derrotado: explosión enorme, lluvia de cristales que vuelan solos hacia la nave y 2 de vida
function bossDown(e) {
  boss = null;
  for (const b of eBullets) b.dead = true;
  for (let i = 0; i < 5; i++) explode(particles, e.x + rand(-22, 22), e.y + rand(-12, 12), e.T.colors, 28, 1.5);
  for (let i = 0; i < 14; i++) {
    const c = new XpCrystal(e.x + rand(-20, 20), e.y + rand(-10, 10), 5);
    c.pull = true; crystals.push(c);
  }
  G.score += e.T.score; G.flash = 0.6; addShake(SHAKE_BOSS);
  player.heal(2); player.invuln = Math.max(player.invuln, 1);
  sfx.play('bossdie');
  texts.push(new FloatingText(W / 2, H * 0.33, 'JEFE DERROTADO +' + e.T.score, '#FFE600', { scale: 2, life: 2.2 }));
}

function spark(x, y, colors) {
  for (let i = 0; i < 3; i++) {
    particles.push(new Particle(x, y, rand(-60, 60), rand(-90, -20), 0.25, colors[(Math.random() * colors.length) | 0], 1));
  }
}

const fmtDmg = d => (d >= 10 ? String(Math.round(d)) : String(+d.toFixed(1)));

// Daño a un enemigo desde cualquier fuente (balas, drones, tesla, explosiones...). quiet = sin número ni chispas
function dealDamage(e, dmg, x = e.x, y = e.y, quiet = false) {
  if (e.dead || !e.active) return false;
  const killed = e.take(dmg);
  if (!quiet) {
    spark(x, y, e.T.colors);
    if (texts.length < 40) texts.push(new FloatingText(e.x + rand(-6, 6), e.y - e.h / 2, fmtDmg(e.lastDmg || dmg), killed ? '#FFE600' : '#FFFFFF'));
    sfx.play('hit');
  }
  if (killed) onKill(e);
  return killed;
}

// Explosión en área (balas explosivas, misiles, implosión de la Singularidad).
// shake = true SOLO para la implosión de la Singularidad; el resto de explosiones no sacuden la pantalla.
function blast(x, y, r, dmg, skip, shake = false) {
  for (const e of enemies) {
    if (e === skip || e.dead || !e.active) continue;
    if (Math.hypot(e.x - x, e.y - y) < r + Math.min(e.w, e.h) * 0.3) dealDamage(e, dmg, e.x, e.y);
  }
  const pal = ['#FF8A00', '#FFE600', '#FFFFFF'];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    particles.push(new Particle(x, y, Math.cos(a) * r * 4.5, Math.sin(a) * r * 4.5, 0.28, pal[i % 3], 2, 0, 5));
  }
  explode(particles, x, y, pal, 5, 0.5);
  if (shake) addShake(SHAKE_SINGULARITY);
  sfx.play('boom');
}

// Al recibir daño: sin empujar a los enemigos. Se emite un pulso radial neón que borra las balas
// enemigas cercanas y daña levemente a los enemigos adyacentes; el escudo visible lo dibuja Player.
function hitPlayer() {
  if (!player.hit()) return false;
  addShake(SHAKE_HIT); G.flash = 0.28;
  explode(particles, player.x, player.y, ['#00F5FF', '#FFFFFF'], 12, 0.8);
  pulses.push(new ShieldPulse(player.x, player.y));
  sfx.play('hurt'); sfx.play('pulse');
  if (player.hp <= 0) gameOver();
  return true;
}

function updatePulses(dt) {
  for (const p of pulses) {
    p.update(dt);
    for (const b of eBullets) {
      if (b.dead || Math.hypot(b.x - p.x, b.y - p.y) >= p.r) continue;
      b.dead = true;
      if (particles.length < 700) particles.push(new Particle(b.x, b.y, rand(-30, 30), rand(-30, 30), 0.3, '#00F5FF', 1));
    }
    for (const e of enemies) {
      if (e.dead || !e.active || e.isBoss || p.hit.has(e)) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) < p.r + e.w * 0.3) { p.hit.add(e); dealDamage(e, p.dmg, e.x, e.y); }
    }
  }
  pulses = pulses.filter(p => !p.done);
}

// La caja de esquiva del jefe retiene a la nave: la empuja hacia dentro (sin teletransportarla)
function pullIntoBox(dt) {
  const b = boss.box;
  const tx = clamp(player.x, b.x + 5, b.x + b.w - 5), ty = clamp(player.y, b.y + 5, b.y + b.h - 5);
  const dx = tx - player.x, dy = ty - player.y, d = Math.hypot(dx, dy);
  if (d > 0.01) { const s = Math.min(d, 320 * dt); player.x += (dx / d) * s; player.y += (dy / d) * s; }
}

function gameOver() {
  G.state = 'gameover'; G.overAt = G.time;
  for (let i = 0; i < 3; i++) {
    explode(particles, player.x + rand(-8, 8), player.y + rand(-8, 8), ['#00F5FF', '#FFFFFF', '#B400FF'], 30, 1.4);
  }
  // el temblor de la muerte ya lo aplicó hitPlayer (recibir daño); no se acumula más
  sfx.play('gameover');
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem('cyberInvaders.best', String(G.best)); } catch { /* sin almacenamiento */ }
  }
}

// ---------------------------------------------------------------------
// Pantalla de cartas (subida de nivel)
// ---------------------------------------------------------------------
function openLevelUp() {
  choices = getChoices(player, arsenal, 3, G.level);
  if (!choices.length) { G.pending = 0; return; }
  G.state = 'levelup'; G.sel = 0; G.lvlAt = G.time; G.shake = 0; G.flash = 0;
  sfx.play('levelup');
}

function pickCard(i) {
  if (G.time - G.lvlAt < 0.4) return; // evita elegir sin querer al aparecer
  const c = choices[i];
  if (!c) return;
  c.apply(player, arsenal);
  recordPerk(G.perks, c); // inventario del menú de pausa (las cartas de arma se omiten: ya se ven en el arsenal)
  sfx.play('select');
  texts.push(new FloatingText(player.x, player.y - 24, c.name, RARITY[c.rarity].color, { life: 1.3 }));
  G.pending--;
  player.invuln = Math.max(player.invuln, 0.8); // pequeño respiro al volver
  if (G.pending > 0) openLevelUp();
  else { G.state = 'play'; choices = []; }
}

function levelUpKey(code) {
  const n = choices.length;
  if (!n) return;
  if (code === 'ArrowLeft' || code === 'KeyA') { G.sel = (G.sel + n - 1) % n; sfx.play('blip'); }
  else if (code === 'ArrowRight' || code === 'KeyD') { G.sel = (G.sel + 1) % n; sfx.play('blip'); }
  else if (code === 'Enter' || code === 'Space' || code === 'KeyE') pickCard(G.sel);
  else {
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m && +m[2] <= n) pickCard(+m[2] - 1);
  }
}

function cardLayout() {
  const n = choices.length, gap = 10;
  const cw = Math.min(176, Math.floor((W - 20 - gap * (n - 1)) / n)), ch = 172;
  const total = n * cw + (n - 1) * gap;
  return { cw, ch, gap, x0: Math.round((W - total) / 2), y0: Math.round(H / 2 - ch / 2 + 14) };
}
function cardAt(mx, my) {
  if (!choices.length) return -1;
  const L = cardLayout();
  for (let i = 0; i < choices.length; i++) {
    const x = L.x0 + i * (L.cw + L.gap);
    if (mx >= x && mx <= x + L.cw && my >= L.y0 - 6 && my <= L.y0 + L.ch) return i;
  }
  return -1;
}

// ---------------------------------------------------------------------
// Menú de pausa con inventario: armas (nivel / evolución) y perks obtenidos.
// Cada elemento es una casilla; el detalle del resaltado (teclado o mouse) aparece abajo.
// ---------------------------------------------------------------------
const PT = { w: 24, h: 26, gap: 3 }; // casilla del inventario

function pauseItems() {
  const items = [];
  for (const w of arsenal.list) {
    const d = WEAPONS[w.id];
    const lines = w.evolved ? [d.evoText] : [d.text[0]];
    if (!w.evolved && w.lvl > 1) lines.push('NIV ' + w.lvl + ': ' + d.text[w.lvl - 1]);
    items.push({
      sec: 0, name: w.evolved ? d.evo : d.name, icon: d.icon, color: w.evolved ? '#FFE600' : d.color,
      label: w.evolved ? 'EVO' : 'L' + w.lvl,
      tag: w.evolved ? 'ARMA EVOLUCIONADA' : 'ARMA  NIVEL ' + w.lvl + '/' + MAX_LEVEL, lines,
    });
  }
  for (const e of G.perks) {
    items.push({
      sec: 1, name: e.name, icon: e.icon, color: RARITY[e.rarity].color,
      label: e.count > 1 ? 'X' + e.count : '',
      tag: RARITY[e.rarity].name + ' - ' + e.tag, lines: describePerk(e),
    });
  }
  return items;
}

function pauseLayout(items) {
  const pw = Math.min(W - 16, 560), ph = Math.min(H - 16, 300);
  const px = Math.round((W - pw) / 2), py = Math.round((H - ph) / 2);
  const cols = Math.max(1, Math.floor((pw - 24 + PT.gap) / (PT.w + PT.gap)));
  const tiles = [], heads = [];
  let y = py + 34;
  for (const sec of [0, 1]) {
    heads.push({ text: sec ? 'MEJORAS Y MODIFICADORES' : 'ARMAS', x: px + 12, y, dim: false });
    y += 10;
    let n = 0;
    items.forEach((it, i) => {
      if (it.sec !== sec) return;
      tiles.push({ i, x: px + 12 + (n % cols) * (PT.w + PT.gap), y: y + Math.floor(n / cols) * (PT.h + PT.gap) });
      n++;
    });
    if (!n) { heads.push({ text: 'NINGUNA TODAVIA', x: px + 12, y, dim: true }); y += 10; }
    else y += Math.ceil(n / cols) * (PT.h + PT.gap);
    y += 6;
  }
  return { px, py, pw, ph, tiles, heads, dy: py + ph - 80 };
}

function pauseTileAt(mx, my) {
  if (!arsenal) return -1;
  const L = pauseLayout(pauseItems());
  for (const t of L.tiles) if (mx >= t.x && mx < t.x + PT.w && my >= t.y && my < t.y + PT.h) return t.i;
  return -1;
}

// Navegación con teclado: izquierda/derecha recorren casillas; arriba/abajo saltan entre Armas y Mejoras
function pauseNavKey(code) {
  const items = pauseItems(), n = items.length;
  if (!n) return false;
  let sel = G.psel >= n ? 0 : G.psel;
  if (code === 'ArrowLeft' || code === 'KeyA') sel = (sel + n - 1) % n;
  else if (code === 'ArrowRight' || code === 'KeyD') sel = (sel + 1) % n;
  else if (code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowDown' || code === 'KeyS') {
    const other = items.findIndex(it => it.sec !== items[sel].sec);
    if (other >= 0) sel = other;
  } else return false;
  if (sel !== G.psel) sfx.play('blip');
  G.psel = sel;
  return true;
}

// ---------------------------------------------------------------------
// Actualización
// ---------------------------------------------------------------------
function updateFx(dt) {
  for (const p of particles) p.update(dt);
  particles = particles.filter(p => p.life > 0);
  if (particles.length > 700) particles.splice(0, particles.length - 700);
  for (const t of texts) t.update(dt);
  texts = texts.filter(t => t.life > 0);
  G.shake = Math.max(0, G.shake - 18 * dt);
  G.flash = Math.max(0, G.flash - dt * 1.2);
  G.banner = Math.max(0, G.banner - dt);
}

function update(dt) {
  G.time += dt;
  G.tick = Math.floor(G.time * 2) % 2;
  bg.update(dt, player ? player.x : W / 2);
  if (G.state === 'paused' || G.state === 'title' || G.state === 'levelup') return;

  updateFx(dt);
  if (G.state === 'gameover') return;

  if (G.pending > 0) { openLevelUp(); return; }

  const input = getInput();
  player.update(dt, input, W, H);
  if (boss) pullIntoBox(dt);

  const members = formation ? enemies.filter(e => e.form === formation && !e.dead) : [];
  if (formation) {
    formation.W = W; formation.limitY = H - 76;
    formation.update(dt, members);
  }

  // Enemigos sueltos: especiales programados, avispas en picado y kamikazes (no en oleadas de jefe)
  if (G.waveActive && !boss) {
    G.waveT += dt;
    for (const sp of G.specials) if (!sp.done && G.waveT >= sp.at) { sp.done = true; spawnSpecial(sp.type); }
    if (members.length) {
      G.diveTimer -= dt;
      if (G.diveTimer <= 0) {
        const n = G.wave >= 5 ? 2 : 1;
        for (let i = 0; i < n; i++) enemies.push(new Enemy('wasp', { x: rand(30, W - 30), y: -12 - i * 24, hpMul: G.sector.hp }));
        G.diveTimer = Math.max(1.6, 5 - G.wave * 0.3);
      }
      G.kamiTimer -= dt;
      if (G.kamiTimer <= 0) {
        for (let i = 0; i < (G.wave >= 8 ? 2 : 1); i++) spawnSpecial('kamikaze');
        G.kamiTimer = Math.max(3.2, 7 - G.wave * 0.3);
      }
    }
  }

  const g = {
    player, eBullets, pBullets, particles, wave: G.wave, W, H, tick: G.tick,
    sfx: n => sfx.play(n), fireMul: G.sector.fire, bulletMul: G.sector.speed,
  };
  for (const e of enemies) e.update(dt, g);

  // Armas del jugador. En la fase SOBREVIVE de un jefe quedan congeladas: solo esquivas.
  const frozen = boss && boss.noWeapons;
  if (!frozen) {
    arsenal.update(dt, {
      player, enemies, eBullets, pBullets, particles, W, H, time: G.time,
      firing: input.firing && (!boss || boss.canFire),
      hurt: dealDamage, blast, sfx: n => sfx.play(n),
    });
  }

  for (const b of pBullets) b.update(dt, W, H, enemies);
  for (const b of eBullets) b.update(dt, W, H);
  updatePulses(dt);

  // Cristales de XP: salto, flotación, imán (o atracción automática a los 3.5 s) y recogida
  for (const c of crystals) {
    if (c.update(dt, player, W, H)) { addXp(c.value); sfx.xp(); }
  }
  crystals = crystals.filter(c => !c.dead);

  // Balas aliadas vs enemigos (perforación, explosión...)
  for (const b of pBullets) {
    if (b.dead) continue;
    for (const e of enemies) {
      if (e.dead || !e.active || b.hasHit(e)) continue;
      if (Math.abs(b.x - e.x) < e.w * 0.425 + b.w / 2 && Math.abs(b.y - e.y) < e.h * 0.425 + b.h / 2) {
        b.markHit(e);
        dealDamage(e, b.dmg, b.x, b.y);
        if (b.explode > 0) blast(b.x, b.y, b.explode, b.dmg * b.exMul, e);
        if (b.pierce > 0) b.pierce--;
        else { b.dead = true; break; }
      }
    }
  }

  // Balas enemigas, rayos y contacto vs núcleo 4x4 del jugador
  if (player.invuln <= 0) {
    for (const b of eBullets) {
      if (b.dead) continue;
      if (b.kind === 'cyan' && !player.moving) continue;   // cian: inofensiva si te quedas quieto
      if (b.kind === 'orange' && player.moving) continue;  // naranja: inofensiva si te mueves
      if (Math.abs(b.x - player.x) < b.hr && Math.abs(b.y - player.y) < b.hr) {
        b.dead = true; hitPlayer(); break;
      }
    }
    if (boss && player.invuln <= 0 && boss.hitsPlayer(player)) hitPlayer();
    for (const e of enemies) {
      if (player.invuln > 0 || e.dead || !e.active || e.isBoss) continue;
      if (Math.abs(e.x - player.x) < e.w * 0.4 + 2 && Math.abs(e.y - player.y) < e.h * 0.4 + 2) {
        if (e.type === 'wasp' || e.type === 'kamikaze') { e.take(99); onKill(e); }
        hitPlayer();
      }
    }
    if (G.state === 'gameover') return;
  }

  pBullets = pBullets.filter(b => !b.dead);
  eBullets = eBullets.filter(b => !b.dead);
  enemies = enemies.filter(e => !e.dead);

  // Fin de oleada: los cristales que queden vuelan hacia la nave
  const left = enemies.some(e => (formation && e.form === formation) || e.T.counts || e.isBoss);
  if (G.waveActive && !left) {
    const wasBoss = G.wave % BOSS_EVERY === 0;
    G.waveActive = false; G.nextWaveIn = wasBoss ? 3.6 : 1.8;
    G.score += 100 * G.wave;
    for (const c of crystals) c.pull = true;
    texts.push(new FloatingText(W / 2, H * (wasBoss ? 0.45 : 0.35),
      wasBoss ? 'SECTOR ' + G.sector.num + ' COMPLETO' : 'OLEADA COMPLETA +' + 100 * G.wave,
      '#39FF14', { scale: 2, life: 1.6 }));
  }
  if (!G.waveActive) {
    G.nextWaveIn -= dt;
    if (G.nextWaveIn <= 0) startWave(G.wave + 1);
  }
}

// ---------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------
const iconOf = name => (name === 'heart' ? SPRITES.heart : SPRITES['ico_' + name]);

function wrap(text, max) {
  const out = [];
  let line = '';
  for (const w of String(text).split(' ')) {
    if (line && (line + ' ' + w).length > max) { out.push(line); line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) out.push(line);
  return out;
}

function frameBox(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
}

// Build del jugador: armas (abajo a la izquierda) y modificadores (abajo a la derecha)
function drawBuild() {
  ctx.globalAlpha = 0.9;
  let x = 6;
  const y = H - 24;
  for (const w of arsenal.list) {
    const def = WEAPONS[w.id], s = iconOf(def.icon);
    ctx.fillStyle = 'rgba(5,5,10,0.7)'; ctx.fillRect(x - 1, y - 1, 16, 16);
    frameBox(x - 1, y - 1, 16, 16, w.evolved ? '#FFE600' : def.color);
    ctx.drawImage(s.frames[0], x, y);
    drawText(ctx, w.evolved ? 'EVO' : 'L' + w.lvl, x + 7, y + 17, { color: w.evolved ? '#FFE600' : '#FFFFFF', align: 'center' });
    x += 19;
  }
  x = W - 6 - 16;
  for (const id of ['explode', 'pierce', 'bounce', 'fan']) {
    const n = player.mods[id];
    if (!n) continue;
    ctx.fillStyle = 'rgba(5,5,10,0.7)'; ctx.fillRect(x - 1, y - 1, 16, 16);
    frameBox(x - 1, y - 1, 16, 16, '#FF8A00');
    ctx.drawImage(iconOf(id).frames[0], x, y);
    drawText(ctx, 'X' + n, x + 7, y + 17, { align: 'center' });
    x -= 19;
  }
  ctx.globalAlpha = 1;
}

function drawHUD() {
  ctx.fillStyle = 'rgba(5,5,10,0.88)'; ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = 'rgba(0,245,255,0.45)'; ctx.fillRect(0, 24, W, 1);

  // Vida: corazón + celdas
  const h = SPRITES.heart.frames[0];
  ctx.drawImage(h, 6, 6);
  const n = player.maxHp, cw = Math.max(4, Math.min(14, Math.floor(100 / n) - 2));
  for (let i = 0; i < n; i++) {
    const x = 26 + i * (cw + 2), on = i < player.hp;
    ctx.fillStyle = on ? '#FF2A85' : '#3A1030'; ctx.fillRect(x, 8, cw, 8);
    if (on) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, 8, cw, 2); }
  }
  const leftEnd = 26 + n * (cw + 2);

  // Nivel + barra de XP
  const rx = W - 130, fill = Math.floor(56 * Math.min(1, G.xp / G.xpNeed));
  drawText(ctx, 'LV ' + G.level, rx, 5, { scale: 2, color: '#FFFFFF', shadow: '#0088AA' });
  ctx.fillStyle = '#1A3FA0'; ctx.fillRect(rx + 46, 7, 58, 10);
  ctx.fillStyle = '#05050A'; ctx.fillRect(rx + 47, 8, 56, 8);
  ctx.fillStyle = '#2A7BFF'; ctx.fillRect(rx + 47, 8, fill, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(rx + 47, 8, fill, 2);

  // Puntuación (centrada entre vida y nivel)
  drawText(ctx, 'SCORE: ' + String(G.score).padStart(6, '0'), (leftEnd + rx) / 2, 5,
    { scale: 2, color: '#FFFFFF', shadow: '#FF00AA', align: 'center' });

  // Botón pantalla completa
  const b = fsBtn();
  ctx.fillStyle = '#00F5FF';
  for (const [cx, cy, sx, sy] of [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]]) {
    ctx.fillRect(sx > 0 ? cx : cx - 5, sy > 0 ? cy : cy - 1, 5, 1);
    ctx.fillRect(sx > 0 ? cx : cx - 1, sy > 0 ? cy : cy - 5, 1, 5);
  }

  // Indicadores secundarios
  ctx.globalAlpha = 0.75;
  const S = G.sector;
  drawText(ctx, (G.wave % BOSS_EVERY === 0 ? 'JEFE  ' : 'OLEADA ' + G.wave + '  ') + 'S' + S.num + ' ' + S.name, 6, 29, { scale: 1, color: S.a });
  drawText(ctx, G.autoFire ? 'AUTO: ON [Q]' : 'AUTO: OFF [Q]', W - 6, 29, { scale: 1, color: '#39FF14', align: 'right' });
  drawText(ctx, sfx.muted ? 'SONIDO: OFF [M]' : 'SONIDO: ON [M]', W - 6, 37, { scale: 1, color: sfx.muted ? '#FF2A85' : '#39FF14', align: 'right' });
  ctx.globalAlpha = 1;

  drawBuild();
}

function drawLevelUp() {
  ctx.fillStyle = 'rgba(5,5,10,0.78)'; ctx.fillRect(0, 0, W, H);
  const L = cardLayout(), mid = W / 2;
  drawText(ctx, 'NIVEL ' + G.level + '!', mid, L.y0 - 46, { scale: 4, color: '#39FF14', shadow: '#1E9E0A', align: 'center' });
  drawText(ctx, 'ELIGE UNA MEJORA', mid, L.y0 - 20, { scale: 2, color: '#FFFFFF', shadow: '#FF00AA', align: 'center' });
  if (G.pending > 1) drawText(ctx, '+' + (G.pending - 1) + ' MEJORAS PENDIENTES', mid, L.y0 - 6, { color: '#FFE600', align: 'center' });

  const pulse = 0.5 + 0.5 * Math.sin(G.time * 8);
  for (let i = 0; i < choices.length; i++) {
    const c = choices[i], R = RARITY[c.rarity], sel = i === G.sel;
    const x = L.x0 + i * (L.cw + L.gap), y = L.y0 - (sel ? 6 : 0), cx = x + L.cw / 2;

    if (sel) { ctx.globalAlpha = 0.25 + 0.2 * pulse; ctx.fillStyle = R.color; ctx.fillRect(x - 3, y - 3, L.cw + 6, L.ch + 6); ctx.globalAlpha = 1; }
    ctx.fillStyle = R.color; ctx.fillRect(x, y, L.cw, L.ch);
    ctx.fillStyle = '#0B0B18'; ctx.fillRect(x + 2, y + 2, L.cw - 4, L.ch - 4);
    ctx.fillStyle = R.dark; ctx.fillRect(x + 2, y + 2, L.cw - 4, 14);
    drawText(ctx, R.name, cx, y + 6, { color: R.color, align: 'center' });

    const s = iconOf(c.icon);
    ctx.drawImage(s.frames[0], Math.round(cx - s.w), y + 24, s.w * 2, s.h * 2);

    drawText(ctx, c.tag, cx, y + 58, { color: '#00F5FF', align: 'center' });
    const ns = textWidth(c.name, 2) <= L.cw - 10 ? 2 : 1;
    drawText(ctx, c.name, cx, y + 70, { scale: ns, color: '#FFFFFF', shadow: R.dark, align: 'center' });
    wrap(c.lines, Math.floor((L.cw - 14) / 4)).forEach((ln, k) => {
      drawText(ctx, ln, cx, y + 92 + k * 8, { color: '#C8D0E0', align: 'center' });
    });
    drawText(ctx, '[' + (i + 1) + ']', cx, y + L.ch - 12, { color: sel ? '#FFFFFF' : '#5A6480', align: 'center' });
  }
  drawText(ctx, 'A/D O FLECHAS + ENTER     1 2 3 O CLIC', mid, L.y0 + L.ch + 14, { color: '#39FF14', align: 'center' });
}

// Panel de pausa: armas equipadas, perks obtenidos y detalle del elemento resaltado
function drawPause() {
  ctx.fillStyle = 'rgba(5,5,10,0.78)'; ctx.fillRect(0, 0, W, H);
  const items = pauseItems(), L = pauseLayout(items), mid = L.px + L.pw / 2;
  if (G.psel < 0 || G.psel >= items.length) G.psel = 0;

  ctx.fillStyle = '#0B0B18'; ctx.fillRect(L.px, L.py, L.pw, L.ph);
  frameBox(L.px, L.py, L.pw, L.ph, '#00F5FF');
  drawText(ctx, 'PAUSA', mid, L.py + 8, { scale: 3, color: '#00F5FF', shadow: '#FF00AA', align: 'center' });
  for (const h of L.heads) drawText(ctx, h.text, h.x, h.y, { color: h.dim ? '#5A6480' : '#FFE600' });

  const pulse = 0.5 + 0.5 * Math.sin(G.time * 8);
  for (const t of L.tiles) {
    const it = items[t.i], sel = t.i === G.psel;
    if (sel) { ctx.globalAlpha = 0.2 + 0.15 * pulse; ctx.fillStyle = it.color; ctx.fillRect(t.x - 2, t.y - 2, PT.w + 4, PT.h + 4); ctx.globalAlpha = 1; }
    ctx.fillStyle = 'rgba(5,5,10,0.9)'; ctx.fillRect(t.x, t.y, PT.w, PT.h);
    frameBox(t.x, t.y, PT.w, PT.h, sel ? '#FFFFFF' : it.color);
    const s = iconOf(it.icon);
    if (s) ctx.drawImage(s.frames[0], t.x + 5, t.y + 3);
    if (it.label) drawText(ctx, it.label, t.x + PT.w / 2, t.y + 19, { color: it.sec === 0 && it.label === 'EVO' ? '#FFE600' : '#FFFFFF', align: 'center' });
  }

  // Detalle del elemento resaltado
  const bx = L.px + 12, bw = L.pw - 24, by = L.dy, bh = 62;
  ctx.fillStyle = 'rgba(5,5,10,0.9)'; ctx.fillRect(bx, by, bw, bh);
  const it = items[G.psel];
  if (it) {
    frameBox(bx, by, bw, bh, it.color);
    const ns = textWidth(it.name, 2) <= bw - 12 ? 2 : 1;
    drawText(ctx, it.name, bx + 6, by + 5, { scale: ns, color: '#FFFFFF', shadow: '#000000' });
    drawText(ctx, it.tag, bx + 6, by + 17, { color: it.color });
    const maxCh = Math.floor((bw - 12) / 4), maxLines = 4;
    let lines = [];
    for (const ln of it.lines) lines = lines.concat(wrap(ln, maxCh));
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] += '...'; }
    lines.forEach((ln, k) => drawText(ctx, ln, bx + 6, by + 27 + k * 8, { color: '#C8D0E0' }));
  } else {
    frameBox(bx, by, bw, bh, '#3A4256');
    drawText(ctx, 'SIN ELEMENTOS', bx + bw / 2, by + 26, { color: '#5A6480', align: 'center' });
  }
  drawText(ctx, 'P: CONTINUAR   A/D O MOUSE: DETALLE   M: SONIDO', mid, L.py + L.ph - 12, { color: '#39FF14', align: 'center' });
}

function drawTitle() {
  const s = Math.max(4, Math.min(9, Math.floor(W / 70)));
  const y0 = Math.round(H * 0.16);
  drawText(ctx, 'GRID', W / 2, y0, { scale: s, color: '#00F5FF', shadow: '#0088AA', align: 'center' });
  drawText(ctx, 'BREAKER', W / 2, y0 + 7 * s + 4, { scale: s - 2, color: '#FF2A85', shadow: '#A8104F', align: 'center' });
  const by = Math.round(H * 0.62);
  if (Math.floor(G.time * 2) % 2 === 0) drawText(ctx, 'PRESIONA ENTER O CLIC', W / 2, by, { scale: 2, color: '#FFFFFF', shadow: '#FF00AA', align: 'center' });
  const hint = { scale: 1, color: '#39FF14', align: 'center' };
  drawText(ctx, 'WASD / FLECHAS: MOVER   ESPACIO / CLIC: DISPARAR   Q: AUTO', W / 2, by + 28, hint);
  drawText(ctx, 'SHIFT / CLIC DER: CONCENTRACION   P: PAUSA   F: PANTALLA COMPLETA   M: SONIDO', W / 2, by + 38, hint);
  if (G.best) drawText(ctx, 'MEJOR: ' + String(G.best).padStart(6, '0'), W / 2, by + 56, { scale: 1, color: '#FFE600', align: 'center' });
}

function draw() {
  ctx.setTransform(Z, 0, 0, Z, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  bg.draw(ctx);

  if (G.state === 'title') { drawTitle(); return; }

  const sx = G.shake ? Math.round(rand(-1, 1) * G.shake) : 0;
  const sy = G.shake ? Math.round(rand(-1, 1) * G.shake) : 0;
  ctx.save();
  ctx.translate(sx, sy);
  if (boss) boss.drawBox(ctx); // caja de esquiva detrás de todo
  for (const c of crystals) c.draw(ctx);
  for (const e of enemies) e.draw(ctx);
  const frozen = boss && boss.noWeapons;
  if (!frozen) arsenal.draw(ctx, 'under');
  if (player.hp > 0) player.draw(ctx);
  if (!frozen) arsenal.draw(ctx, 'over');
  ctx.globalCompositeOperation = 'lighter';
  for (const e of enemies) e.drawFx(ctx); // avisos: líneas de embestida/mira, cargas, rayos y patrones del jefe
  for (const b of pBullets) b.draw(ctx);
  for (const b of eBullets) b.draw(ctx);
  for (const p of pulses) p.draw(ctx);
  for (const p of particles) p.draw(ctx);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  for (const t of texts) t.draw(ctx);
  ctx.restore();

  drawHUD();
  if (boss) boss.drawUI(ctx, W, H);

  if (G.flash > 0) { ctx.globalAlpha = Math.min(0.5, G.flash); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

  if (G.banner > 0 && G.state === 'play' && !boss) {
    ctx.globalAlpha = Math.min(1, G.banner);
    const S = G.sector, my = Math.round(H * 0.34);
    if (G.sectorStart) {
      drawText(ctx, 'SECTOR ' + S.num, W / 2, my, { scale: 6, color: S.a, shadow: '#000000', align: 'center' });
      drawText(ctx, S.name, W / 2, my + 50, { scale: 3, color: S.b, shadow: '#000000', align: 'center' });
      drawText(ctx, 'OLEADA ' + G.wave, W / 2, my + 80, { scale: 2, color: '#FFFFFF', align: 'center' });
    } else {
      drawText(ctx, 'OLEADA ' + G.wave, W / 2, my + 10, { scale: 5, color: '#FF2A85', shadow: '#A8104F', align: 'center' });
      drawText(ctx, 'SECTOR ' + S.num + '  ' + S.name, W / 2, my + 50, { scale: 2, color: S.a, align: 'center' });
    }
    ctx.globalAlpha = 1;
  }
  if (G.state === 'levelup') drawLevelUp();
  if (G.state === 'paused') drawPause();
  if (G.state === 'gameover') {
    ctx.fillStyle = 'rgba(5,5,10,0.6)'; ctx.fillRect(0, 0, W, H);
    drawText(ctx, 'GAME OVER', W / 2, H * 0.3, { scale: 7, color: '#FF2A85', shadow: '#A8104F', align: 'center' });
    drawText(ctx, 'SCORE: ' + String(G.score).padStart(6, '0'), W / 2, H * 0.3 + 66, { scale: 2, color: '#FFFFFF', align: 'center' });
    drawText(ctx, 'MEJOR: ' + String(G.best).padStart(6, '0'), W / 2, H * 0.3 + 86, { scale: 2, color: '#FFE600', align: 'center' });
    if (G.time - G.overAt > 0.6 && Math.floor(G.time * 2) % 2 === 0) {
      drawText(ctx, 'ENTER PARA REINTENTAR', W / 2, H * 0.3 + 116, { scale: 2, color: '#39FF14', align: 'center' });
    }
  }
}

// ---------------------------------------------------------------------
// Bucle
// ---------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  // música solo durante la partida; con jefe en pantalla suena el tema de jefe
  sfx.setMusic(G.state === 'play' || G.state === 'levelup', boss ? 'boss' : 'normal');
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Depuración desde la consola del navegador (el objeto sigue llamándose CYBER por compatibilidad):
//  CYBER.arsenal.add('tesla') · CYBER.player.mods.fan = 3 · CYBER.G.pending = 1
//  CYBER.goto(5)  -> salta a la oleada 5 (primer jefe) · CYBER.goto(10) -> segundo jefe
window.CYBER = {
  G, get player() { return player; }, get arsenal() { return arsenal; }, get boss() { return boss; },
  get enemies() { return enemies; }, get eBullets() { return eBullets; }, get pulses() { return pulses; },
  goto(n) { enemies.length = 0; eBullets.length = 0; pulses.length = 0; startWave(n); },
};
