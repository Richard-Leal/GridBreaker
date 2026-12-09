// entities.js — Fondo y Sectores, Jugador (escudo), Balas, 7 arquetipos de enemigo, Pulso, Cristales, Partículas (Fase 3 + mejoras Parte 1)

import { SPRITES, drawText, drawAura } from './sprites.js';

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// =====================================================================
// SECTORES: cada 5 oleadas (la 5ª es el jefe) cambia la paleta de la rejilla y sube la dificultad.
//  hp = multiplicador de vida · fire = multiplicador del intervalo de disparo (menor = más rápido)
//  speed = multiplicador de velocidad de formación y balas
// =====================================================================
export const WAVES_PER_SECTOR = 5;
export const SECTORS = [
  { name: 'NEON GRID',     a: '#00F0FF', b: '#FF00AA', hp: 1.00, fire: 1.00, speed: 1.00 },
  { name: 'ACID NEBULA',   a: '#39FF14', b: '#B400FF', hp: 1.20, fire: 0.92, speed: 1.06 },
  { name: 'SOLAR FORGE',   a: '#FF8A00', b: '#2A7BFF', hp: 1.40, fire: 0.85, speed: 1.12 },
  { name: 'CRIMSON VOID',  a: '#FF2A85', b: '#FFE600', hp: 1.65, fire: 0.78, speed: 1.18 },
  { name: 'DEEP SPECTRUM', a: '#B400FF', b: '#00F0FF', hp: 1.90, fire: 0.70, speed: 1.25 },
];
export const sectorIndex = wave => Math.floor((wave - 1) / WAVES_PER_SECTOR);
// Datos del sector de una oleada. Tras el último sector la paleta se repite con más dificultad (loop)
export function sectorInfo(wave) {
  const i = sectorIndex(wave), loop = Math.floor(i / SECTORS.length), s = SECTORS[i % SECTORS.length];
  return {
    ...s, idx: i, loop, num: i + 1,
    hp: s.hp * (1 + loop * 0.6),
    fire: Math.max(0.45, s.fire - loop * 0.12),
    speed: s.speed + loop * 0.1,
  };
}

// =====================================================================
// FONDO: estrellas frías y oscuras en parallax + rejilla en perspectiva (colores por sector)
// Las estrellas son azules/cian muy tenues para no confundirse con las balas magenta/blancas.
// =====================================================================
export class Background {
  constructor(W, H) {
    this.scroll = 0; this.vx = 0;
    this.ca = hex2rgb(SECTORS[0].a); this.cb = hex2rgb(SECTORS[0].b);
    this.ta = this.ca.slice(); this.tb = this.cb.slice();
    this.resize(W, H);
  }
  resize(W, H) {
    this.W = W; this.H = H;
    this.stars = [];
    const layers = [
      { n: 48, speed: 10, size: 1, alpha: 0.32, color: '#2A3F7A' },
      { n: 30, speed: 24, size: 1, alpha: 0.38, color: '#1F5F8F' },
      { n: 14, speed: 46, size: 2, alpha: 0.26, color: '#2C7AA8' },
    ];
    const k = (W * H) / (640 * 360);
    for (const L of layers) {
      for (let i = 0, n = Math.ceil(L.n * k); i < n; i++) {
        this.stars.push({ x: rand(0, W), y: rand(0, H), speed: L.speed, s: L.size, a: L.alpha, c: L.color });
      }
    }
  }
  setSector(i) {
    const s = SECTORS[i % SECTORS.length];
    this.ta = hex2rgb(s.a); this.tb = hex2rgb(s.b);
  }
  update(dt, px) {
    this.scroll += dt * 0.5;
    const k = Math.min(1, dt * 1.5);
    for (let i = 0; i < 3; i++) {
      this.ca[i] += (this.ta[i] - this.ca[i]) * k;
      this.cb[i] += (this.tb[i] - this.cb[i]) * k;
    }
    this.vx += (((px - this.W / 2) * 0.12) - this.vx) * Math.min(1, dt * 3);
    for (const s of this.stars) {
      s.y += s.speed * dt;
      if (s.y > this.H) { s.y = -2; s.x = rand(0, this.W); }
    }
  }
  draw(ctx) {
    const { W, H } = this;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#05050A';
    ctx.fillRect(0, 0, W, H);

    const hy = Math.round(H * 0.16);

    // Resplandor del horizonte
    let gr = ctx.createLinearGradient(0, hy - 30, 0, hy + 50);
    gr.addColorStop(0, rgba(this.cb, 0));
    gr.addColorStop(0.45, rgba(this.cb, 0.22));
    gr.addColorStop(1, rgba(this.cb, 0));
    ctx.fillStyle = gr;
    ctx.fillRect(0, hy - 30, W, 80);

    // Estrellas frías (parallax)
    for (const s of this.stars) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = s.c;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.s, s.s);
    }
    ctx.globalAlpha = 1;

    // Líneas horizontales (perspectiva: más densas cerca del horizonte)
    const N = 14, frac = this.scroll % 1;
    ctx.fillStyle = rgba(this.cb, 1);
    for (let i = 0; i < N; i++) {
      const t = (i + frac) / N, k = t * t;
      ctx.globalAlpha = 0.06 + 0.32 * k;
      ctx.fillRect(0, Math.round(hy + (H - hy) * k), W, 1);
    }
    ctx.globalAlpha = 1;

    // Líneas verticales convergentes al punto de fuga
    const vpx = W / 2 + this.vx * 0.4, spread = W / 8;
    ctx.strokeStyle = rgba(this.ca, 0.22);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = -20; k <= 20; k++) {
      ctx.moveTo(vpx, hy);
      ctx.lineTo(W / 2 + k * spread + this.vx, H);
    }
    ctx.stroke();

    // Desvanecer la rejilla junto al horizonte
    gr = ctx.createLinearGradient(0, hy, 0, hy + 70);
    gr.addColorStop(0, 'rgba(5,5,10,0.9)');
    gr.addColorStop(1, 'rgba(5,5,10,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, hy, W, 70);
  }
}

// =====================================================================
// BALAS (las del jugador usan PBullet, de weapons.js, que extiende esta clase)
// Balas hostiles: kind = normal (magenta) | cyan (inofensiva si te quedas quieto, forma de aro)
//                 | orange (inofensiva si te mueves, forma de rombo) | snipe | big
// clip = bala de jefe: muere al salir de la caja de esquiva · hr = radio de impacto contra el núcleo 4x4
// =====================================================================
export class Bullet {
  constructor(x, y, vx, vy, { dmg = 1, hostile = false, kind = 'normal', clip = false, ttl = 0 } = {}) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.dmg = dmg; this.hostile = hostile; this.kind = kind;
    this.w = hostile ? 5 : 2; this.h = hostile ? 5 : 8;
    if (kind === 'big') { this.w = 7; this.h = 7; }
    this.hr = kind === 'big' ? 4.8 : kind === 'snipe' ? 3 : 3.5;
    this.clip = clip; this.entered = false; this.ttl = ttl; this.age = 0;
    this.dead = false;
  }
  update(dt, W, H) {
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.ttl && (this.age += dt) > this.ttl) this.dead = true;
    if (this.y < -20 || this.y > H + 20 || this.x < -20 || this.x > W + 20) this.dead = true;
  }
  // Se dibuja con globalCompositeOperation = 'lighter' (brillo aditivo)
  draw(ctx) {
    const x = Math.round(this.x), y = Math.round(this.y);
    if (!this.hostile) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#00F5FF';
      ctx.fillRect(x - 2, y - 5, 4, 10);
      ctx.globalAlpha = 1;
      ctx.fillRect(x - 1, y - 4, 2, 8);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y - 3, 1, 5);
      return;
    }
    ctx.globalAlpha = 1;
    if (this.kind === 'cyan') { // aro hueco cian: peligroso solo si te mueves
      ctx.fillStyle = '#00F5FF';
      ctx.fillRect(x - 2, y - 2, 5, 1); ctx.fillRect(x - 2, y + 2, 5, 1);
      ctx.fillRect(x - 2, y - 1, 1, 3); ctx.fillRect(x + 2, y - 1, 1, 3);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, 1, 1);
    } else if (this.kind === 'orange') { // rombo macizo naranja: peligroso solo si te quedas quieto
      ctx.fillStyle = '#FF8A00';
      ctx.fillRect(x - 1, y - 2, 3, 5); ctx.fillRect(x - 2, y - 1, 5, 3);
      ctx.fillStyle = '#FFE600'; ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, 1, 1);
    } else if (this.kind === 'snipe') { // proyectil de francotirador: núcleo blanco con estela violeta
      const sp = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / sp, uy = this.vy / sp;
      for (let i = 6; i >= 1; i--) {
        ctx.globalAlpha = 0.7 * (1 - i / 7);
        ctx.fillStyle = i < 3 ? '#FF2A85' : '#B400FF';
        ctx.fillRect(Math.round(this.x - ux * i * 3 - 1), Math.round(this.y - uy * i * 3 - 1), 2, 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FF2A85'; ctx.fillRect(x - 2, y - 2, 5, 5);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 1, y - 1, 3, 3);
    } else if (this.kind === 'big') { // bala pesada del tanque
      ctx.fillStyle = '#FF2A85'; ctx.fillRect(x - 3, y - 2, 7, 5); ctx.fillRect(x - 2, y - 3, 5, 7);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 1, y - 1, 3, 3);
    } else {
      ctx.fillStyle = '#FF2A85';
      ctx.fillRect(x - 2, y - 1, 5, 3);
      ctx.fillRect(x - 1, y - 2, 3, 5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  }
}

// =====================================================================
// PULSO DE ESCUDO: anillo neón que se expande desde la nave al recibir daño.
// main.js borra las balas enemigas que toca y daña levemente (una vez) a los enemigos adyacentes.
// =====================================================================
export class ShieldPulse {
  constructor(x, y, max = 92, dmg = 2) {
    this.x = x; this.y = y; this.r = 6; this.max = max; this.dmg = dmg;
    this.hit = new Set(); this.done = false;
  }
  update(dt) {
    this.r += (this.max - this.r) * Math.min(1, dt * 9) + 60 * dt;
    if (this.r >= this.max - 1) this.done = true;
  }
  // Se dibuja con composición 'lighter'
  draw(ctx) {
    const f = 1 - this.r / this.max, a = 0.25 + 0.75 * f;
    const n = Math.max(28, Math.round(this.r * 1.7));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU;
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = i % 4 === 0 ? '#FFFFFF' : '#00F5FF';
      ctx.fillRect(Math.round(this.x + Math.cos(ang) * this.r), Math.round(this.y + Math.sin(ang) * this.r), 2, 2);
      ctx.globalAlpha = a * 0.45;
      ctx.fillStyle = '#B400FF';
      ctx.fillRect(Math.round(this.x + Math.cos(ang) * (this.r - 4)), Math.round(this.y + Math.sin(ang) * (this.r - 4)), 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}

// =====================================================================
// JUGADOR
// El disparo no vive aquí: lo gestiona player.arsenal (weapons.js), que main.js actualiza.
// =====================================================================
export class Player {
  constructor(W, H) {
    this.x = W / 2; this.y = H - 50;
    this.maxHp = 5; this.hp = 5;
    this.speed = 150; this.focusSpeed = 58;
    this.invuln = 0; this.flash = 0;
    this.focus = false; this.moving = false; this.t = 0; this.dy = 0;
    this.spr = SPRITES.player;
    // Estadísticas mejorables con cartas
    this.dmgMul = 1; this.rateMul = 1; this.areaMul = 1; this.speedMul = 1; this.xpMul = 1;
    this.magnet = 95;  // radio base (px) en el que los cristales vuelan hacia la nave (antes 46)
    this.pickup = 9;   // radio (px) de recogida
    // Modificadores de proyectil estilo Isaac (niveles 0-3)
    this.mods = { fan: 0, bounce: 0, pierce: 0, explode: 0 };
    this.arsenal = null;
  }
  update(dt, inp, W, H) {
    this.t += dt;
    this.focus = inp.focus;
    const { dx, dy } = inp;
    this.moving = dx !== 0 || dy !== 0; // las balas cian/naranja de los jefes dependen de esto
    const len = Math.hypot(dx, dy) || 1;
    const sp = (this.focus ? this.focusSpeed : this.speed) * this.speedMul;
    this.x += (dx / len) * sp * dt;
    this.y += (dy / len) * sp * dt;
    this.dy = dy;
    this.x = clamp(this.x, 12, W - 12);
    this.y = clamp(this.y, 40, H - 14);
    this.invuln = Math.max(0, this.invuln - dt);
    this.flash = Math.max(0, this.flash - dt);
  }
  hit() {
    if (this.invuln > 0) return false;
    this.hp--; this.invuln = 1.4; this.flash = 0.18;
    return true;
  }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  // Escudo neón visible durante toda la invulnerabilidad; parpadea en los últimos 0.4 s
  drawShield(ctx) {
    if (this.invuln <= 0) return;
    const warn = this.invuln < 0.4;
    if (warn && Math.floor(this.t * 24) % 2 === 0) return;
    const cx = Math.round(this.x), cy = Math.round(this.y - 1), R = 17;
    const pulse = 0.65 + 0.35 * Math.sin(this.t * 14);
    const col = warn ? '#FFE600' : '#00F5FF';
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.06 + 0.05 * pulse; // relleno muy tenue
    for (let dy = -R; dy <= R; dy++) {
      const hw = Math.floor(Math.sqrt(R * R - dy * dy));
      ctx.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1);
    }
    const n = 110; // aro pixelado de 2 px
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      ctx.globalAlpha = 0.5 + 0.35 * pulse; ctx.fillStyle = col;
      ctx.fillRect(Math.round(cx + c * R), Math.round(cy + s * R), 1, 1);
      ctx.fillRect(Math.round(cx + c * (R - 1)), Math.round(cy + s * (R - 1)), 1, 1);
    }
    for (let k = 0; k < 3; k++) { // tres arcos brillantes que giran
      for (let j = 0; j < 7; j++) {
        const a = this.t * 3.2 + (k * TAU) / 3 + j * 0.07;
        ctx.globalAlpha = 0.95 - j * 0.1; ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(Math.round(cx + Math.cos(a) * R) - 1, Math.round(cy + Math.sin(a) * R) - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  draw(ctx) {
    const s = this.spr;
    const left = Math.round(this.x - s.w / 2), top = Math.round(this.y - s.h / 2);

    // Propulsores (detrás de la nave)
    ctx.globalCompositeOperation = 'lighter';
    const L = (this.focus ? 3 : 5) + Math.floor(Math.random() * 4) + (this.dy < 0 ? 3 : 0);
    for (const fx of [-4, 2]) {
      const px = Math.round(this.x) + fx;
      ctx.fillStyle = '#FF8A00'; ctx.fillRect(px, top + 16, 2, L);
      ctx.fillStyle = '#FFE600'; ctx.fillRect(px, top + 16, 2, Math.max(1, L - 2));
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(px, top + 16, 1, Math.max(1, L - 4));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.flash > 0 ? s.flash[0] : s.frames[0], left, top); // la nave siempre se ve

    this.drawShield(ctx);

    // Modo concentración: núcleo/alma 4x4 (es también la hitbox real)
    if (this.focus) {
      const cx = Math.round(this.x), cy = Math.round(this.y);
      const p = 0.6 + 0.4 * Math.sin(this.t * 12);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#00F5FF';
      ctx.globalAlpha = 0.12 + 0.2 * p; ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.globalAlpha = 0.7; ctx.fillRect(cx - 3, cy - 3, 6, 6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 2, cy - 2, 4, 4);
    }
  }
}

// =====================================================================
// CRISTALES DE XP: saltan al morir un enemigo y luego FLOTAN suavemente (deriva lenta, sin caer al borde
// inferior). Se atraen a la nave por el imán, y si pasan CRYSTAL_AUTO_PULL segundos sin recogerse
// vuelan solos hacia el jugador.
// Aura pixelada en forma de rombo con pulso suave (sin rectángulo de fondo)
// =====================================================================
export const CRYSTAL_AUTO_PULL = 3.5;
const CRYSTAL_MIN_Y = 30;   // por debajo del HUD
const CRYSTAL_BOTTOM = 44;  // margen inferior: no se acumulan pegados al borde (ni sobre los iconos de build)

export class XpCrystal {
  constructor(x, y, value) {
    this.x = x; this.y = y; this.value = value;
    const a = rand(-Math.PI, 0), s = rand(30, 80); // pequeño salto hacia arriba
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
    this.t = rand(0, 6); this.age = 0; this.sp = 0; this.ph = rand(0, TAU);
    this.pull = false; this.dead = false;
    const tier = value >= 5 ? 2 : value >= 3 ? 1 : 0;
    this.spr = [SPRITES.crystalB, SPRITES.crystalG, SPRITES.crystalY][tier];
    this.glow = ['#2A7BFF', '#39FF14', '#FFE600'][tier];
  }
  // Devuelve true si fue recogido por la nave
  update(dt, p, W, H) {
    this.t += dt; this.age += dt;
    const dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy) || 1;
    if (this.pull || this.age > CRYSTAL_AUTO_PULL || (this.age > 0.25 && d < p.magnet)) {
      this.pull = true; // una vez atraído ya no se suelta
      this.sp = Math.min(520, Math.max(this.sp, 120) + 1100 * dt);
      this.x += (dx / d) * this.sp * dt; this.y += (dy / d) * this.sp * dt;
    } else {
      // salto inicial que se frena + deriva suave (flotan sin caer)
      this.x += this.vx * dt; this.y += this.vy * dt;
      const fr = 1 - Math.min(1, 3 * dt);
      this.vx *= fr; this.vy *= fr;
      this.x += Math.sin(this.t * 1.3 + this.ph) * 6 * dt;
      this.y += Math.cos(this.t * 1.7 + this.ph) * 4 * dt;
      this.x = clamp(this.x, 6, W - 6);
      const floor = H - CRYSTAL_BOTTOM;
      if (this.y > floor) this.y += (floor - this.y) * Math.min(1, 4 * dt); // empuje suave hacia arriba
      this.y = Math.max(this.y, CRYSTAL_MIN_Y);
    }
    if (d < p.pickup + 3) { this.dead = true; return true; }
    return false;
  }
  draw(ctx) {
    const s = this.spr, bob = this.pull ? 0 : Math.round(Math.sin(this.t * 4));
    const cx = Math.round(this.x), cy = Math.round(this.y + bob);
    const p = 0.5 + 0.5 * Math.sin(this.t * 3.2), big = p > 0.5 ? 1 : 0; // pulso suave en pasos de 1 px
    ctx.globalCompositeOperation = 'lighter';
    drawAura(ctx, cx, cy, 5 + big, 8 + big, this.glow, 0.26 + 0.3 * p);       // borde del rombo
    drawAura(ctx, cx, cy, 3 + big, 5 + big, this.glow, 0.12 + 0.2 * p);       // rombo interior
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(Math.floor(this.t * 6) % 9 === 0 ? s.flash[0] : s.frames[0], Math.round(this.x - s.w / 2), Math.round(this.y - s.h / 2 + bob));
  }
}

// =====================================================================
// ENEMIGOS
//  counts = hay que eliminarlo (o que salga de pantalla) para completar la oleada
//  armor  = factor de daño recibido (Tanque: 0.6)
// =====================================================================
// BALANCE (Parte 2): HP base subido y escalado por oleada (ver waveHpFactor) para que los enemigos con ataque
// (Kamikaze, Artillero, Francotirador, Tanque) sobrevivan lo suficiente como para mostrarlo.
//  Referencia: el jugador temprano hace ~15 de DPS con el Laser Pulso nivel 1.
//   Kamikaze: aviso 0.95 s + embestida · Francotirador: 1.5-3 s de espera + 1.3 s de apuntado
//   Tanque: 2-4 s hasta su primera salva (el blindaje x0.6 ya cuenta como HP efectivo extra)
export const ENEMY_TYPES = {
  crab:     { sprite: 'crab',     hp: 4,  score: 10, xp: 2,  colors: ['#39FF14', '#FF2A85', '#FFFFFF'], shoot: 'single', cd: [5, 11] },
  spider:   { sprite: 'spider',   hp: 8,  score: 25, xp: 4,  colors: ['#FF2A85', '#B400FF', '#39FF14'], shoot: 'fan',    cd: [5, 10] },
  wasp:     { sprite: 'wasp',     hp: 3,  score: 15, xp: 3,  colors: ['#2A7BFF', '#00F5FF', '#FFFFFF'], shoot: null,     cd: [0, 0], counts: true },
  // Fase 3
  kamikaze: { sprite: 'kamikaze', hp: 14, score: 20, xp: 3,  colors: ['#FF8A00', '#FFE600', '#FFFFFF'], shoot: null,     cd: [0, 0], counts: true },
  gunner:   { sprite: 'gunner',   hp: 16, score: 30, xp: 5,  colors: ['#2A7BFF', '#00F5FF', '#FFFFFF'], shoot: 'burst',  cd: [3.5, 6] },
  sniper:   { sprite: 'sniper',   hp: 24, score: 40, xp: 6,  colors: ['#B400FF', '#FFE600', '#FFFFFF'], shoot: null,     cd: [0, 0], counts: true },
  tank:     { sprite: 'tank',     hp: 56, armor: 0.6, score: 60, xp: 10, colors: ['#39FF14', '#1E9E0A', '#FFFFFF'], shoot: null, cd: [0, 0], counts: true },
};

// Multiplicador de HP según la oleada en que aparece el enemigo: x1.0 en la oleada 1 hasta x1.9 en la 10 (+10% por oleada).
// A partir de la oleada 10 se queda en x1.9 (de ahí en adelante escalan los multiplicadores de sector).
export const waveHpFactor = wave => 1 + 0.1 * (clamp(wave || 1, 1, 10) - 1);

// Controla el movimiento lateral + descenso de un bloque de enemigos (estilo Space Invaders)
export class Formation {
  constructor(W, ox, oy, speed, step = 8) {
    this.W = W; this.ox = ox; this.oy = oy;
    this.dir = 1; this.baseSpeed = speed; this.step = step;
    this.total = 1; this.maxY = 0;
    this.limitY = 1e9; // el bloque deja de bajar al llegar aquí (nunca se empuja a los enemigos hacia arriba)
  }
  update(dt, members) {
    if (!members.length) return;
    let minX = 1e9, maxX = -1e9, maxY = -1e9;
    for (const m of members) {
      minX = Math.min(minX, m.x - m.w / 2);
      maxX = Math.max(maxX, m.x + m.w / 2);
      maxY = Math.max(maxY, m.y + m.h / 2);
    }
    this.maxY = maxY;
    const boost = (1 - members.length / this.total) * 55; // se acelera al quedar pocos
    this.ox += this.dir * (this.baseSpeed + boost) * dt;
    if ((this.dir > 0 && maxX > this.W - 6) || (this.dir < 0 && minX < 6)) {
      this.dir *= -1;
      if (maxY + this.step < this.limitY) this.oy += this.step;
      this.ox += this.dir * 2;
    }
  }
}

const angNorm = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Enemy {
  // o: { form, fx, fy, delay, hpBonus, hpMul } para formación · { x, y, hy } para sueltos
  constructor(type, o = {}) {
    const T = ENEMY_TYPES[type];
    this.type = type; this.T = T;
    this.spr = SPRITES[T.sprite];
    this.w = this.spr.w; this.h = this.spr.h;
    this.hp = Math.max(1, Math.round((T.hp + (o.hpBonus || 0)) * (o.hpMul || 1)));
    this.form = o.form || null; this.fx = o.fx || 0; this.fy = o.fy || 0;
    this.delay = o.delay || 0; this.enter = this.form ? 0 : 1;
    this.x = o.x || 0; this.y = o.y !== undefined ? o.y : -30;
    this.baseX = this.x; this.ax = this.x; this.hy = o.hy ?? 60;
    this.flash = 0; this.frame = 0; this.t = Math.random() * 10; this.seed = Math.random() * 6;
    this.dead = false; this.killed = false; this.lastDmg = 0;
    this.st = 0; this.stT = 0; this.vy = 0; this.aim = Math.PI / 2; this.charge = 0; this.H = 360;
    this.fireCd = T.shoot ? rand(T.cd[0], T.cd[1]) * rand(0.3, 1) : 1e9;
    if (type === 'sniper') this.fireCd = rand(1.5, 3);
    if (type === 'tank') this.fireCd = rand(2, 4);
  }
  get active() { return !(this.form && (this.delay > 0 || this.enter < 0.85)); }

  // g = { player, eBullets, wave, W, H, tick, sfx, fireMul, bulletMul }
  update(dt, g) {
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.H = g.H;
    if (!this.scaled) { // la oleada solo se conoce aquí: se escala el HP una única vez, en el primer update
      this.scaled = true;
      this.hp = Math.max(1, Math.round(this.hp * waveHpFactor(g.wave)));
    }
    const fm = g.fireMul ?? 1, bm = g.bulletMul ?? 1;

    if (this.form) {
      if (this.delay > 0) {
        this.delay -= dt;
        this.x = this.form.ox + this.fx; this.y = -30;
        return;
      }
      this.enter = Math.min(1, this.enter + dt * 1.2);
      const e = 1 - Math.pow(1 - this.enter, 3);
      this.x = this.form.ox + this.fx;
      this.y = this.form.oy + this.fy - (1 - e) * 140;
      this.frame = g.tick;
    } else if (this.type === 'wasp') {
      this.baseX += clamp(g.player.x - this.baseX, -1, 1) * 28 * dt;
      this.y += (85 + g.wave * 5) * bm * dt;
      this.x = this.baseX + Math.sin(this.t * 3.2) * 26;
      this.frame = Math.floor(this.t * 9) % 2;
      if (this.y > g.H + 20) this.dead = true; // salió de pantalla (no cuenta como baja)
    } else if (this.type === 'kamikaze') this.aiKamikaze(dt, g, bm);
    else if (this.type === 'sniper') this.aiSniper(dt, g, fm, bm);
    else if (this.type === 'tank') this.aiTank(dt, g, fm, bm);

    // Disparo de los enemigos de formación
    if (this.form && this.T.shoot && this.enter >= 1) {
      this.fireCd -= dt;
      this.charge = this.T.shoot === 'burst' ? clamp(1 - this.fireCd / 0.4, 0, 1) : 0; // el Artillero avisa con un destello
      if (this.fireCd <= 0) {
        this.fireCd = rand(this.T.cd[0], this.T.cd[1]) * Math.max(0.45, 1 - g.wave * 0.05) * fm;
        const sy = this.y + this.h / 2;
        if (this.T.shoot === 'single') {
          g.eBullets.push(new Bullet(this.x, sy, 0, (85 + g.wave * 4) * bm, { hostile: true }));
        } else if (this.T.shoot === 'fan') { // Araña: abanico apuntado al jugador
          const ang = Math.atan2(g.player.y - sy, g.player.x - this.x), sp = (80 + g.wave * 3) * bm;
          for (const da of [-0.28, 0, 0.28]) {
            g.eBullets.push(new Bullet(this.x, sy, Math.cos(ang + da) * sp, Math.sin(ang + da) * sp, { hostile: true }));
          }
        } else { // Artillero: abanico fijo de 3 balas hacia abajo (más ancho y lento)
          const sp = (88 + g.wave * 3) * bm;
          for (const da of [-0.42, 0, 0.42]) {
            g.eBullets.push(new Bullet(this.x, sy, Math.sin(da) * sp, Math.cos(da) * sp, { hostile: true }));
          }
          this.charge = 0;
        }
      }
    }
  }

  // KAMIKAZE: baja, avisa con una línea naranja siguiendo al jugador y embiste en vertical
  aiKamikaze(dt, g, bm) {
    this.frame = Math.floor(this.t * 10) % 2;
    if (this.st === 0) { // entrada
      this.y += (this.hy - this.y) * Math.min(1, dt * 4);
      this.x = this.baseX;
      if (Math.abs(this.hy - this.y) < 2) { this.st = 1; this.stT = 0; if (g.sfx) g.sfx('warn'); }
    } else if (this.st === 1) { // aviso: 0.65 s siguiendo, 0.3 s bloqueado y vibrando
      this.stT += dt;
      if (this.stT < 0.65) this.baseX += clamp((g.player.x - this.baseX) * 0.2, -1, 1) * 150 * dt;
      this.x = this.baseX + (this.stT >= 0.65 ? Math.sin(this.t * 80) * 1.5 : 0);
      if (this.stT >= 0.95) { this.st = 2; this.vy = 0; this.x = this.baseX; }
    } else { // embestida
      this.vy = Math.min((330 + g.wave * 6) * bm, this.vy + 950 * dt);
      this.y += this.vy * dt;
      this.x = this.baseX;
      if (this.y > g.H + 24) this.dead = true;
    }
  }

  // FRANCOTIRADOR: se coloca arriba, traza una línea de mira (sigue al jugador y se bloquea) y dispara
  aiSniper(dt, g, fm, bm) {
    this.frame = Math.floor(this.t * 3) % 2;
    const P = g.player;
    if (this.st === 0) {
      this.y += (this.hy - this.y) * Math.min(1, dt * 3);
      this.x = this.ax;
      if (Math.abs(this.hy - this.y) < 1.5) this.st = 1;
      return;
    }
    this.x = this.ax + Math.sin(this.t * 0.7 + this.seed) * 38;
    this.y = this.hy + Math.sin(this.t * 1.3 + this.seed) * 2;
    if (this.st === 1) {
      this.fireCd -= dt;
      if (this.fireCd <= 0) { this.st = 2; this.stT = 0; this.aim = Math.atan2(P.y - this.y, P.x - this.x); if (g.sfx) g.sfx('snipe'); }
    } else if (this.st === 2) { // apuntando: 1.0 s siguiendo, 0.3 s bloqueada
      this.stT += dt;
      if (this.stT < 1.0) {
        const d = angNorm(Math.atan2(P.y - this.y, P.x - this.x) - this.aim);
        this.aim += clamp(d, -3 * dt, 3 * dt);
      }
      if (this.stT >= 1.3) {
        const sp = 330 * bm, ux = Math.cos(this.aim), uy = Math.sin(this.aim);
        g.eBullets.push(new Bullet(this.x + ux * 8, this.y + uy * 8, ux * sp, uy * sp, { hostile: true, kind: 'snipe' }));
        if (g.sfx) g.sfx('snipeshot');
        this.st = 3; this.stT = 0.5;
      }
    } else {
      this.stT -= dt;
      if (this.stT <= 0) { this.st = 1; this.fireCd = rand(3.2, 5.2) * fm; }
    }
  }

  // TANQUE: lento, mucho HP, blindado; dispara dos balas pesadas verticales
  aiTank(dt, g, fm, bm) {
    this.frame = Math.floor(this.t * 2) % 2;
    if (this.st === 0) {
      this.y += 30 * dt;
      this.x = this.ax;
      if (this.y >= this.hy) this.st = 1;
      return;
    }
    this.x = this.ax + Math.sin(this.t * 0.5 + this.seed) * 56;
    this.y = this.hy + Math.sin(this.t * 0.35) * 6;
    this.fireCd -= dt;
    this.charge = clamp(1 - this.fireCd / 0.45, 0, 1);
    if (this.fireCd <= 0) {
      this.fireCd = rand(3.5, 6) * fm;
      this.charge = 0;
      const sp = 72 * bm;
      for (const ox of [-8, 8]) g.eBullets.push(new Bullet(this.x + ox, this.y + this.h / 2, 0, sp, { hostile: true, kind: 'big' }));
    }
  }

  take(dmg) {
    const d = dmg * (this.T.armor || 1);
    this.lastDmg = d;
    this.hp -= d; this.flash = 0.07;
    if (this.hp <= 0) { this.dead = true; this.killed = true; return true; }
    return false;
  }
  draw(ctx) {
    if (this.form && this.delay > 0) return;
    const set = this.flash > 0 ? this.spr.flash : this.spr.frames;
    ctx.drawImage(set[this.frame % set.length], Math.round(this.x - this.w / 2), Math.round(this.y - this.h / 2));
  }

  // Avisos visuales previos al ataque (se dibujan con composición 'lighter')
  drawFx(ctx) {
    if (this.dead) return;
    const x = Math.round(this.x), y0 = Math.round(this.y + this.h / 2);
    if (this.type === 'kamikaze' && this.st === 1) {
      const lock = this.stT >= 0.65, blink = Math.floor(this.t * 20) % 2 === 0;
      ctx.fillStyle = lock ? '#FFFFFF' : '#FF8A00';
      for (let y = y0 + 2; y < this.H; y += 4) {
        ctx.globalAlpha = lock ? 0.9 : 0.25 + (blink ? 0.3 : 0);
        ctx.fillRect(x - 5, y, 1, 2); ctx.fillRect(x + 5, y, 1, 2);
        if (lock) ctx.fillRect(x, y, 1, 2);
      }
      ctx.globalAlpha = 1;
      if (blink || lock) drawText(ctx, '!', x, Math.round(this.y - this.h / 2 - 9), { color: lock ? '#FFFFFF' : '#FF8A00', shadow: '#000000', align: 'center' });
    } else if (this.type === 'sniper' && this.st === 2) {
      const lock = this.stT >= 1.0, ux = Math.cos(this.aim), uy = Math.sin(this.aim);
      const a = lock ? 0.95 : 0.2 + 0.45 * (this.stT / 1.0);
      ctx.fillStyle = lock ? '#FFFFFF' : '#B400FF';
      for (let d = 10; d < 560; d += 3) {
        const px = Math.round(this.x + ux * d), py = Math.round(this.y + uy * d);
        if (px < -4 || px > 4000 || py > this.H + 4) break;
        ctx.globalAlpha = a * (lock ? 1 : 0.8);
        ctx.fillRect(px, py, lock ? 2 : 1, lock ? 2 : 1);
      }
      ctx.globalAlpha = 1;
    } else if ((this.type === 'gunner' || this.type === 'tank') && this.charge > 0.05) {
      const c = this.charge;
      ctx.fillStyle = this.type === 'tank' ? '#39FF14' : '#00F5FF';
      const offs = this.type === 'tank' ? [-8, 8] : [-8, 0, 8];
      for (const ox of offs) {
        ctx.globalAlpha = 0.35 + 0.6 * c;
        const s = 1 + Math.round(c * 2);
        ctx.fillRect(x + ox - s, y0 - s + 1, s * 2 + 1, s * 2 + 1);
      }
      ctx.globalAlpha = 1;
    }
  }
}

// =====================================================================
// PARTÍCULAS Y TEXTO FLOTANTE
// =====================================================================
export class Particle {
  constructor(x, y, vx, vy, life, color, size, delay = 0, drag = 1.5) {
    Object.assign(this, { x, y, vx, vy, life, maxLife: life, color, size, delay, drag });
  }
  update(dt) {
    if (this.delay > 0) { this.delay -= dt; return; }
    this.x += this.vx * dt; this.y += this.vy * dt;
    const d = 1 - Math.min(1, this.drag * dt);
    this.vx *= d; this.vy *= d;
    this.life -= dt;
  }
  draw(ctx) {
    if (this.delay > 0) return;
    ctx.globalAlpha = clamp(this.life / this.maxLife, 0, 1);
    ctx.fillStyle = this.color;
    ctx.fillRect(Math.round(this.x), Math.round(this.y), this.size, this.size);
  }
}

// Explosión en cascada: 3 oleadas escalonadas + anillo blanco
export function explode(list, x, y, palette, n = 16, power = 1) {
  for (let stage = 0; stage < 3; stage++) {
    const cnt = Math.round(n * (stage === 0 ? 1 : 0.6));
    for (let i = 0; i < cnt; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(30, 130) * power * (1 - stage * 0.25);
      list.push(new Particle(
        x + rand(-3, 3), y + rand(-3, 3), Math.cos(a) * sp, Math.sin(a) * sp,
        rand(0.35, 0.7), palette[(Math.random() * palette.length) | 0],
        stage === 2 ? 1 : (Math.random() < 0.4 ? 3 : 2), stage * 0.06,
      ));
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    list.push(new Particle(x, y, Math.cos(a) * 100 * power, Math.sin(a) * 100 * power, 0.3, '#FFFFFF', 2, 0.02, 4));
  }
}

export class FloatingText {
  constructor(x, y, text, color = '#FFFFFF', { scale = 1, life = 0.7 } = {}) {
    Object.assign(this, { x, y, text, color, scale, life, maxLife: life, vy: -26 });
  }
  update(dt) { this.y += this.vy * dt; this.life -= dt; }
  draw(ctx) {
    ctx.globalAlpha = clamp(this.life / 0.3, 0, 1);
    drawText(ctx, this.text, this.x, this.y, { scale: this.scale, color: this.color, shadow: '#000000', align: 'center' });
    ctx.globalAlpha = 1;
  }
}
