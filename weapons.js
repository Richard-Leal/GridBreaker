// weapons.js — 6 armas con evoluciones + proyectiles con modificadores estilo Isaac (Fase 2)
// Las armas viven en un Arsenal (player.arsenal). Cada arma tiene niveles 1-5; al llegar al
// nivel máximo aparece la carta de EVOLUCIÓN. Los modificadores (player.mods: abanico, rebote,
// perforación, explosión) se aplican a todo proyectil creado con emit().
// Screen shake: las armas NO sacuden la pantalla (misiles, balas explosivas y perforación van sin shake).
// Única excepción: la implosión de la Singularidad evolucionada (blast con shake = true).

import { Bullet, rand, clamp } from './entities.js';
import { SPRITES } from './sprites.js';

export const MAX_LEVEL = 5;
export const WEAPON_IDS = ['pulse', 'shotgun', 'missiles', 'drones', 'tesla', 'singularity'];

const TAU = Math.PI * 2;
const live = e => !e.dead && e.active;
const wi = w => (w.evolved ? 5 : w.lvl - 1); // índice en las tablas: 0-4 = niveles 1-5, 5 = evolución

function nearest(list, x, y, ok, maxD = 1e9) {
  let best = null, bd = maxD * maxD;
  for (const e of list) {
    if (!ok(e)) continue;
    const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// =====================================================================
// PROYECTIL ALIADO (extiende Bullet): perforación, rebote, explosión, guiado
// =====================================================================
const KINDS = {
  laser:   { len: 6, step: 1.5, s: 2, color: '#00F5FF', tail: '#0088AA', head: '#FFFFFF', hs: 2 },
  plasma:  { len: 3, step: 2,   s: 3, color: '#FF2A85', tail: '#B400FF', head: '#FFFFFF', hs: 2 },
  missile: { len: 8, step: 2,   s: 2, color: '#FF8A00', tail: '#FF2A85', head: '#FFE600', hs: 4 },
  mini:    { len: 3, step: 2,   s: 2, color: '#39FF14', tail: '#1E9E0A', head: '#FFFFFF', hs: 2 },
};

export class PBullet extends Bullet {
  constructor(x, y, vx, vy, o = {}) {
    super(x, y, vx, vy, { dmg: o.dmg ?? 1 });
    this.kind = o.kind || 'laser';
    this.w = o.w ?? 2; this.h = o.h ?? 8;
    this.pierce = o.pierce || 0; this.bounce = o.bounce || 0;
    this.explode = o.explode || 0; this.exMul = o.exMul ?? 0.5;
    this.homing = !!o.homing;
    this.spd = o.spd ?? Math.hypot(vx, vy); this.maxSpd = o.maxSpd ?? this.spd;
    this.accel = o.accel || 0; this.turn = o.turn || 4;
    this.life = o.life ?? 3; this.age = 0;
    this.color = o.color || null; this.tail = o.tail || null; this.headCol = o.head || null;
    this.hit = null; this.target = null;
  }
  hasHit(e) { return this.hit !== null && this.hit.has(e); }
  markHit(e) { (this.hit || (this.hit = new Set())).add(e); }

  steer(dt, enemies) {
    let t = this.target;
    if (!t || t.dead || !t.active || this.hasHit(t)) {
      t = this.target = nearest(enemies, this.x, this.y, e => live(e) && !this.hasHit(e));
    }
    this.spd = Math.min(this.maxSpd, this.spd + this.accel * dt);
    let ang = Math.atan2(this.vy, this.vx);
    if (t) {
      let d = Math.atan2(t.y - this.y, t.x - this.x) - ang;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      ang += clamp(d, -this.turn * dt, this.turn * dt);
    }
    this.vx = Math.cos(ang) * this.spd; this.vy = Math.sin(ang) * this.spd;
  }

  update(dt, W, H, enemies = []) {
    this.age += dt;
    if (this.age > this.life) { this.dead = true; return; }
    if (this.homing) this.steer(dt, enemies);
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.bounce > 0) {
      if (this.x < 3) { this.x = 3; this.vx = Math.abs(this.vx); this.bounce--; }
      else if (this.x > W - 3) { this.x = W - 3; this.vx = -Math.abs(this.vx); this.bounce--; }
      if (this.y < 28 && this.vy < 0) { this.y = 28; this.vy = -this.vy; this.bounce--; }
    }
    if (this.y < -20 || this.y > H + 20 || this.x < -20 || this.x > W + 20) this.dead = true;
  }

  // Se dibuja con composición 'lighter': estela de píxeles que se desvanece + cabeza brillante
  draw(ctx) {
    const K = KINDS[this.kind] || KINDS.laser;
    const sp = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / sp, uy = this.vy / sp;
    const col = this.color || K.color, tail = this.tail || K.tail, head = this.headCol || K.head;
    for (let i = K.len; i >= 1; i--) {
      ctx.globalAlpha = 0.85 * (1 - i / (K.len + 1));
      ctx.fillStyle = i < K.len / 2 ? col : tail;
      ctx.fillRect(Math.round(this.x - ux * i * K.step - K.s / 2), Math.round(this.y - uy * i * K.step - K.s / 2), K.s, K.s);
    }
    ctx.globalAlpha = 0.5; ctx.fillStyle = col;
    ctx.fillRect(Math.round(this.x - K.hs / 2 - 1), Math.round(this.y - K.hs / 2 - 1), K.hs + 2, K.hs + 2);
    ctx.globalAlpha = 1; ctx.fillStyle = head;
    ctx.fillRect(Math.round(this.x - K.hs / 2), Math.round(this.y - K.hs / 2), K.hs, K.hs);
  }
}

// Crea un proyectil aplicando los modificadores del jugador.
// o = { x, y, vx, vy, dmg (base, sin multiplicador), kind, w, h, pierce, bounce, explode, exMul, homing, life, noFan, ... }
function emit(c, o) {
  const p = c.player, m = p.mods;
  const total = 1 + (o.noFan ? 0 : m.fan) * 2;
  const exR = ((o.explode || 0) + (m.explode ? 12 + 6 * m.explode : 0)) * (o.explode || m.explode ? p.areaMul : 1);
  for (let k = 0; k < total; k++) {
    const idx = k === 0 ? 0 : (k % 2 === 1 ? (k + 1) / 2 : -k / 2); // 0, +1, -1, +2, -2...
    const th = idx * 0.2, cs = Math.cos(th), sn = Math.sin(th);
    c.pBullets.push(new PBullet(o.x, o.y, o.vx * cs - o.vy * sn, o.vx * sn + o.vy * cs, {
      ...o,
      dmg: o.dmg * p.dmgMul * (idx === 0 ? 1 : 0.45),
      pierce: (o.pierce || 0) + m.pierce,
      bounce: (o.bounce || 0) + m.bounce,
      explode: exR,
    }));
  }
}

// Daño directo desde un arma (aplica el multiplicador de daño del jugador)
const zap = (c, e, dmg, x, y, quiet) => c.hurt(e, dmg * c.player.dmgMul, x, y, quiet);

// =====================================================================
// TABLAS (6 valores por arma: niveles 1-5 + evolución)
// =====================================================================
const TP = { shots: [2, 2, 3, 3, 4, 5], dmg: [1, 1.3, 1.3, 1.7, 2, 2.6], cd: [0.13, 0.12, 0.12, 0.11, 0.10, 0.09] };
const TS = { pel: [5, 6, 7, 8, 10, 16], dmg: [1.2, 1.2, 1.5, 1.5, 1.8, 2.2], cd: [1.0, 0.9, 0.8, 0.7, 0.6, 0.45] };
const TM = { n: [1, 2, 2, 3, 4, 6], dmg: [4, 4, 5, 5, 6, 8], r: [22, 24, 26, 28, 32, 42], cd: [1.5, 1.3, 1.2, 1.0, 0.9, 0.8] };
const TD = { n: [1, 2, 2, 3, 4, 6], r: [30, 30, 34, 34, 38, 42], dmg: [1.5, 1.5, 2, 2, 2.5, 3], sp: [2.6, 2.6, 2.8, 3, 3.2, 3.6] };
const TT = { cd: [1.2, 1.1, 1.0, 0.9, 0.8, 0.5], jumps: [2, 3, 3, 4, 5, 6], dmg: [2, 2, 2.5, 3, 3.5, 4], range: [210, 225, 240, 255, 270, 330] };
const TG = { cd: [6.5, 6, 5.5, 5, 4.5, 3.5], dur: [2.5, 2.8, 3, 3.3, 3.6, 4.5], r: [34, 38, 42, 46, 52, 72], dps: [4, 5, 6, 7, 8, 12] };

// Rayo con zigzag entre puntos
function jag(path) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1, segs = Math.max(2, Math.round(len / 9)), nx = -dy / len, ny = dx / len;
    for (let s = 1; s < segs; s++) {
      const t = s / segs, o = rand(-4, 4);
      out.push({ x: a.x + dx * t + nx * o, y: a.y + dy * t + ny * o });
    }
    out.push({ x: b.x, y: b.y });
  }
  return out;
}

// =====================================================================
// ARMAS
//  text[0] = descripción del nivel 1 · text[n] = lo que da el nivel n+1 · evoText = evolución
// =====================================================================
export const WEAPONS = {
  pulse: {
    id: 'pulse', name: 'LASER PULSO', evo: 'CANON PRISMA', icon: 'pulse', color: '#00F5FF', manual: true,
    text: [
      'DISPARO RAPIDO DE LASER. ARMA INICIAL',
      '+30% DANO Y DISPARA MAS RAPIDO',
      '+1 RAYO EN CADA DISPARO',
      '+30% DANO Y CADENCIA MEJORADA',
      '+1 RAYO Y MAS DANO. NIVEL MAXIMO',
    ],
    evoText: '5 RAYOS PRISMA QUE ATRAVIESAN ENEMIGOS. DANO X2',
    update(w, dt, c) {
      w.cd -= dt;
      if (!c.firing || w.cd > 0) return;
      const i = wi(w), p = c.player, n = TP.shots[i], foc = p.focus, evo = w.evolved;
      w.cd = TP.cd[i] / p.rateMul;
      for (let k = 0; k < n; k++) {
        const m = k - (n - 1) / 2;
        emit(c, {
          x: p.x + m * (foc ? 6 : 10), y: p.y - 10, vx: foc ? 0 : m * 30, vy: -440,
          dmg: TP.dmg[i], kind: 'laser', w: 2, h: 8, pierce: evo ? 2 : 0,
          color: evo ? '#FFFFFF' : null, tail: evo ? '#FFE600' : null,
          noFan: k !== Math.floor((n - 1) / 2),
        });
      }
      c.sfx('shoot_pulse');
    },
  },

  shotgun: {
    id: 'shotgun', name: 'ESCOPETA PLASMA', evo: 'TORMENTA PLASMA', icon: 'shotgun', color: '#FF2A85', manual: true,
    text: [
      'RAFAGA DE PERDIGONES DE PLASMA. CORTO ALCANCE',
      '+1 PERDIGON Y RECARGA MAS RAPIDA',
      '+1 PERDIGON Y +25% DANO',
      '+1 PERDIGON Y RECARGA RAPIDA',
      '+2 PERDIGONES Y MAS DANO. NIVEL MAXIMO',
    ],
    evoText: '16 PERDIGONES QUE ATRAVIESAN Y REBOTAN, TAMBIEN A LOS LADOS',
    update(w, dt, c) {
      w.cd -= dt;
      if (!c.firing || w.cd > 0) return;
      const i = wi(w), p = c.player, n = TS.pel[i], evo = w.evolved;
      w.cd = TS.cd[i] / p.rateMul;
      const cone = p.focus ? 0.22 : evo ? 0.8 : 0.55;
      for (let k = 0; k < n; k++) {
        const a = ((n === 1 ? 0.5 : k / (n - 1)) - 0.5) * cone + rand(-0.04, 0.04), s = 360 + rand(-40, 40);
        emit(c, {
          x: p.x, y: p.y - 8, vx: Math.sin(a) * s, vy: -Math.cos(a) * s, dmg: TS.dmg[i],
          kind: 'plasma', w: 4, h: 4, life: evo ? 0.8 : 0.6, pierce: evo ? 1 : 0, bounce: evo ? 1 : 0,
          noFan: k % 3 !== 0,
        });
      }
      if (evo) {
        for (const a of [-1.45, 1.45]) {
          emit(c, { x: p.x, y: p.y - 4, vx: Math.sin(a) * 330, vy: -Math.cos(a) * 330, dmg: TS.dmg[i], kind: 'plasma', w: 4, h: 4, life: 0.8, pierce: 1, bounce: 1, noFan: true });
        }
      }
      c.sfx('shoot_shotgun');
    },
  },

  missiles: {
    id: 'missiles', name: 'MISILES TELEDIRIGIDOS', evo: 'ENJAMBRE NOVA', icon: 'missiles', color: '#FF8A00', manual: false,
    text: [
      'MISILES GUIADOS CON EXPLOSION EN AREA',
      '+1 MISIL Y RECARGA MAS RAPIDA',
      '+25% DANO Y MAYOR EXPLOSION',
      '+1 MISIL Y RECARGA RAPIDA',
      '+1 MISIL Y MAS DANO. NIVEL MAXIMO',
    ],
    evoText: '6 MISILES CON EXPLOSION ENORME Y MAS VELOCIDAD',
    update(w, dt, c) {
      w.cd -= dt;
      if (w.cd > 0) return;
      if (!c.enemies.some(live)) { w.cd = 0.25; return; } // solo dispara si hay objetivos
      const i = wi(w), p = c.player, n = TM.n[i];
      w.cd = TM.cd[i] / p.rateMul;
      for (let k = 0; k < n; k++) {
        const m = k - (n - 1) / 2, a = m * 0.55 + rand(-0.15, 0.15);
        emit(c, {
          x: p.x + m * 5, y: p.y - 6, vx: Math.sin(a) * 110, vy: -Math.cos(a) * 110, dmg: TM.dmg[i],
          kind: 'missile', w: 4, h: 6, homing: true, spd: 110, maxSpd: w.evolved ? 330 : 290, accel: 420, turn: 5.5,
          life: 3, explode: TM.r[i], exMul: 0.6, noFan: k !== 0,
        });
      }
      c.sfx('shoot_missile');
    },
  },

  drones: {
    id: 'drones', name: 'DRONES ORBITALES', evo: 'LEGION ORBITAL', icon: 'drones', color: '#39FF14', manual: false,
    text: [
      'DRON QUE ORBITA, DANA Y BLOQUEA BALAS ENEMIGAS',
      '+1 DRON',
      '+30% DANO Y ORBITA MAS AMPLIA',
      '+1 DRON Y MAS VELOCIDAD',
      '+1 DRON Y MAS DANO. NIVEL MAXIMO',
    ],
    evoText: '6 DRONES QUE ADEMAS DISPARAN HACIA ADELANTE',
    init(w) { w.ang = 0; w.pos = []; w.hitT = new WeakMap(); w.shotCd = 0.5; },
    update(w, dt, c) {
      const i = wi(w), p = c.player, n = TD.n[i], R = TD.r[i] * (0.85 + 0.15 * p.areaMul);
      w.ang += TD.sp[i] * dt;
      w.pos.length = 0;
      for (let k = 0; k < n; k++) {
        const a = w.ang + (k * TAU) / n;
        w.pos.push({ x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R * 0.85 });
      }
      for (const d of w.pos) {
        for (const e of c.enemies) {
          if (!live(e)) continue;
          if (Math.abs(d.x - e.x) < e.w * 0.45 + 5 && Math.abs(d.y - e.y) < e.h * 0.45 + 5) {
            const last = w.hitT.get(e) ?? -9;
            if (c.time - last > 0.35) { w.hitT.set(e, c.time); zap(c, e, TD.dmg[i], d.x, d.y); }
          }
        }
        for (const b of c.eBullets) {
          if (!b.dead && Math.abs(b.x - d.x) < 7 && Math.abs(b.y - d.y) < 7) b.dead = true;
        }
      }
      if (w.evolved) {
        w.shotCd -= dt;
        if (w.shotCd <= 0) {
          w.shotCd = 0.7 / p.rateMul;
          for (const d of w.pos) emit(c, { x: d.x, y: d.y - 4, vx: 0, vy: -380, dmg: 1.5, kind: 'mini', w: 2, h: 4, noFan: true });
          c.sfx('shoot_drone');
        }
      }
    },
    drawOver(w, ctx) {
      const s = SPRITES.drone;
      for (const d of w.pos) {
        const x = Math.round(d.x), y = Math.round(d.y);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.25; ctx.fillStyle = '#00F5FF';
        ctx.fillRect(x - 7, y - 7, 14, 14);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        ctx.drawImage(s.frames[0], x - (s.w >> 1), y - (s.h >> 1));
      }
    },
  },

  tesla: {
    id: 'tesla', name: 'ARCO TESLA', evo: 'TORMENTA TESLA', icon: 'tesla', color: '#FFE600', manual: false,
    text: [
      'RAYO ELECTRICO QUE SALTA ENTRE ENEMIGOS',
      '+1 SALTO Y DISPARA MAS RAPIDO',
      '+25% DANO Y MAYOR ALCANCE',
      '+1 SALTO Y +20% DANO',
      '+1 SALTO Y MAS ALCANCE. NIVEL MAXIMO',
    ],
    evoText: '2 CADENAS DE 6 SALTOS CADA MEDIO SEGUNDO',
    init(w) { w.bolts = []; },
    update(w, dt, c) {
      for (const b of w.bolts) b.life -= dt;
      w.bolts = w.bolts.filter(b => b.life > 0);
      w.cd -= dt;
      if (w.cd > 0) return;
      const i = wi(w), p = c.player;
      const range = TT.range[i] * (0.9 + 0.1 * p.areaMul), chainR = (w.evolved ? 90 : 70) * p.areaMul;
      const ds = e => (e.x - p.x) * (e.x - p.x) + (e.y - p.y) * (e.y - p.y);
      const cand = c.enemies.filter(e => live(e) && ds(e) < range * range).sort((a, b) => ds(a) - ds(b));
      if (!cand.length) { w.cd = 0.15; return; }
      w.cd = TT.cd[i] / p.rateMul;
      const chains = Math.min(w.evolved ? 2 : 1, cand.length);
      for (let ch = 0; ch < chains; ch++) {
        const seen = new Set(), path = [{ x: p.x, y: p.y - 8 }];
        let cur = cand[ch];
        for (let j = 0; j < TT.jumps[i] && cur; j++) {
          seen.add(cur); path.push({ x: cur.x, y: cur.y });
          zap(c, cur, TT.dmg[i], cur.x, cur.y);
          cur = nearest(c.enemies, cur.x, cur.y, e => live(e) && !seen.has(e), chainR);
        }
        w.bolts.push({ pts: jag(path), life: 0.2, max: 0.2, evo: w.evolved });
      }
      c.sfx('tesla');
    },
    drawOver(w, ctx) {
      if (!w.bolts.length) return;
      ctx.globalCompositeOperation = 'lighter';
      for (const b of w.bolts) {
        const a = b.life / b.max;
        for (let i = 1; i < b.pts.length; i++) {
          const p0 = b.pts[i - 1], p1 = b.pts[i];
          const st = Math.max(1, Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 1.5));
          for (let s = 0; s <= st; s++) {
            const t = s / st, x = Math.round(p0.x + (p1.x - p0.x) * t), y = Math.round(p0.y + (p1.y - p0.y) * t);
            ctx.globalAlpha = a * 0.55; ctx.fillStyle = b.evo ? '#B400FF' : '#00F5FF'; ctx.fillRect(x - 1, y - 1, 3, 3);
            ctx.globalAlpha = a; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    },
  },

  singularity: {
    id: 'singularity', name: 'SINGULARIDAD', evo: 'AGUJERO NEGRO', icon: 'singularity', color: '#B400FF', manual: false,
    text: [
      'VORTICE QUE DANA Y ABSORBE BALAS ENEMIGAS',
      'MAS DANO Y DURACION',
      'MAS AREA Y RECARGA RAPIDA',
      'MAS DANO Y DURACION',
      'MAS AREA Y DANO. NIVEL MAXIMO',
    ],
    evoText: 'VORTICE ENORME QUE IMPLOSIONA AL FINAL',
    init(w) { w.holes = []; },
    update(w, dt, c) {
      const i = wi(w), p = c.player, R = TG.r[i] * p.areaMul;
      w.cd -= dt;
      if (w.cd <= 0) {
        const act = c.enemies.filter(live);
        if (!act.length) w.cd = 0.3;
        else {
          let best = act[0], bs = -1; // el enemigo con más vecinos alrededor
          for (const e of act) {
            let s = 0;
            for (const f of act) if (Math.abs(e.x - f.x) < R * 1.3 && Math.abs(e.y - f.y) < R * 1.3) s++;
            if (s > bs) { bs = s; best = e; }
          }
          w.cd = TG.cd[i] / p.rateMul;
          w.holes.push({ x: best.x, y: best.y, t: 0, dur: TG.dur[i], r: R, cr: 0, dps: TG.dps[i] * p.dmgMul, tick: 0.1 });
          c.sfx('singularity');
        }
      }
      for (const h of w.holes) {
        h.t += dt;
        h.cr = h.r * clamp(Math.min(h.t / 0.35, (h.dur - h.t) / 0.3), 0, 1);
        const tg = nearest(c.enemies, h.x, h.y, live);
        if (tg) { // deriva lentamente hacia el enemigo más cercano
          const d = Math.hypot(tg.x - h.x, tg.y - h.y) || 1, s = Math.min(d, 38 * dt);
          h.x += ((tg.x - h.x) / d) * s; h.y += ((tg.y - h.y) / d) * s;
        }
        h.tick -= dt;
        const tick = h.tick <= 0;
        if (tick) h.tick = 0.2;
        for (const e of c.enemies) {
          if (!live(e)) continue;
          const d = Math.hypot(e.x - h.x, e.y - h.y);
          if (tick && d < h.cr + Math.min(e.w, e.h) * 0.4) c.hurt(e, h.dps * 0.2, e.x, e.y, true);
          if (!e.form && d < h.cr * 2.2) { e.baseX += (h.x - e.x) * dt * 1.5; e.y += (h.y - e.y) * dt; } // atrae avispas
        }
        for (const b of c.eBullets) { // absorbe balas enemigas
          if (b.dead) continue;
          const dx = h.x - b.x, dy = h.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (d < h.cr * 0.4) b.dead = true;
          else if (d < h.cr * 1.9) { b.x += (dx / d) * 110 * dt; b.y += (dy / d) * 110 * dt; }
        }
      }
      // Implosión final del Agujero Negro: la única explosión de arma que sacude la pantalla (último argumento = true)
      if (w.evolved) for (const h of w.holes) if (h.t >= h.dur) c.blast(h.x, h.y, h.r * 1.6, 12 * p.dmgMul, null, true);
      w.holes = w.holes.filter(h => h.t < h.dur);
    },
    drawUnder(w, ctx) {
      for (const h of w.holes) {
        const r = Math.round(h.cr);
        if (r < 2) continue;
        const x = Math.round(h.x), y = Math.round(h.y);
        ctx.globalAlpha = 0.9; ctx.fillStyle = '#05050A';
        for (let dy = -r; dy <= r; dy++) {
          const hw = Math.floor(Math.sqrt(r * r - dy * dy));
          ctx.fillRect(x - hw, y + dy, hw * 2 + 1, 1);
        }
        ctx.globalCompositeOperation = 'lighter';
        const n = Math.max(12, Math.floor(r * 0.9));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + h.t * 2;
          ctx.globalAlpha = 0.9; ctx.fillStyle = i % 2 ? '#B400FF' : '#FF00AA';
          ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2);
        }
        for (let arm = 0; arm < 3; arm++) {
          for (let k = 1; k <= 6; k++) {
            const rr = (r * k) / 7, a = -h.t * 4 + (arm * TAU) / 3 + k * 0.5;
            ctx.globalAlpha = 0.6; ctx.fillStyle = k > 3 ? '#B400FF' : '#FFFFFF';
            ctx.fillRect(Math.round(x + Math.cos(a) * rr), Math.round(y + Math.sin(a) * rr), 1, 1);
          }
        }
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
    },
  },
};

// =====================================================================
// ARSENAL: armas del jugador
// =====================================================================
export class Arsenal {
  constructor(player) { this.p = player; this.list = []; }
  get(id) { return this.list.find(w => w.id === id) || null; }
  level(id) { const w = this.get(id); return w ? w.lvl : 0; }
  add(id) { // nueva arma (nivel 1) o +1 nivel
    let w = this.get(id);
    if (w) { w.lvl = Math.min(MAX_LEVEL, w.lvl + 1); return w; }
    w = { id, lvl: 1, evolved: false, cd: 0.2 + this.list.length * 0.1, t: 0 };
    if (WEAPONS[id].init) WEAPONS[id].init(w);
    this.list.push(w);
    return w;
  }
  canEvolve(id) { const w = this.get(id); return !!w && w.lvl >= MAX_LEVEL && !w.evolved; }
  evolve(id) { const w = this.get(id); if (w && w.lvl >= MAX_LEVEL) w.evolved = true; }
  // c = { player, enemies, eBullets, pBullets, particles, W, H, time, firing, hurt, blast, sfx }
  update(dt, c) {
    for (const w of this.list) { w.t += dt; WEAPONS[w.id].update(w, dt, c); }
  }
  // layer: 'under' (antes del jugador) | 'over' (después del jugador)
  draw(ctx, layer) {
    for (const w of this.list) {
      const d = WEAPONS[w.id], f = layer === 'under' ? d.drawUnder : d.drawOver;
      if (f) f(w, ctx);
    }
  }
}
