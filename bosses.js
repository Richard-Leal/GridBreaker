// bosses.js — 5 jefes con mecánica propia, caja de esquiva, avisos previos y fases ATACA / SOBREVIVE (Fase 3, cierre / Parte 2)
//
// Un jefe cada 5 oleadas (el último de cada sector). El combate alterna:
//  - ATACA:     caja ancha, patrones suaves con aviso, el jefe SÍ recibe daño y las armas funcionan.
//  - SOBREVIVE: la caja se encoge, las armas se bloquean, el jefe es inmune y lanza patrones densos
//               pensados para el núcleo 4x4 del modo concentración (Shift).
// Compatibilidad con main.js/weapons.js: x, y, w, h, dead, active, take(dmg), T.colors, T.score, T.xp, form = null, lastDmg.
// main.js solo conoce al jefe como UN enemigo: las partes (orbes, nidos, torretas, segmentos) viven aquí dentro y
// se resuelven con scanParts() sobre g.pBullets ANTES de que main.js compruebe colisiones. Un jefe nunca muere
// dentro de scanParts: la muerte siempre pasa por take() para que main.js ejecute bossDown().
//
// Mecánicas únicas (cada jefe tiene su propia lista de patrones; ningún patrón se comparte):
//  0 CENTINELA     escudos orbitales que bloquean los disparos del jugador y disparan
//  1 ARACNO-REINA  nidos destructibles que disparan + telarañas láser fijas
//  2 FORJA-X       cuerpo blindado + 2 torretas laterales destruibles por separado (cada una con su ataque)
//  3 LEVIATAN      gusano segmentado que serpentea y se zambulle atravesando la caja
//  4 VACIO         gravedad que atrae/repele la nave + portales que redirigen proyectiles
//
// Reglas de color de las balas (como en Undertale):
//  - CIAN (aro hueco):   solo daña si te estás moviendo  -> quédate quieto
//  - NARANJA (rombo):    solo daña si estás quieto       -> muévete
//  - MAGENTA:            siempre daña.   Los carriles seguros se marcan en VERDE.
//
// BALANCE DE HP (objetivo: 35-55 s de pelea con el jugador "bien equipado"):
//  Se estima el DPS efectivo (todas las armas, ~60% de aciertos) al llegar a cada jefe y se pide ~25 s de ventana ATACA
//  (ciclo: 15 s ataca + 1.15 + 11-14 s sobrevive + 1.15 + 15 s ataca => ~38-48 s totales con la intro aparte).
//   jefe        oleada  DPS est.  x hp sector   -> hp base (BOSS_DEFS.hp, ANTES del multiplicador del sector)
//   CENTINELA     5        50       1.00           1100  (los orbes bloquean ~30% de los disparos)
//   ARACNO       10        85       1.20           1700  (los nidos vivos reducen el daño recibido hasta -45%)
//   FORJA-X      15       130       1.40           2300  (pool total: cuerpo 60% + 2 torretas 20% cada una)
//   LEVIATAN     20       180       1.65           2600  (blanco móvil: pocos aciertos)
//   VACIO        25       240       1.90           3100
//  Todo es estimado y NO está probado: si un jefe se queda corto/largo, cambia solo `hp` en BOSS_DEFS.

import { SPRITES, drawText } from './sprites.js';
import { Bullet, Particle, explode, rand, clamp } from './entities.js';

const TAU = Math.PI * 2;
const R = Math.round;
const SAFE = '#39FF14';
export const BOSS_EVERY = 5;

export const BOSS_DEFS = [
  { name: 'CENTINELA',    sprite: 'boss0', color: '#2A7BFF', colors: ['#2A7BFF', '#00F5FF', '#FF2A85', '#FFFFFF'], hp: 1100,
    mech: 'orbit', sway: 70, homeY: 78, atk: ['orbfire', 'sentry', 'nova'],           sur: ['orbfire', 'nova', 'lance', 'sentry'] },
  { name: 'ARACNO-REINA', sprite: 'boss1', color: '#FF2A85', colors: ['#FF2A85', '#B400FF', '#39FF14', '#FFFFFF'], hp: 1700,
    mech: 'brood', sway: 90, homeY: 74, atk: ['brood', 'fangs', 'weave'],              sur: ['weave', 'fangs', 'brood'] },
  { name: 'FORJA-X',      sprite: 'boss2', color: '#FF8A00', colors: ['#FF8A00', '#FFE600', '#FF2A85', '#FFFFFF'], hp: 2300, bodyShare: 0.6,
    mech: 'forge', sway: 36, homeY: 80, atk: ['vents', 'slag'],                        sur: ['vents', 'slag', 'quench'] },
  { name: 'LEVIATAN',     sprite: 'boss3', color: '#B400FF', colors: ['#B400FF', '#00F5FF', '#6A0DAD', '#FFFFFF'], hp: 2600,
    mech: 'worm', sway: 0, homeY: 80,  atk: ['spit', 'breach', 'ink'],                sur: ['breach', 'tide', 'spit', 'ink'] },
  { name: 'VACIO',        sprite: 'boss4', color: '#FF2A85', colors: ['#B400FF', '#FF2A85', '#FFFFFF', '#00F5FF'], hp: 3100,
    mech: 'void', sway: 55, homeY: 78,  atk: ['gravwell', 'portals', 'collapse'],      sur: ['flip', 'portals', 'collapse', 'gravwell'] },
];

// Caja de esquiva (parte inferior de la pantalla): ancha en ATACA, pequeña en SOBREVIVE
function boxFor(phase, W, H) {
  const survive = phase === 'survive';
  const w = survive ? Math.min(W - 40, 164) : Math.min(W - 40, 400), h = survive ? 112 : 124;
  return { x: W / 2 - w / 2, y: H - 18 - h, w, h };
}

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
const angNorm = a => Math.atan2(Math.sin(a), Math.cos(a));
const blinkOn = (t, hz = 12) => Math.floor(t * hz) % 2 === 0;
const hostile = (g, x, y, vx, vy, kind = 'normal') =>
  g.eBullets.push(new Bullet(x, y, vx, vy, { hostile: true, kind, clip: true }));
// Bala hacia (tx,ty) con velocidad sp y desvío angular da
const shot = (g, x, y, tx, ty, sp, da = 0, kind = 'normal') => {
  const a = Math.atan2(ty - y, tx - x) + da;
  hostile(g, x, y, Math.cos(a) * sp, Math.sin(a) * sp, kind);
};
const sparks = (g, x, y, col, n = 3) => {
  for (let i = 0; i < n; i++) g.particles.push(new Particle(x, y, rand(-60, 60), rand(-80, 20), 0.25, col, 1));
};
const stub = () => ({ dur: 0.3, upd() {}, drw() {} });
const segD2 = (px, py, ax, ay, bx, by) => { // distancia² del punto al segmento a-b
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  const cx = ax + dx * t - px, cy = ay + dy * t - py;
  return cx * cx + cy * cy;
};
function disc(ctx, x, y, r) { // disco pixelado
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(x - hw, y + dy, hw * 2 + 1, 1);
  }
}

// Barrido de las balas del jugador contra partes circulares {x, y, r, dead?}.
// cb(parte, bala) -> true = la bala se consume siempre (bloqueo); false = respeta la perforación.
// Se comprueba el tramo que recorrerá la bala este frame para que no atraviese partes pequeñas.
function scanParts(g, dt, parts, cb) {
  for (const b of g.pBullets) {
    if (b.dead) continue;
    const ax = b.x, ay = b.y, bx = b.x + b.vx * dt, by = b.y + b.vy * dt;
    for (const p of parts) {
      if (p.dead || (b.hasHit && b.hasHit(p))) continue;
      const rr = p.r + 2;
      if (segD2(p.x, p.y, ax, ay, bx, by) > rr * rr) continue;
      if (b.markHit) b.markHit(p);
      const hard = cb(p, b);
      if (hard || !(b.pierce > 0)) b.dead = true; else b.pierce--;
      break;
    }
  }
}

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
// MECÁNICAS: una por jefe. Interfaz (los métodos que falten se rellenan con MBASE):
//  update(dt, g)        cada frame (también en intro y transiciones)
//  drawBack/drawFront   dibujo normal, antes / después del sprite del jefe
//  drawFx(ctx)          avisos y efectos con composición 'lighter'
//  hits(p) -> bool      contacto con el núcleo 4x4 del jugador (se suma a los láseres)
//  filter(dmg) -> dmg   desvía/absorbe el daño que llega por take() (null = sin filtro)
//  ownsMove             true = la mecánica mueve al jefe (Leviatán)
//  kBonus               multiplicador extra de dificultad de los patrones
// =====================================================================
const MBASE = {
  ownsMove: false, kBonus: 1, filter: null,
  update() {}, drawBack() {}, drawFront() {}, drawFx() {}, hits() { return false; }, onTrans() {}, onDeath() {},
};
const finish = m => { for (const k in MBASE) if (!(k in m)) m[k] = MBASE[k]; return m; };

// ---------- 0 CENTINELA: escudos orbitales ----------
function mechOrbit(b) {
  const orbs = [];
  [[3, 30, 1.7], [3, 52, -1.2]].forEach(([n, orR, sp], ring) => { // anillo interior horario, exterior antihorario
    for (let i = 0; i < n; i++) orbs.push({ or: orR, sp, a: (i * TAU) / n + ring, x: b.x, y: b.y, r: 7, flash: 0 });
  });
  const m = { orbs, scale: 1, target: 1 };
  m.update = (dt, g) => {
    m.scale += (m.target - m.scale) * Math.min(1, dt * 5);
    const spd = (b.rage ? 1.25 : 1) * (b.inSurvive ? 1.2 : 1);
    for (const o of orbs) {
      o.a += o.sp * spd * dt; o.flash = Math.max(0, o.flash - dt);
      o.x = b.x + Math.cos(o.a) * o.or * m.scale; o.y = b.y + Math.sin(o.a) * o.or * 0.72 * m.scale;
    }
    // Los orbes bloquean siempre los disparos del jugador (también la perforación)
    scanParts(g, dt, orbs, (o, p) => { o.flash = Math.max(o.flash, 0.08); sparks(g, p.x, p.y, '#00F5FF', 2); return true; });
  };
  m.drawFront = ctx => {
    ctx.fillStyle = '#2A7BFF'; ctx.globalAlpha = 0.14;
    for (const orR of [30, 52]) {
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        ctx.fillRect(R(b.x + Math.cos(a) * orR * m.scale), R(b.y + Math.sin(a) * orR * 0.72 * m.scale), 1, 1);
      }
    }
    for (const o of orbs) {
      const x = R(o.x), y = R(o.y), f = o.flash > 0;
      ctx.globalAlpha = 0.3; ctx.fillStyle = f ? '#FFFFFF' : '#00F5FF'; ctx.fillRect(x - 6, y - 6, 13, 13);
      ctx.globalAlpha = 1; ctx.fillStyle = f ? '#FFFFFF' : '#1A3FA0'; ctx.fillRect(x - 4, y - 4, 9, 9);
      ctx.fillStyle = f ? '#00F5FF' : '#2A7BFF'; ctx.fillRect(x - 3, y - 3, 7, 7);
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 1, y - 1, 3, 3);
    }
    ctx.globalAlpha = 1;
  };
  m.onTrans = () => { m.target = 1; };
  return finish(m);
}

// ---------- 1 ARACNO-REINA: nidos ----------
function mechBrood(b) {
  const nests = [];
  const m = { nests, cap: 4, nestHp: Math.max(10, Math.round(b.maxHp * 0.012)) };
  const ready = () => nests.filter(n => !n.dead && n.born >= 0.8);
  m.spawn = (x, y) => nests.push({ x, y, r: 9, hp: m.nestHp, max: m.nestHp, born: 0, cd: rand(1.2, 2.4), flash: 0, dead: false });
  m.update = (dt, g) => {
    const P = g.player, fighting = b.state === 'fight' && b.trans <= 0, kk = Math.min(1.4, b.k());
    for (const n of nests) {
      n.born += dt; n.flash = Math.max(0, n.flash - dt);
      if (n.born < 0.8 || !fighting) continue;
      n.cd -= dt;
      if (n.cd < 0.3) n.flash = Math.max(n.flash, 0.05); // pulsa antes de disparar
      if (n.cd <= 0) {
        n.cd = (2.5 / kk) * rand(0.85, 1.15);
        const sp = 76 * Math.min(1.3, b.k());
        shot(g, n.x, n.y, P.x, P.y, sp);
        if (b.inSurvive) { shot(g, n.x, n.y, P.x, P.y, sp, 0.28); shot(g, n.x, n.y, P.x, P.y, sp, -0.28); }
      }
    }
    if (b.active) { // los nidos son destruibles solo en ATACA
      scanParts(g, dt, ready(), (n, p) => {
        n.hp -= p.dmg; n.flash = 0.08; sparks(g, p.x, p.y, '#39FF14', 2);
        if (n.hp <= 0) {
          n.dead = true;
          explode(g.particles, n.x, n.y, ['#FF2A85', '#39FF14', '#FFFFFF'], 10, 0.8);
          if (g.sfx) g.sfx('boom');
        }
        return false;
      });
    }
    for (let i = nests.length - 1; i >= 0; i--) if (nests[i].dead) nests.splice(i, 1);
  };
  // La cría protege a la reina: cada nido vivo reduce el daño recibido un 15% (máx. 45%)
  m.filter = d => d * (1 - Math.min(0.45, 0.15 * ready().length));
  m.drawFront = ctx => {
    for (const n of nests) {
      const x = R(n.x), y = R(n.y);
      if (n.born < 0.8) { // formándose: soportes parpadeantes
        ctx.globalAlpha = blinkOn(n.born, 16) ? 0.85 : 0.3; ctx.fillStyle = SAFE;
        ctx.fillRect(x - 8, y - 8, 4, 1); ctx.fillRect(x - 8, y - 8, 1, 4);
        ctx.fillRect(x + 5, y - 8, 4, 1); ctx.fillRect(x + 8, y - 8, 1, 4);
        ctx.fillRect(x - 8, y + 8, 4, 1); ctx.fillRect(x - 8, y + 5, 1, 4);
        ctx.fillRect(x + 5, y + 8, 4, 1); ctx.fillRect(x + 8, y + 5, 1, 4);
        ctx.globalAlpha = 1;
        continue;
      }
      const f = n.flash > 0;
      ctx.fillStyle = f ? '#FFFFFF' : '#A8104F'; ctx.fillRect(x - 4, y - 6, 9, 12); ctx.fillRect(x - 6, y - 3, 13, 6);
      ctx.fillStyle = f ? '#FFFFFF' : '#FF2A85'; ctx.fillRect(x - 3, y - 5, 7, 10); ctx.fillRect(x - 5, y - 2, 11, 4);
      ctx.fillStyle = SAFE; ctx.fillRect(x - 1, y - 2, 3, 3);
      ctx.fillStyle = '#3A1030'; ctx.fillRect(x - 7, y - 11, 14, 2);
      ctx.fillStyle = '#FF2A85'; ctx.fillRect(x - 7, y - 11, Math.max(0, R(14 * n.hp / n.max)), 2);
    }
  };
  return finish(m);
}

// ---------- 2 FORJA-X: torretas laterales independientes ----------
function mechForge(b, pool) {
  const tmax = Math.round(pool * 0.2); // cada torreta = 20% del pool; el cuerpo (barra del jefe) = 60%
  const mkT = side => ({ side, x: b.x + side * 74, y: b.y + 5, r: 12, hp: tmax, max: tmax, flash: 0, dead: false, cd: side < 0 ? 2.0 : 3.2, charge: 0, sw: -1, acc: 0, dir: 1 });
  const turrets = [mkT(-1), mkT(1)];
  const m = { turrets };
  const live = () => turrets.filter(t => !t.dead);
  const kill = (t, g) => {
    t.dead = true; t.charge = 0;
    if (g) { explode(g.particles, t.x, t.y, ['#FF8A00', '#FFE600', '#FFFFFF'], 16, 1.1); if (g.sfx) g.sfx('boom'); }
    b.banner = live().length ? ['TORRETA!', '#FFE600'] : ['NUCLEO EXPUESTO!', '#FF2A85']; b.bannerT = 1.2;
  };
  const dmgT = (t, d, g) => { t.hp -= d; t.flash = 0.08; if (t.hp <= 0) kill(t, g); };

  m.update = (dt, g) => {
    const P = g.player, lv = live(), fighting = b.state === 'fight' && b.trans <= 0;
    m.kBonus = 1 + 0.12 * (2 - lv.length); // sin torretas el cuerpo se sobrecalienta
    for (const t of turrets) {
      t.x = b.x + t.side * 74; t.y = b.y + 5 + Math.sin(b.t * 2 + t.side) * 1.5; t.flash = Math.max(0, t.flash - dt);
    }
    const kk = Math.min(1.4, b.k()), slow = b.inSurvive ? 1.25 : 1;
    for (const t of lv) {
      if (!fighting) { t.charge = 0; t.sw = -1; continue; }
      if (t.side < 0) { // izquierda: ráfagas apuntadas de 3 balas
        t.cd -= dt; t.charge = clamp(1 - t.cd / 0.45, 0, 1);
        if (t.cd <= 0) {
          t.cd = (2.8 * slow) / kk; t.charge = 0;
          for (const da of [-0.18, 0, 0.18]) shot(g, t.x, t.y + 10, P.x, P.y, 100 * Math.min(1.3, b.k()), da);
          if (g.sfx) g.sfx('bossshot');
        }
      } else if (t.sw < 0) { // derecha: espera y carga del chorro barrido
        t.cd -= dt; t.charge = clamp(1 - t.cd / 0.45, 0, 1);
        if (t.cd <= 0) { t.sw = 0; t.acc = 0; t.dir = Math.random() < 0.5 ? 1 : -1; t.charge = 0; }
      } else { // chorro continuo que barre en abanico
        t.sw += dt; t.acc += dt;
        while (t.acc >= 0.11) {
          t.acc -= 0.11;
          const a = Math.PI / 2 + t.dir * (-0.75 + 1.5 * clamp(t.sw / 1.8, 0, 1));
          hostile(g, t.x, t.y + 10, Math.cos(a) * 84, Math.sin(a) * 84);
        }
        if (t.sw >= 1.8) { t.sw = -1; t.cd = (3.6 * slow) / kk; }
      }
    }
    if (b.active) { // las torretas solo reciben daño en ATACA
      scanParts(g, dt, lv, (t, p) => { dmgT(t, p.dmg, g); sparks(g, p.x, p.y, '#FF8A00', 2); return false; });
    }
  };
  // El daño sin posición (tesla, drones, explosiones, balas contra el cuerpo) va a la torreta más cercana a la nave
  m.filter = d => {
    const lv = live();
    if (!lv.length) return d;
    const px = b.pl ? b.pl.x : b.x;
    let best = lv[0];
    for (const t of lv) if (Math.abs(t.x - px) < Math.abs(best.x - px)) best = t;
    dmgT(best, d, b.gRef);
    return 0;
  };
  m.drawBack = ctx => { // puntales que unen las torretas al cuerpo
    ctx.fillStyle = '#6A2A00';
    for (const t of turrets) ctx.fillRect(R(Math.min(t.x, b.x)), R(t.y) - 1, R(Math.abs(t.x - b.x)), 4);
  };
  m.drawFront = ctx => {
    for (const t of turrets) {
      const x = R(t.x), y = R(t.y);
      if (t.dead) { // restos humeantes
        ctx.fillStyle = '#3A1A00'; ctx.fillRect(x - 7, y - 2, 15, 6);
        if (blinkOn(b.t + t.side, 5)) { ctx.fillStyle = '#FF8A00'; ctx.fillRect(x - 1, y - 4, 2, 2); }
        continue;
      }
      const f = t.flash > 0;
      ctx.fillStyle = f ? '#FFFFFF' : '#FF8A00'; ctx.fillRect(x - 8, y - 7, 17, 13);
      ctx.fillStyle = f ? '#FFFFFF' : '#A84A00'; ctx.fillRect(x - 8, y + 3, 17, 3);
      ctx.fillStyle = '#FFE600'; ctx.fillRect(x - 2, y + 6, 5, 6);
      ctx.fillStyle = '#FF2A85'; ctx.fillRect(x - 2, y - 3, 5, 4);
      if (t.charge > 0.05) { ctx.globalAlpha = t.charge; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 3, y + 11, 7, 3); ctx.globalAlpha = 1; }
      ctx.fillStyle = '#3A1030'; ctx.fillRect(x - 9, y - 12, 18, 2);
      ctx.fillStyle = '#FF2A85'; ctx.fillRect(x - 9, y - 12, Math.max(0, R(18 * t.hp / t.max)), 2);
    }
  };
  m.onDeath = g => { for (const t of turrets) if (!t.dead) explode(g.particles, t.x, t.y, ['#FF8A00', '#FFE600', '#FFFFFF'], 14, 1.1); };
  return finish(m);
}

// ---------- 3 LEVIATAN: gusano segmentado ----------
function mechWorm(b) {
  const N = 13, SP = 11;
  const segs = Array.from({ length: N }, (_, i) => ({ x: b.x, y: b.y, r: Math.max(4, 9 - i * 0.4) }));
  const m = { segs, queue: [], ang: Math.PI / 2, spd: 90, ownsMove: true };
  m.update = (dt, g) => {
    // El cuerpo se mueve persiguiendo un objetivo: la ruta de zambullida (queue) o un punto móvil que lo hace serpentear
    const wp = m.queue[0];
    let gx, gy, sp, turn;
    if (wp) {
      gx = wp.x; gy = wp.y; sp = wp.sp; turn = wp.turn || 4.5;
      if (Math.hypot(gx - b.x, gy - b.y) < 18) m.queue.shift();
    } else {
      gx = g.W / 2 + Math.sin(b.t * 0.5) * g.W * 0.38; gy = 82 + Math.sin(b.t * 1.45) * 34;
      sp = 105 * (b.rage ? 1.18 : 1) * (b.inSurvive ? 1.1 : 1); turn = 2.4;
    }
    const d = angNorm(Math.atan2(gy - b.y, gx - b.x) - m.ang);
    m.ang += clamp(d, -turn * dt, turn * dt) + (wp ? 0 : Math.sin(b.t * 4) * 0.9 * dt);
    m.spd += (sp - m.spd) * Math.min(1, dt * 3);
    b.x += Math.cos(m.ang) * m.spd * dt; b.y += Math.sin(m.ang) * m.spd * dt;
    let px = b.x, py = b.y; // cada segmento sigue al anterior a distancia fija
    for (const s of segs) {
      const dx = s.x - px, dy = s.y - py, dd = Math.hypot(dx, dy) || 1;
      if (dd > SP) { s.x = px + (dx / dd) * SP; s.y = py + (dy / dd) * SP; }
      px = s.x; py = s.y;
    }
    // Golpear el cuerpo daña al jefe al 60% (nunca lo remata: la muerte siempre entra por take() en la cabeza)
    if (b.active && b.hp > 2) {
      scanParts(g, dt, segs, (s, p) => { b.chip(p.dmg * 0.6); sparks(g, p.x, p.y, '#00F5FF', 2); return false; });
    }
  };
  m.hits = p => {
    if (((p.x - b.x) / 19) ** 2 + ((p.y - b.y) / 11) ** 2 < 1) return true;
    for (const s of segs) if (Math.hypot(p.x - s.x, p.y - s.y) < s.r + 2) return true;
    return false;
  };
  m.drawBack = ctx => {
    const fl = b.flash > 0;
    for (let i = N - 1; i >= 0; i--) {
      const s = segs[i], x = R(s.x), y = R(s.y), r = R(s.r);
      ctx.fillStyle = '#2A0A44'; disc(ctx, x, y, r + 1);
      ctx.fillStyle = fl ? '#FFFFFF' : '#6A0DAD'; disc(ctx, x, y, r);
      ctx.fillStyle = fl ? '#FFFFFF' : '#B400FF'; disc(ctx, x, y, Math.max(1, r - 2));
      if (i % 2 === 0) { ctx.fillStyle = '#00F5FF'; ctx.fillRect(x - 1, y - 1, 2, 2); }
    }
  };
  m.onTrans = () => { m.queue.length = 0; };
  m.onDeath = g => { for (let i = 0; i < N; i += 2) explode(g.particles, segs[i].x, segs[i].y, ['#B400FF', '#00F5FF', '#FFFFFF'], 10, 1); };
  m.busy = () => m.queue.length > 0;
  return finish(m);
}

// ---------- 4 VACIO: gravedad y portales ----------
function mechVoid(b) {
  const m = { field: null, portals: null };
  m.update = (dt, g) => {
    const P = g.player, f = m.field;
    if (f) {
      f.t += dt;
      if (f.flip && f.t >= f.warn) f.mode = Math.floor((f.t - f.warn) / f.flip) % 2 === 0 ? 'pull' : 'push';
      if (f.t >= f.dur) m.field = null;
      else if (f.t >= f.warn) { // tras el aviso: la nave es arrastrada hacia el centro (pull) o expulsada (push)
        const a = clamp((f.t - f.warn) / 0.5, 0, 1) * clamp((f.dur - f.t) / 0.4, 0, 1);
        const dx = f.cx - P.x, dy = f.cy - P.y, d = Math.hypot(dx, dy) || 1;
        const sg = f.mode === 'pull' ? 1 : -1, s = f.str * a * (f.mode === 'pull' ? clamp(d / 22, 0, 1) : 1);
        P.x += (dx / d) * s * sg * dt; P.y += (dy / d) * s * sg * dt;
      }
    }
    const pr = m.portals;
    if (pr) {
      pr.t += dt;
      if (pr.t >= pr.dur) m.portals = null;
      else if (pr.t > 0.6) { // portales abiertos: cada bala que entra en uno sale por el otro
        for (const q of g.eBullets) { // proyectiles hostiles: salen apuntando al jugador
          if (q.pt > 0) { q.pt -= dt; continue; }
          for (const [A, B] of [[pr.a, pr.b], [pr.b, pr.a]]) {
            if (Math.hypot(q.x - A.x, q.y - A.y) >= 9) continue;
            const sp = Math.min(170, Math.hypot(q.vx, q.vy) * 1.05 + 4), an = Math.atan2(P.y - B.y, P.x - B.x) + rand(-0.25, 0.25);
            q.x = B.x; q.y = B.y; q.vx = Math.cos(an) * sp; q.vy = Math.sin(an) * sp; q.pt = 0.4; q.entered = true;
            sparks(g, B.x, B.y, '#FF2A85', 2);
            break;
          }
        }
        for (const q of g.pBullets) { // balas del jugador: salen apuntando al jefe
          if (q.dead) continue;
          if (q.pt > 0) { q.pt -= dt; continue; }
          for (const [A, B] of [[pr.a, pr.b], [pr.b, pr.a]]) {
            if (Math.hypot(q.x - A.x, q.y - A.y) >= 9) continue;
            const sp = Math.hypot(q.vx, q.vy) || 300, an = Math.atan2(b.y - B.y, b.x - B.x);
            q.x = B.x; q.y = B.y; q.vx = Math.cos(an) * sp; q.vy = Math.sin(an) * sp; q.spd = sp; q.pt = 0.4;
            break;
          }
        }
      }
    }
  };
  m.drawFx = ctx => {
    const f = m.field;
    if (f) {
      const act = f.t >= f.warn, pull = f.mode === 'pull', col = pull ? '#00F5FF' : '#FF2A85';
      ctx.fillStyle = col;
      for (let i = 0; i < 3; i++) {
        const u = (f.t * (act ? 0.8 : 1.4) + i / 3) % 1, rr = pull ? (1 - u) * 72 + 4 : u * 72 + 4, n = Math.max(16, R(rr * 0.9));
        ctx.globalAlpha = (act ? 0.75 : 0.3) * (0.25 + 0.75 * (pull ? u : 1 - u));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU;
          ctx.fillRect(R(f.cx + Math.cos(a) * rr), R(f.cy + Math.sin(a) * rr), 2, 2);
        }
      }
      ctx.globalAlpha = 1; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(R(f.cx) - 1, R(f.cy) - 1, 3, 3);
      if (!act && blinkOn(f.t, 8)) drawText(ctx, pull ? 'ATRACCION' : 'REPULSION', R(f.cx), R(f.cy) - 14, { color: col, shadow: '#000000', align: 'center' });
      if (act && f.flip) drawText(ctx, pull ? 'ATRAE' : 'REPELE', R(f.cx), R(f.cy) - 14, { color: col, shadow: '#000000', align: 'center' });
    }
    const pr = m.portals;
    if (pr) {
      const open = clamp(pr.t / 0.6, 0, 1), fade = clamp((pr.dur - pr.t) / 0.5, 0, 1);
      ctx.fillStyle = '#B400FF'; ctx.globalAlpha = 0.18 * fade; // línea punteada entre ambos portales
      for (let i = 0; i < 24; i += 2) ctx.fillRect(R(pr.a.x + ((pr.b.x - pr.a.x) * i) / 24), R(pr.a.y + ((pr.b.y - pr.a.y) * i) / 24), 1, 1);
      [[pr.a, '#00F5FF'], [pr.b, '#FF2A85']].forEach(([P, col]) => {
        const rr = 9 * open;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU + pr.t * 3;
          ctx.globalAlpha = fade * (0.5 + 0.5 * Math.sin(pr.t * 8 + k));
          ctx.fillStyle = col; ctx.fillRect(R(P.x + Math.cos(a) * rr), R(P.y + Math.sin(a) * rr), 2, 2);
          ctx.fillStyle = '#FFFFFF'; ctx.fillRect(R(P.x + Math.cos(-a * 1.7) * rr * 0.5), R(P.y + Math.sin(-a * 1.7) * rr * 0.5), 1, 1);
        }
      });
      ctx.globalAlpha = 1;
    }
  };
  m.onTrans = () => { m.field = null; m.portals = null; };
  return finish(m);
}

const MECH = { orbit: mechOrbit, brood: mechBrood, forge: mechForge, worm: mechWorm, void: mechVoid };

// =====================================================================
// PATRONES: cada fábrica recibe (jefe b, dificultad k, g) y devuelve
//   { dur, upd(dt, t, g), drw(ctx, t) }  -> drw dibuja los AVISOS (composición 'lighter')
// g = { player, eBullets, pBullets, particles, W, H, sfx }
// Cada jefe usa SOLO sus patrones (ver BOSS_DEFS.atk / .sur).
// =====================================================================
const PAT = {
  // ===================== CENTINELA =====================
  // Los orbes disparan por turnos: parpadean y 0.28 s después sueltan una bala apuntada (en SOBREVIVE, abanico de 3)
  orbfire(b, k) {
    const n = Math.round(8 + 6 * k), gap = 0.34 / Math.min(1.4, k), items = [];
    for (let i = 0; i < n; i++) items.push({ t: 0.8 + i * gap, i, warn: false, done: false });
    return {
      dur: 0.8 + n * gap + 1.4,
      upd(dt, t, g) {
        const orbs = b.mech.orbs, P = g.player, sp = 96 * Math.min(1.3, k);
        for (const it of items) {
          const o = orbs[(it.i * 2 + Math.floor(it.i / orbs.length)) % orbs.length];
          if (!it.warn && t >= it.t - 0.28) { it.warn = true; o.flash = 0.3; }
          if (!it.done && t >= it.t) {
            it.done = true;
            shot(g, o.x, o.y, P.x, P.y, sp);
            if (b.inSurvive) { shot(g, o.x, o.y, P.x, P.y, sp, 0.22); shot(g, o.x, o.y, P.x, P.y, sp, -0.22); }
            if (g.sfx && it.i % 3 === 0) g.sfx('bossshot');
          }
        }
      },
      drw() {},
    };
  },
  // Centinela carga y suelta ráfagas de 5 balas apuntadas
  sentry(b, k) {
    const n = 3, every = 1.25 / Math.min(1.3, k), items = [];
    for (let i = 0; i < n; i++) items.push({ t: 0.9 + i * every, done: false });
    return {
      dur: 0.9 + n * every + 1.2,
      upd(dt, t, g) {
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          const P = g.player;
          for (let j = -2; j <= 2; j++) shot(g, b.x, b.y + 10, P.x, P.y, 105 * Math.min(1.25, k), j * 0.13);
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) { for (const it of items) if (!it.done && t >= it.t - 0.5) chargeRing(ctx, b, 1 - (it.t - t) / 0.5, '#2A7BFF'); },
    };
  },
  // Los orbes se contraen hacia el jefe y estallan hacia fuera: cada uno suelta un abanico radial
  nova(b, k) {
    let st = 0;
    return {
      dur: 3.4,
      upd(dt, t, g) {
        const m = b.mech, sp = 72 * Math.min(1.25, k);
        if (st === 0 && t >= 0.1) { st = 1; m.target = 0.4; for (const o of m.orbs) o.flash = 0.9; if (g.sfx) g.sfx('charge'); }
        if (st === 1 && t >= 1.1) {
          st = 2; m.target = 1.15;
          const n = 8 + (b.inSurvive ? 2 : 0);
          for (const o of m.orbs) {
            for (let j = 0; j < n; j++) {
              const a = (j * TAU) / n + o.a, s = Math.sin(a);
              if (s < -0.15) continue; // solo las que no se van hacia arriba
              hostile(g, o.x, o.y, Math.cos(a) * sp, s * sp);
            }
          }
          if (g.sfx) g.sfx('bossshot');
        }
        if (st === 2 && t >= 2.0) { st = 3; m.target = 1; }
      },
      drw(ctx, t) { if (t > 0.1 && t < 1.1) chargeRing(ctx, b, (t - 0.1) / 1.0, '#00F5FF'); },
    };
  },
  // Lanza: un (o dos) rayo apuntado a tu posición actual desde el jefe, con aviso de 1.15 s
  lance(b, k, g) {
    const P = g.player, n = k > 1.15 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(P.y - (b.y + 10), P.x - b.x) + (i ? 0.5 : 0);
      b.lasers.push(new Laser(b.x, b.y + 10, a, a, { delay: i * 0.5, warn: 1.15, fire: 0.5, len: 520, width: 9, color: '#2A7BFF', sfx: g.sfx }));
    }
    return {
      dur: 1.15 + 0.5 + n * 0.5 + 0.4, upd() {},
      drw(ctx, t) {
        if (t < 1.1 && blinkOn(t, 6)) drawText(ctx, 'WARNING', R(b.box.x + b.box.w / 2), R(b.box.y) - 14, { color: '#2A7BFF', shadow: '#000000', align: 'center' });
      },
    };
  },

  // ===================== ARACNO-REINA =====================
  // Invoca 1-2 nidos dentro de la caja (aviso en verde) mientras haya sitio
  brood(b, k, g) {
    const m = b.mech, q = b.box, P = g.player;
    if (m.nests.length >= m.cap) return stub();
    const n = Math.min(m.cap - m.nests.length, k > 1.1 ? 2 : 1), pos = [];
    for (let i = 0; i < n; i++) {
      for (let tr = 0; tr < 12; tr++) {
        const x = rand(q.x + 16, q.x + q.w - 16), y = rand(q.y + 16, q.y + q.h * 0.5);
        if (Math.hypot(x - P.x, y - P.y) > 40 && m.nests.every(e => Math.hypot(e.x - x, e.y - y) > 30) && pos.every(p => Math.hypot(p.x - x, p.y - y) > 30)) { pos.push({ x, y }); break; }
      }
    }
    let done = false;
    return {
      dur: 2.0,
      upd(dt, t, g2) {
        if (!done && t >= 0.9) { done = true; for (const p of pos) m.spawn(p.x, p.y); if (g2.sfx) g2.sfx('warn'); }
      },
      drw(ctx, t) {
        if (t >= 0.9) return;
        ctx.fillStyle = SAFE; ctx.globalAlpha = blinkOn(t, 10) ? 0.8 : 0.3;
        for (const p of pos) {
          const x = R(p.x), y = R(p.y);
          ctx.fillRect(x - 9, y - 9, 5, 1); ctx.fillRect(x - 9, y - 9, 1, 5); ctx.fillRect(x + 5, y - 9, 5, 1); ctx.fillRect(x + 9, y - 9, 1, 5);
          ctx.fillRect(x - 9, y + 9, 5, 1); ctx.fillRect(x - 9, y + 5, 1, 5); ctx.fillRect(x + 5, y + 9, 5, 1); ctx.fillRect(x + 9, y + 5, 1, 5);
        }
        ctx.globalAlpha = 1;
      },
    };
  },
  // Colmillos: 3 ráfagas de 3 balas; en la última, todos los nidos disparan a la vez
  fangs(b, k) {
    const n = 3, every = 0.9 / Math.min(1.3, k), items = [];
    for (let i = 0; i < n; i++) items.push({ t: 0.8 + i * every, done: false, last: i === n - 1 });
    return {
      dur: 0.8 + n * every + 1.0,
      upd(dt, t, g) {
        const P = g.player, sp = 98 * Math.min(1.3, k);
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          for (const da of [-0.2, 0, 0.2]) shot(g, b.x, b.y + 12, P.x, P.y, sp, da);
          if (it.last) for (const nst of b.mech.nests) if (nst.born >= 0.8) for (const da of [-0.25, 0, 0.25]) shot(g, nst.x, nst.y, P.x, P.y, sp * 0.85, da);
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) { for (const it of items) if (!it.done && t >= it.t - 0.45) chargeRing(ctx, b, 1 - (it.t - t) / 0.45, '#FF2A85'); },
    };
  },
  // Telarañas: hebras láser fijas que cruzan la caja de arriba abajo (sin cruzarse entre sí) y duran ~5.5 s
  weave(b, k, g) {
    if (b.lasers.length >= 4) return stub(); // no acumular demasiadas hebras
    const q = b.box, n = 3 + (k > 1.1 && !b.inSurvive ? 1 : 0), gap = (q.w - 24) / n;
    const y1 = q.y + 1, y2 = q.y + q.h - 1;
    for (let i = 0; i < n; i++) {
      const x1 = q.x + 12 + (i + 0.5) * gap + rand(-gap * 0.25, gap * 0.25);
      const x2 = clamp(x1 + rand(-gap * 0.4, gap * 0.4), q.x + 6, q.x + q.w - 6);
      const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
      b.lasers.push(new Laser(x1, y1, a, a, { warn: 1.3, fire: 5.5, len, width: 4, color: '#B400FF', sfx: g.sfx }));
    }
    if (!b.inSurvive && k > 1.0) { // en ATACA (caja ancha) además una hebra horizontal
      const yy = q.y + q.h * rand(0.4, 0.6);
      b.lasers.push(new Laser(q.x + 1, yy, 0, 0, { warn: 1.3, fire: 5.5, len: q.w - 2, width: 4, color: '#B400FF', sfx: g.sfx }));
    }
    return { dur: 1.6, upd() {}, drw() {} };
  },

  // ===================== FORJA-X =====================
  // Chimeneas: columnas de fuego con aviso WARNING; la primera apunta a tu posición
  vents(b, k, g) {
    const q = b.box, width = 14;
    const n = Math.min(Math.floor(q.w / 48), 2 + Math.floor(k * 1.4)), groups = k > 1.1 ? 2 : 1;
    const oy = b.y + b.h / 2 + 2, len = g.H - oy + 10;
    for (let gi = 0; gi < groups; gi++) {
      const xs = [clamp(g.player.x, q.x + 10, q.x + q.w - 10)];
      for (let tries = 0; xs.length < n && tries < 40; tries++) {
        const x = rand(q.x + 10, q.x + q.w - 10);
        if (xs.every(v => Math.abs(v - x) > 42)) xs.push(x);
      }
      for (const x of xs) b.lasers.push(new Laser(x, oy, Math.PI / 2, Math.PI / 2, { delay: gi * 1.9, warn: 1.0, fire: 0.5, len, width, color: '#FF8A00', sfx: g.sfx }));
    }
    return {
      dur: (groups - 1) * 1.9 + 1.0 + 0.5 + 0.4, upd() {},
      drw(ctx, t) {
        for (let gi = 0; gi < groups; gi++) {
          const lt = t - gi * 1.9;
          if (lt >= 0 && lt < 1.0 && blinkOn(t, 6)) drawText(ctx, 'WARNING', R(b.box.x + b.box.w / 2), R(b.box.y) - 14, { color: '#FF8A00', shadow: '#000000', align: 'center' });
        }
      },
    };
  },
  // Escoria: bandas de balas NARANJA sin hueco -> hay que moverse
  slag(b, k) {
    const n = 3, every = 1.5 / Math.min(1.3, k), sp = 64 * Math.min(1.25, k), items = [];
    for (let i = 0; i < n; i++) items.push({ t: 1.0 + i * every, done: false });
    return {
      dur: 1.0 + n * every + 1.5,
      upd(dt, t, g) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          for (let r = 0; r < 3; r++) for (let x = q.x + 4; x <= q.x + q.w - 4; x += 7) hostile(g, x, q.y + 3 - r * 7, 0, sp, 'orange');
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) {
        const q = b.box;
        for (const it of items) {
          if (it.done || t < it.t - 0.95) continue;
          if (blinkOn(t, 10)) drawText(ctx, 'MUEVETE', R(q.x + q.w / 2), R(q.y) - 13, { color: '#FF8A00', shadow: '#000000', align: 'center' });
          ctx.fillStyle = '#FF8A00'; ctx.globalAlpha = 0.6; ctx.fillRect(R(q.x), R(q.y) - 2, R(q.w), 2); ctx.globalAlpha = 1;
        }
      },
    };
  },
  // Temple: bandas alternas CIAN (QUIETO) y NARANJA (MUEVETE)
  quench(b, k) {
    const n = 4, every = 1.7 / Math.min(1.3, k), sp = 62 * Math.min(1.25, k), items = [];
    const firstCyan = Math.random() < 0.5;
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

  // ===================== LEVIATAN =====================
  // Escupe 4 abanicos de 5 balas apuntadas desde la cabeza (que se mueve mientras serpentea)
  spit(b, k) {
    const n = 4, every = 0.9, items = [];
    for (let i = 0; i < n; i++) items.push({ t: 0.8 + i * every, done: false });
    return {
      dur: 0.8 + n * every + 1.0,
      upd(dt, t, g) {
        const P = g.player, sp = 92 * Math.min(1.3, k);
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          for (let j = -2; j <= 2; j++) shot(g, b.x, b.y + 8, P.x, P.y, sp, j * 0.15);
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) { for (const it of items) if (!it.done && t >= it.t - 0.4) chargeRing(ctx, b, 1 - (it.t - t) / 0.4, '#00F5FF'); },
    };
  },
  // Zambullida vertical: baja por una columna marcada, atraviesa la caja, da la vuelta y sube por otra columna
  breach(b, k, g) {
    const m = b.mech, q = b.box;
    if (m.busy()) return stub();
    const off = b.inSurvive ? 84 : 110;
    let xe = rand(q.x + 26, q.x + q.w - 26), dirx = xe > q.x + q.w / 2 ? -1 : 1, xe2 = xe + dirx * off;
    if (xe2 < q.x + 14 || xe2 > q.x + q.w - 14) { dirx = -dirx; xe2 = xe + dirx * off; }
    xe2 = clamp(xe2, q.x + 14, q.x + q.w - 14);
    const yb = q.y + q.h + 18;
    m.queue.push({ x: xe, y: 10, sp: 170, turn: 5 }, { x: xe, y: yb, sp: 300, turn: 6 }, { x: xe2, y: yb, sp: 300, turn: 6 }, { x: xe2, y: 20, sp: 280, turn: 6 });
    return {
      dur: 5.2, upd() {},
      drw(ctx, t) {
        if (m.queue.length < 3) return;
        ctx.fillStyle = '#FF2A85'; ctx.globalAlpha = blinkOn(t, 8) ? 0.7 : 0.25;
        for (const x of [xe, xe2]) for (let y = R(q.y); y < q.y + q.h; y += 6) ctx.fillRect(R(x) - 9, y, 1, 3), ctx.fillRect(R(x) + 9, y, 1, 3);
        ctx.globalAlpha = 1;
        drawText(ctx, '!', R(xe), R(q.y) - 10, { color: '#FF2A85', shadow: '#000000', align: 'center' });
        drawText(ctx, '!', R(xe2), R(q.y) - 10, { color: '#FF2A85', shadow: '#000000', align: 'center' });
      },
    };
  },
  // Marea: el gusano cruza la caja en horizontal a una altura marcada
  tide(b, k, g) {
    const m = b.mech, q = b.box;
    if (m.busy()) return stub();
    const yy = rand(q.y + 22, q.y + q.h - 22), dirx = Math.random() < 0.5 ? 1 : -1;
    const sx = dirx > 0 ? -60 : g.W + 60, ex = dirx > 0 ? g.W + 60 : -60;
    m.queue.push({ x: sx, y: yy - 60, sp: 220, turn: 4.5 }, { x: sx + dirx * 50, y: yy, sp: 260, turn: 6 }, { x: ex, y: yy, sp: 330, turn: 6 });
    return {
      dur: 6, upd() {},
      drw(ctx, t) {
        if (m.queue.length < 2) return;
        ctx.fillStyle = '#FF2A85'; ctx.globalAlpha = blinkOn(t, 8) ? 0.7 : 0.25;
        for (let x = R(q.x); x < q.x + q.w; x += 6) { ctx.fillRect(x, R(yy) - 9, 3, 1); ctx.fillRect(x, R(yy) + 9, 3, 1); }
        ctx.globalAlpha = 1;
        drawText(ctx, '!', R(q.x) - 6, R(yy) - 2, { color: '#FF2A85', shadow: '#000000', align: 'center' });
        drawText(ctx, '!', R(q.x + q.w) + 6, R(yy) - 2, { color: '#FF2A85', shadow: '#000000', align: 'center' });
      },
    };
  },
  // Tinta: los segmentos de arriba sueltan balas hacia la caja
  ink(b, k) {
    const dur = 3.2, every = 0.15 / Math.min(1.4, k);
    let acc = 0;
    return {
      dur: dur + 1.2,
      upd(dt, t, g) {
        if (t < 0.6 || t > dur) return;
        acc += dt;
        while (acc >= every) {
          acc -= every;
          const s = b.mech.segs[(Math.random() * b.mech.segs.length) | 0];
          if (s.y < 20 || s.y > b.box.y - 10) continue; // solo desde segmentos por encima de la caja
          shot(g, s.x, s.y, g.player.x, g.player.y, 70 * Math.min(1.25, k), rand(-0.5, 0.5));
        }
      },
      drw() {},
    };
  },

  // ===================== VACIO =====================
  // Pozo gravitatorio: atrae (pull) o repele (push) la nave desde un punto de la caja; llueven balas convergentes / divergentes
  gravwell(b, k) {
    const m = b.mech;
    if (m.field) return stub();
    const q = b.box, mode = Math.random() < 0.5 ? 'pull' : 'push';
    const cx = q.x + q.w * rand(0.35, 0.65), cy = q.y + q.h * rand(0.35, 0.6), warn = 0.9, dur = 4.6;
    m.field = { mode, cx, cy, t: 0, warn, dur: warn + dur, str: b.inSurvive ? 44 : 40, flip: 0 };
    let acc = 0;
    return {
      dur: warn + dur,
      upd(dt, t, g) {
        if (t < warn) return;
        acc += dt;
        const every = 0.2 / Math.min(1.4, k);
        while (acc >= every) {
          acc -= every;
          const a = rand(0, TAU);
          if (mode === 'pull') hostile(g, cx + Math.cos(a) * 70, cy + Math.sin(a) * 56, -Math.cos(a) * 38, -Math.sin(a) * 30);
          else hostile(g, cx, cy, Math.cos(a) * 62, Math.sin(a) * 62);
        }
      },
      drw() {},
    };
  },
  // Gravedad inversa: el pozo alterna entre atraer y repeler cada 1.4 s mientras caen disparos sueltos
  flip(b, k) {
    const m = b.mech;
    if (m.field) return stub();
    const q = b.box, warn = 0.9, dur = 5.6;
    m.field = { mode: 'pull', cx: q.x + q.w / 2, cy: q.y + q.h * 0.5, t: 0, warn, dur: warn + dur, str: 42, flip: 1.4 };
    let acc = 0;
    return {
      dur: warn + dur,
      upd(dt, t, g) {
        if (t < warn) return;
        acc += dt;
        while (acc >= 0.55 / Math.min(1.3, k)) { acc -= 0.55 / Math.min(1.3, k); shot(g, b.x, b.y + 12, g.player.x, g.player.y, 85); }
      },
      drw() {},
    };
  },
  // Portales: un par dentro de la caja; el jefe dispara contra ellos y las balas salen del otro apuntando a ti
  portals(b, k, g) {
    const m = b.mech, q = b.box, P = g.player;
    if (m.portals) return stub();
    let A = null, B = null;
    for (let tr = 0; tr < 12; tr++) {
      const ua = rand(0.2, 0.8);
      A = { x: q.x + q.w * ua, y: q.y + q.h * 0.28 };
      B = { x: q.x + q.w * (1 - ua) + rand(-12, 12), y: q.y + q.h * 0.72 };
      B.x = clamp(B.x, q.x + 12, q.x + q.w - 12);
      if (Math.hypot(A.x - B.x, A.y - B.y) > 60 && Math.hypot(A.x - P.x, A.y - P.y) > 28 && Math.hypot(B.x - P.x, B.y - P.y) > 28) break;
    }
    m.portals = { a: A, b: B, t: 0, dur: 8 };
    let acc = 0, flipTo = false;
    return {
      dur: 7.5,
      upd(dt, t, g2) {
        if (t < 0.8 || !m.portals) return;
        acc += dt;
        const every = 0.28 / Math.min(1.4, k);
        while (acc >= every) {
          acc -= every; flipTo = !flipTo;
          const T = flipTo ? m.portals.a : m.portals.b;
          shot(g2, b.x, b.y + 12, T.x, T.y, 120);
        }
      },
      drw() {},
    };
  },
  // Colapso: un anillo elíptico de balas converge al centro de la caja; dos carriles opuestos (en verde) quedan libres
  collapse(b, k) {
    const q = b.box, cx = q.x + q.w / 2, cy = q.y + q.h / 2, rx = q.w / 2 - 6, ry = q.h / 2 - 6;
    const rings = 2 + (k > 1.15 ? 1 : 0), every = 1.5 / Math.min(1.3, k), N = 34, T = 2.7 / Math.min(1.2, k), items = [];
    for (let i = 0; i < rings; i++) items.push({ t: 0.9 + i * every, gap: rand(0, Math.PI), done: false });
    return {
      dur: 0.9 + rings * every + T,
      upd(dt, t, g) {
        for (const it of items) {
          if (it.done || t < it.t) continue;
          it.done = true;
          for (let j = 0; j < N; j++) {
            const a = (j * TAU) / N;
            if (Math.abs(angNorm(a - it.gap)) < 0.42 || Math.abs(angNorm(a - it.gap - Math.PI)) < 0.42) continue;
            const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
            hostile(g, x, y, (cx - x) / T, (cy - y) / T);
          }
          if (g.sfx) g.sfx('bossshot');
        }
      },
      drw(ctx, t) {
        ctx.fillStyle = SAFE;
        for (const it of items) {
          if (it.done || t < it.t - 0.9) continue;
          ctx.globalAlpha = blinkOn(t, 12) ? 0.75 : 0.3;
          for (const a of [it.gap, it.gap + Math.PI]) {
            for (let u = 0.3; u <= 1; u += 0.1) ctx.fillRect(R(cx + Math.cos(a) * rx * u), R(cy + Math.sin(a) * ry * u), 2, 2);
          }
        }
        ctx.globalAlpha = 1;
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
    // pool = vida total del encuentro; la barra del jefe es solo el cuerpo (FORJA-X reparte el resto en 2 torretas)
    const pool = Math.round(this.def.hp * hpMul * (1 + this.loop * 0.4));
    this.pool = pool;
    this.maxHp = Math.round(pool * (this.def.bodyShare || 1));
    this.hp = this.maxHp; this.hpShow = this.maxHp;
    this.x = W / 2; this.y = -40; this.homeY = this.def.homeY;
    this.state = 'intro'; this.stT = 0;                 // intro -> fight
    this.phase = 'attack'; this.phT = 0;                // attack | survive
    this.trans = 0; this.transTo = null;                // transición entre fases
    this.atks = []; this.lasers = []; this.cd = 1; this.lastName = '';
    this.flash = 0; this.t = 0; this.dead = false; this.killed = false; this.lastDmg = 0;
    this.rage = false; this.rageNew = false;
    this.banner = null; this.bannerT = 0;
    this.gRef = null; this.pl = null;                   // último contexto g y jugador (para mecánicas y take())
    this.box = boxFor('attack', W, H); this.box.y += 150; // la caja sube desde abajo en la intro
    this.mech = MECH[this.def.mech](this, pool);
  }

  // Solo recibe daño en ATACA (no en la intro, ni en transiciones, ni en SOBREVIVE)
  get active() { return this.state === 'fight' && this.phase === 'attack' && this.trans <= 0 && !this.dead; }
  // Las armas del jugador solo funcionan en la intro y en ATACA
  get canFire() { return this.state === 'intro' || (this.phase === 'attack' && this.trans <= 0); }
  // Durante SOBREVIVE (y su transición) las armas se congelan: solo esquivas
  get noWeapons() { return this.state === 'fight' && (this.phase === 'survive' || (this.trans > 0 && this.transTo === 'survive')); }
  get inSurvive() { return this.state === 'fight' && (this.trans > 0 ? this.transTo === 'survive' : this.phase === 'survive'); }
  phaseDur() { return this.phase === 'attack' ? 15 : 11 + Math.min(3, this.idx); }

  // Dificultad del patrón: más alta en SOBREVIVE, en jefes posteriores, en cada vuelta, con la furia y con el bonus de la mecánica
  k() {
    return (this.phase === 'survive' ? 1.2 : 0.8) * (1 + this.idx * 0.07 + this.loop * 0.2) * (this.rage ? 1.12 : 1) * (this.mech.kBonus || 1);
  }

  // Daño que llega desde main.js (balas, tesla, drones, explosiones...). La mecánica puede desviarlo (nidos, torretas)
  take(dmg) {
    if (!this.active) return false;
    this.lastDmg = dmg; this.flash = 0.07;
    return this.applyDamage(this.mech.filter ? this.mech.filter(dmg) : dmg);
  }
  applyDamage(d) {
    if (d <= 0) return false;
    this.hp -= d;
    this.checkRage();
    if (this.hp <= 0) {
      this.hp = 0; this.dead = true; this.killed = true;
      if (this.gRef) this.mech.onDeath(this.gRef);
      return true;
    }
    return false;
  }
  // Daño de partes (cuerpo del gusano): nunca mata, deja 1 de vida para que el remate pase por take()
  chip(d) { this.hp = Math.max(1, this.hp - d); this.flash = 0.05; this.checkRage(); }
  checkRage() {
    if (!this.rage && this.hp < this.maxHp * 0.5) {
      this.rage = true; this.rageNew = true; this.banner = ['FURIA!', '#FFE600']; this.bannerT = 1.2;
    }
  }

  hitsPlayer(p) {
    for (const L of this.lasers) if (L.hits(p.x, p.y)) return true;
    return this.mech.hits(p);
  }

  startTrans(to, g) {
    this.trans = 1.15; this.transTo = to; this.atks = []; this.lasers = [];
    let n = 0; // las balas restantes se deshacen en chispas
    for (const q of g.eBullets) {
      if (n++ < 140) g.particles.push(new Particle(q.x, q.y, rand(-40, 40), rand(-40, 40), 0.4, '#00F5FF', 1));
      q.dead = true;
    }
    if (to === 'survive') g.pBullets.length = 0;
    this.mech.onTrans(to, g);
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
    const a = PAT[name](this, this.k(), g);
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
    this.gRef = g; this.pl = g.player;
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.bannerT = Math.max(0, this.bannerT - dt);
    this.hpShow += (this.hp - this.hpShow) * Math.min(1, dt * 5);
    if (this.rageNew) { this.rageNew = false; if (g.sfx) g.sfx('phase'); }

    // La caja se anima hacia su tamaño objetivo (se encoge en SOBREVIVE)
    const tgt = boxFor(this.trans > 0 ? this.transTo : this.phase, W, H);
    const kk = Math.min(1, dt * (this.state === 'intro' ? 3 : 7));
    for (const key of ['x', 'y', 'w', 'h']) this.box[key] += (tgt[key] - this.box[key]) * kk;

    // Movimiento del jefe (el Leviatán se mueve solo, desde su mecánica)
    if (!this.mech.ownsMove) {
      const sway = this.def.sway * (this.phase === 'attack' && this.trans <= 0 ? 1 : 0.35);
      this.x += (W / 2 + Math.sin(this.t * 0.55) * sway - this.x) * Math.min(1, dt * 3);
      this.y += (this.homeY + Math.sin(this.t * 1.4) * 3 - this.y) * Math.min(1, dt * (this.state === 'intro' ? 1.6 : 4));
    }
    this.mech.update(dt, g);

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
    this.mech.drawBack(ctx);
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
    this.mech.drawFront(ctx);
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
    this.mech.drawFx(ctx);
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
