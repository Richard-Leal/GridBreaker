// bosses.js — Jefes estilo Undertale: caja de esquiva, avisos previos, patrones bullet-hell y fases Atacar / Sobrevivir (Fase 3)
//
// Un jefe cada 5 oleadas (el último de cada sector). El combate alterna:
//  - ATACA:     caja ancha, patrones suaves con aviso, el jefe SÍ recibe daño y las armas funcionan.
//  - SOBREVIVE: la caja se encoge, las armas se bloquean, el jefe es inmune y lanza patrones densos
//               pensados para el núcleo 4x4 del modo concentración (Shift).
// Compatibilidad con las armas (weapons.js): expone x, y, w, h, dead, active, take(dmg), T.colors, T.score, T.xp, form = null.
//
// Reglas de color de las balas (como en Undertale):
//  - CIAN (aro hueco):   solo daña si te estás moviendo  -> quédate quieto
//  - NARANJA (rombo):    solo daña si estás quieto       -> muévete
//  - MAGENTA:            siempre daña.   Los carriles seguros se marcan en VERDE.

import { SPRITES, drawText } from './sprites.js';
import { Bullet, Particle, rand, clamp } from './entities.js';

const TAU = Math.PI * 2;
const R = Math.round;
const SAFE = '#39FF14';
export const BOSS_EVERY = 5;

export const BOSS_DEFS = [
  { name: 'CENTINELA',    sprite: 'boss0', color: '#2A7BFF', colors: ['#2A7BFF', '#00F5FF', '#FF2A85', '#FFFFFF'], hp: 340,
    atk: ['wall', 'rain', 'beams'],                 sur: ['wall', 'rain', 'beams', 'spiral'] },
  { name: 'ARACNO-REINA', sprite: 'boss1', color: '#FF2A85', colors: ['#FF2A85', '#B400FF', '#39FF14', '#FFFFFF'], hp: 420,
    atk: ['rain', 'spiral', 'ring'],                sur: ['spiral', 'rain', 'ring', 'colorwave'] },
  { name: 'FORJA-X',      sprite: 'boss2', color: '#FF8A00', colors: ['#FF8A00', '#FFE600', '#FF2A85', '#FFFFFF'], hp: 500,
    atk: ['sweep', 'wall', 'beams'],                sur: ['sweep', 'beams', 'wall', 'colorwave'] },
  { name: 'LEVIATAN',     sprite: 'boss3', color: '#B400FF', colors: ['#B400FF', '#00F5FF', '#6A0DAD', '#FFFFFF'], hp: 580,
    atk: ['spiral', 'sweep', 'rain'],               sur: ['spiral', 'sweep', 'colorwave', 'rain', 'ring'] },
  { name: 'VACIO',        sprite: 'boss4', color: '#FF2A85', colors: ['#B400FF', '#FF2A85', '#FFFFFF', '#00F5FF'], hp: 680,
    atk: ['ring', 'beams', 'sweep', 'rain'],        sur: ['wall', 'spiral', 'sweep', 'beams', 'colorwave', 'ring'] },
];

// Caja de esquiva (parte inferior de la pantalla): ancha en ATACA, pequeña en SOBREVIVE
function boxFor(phase, W, H) {
  const survive = phase === 'survive';
  const w = survive ? Math.min(W - 40, 164) : Math.min(W - 40, 400), h = survive ? 112 : 124;
  return { x: W / 2 - w / 2, y: H - 18 - h, w, h };
}

const angNorm = a => Math.atan2(Math.sin(a), Math.cos(a));
const blinkOn = (t, hz = 12) => Math.floor(t * hz) % 2 === 0;
const hostile = (g, x, y, vx, vy, kind = 'normal') =>
  g.eBullets.push(new Bullet(x, y, vx, vy, { hostile: true, kind, clip: true }));

// Anillo pixelado que se contrae alrededor del jefe: "carga" previa a un ataque
function chargeRing(ctx, b, f, color) {
  const r = 34 - 28 * f, n = 24;
  ctx.fillStyle = color; ctx.globalAlpha = 0.25 + 0.6 * f;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + f * 6;
    ctx.fillRect(R(b.x + Math.cos(a) * r), R(b.y + Math.sin(a) * r), 2, 2);
  }
  ctx.globalAlpha = 1;
}

// =====================================================================
// LÁSER: línea de aviso punteada -> rayo (opcionalmente barrido de a0 a a1) -> desvanecimiento
// =====================================================================
class Laser {
  constructor(ox, oy, a0, a1, { delay = 0, warn = 1, fire = 0.45, len = 520, width = 10, color = '#FF2A85', sfx = null } = {}) {
    Object.assign(this, { ox, oy, a0, a1, delay, warn, fire, len, width, color, sfx });
    this.age = 0; this.done = false; this.stage = 0;
  }
  get firing() { const t = this.age - this.delay - this.warn; return t >= 0 && t < this.fire; }
  get warning() { const t = this.age - this.delay; return t >= 0 && t < this.warn; }
  ang() { return this.a0 + (this.a1 - this.a0) * clamp((this.age - this.delay - this.warn) / this.fire, 0, 1); }
  update(dt) {
    this.age += dt;
    if (this.stage === 0 && this.age >= this.delay) { this.stage = 1; if (this.sfx) this.sfx('laserwarn'); }
    if (this.stage === 1 && this.age >= this.delay + this.warn) { this.stage = 2; if (this.sfx) this.sfx('laser'); }
    if (this.age >= this.delay + this.warn + this.fire + 0.12) this.done = true;
  }
  // Distancia del núcleo 4x4 al segmento del rayo
  hits(px, py) {
    if (!this.firing) return false;
    const a = this.ang(), ux = Math.cos(a), uy = Math.sin(a);
    const along = clamp((px - this.ox) * ux + (py - this.oy) * uy, 0, this.len);
    return Math.hypot(px - (this.ox + ux * along), py - (this.oy + uy * along)) < this.width / 2 + 2;
  }
  draw(ctx) {
    if (this.age < this.delay) return;
    const wt = this.age - this.delay;
    if (wt < this.warn) { // aviso: guiones que corren por la línea, cada vez más brillante
      const f = wt / this.warn, ux = Math.cos(this.a0), uy = Math.sin(this.a0), sh = Math.floor(wt * 24);
      ctx.fillStyle = f > 0.7 ? '#FFFFFF' : this.color;
      for (let d = 6, i = 0; d < this.len; d += 4, i++) {
        if ((i + sh) % 2) continue;
        ctx.globalAlpha = 0.3 + 0.5 * f;
        ctx.fillRect(R(this.ox + ux * d), R(this.oy + uy * d), 2, 1);
      }
      ctx.globalAlpha = blinkOn(wt, 14) ? 1 : 0.4; ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(R(this.ox) - 2, R(this.oy) - 2, 5, 5);
      ctx.globalAlpha = 1;
      return;
    }
    const ft = wt - this.warn;
    if (ft > this.fire + 0.12) return;
    const fade = ft > this.fire ? 1 - (ft - this.fire) / 0.12 : 1;
    const a = this.ang(), ux = Math.cos(a), uy = Math.sin(a);
    const th = R(this.width * (ft > this.fire ? 0.4 : 0.9 + 0.1 * Math.sin(ft * 70)));
    const core = Math.max(2, R(th * 0.35)), step = Math.max(2, th >> 1);
    for (let d = 0; d <= this.len; d += step) {
      const x = this.ox + ux * d, y = this.oy + uy * d;
      ctx.globalAlpha = 0.4 * fade; ctx.fillStyle = this.color;
      ctx.fillRect(R(x - th / 2), R(y - th / 2), th, th);
      ctx.globalAlpha = 0.95 * fade; ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(R(x - core / 2), R(y - core / 2), core, core);
    }
    ctx.globalAlpha = 0.8 * fade; ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(R(this.ox) - 4, R(this.oy) - 4, 9, 9);
    ctx.globalAlpha = 1;
  }
}

// =====================================================================
// PATRONES: cada fábrica recibe (jefe b, dificultad k, g) y devuelve
//   { dur, upd(dt, t, g), drw(ctx, t) }  -> drw dibuja los AVISOS (composición 'lighter')
// g = { player, eBullets, pBullets, particles, W, H, sfx }
// =====================================================================
const ATK = {
  // PARED CON HUECO: filas de balas con un hueco verde marcado. En el modo "lateral" las paredes entran por los lados.
  wall(b, k) {
    const side = b.idx > 0 && Math.random() < 0.35;
    const rows = 3 + (k > 1.15 ? 1 : 0) + (k > 1.4 ? 1 : 0);
    const gap = side ? 36 : 32 + (b.phase === 'attack' ? 8 : 0);
    const sp = 58 * Math.min(1.4, k), every = 1.15 / Math.min(1.35, k);
    const items = []; let gc = 0.5;
    for (let i = 0; i < rows; i++) {
      gc = clamp(gc + rand(-0.32, 0.32), 0.18, 0.82); // el hueco nunca salta más de lo que se puede recorrer
      items.push({ t: 0.95 + i * every, gc, done: false, dir: i % 2 ? 1 : -1 });
    }
    return {
      dur: 0.95 + rows * every + 1.2,
      upd(dt, t, g) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          if (!side) {
            const gx = q.x + q.w * it.gc;
            for (let x = q.x + 4; x <= q.x + q.w - 4; x += 8) if (Math.abs(x - gx) > gap / 2) hostile(g, x, q.y + 3, 0, sp);
          } else {
            const gy = q.y + q.h * it.gc, x0 = it.dir > 0 ? q.x + 3 : q.x + q.w - 3;
            for (let y = q.y + 4; y <= q.y + q.h - 4; y += 8) if (Math.abs(y - gy) > gap / 2) hostile(g, x0, y, it.dir * sp * 1.1, 0);
          }
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) {
        const q = b.box;
        ctx.fillStyle = SAFE;
        for (const it of items) {
          if (it.done || t < it.t - 0.85) continue;
          ctx.globalAlpha = blinkOn(t, 14) ? 0.75 : 0.3;
          if (!side) {
            const gx = R(q.x + q.w * it.gc), x1 = R(gx - gap / 2), x2 = R(gx + gap / 2);
            for (let y = R(q.y) + 2; y < q.y + q.h - 2; y += 6) { ctx.fillRect(x1, y, 1, 3); ctx.fillRect(x2, y, 1, 3); }
            ctx.fillRect(x1, R(q.y) - 3, x2 - x1 + 1, 2);
          } else {
            const gy = q.y + q.h * it.gc, y1 = R(gy - gap / 2), y2 = R(gy + gap / 2), ex = it.dir > 0 ? R(q.x) - 3 : R(q.x + q.w) + 1;
            for (let x = R(q.x) + 2; x < q.x + q.w - 2; x += 6) { ctx.fillRect(x, y1, 3, 1); ctx.fillRect(x, y2, 3, 1); }
            ctx.fillRect(ex, y1, 2, y2 - y1 + 1);
          }
        }
        ctx.globalAlpha = 1;
      },
    };
  },

  // LLUVIA DIRIGIDA: balas que caen desde el borde superior de la caja apuntando a donde estás. Marca "!" antes de cada una.
  rain(b, k) {
    const n = Math.round(9 + 7 * k), gapT = 0.26 / Math.min(1.5, k), sp = 90 * Math.min(1.35, k);
    const items = [];
    for (let i = 0; i < n; i++) items.push({ t: 0.8 + i * gapT, u: rand(0.04, 0.96), done: false });
    return {
      dur: 0.8 + n * gapT + 1.6,
      upd(dt, t, g) {
        const q = b.box, P = g.player;
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          const x = q.x + q.w * it.u, y = q.y + 3;
          const a = clamp(Math.atan2(P.y - y, P.x - x), 0.35, Math.PI - 0.35);
          hostile(g, x, y, Math.cos(a) * sp, Math.sin(a) * sp);
        }
      },
      drw(ctx, t) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t - 0.4 || !blinkOn(t, 16)) continue;
          drawText(ctx, '!', R(q.x + q.w * it.u), R(q.y) + 5, { color: '#FFE600', align: 'center' });
        }
      },
    };
  },

  // ESPIRAL: el jefe carga y dispara brazos giratorios de balas
  spiral(b, k) {
    const arms = 2 + (k > 1.1 ? 1 : 0) + (b.idx >= 3 ? 1 : 0), dir = Math.random() < 0.5 ? 1 : -1;
    const every = 0.075 / Math.min(1.4, k), sp = 76 * Math.min(1.25, k), step = 0.21 * dir;
    let acc = 0, ang = rand(0, TAU), started = false, tick = 0;
    return {
      dur: 5.0,
      upd(dt, t, g) {
        if (!started) { started = true; if (g.sfx) g.sfx('charge'); }
        if (t < 0.8) return;
        acc += dt; tick += dt;
        if (tick > 0.25) { tick = 0; if (g.sfx) g.sfx('bossshot'); }
        while (acc >= every) {
          acc -= every; ang += step;
          for (let j = 0; j < arms; j++) {
            const a = ang + (j * TAU) / arms, s = Math.sin(a);
            if (s < 0.05) continue; // solo las balas que bajan hacia la caja
            hostile(g, b.x, b.y + b.h / 2 - 2, Math.cos(a) * sp, s * sp);
          }
        }
      },
      drw(ctx, t) { if (t < 0.8) chargeRing(ctx, b, t / 0.8, '#FF2A85'); },
    };
  },

  // ANILLO: ráfagas circulares con un hueco hacia el jugador (carril verde punteado desde el jefe)
  ring(b, k) {
    const rings = 3 + (k > 1.2 ? 1 : 0), N = 28, every = 0.85 / Math.min(1.3, k), sp = 84 * Math.min(1.3, k);
    const items = [];
    for (let i = 0; i < rings; i++) items.push({ t: 0.9 + i * every, off: i * (TAU / N / 2), gap: null, done: false });
    return {
      dur: 0.9 + rings * every + 1.8,
      upd(dt, t, g) {
        for (const it of items) {
          if (it.gap === null && t >= it.t - 0.7) { // el hueco se fija 0.7 s antes y se muestra
            const a = angNorm(Math.atan2(g.player.y - (b.y + b.h / 2), g.player.x - b.x) + rand(-0.6, 0.6));
            it.gap = clamp(a, 0.4, Math.PI - 0.4);
          }
          if (it.done || t < it.t) continue;
          it.done = true;
          for (let j = 0; j < N; j++) {
            const a = (j * TAU) / N + it.off, s = Math.sin(a);
            if (s < 0.05 || Math.abs(angNorm(a - it.gap)) < 0.36) continue;
            hostile(g, b.x, b.y + b.h / 2, Math.cos(a) * sp, s * sp);
          }
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) {
        for (const it of items) {
          if (it.done || it.gap === null || t < it.t - 0.7) continue;
          chargeRing(ctx, b, 1 - (it.t - t) / 0.7, '#FF2A85');
          ctx.fillStyle = SAFE; ctx.globalAlpha = 0.55;
          for (let d = 14; d < 150; d += 6) ctx.fillRect(R(b.x + Math.cos(it.gap) * d), R(b.y + b.h / 2 + Math.sin(it.gap) * d), 2, 2);
          ctx.globalAlpha = 1;
        }
      },
    };
  },

  // RAYOS VERTICALES: líneas de aviso (WARNING) y después rayos de caída completa. El primero apunta a tu posición.
  beams(b, k, g) {
    const q = b.box, width = 12;
    const n = Math.min(Math.floor(q.w / 46), 2 + Math.floor(k * 1.4)), groups = k > 1.1 ? 2 : 1;
    const oy = b.y + b.h / 2 + 2, len = g.H - oy + 10;
    for (let gi = 0; gi < groups; gi++) {
      const xs = [clamp(g.player.x, q.x + 10, q.x + q.w - 10)];
      for (let tries = 0; xs.length < n && tries < 40; tries++) {
        const x = rand(q.x + 10, q.x + q.w - 10);
        if (xs.every(v => Math.abs(v - x) > 40)) xs.push(x);
      }
      for (const x of xs) {
        b.lasers.push(new Laser(x, oy, Math.PI / 2, Math.PI / 2, { delay: gi * 1.9, warn: 1.0, fire: 0.45, len, width, sfx: g.sfx }));
      }
    }
    return {
      dur: (groups - 1) * 1.9 + 1.0 + 0.45 + 0.4,
      upd() {},
      drw(ctx, t) {
        for (let gi = 0; gi < groups; gi++) {
          const lt = t - gi * 1.9;
          if (lt >= 0 && lt < 1.0 && blinkOn(t, 6)) {
            drawText(ctx, 'WARNING', R(b.box.x + b.box.w / 2), R(b.box.y) - 14, { color: '#FF2A85', shadow: '#000000', align: 'center' });
          }
        }
      },
    };
  },

  // RAYO BARRIDO: gira desde una esquina de la caja. El arco punteado marca su alcance: huye al rincón opuesto.
  sweep(b, k, g) {
    const q = b.box, left = Math.random() < 0.5, py = q.y;
    const L = Math.hypot(q.w, q.h) * 0.66, dur = 2.4 / Math.min(1.35, k);
    const mk = (x, a0, delay) => new Laser(x, py, a0, Math.PI / 2, { delay, warn: 1.15, fire: dur, len: L, width: 7, sfx: g.sfx });
    const lasers = [mk(left ? q.x : q.x + q.w, left ? 0.03 : Math.PI - 0.03, 0)];
    if (k > 1.2) lasers.push(mk(left ? q.x + q.w : q.x, left ? Math.PI - 0.03 : 0.03, 1.15 + dur + 0.25));
    b.lasers.push(...lasers);
    const last = lasers[lasers.length - 1];
    return {
      dur: last.delay + 1.15 + dur + 0.3,
      upd() {},
      drw(ctx, t) {
        ctx.fillStyle = '#FF2A85';
        for (const Lz of lasers) {
          if (Lz.age < Lz.delay || Lz.age >= Lz.delay + Lz.warn + Lz.fire) continue;
          ctx.globalAlpha = blinkOn(t, 12) ? 0.6 : 0.25;
          const lo = Math.min(Lz.a0, Lz.a1), hi = Math.max(Lz.a0, Lz.a1);
          for (let a = lo; a <= hi; a += 0.07) ctx.fillRect(R(Lz.ox + Math.cos(a) * Lz.len), R(Lz.oy + Math.sin(a) * Lz.len), 2, 2);
        }
        ctx.globalAlpha = 1;
      },
    };
  },

  // OLA DE COLOR: bandas cian y naranja sin hueco. El texto avisa: QUIETO (cian) o MUEVETE (naranja).
  colorwave(b, k) {
    const n = 4, every = 1.7 / Math.min(1.3, k), sp = 62 * Math.min(1.25, k);
    const firstCyan = Math.random() < 0.5, items = [];
    for (let i = 0; i < n; i++) items.push({ t: 1.0 + i * every, col: (i % 2 === 0) === firstCyan ? 'cyan' : 'orange', done: false });
    return {
      dur: 1.0 + n * every + 1.5,
      upd(dt, t, g) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          for (let r = 0; r < 3; r++) for (let x = q.x + 4; x <= q.x + q.w - 4; x += 7) hostile(g, x, q.y + 3 - r * 7, 0, sp, it.col);
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t - 0.95) continue;
          const c = it.col === 'cyan' ? '#00F5FF' : '#FF8A00';
          if (blinkOn(t, 10)) drawText(ctx, it.col === 'cyan' ? 'QUIETO' : 'MUEVETE', R(q.x + q.w / 2), R(q.y) - 13, { color: c, shadow: '#000000', align: 'center' });
          ctx.fillStyle = c; ctx.globalAlpha = 0.6; ctx.fillRect(R(q.x), R(q.y) - 2, R(q.w), 2); ctx.globalAlpha = 1;
        }
      },
    };
  },
};

// =====================================================================
// JEFE
// =====================================================================
export class Boss {
  constructor(index, wave, W, H, { hpMul = 1 } = {}) {
    this.isBoss = true; this.form = null;
    this.idx = index % BOSS_DEFS.length; this.loop = Math.floor(index / BOSS_DEFS.length);
    this.def = BOSS_DEFS[this.idx]; this.spr = SPRITES[this.def.sprite];
    this.w = this.spr.w; this.h = this.spr.h;
    this.T = { colors: this.def.colors, score: 1000 * (index + 1), xp: 8 };
    this.maxHp = Math.round(this.def.hp * hpMul * (1 + this.loop * 0.4));
    this.hp = this.maxHp; this.hpShow = this.maxHp;
    this.x = W / 2; this.y = -40; this.homeY = 78;
    this.state = 'intro'; this.stT = 0;                 // intro -> fight
    this.phase = 'attack'; this.phT = 0;                // attack | survive
    this.trans = 0; this.transTo = null;                // transición entre fases
    this.atks = []; this.lasers = []; this.cd = 1; this.lastName = '';
    this.flash = 0; this.t = 0; this.dead = false; this.killed = false; this.lastDmg = 0;
    this.rage = false; this.rageNew = false;
    this.banner = null; this.bannerT = 0;
    this.box = boxFor('attack', W, H); this.box.y += 150; // la caja sube desde abajo en la intro
  }

  // Solo recibe daño en ATACA (no en la intro, ni en transiciones, ni en SOBREVIVE)
  get active() { return this.state === 'fight' && this.phase === 'attack' && this.trans <= 0 && !this.dead; }
  // Las armas del jugador solo funcionan en la intro y en ATACA
  get canFire() { return this.state === 'intro' || (this.phase === 'attack' && this.trans <= 0); }
  // Durante SOBREVIVE (y su transición) las armas se congelan: solo esquivas
  get noWeapons() { return this.state === 'fight' && (this.phase === 'survive' || (this.trans > 0 && this.transTo === 'survive')); }
  get inSurvive() { return this.state === 'fight' && (this.trans > 0 ? this.transTo === 'survive' : this.phase === 'survive'); }
  phaseDur() { return this.phase === 'attack' ? 15 : 11 + Math.min(3, this.idx); }

  // Dificultad del patrón: más alta en SOBREVIVE, en jefes posteriores, en cada vuelta y con la furia
  k() {
    return (this.phase === 'survive' ? 1.2 : 0.8) * (1 + this.idx * 0.07 + this.loop * 0.2) * (this.rage ? 1.12 : 1);
  }

  take(dmg) {
    if (!this.active) return false;
    this.hp -= dmg; this.lastDmg = dmg; this.flash = 0.07;
    if (!this.rage && this.hp < this.maxHp * 0.5) {
      this.rage = true; this.rageNew = true; this.banner = ['FURIA!', '#FFE600']; this.bannerT = 1.2;
    }
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.killed = true; return true; }
    return false;
  }

  hitsPlayer(p) {
    for (const L of this.lasers) if (L.hits(p.x, p.y)) return true;
    return false;
  }

  startTrans(to, g) {
    this.trans = 1.15; this.transTo = to; this.atks = []; this.lasers = [];
    let n = 0; // las balas restantes se deshacen en chispas
    for (const q of g.eBullets) {
      if (n++ < 140) g.particles.push(new Particle(q.x, q.y, rand(-40, 40), rand(-40, 40), 0.4, '#00F5FF', 1));
      q.dead = true;
    }
    if (to === 'survive') g.pBullets.length = 0;
    this.banner = to === 'survive' ? ['SOBREVIVE!', '#FF2A85'] : ['ATACA!', '#39FF14'];
    this.bannerT = 1.3;
    if (g.sfx) g.sfx('phase');
  }

  launch(g) {
    const list = this.phase === 'survive' ? this.def.sur : this.def.atk;
    let name = list[(Math.random() * list.length) | 0];
    for (let i = 0; i < 6 && (name === this.lastName || this.atks.some(a => a.name === name)); i++) {
      name = list[(Math.random() * list.length) | 0];
    }
    if (this.atks.some(a => a.name === name)) { this.cd = 0.3; return; }
    this.lastName = name;
    const a = ATK[name](this, this.k(), g);
    a.name = name; a.t = 0;
    this.atks.push(a);
    // En ATACA los patrones van uno tras otro con respiro; en SOBREVIVE se solapan
    this.cd = this.phase === 'survive' ? a.dur * 0.5 + 0.3 : a.dur * 0.85 + 0.8;
  }

  // Las balas de jefe mueren al salir de la caja una vez que han entrado en ella
  clip(bullets) {
    const b = this.box, m = 6;
    for (const q of bullets) {
      if (!q.clip || q.dead) continue;
      const inside = q.x > b.x - m && q.x < b.x + b.w + m && q.y > b.y - m && q.y < b.y + b.h + m;
      if (inside) q.entered = true; else if (q.entered) q.dead = true;
    }
  }

  // g = { player, eBullets, pBullets, particles, W, H, sfx }
  update(dt, g) {
    const { W, H } = g;
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.bannerT = Math.max(0, this.bannerT - dt);
    this.hpShow += (this.hp - this.hpShow) * Math.min(1, dt * 5);
    if (this.rageNew) { this.rageNew = false; if (g.sfx) g.sfx('phase'); }

    // La caja se anima hacia su tamaño objetivo (se encoge en SOBREVIVE)
    const tgt = boxFor(this.trans > 0 ? this.transTo : this.phase, W, H);
    const kk = Math.min(1, dt * (this.state === 'intro' ? 3 : 7));
    for (const key of ['x', 'y', 'w', 'h']) this.box[key] += (tgt[key] - this.box[key]) * kk;

    // Movimiento del jefe
    const sway = this.phase === 'attack' && this.trans <= 0 ? 80 : 28;
    this.x += (W / 2 + Math.sin(this.t * 0.55) * sway - this.x) * Math.min(1, dt * 3);
    this.y += (this.homeY + Math.sin(this.t * 1.4) * 3 - this.y) * Math.min(1, dt * (this.state === 'intro' ? 1.6 : 4));

    if (this.state === 'intro') {
      this.stT += dt;
      if (this.stT >= 3.2) {
        this.state = 'fight'; this.phT = 0; this.cd = 1.0;
        this.banner = ['ATACA!', '#39FF14']; this.bannerT = 1.3;
        if (g.sfx) g.sfx('phase');
      }
      return;
    }

    if (this.trans > 0) {
      this.trans -= dt;
      if (this.trans <= 0) { this.phase = this.transTo; this.phT = 0; this.cd = 0.8; }
      return;
    }

    this.phT += dt;
    const dur = this.phaseDur();
    if (this.phT >= dur) { this.startTrans(this.phase === 'attack' ? 'survive' : 'attack', g); return; }

    this.cd -= dt;
    if (this.cd <= 0 && this.atks.length < (this.phase === 'survive' ? 3 : 2) && this.phT < dur - 1.5) this.launch(g);

    for (const a of this.atks) { a.t += dt; a.upd(dt, a.t, g); }
    this.atks = this.atks.filter(a => a.t < a.dur);
    for (const L of this.lasers) L.update(dt);
    this.lasers = this.lasers.filter(L => !L.done);
    this.clip(g.eBullets);
  }

  // ----- Dibujo -----
  draw(ctx) {
    if (this.dead) return;
    const s = this.spr, set = this.flash > 0 ? s.flash : s.frames;
    ctx.drawImage(set[Math.floor(this.t * 3) % set.length], R(this.x - this.w / 2), R(this.y - this.h / 2));
    if (!this.active) { // escudo: ahora mismo es inmune
      const n = 36, rx = this.w / 2 + 7, ry = this.h / 2 + 7;
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = this.def.color;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + this.t;
        ctx.globalAlpha = 0.35 + 0.35 * Math.sin(this.t * 6 + i);
        ctx.fillRect(R(this.x + Math.cos(a) * rx), R(this.y + Math.sin(a) * ry), 2, 2);
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
  }

  // Caja de esquiva neón (se dibuja detrás de los enemigos)
  drawBox(ctx) {
    const b = this.box, x = R(b.x), y = R(b.y), w = R(b.w), h = R(b.h);
    const col = this.inSurvive ? '#FF2A85' : '#00F5FF';
    const flick = this.trans > 0 && !blinkOn(this.t, 18);
    ctx.globalAlpha = 0.5; ctx.fillStyle = '#05050A'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = col;
    ctx.globalAlpha = flick ? 0.1 : 0.25;
    ctx.fillRect(x - 2, y - 2, w + 4, 2); ctx.fillRect(x - 2, y + h, w + 4, 2);
    ctx.fillRect(x - 2, y, 2, h); ctx.fillRect(x + w, y, 2, h);
    ctx.globalAlpha = flick ? 0.4 : 0.7 + 0.2 * Math.sin(this.t * 6);
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
    ctx.globalAlpha = 1; ctx.fillStyle = '#FFFFFF';
    for (const [cx, cy] of [[x, y], [x + w - 3, y], [x, y + h - 3], [x + w - 3, y + h - 3]]) ctx.fillRect(cx, cy, 3, 3);
  }

  // Avisos y rayos (composición 'lighter')
  drawFx(ctx) {
    for (const L of this.lasers) L.draw(ctx);
    for (const a of this.atks) a.drw(ctx, a.t);
    ctx.globalAlpha = 1;
  }

  // Barra de vida, indicador de fase y carteles
  drawUI(ctx, W, H) {
    const cx = R(W / 2), col = this.def.color;
    if (this.state === 'intro') {
      const f = this.stT, a = f < 0.3 ? f / 0.3 : f > 2.8 ? Math.max(0, (3.2 - f) / 0.4) : 1;
      ctx.globalAlpha = a;
      drawText(ctx, 'ADVERTENCIA', cx, R(H * 0.3), { scale: 5, color: blinkOn(f, 5) ? '#FF2A85' : '#FFFFFF', shadow: '#A8104F', align: 'center' });
      drawText(ctx, 'JEFE: ' + this.def.name, cx, R(H * 0.3) + 44, { scale: 3, color: col, shadow: '#000000', align: 'center' });
      ctx.globalAlpha = 1;
    }
    const bw = Math.min(240, W - 200), bx = cx - (bw >> 1), by = 28;
    drawText(ctx, this.def.name, cx, by, { color: '#FFFFFF', align: 'center' });
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(bx - 1, by + 7, bw + 2, 9);
    ctx.fillStyle = '#05050A'; ctx.fillRect(bx, by + 8, bw, 7);
    ctx.globalAlpha = 0.5; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(bx, by + 8, R(bw * this.hpShow / this.maxHp), 7);
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillRect(bx, by + 8, R(bw * Math.max(0, this.hp) / this.maxHp), 7);
    ctx.globalAlpha = 0.35; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(bx, by + 8, R(bw * Math.max(0, this.hp) / this.maxHp), 2);
    ctx.globalAlpha = 1;

    if (this.state === 'fight') {
      const sv = this.inSurvive, left = this.trans > 0 ? 0 : Math.max(0, Math.ceil(this.phaseDur() - this.phT));
      drawText(ctx, (sv ? 'SOBREVIVE ' : 'ATACA ') + (this.trans > 0 ? '' : left), cx, by + 19,
        { color: sv ? '#FF2A85' : '#39FF14', align: 'center' });
    }
    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 1.5);
      drawText(ctx, this.banner[0], cx, R(H * 0.3), { scale: 5, color: this.banner[1], shadow: '#000000', align: 'center' });
      ctx.globalAlpha = 1;
    }
  }
}
