// upgrades.js — Cartas de mejora por rareza (Común, Rara, Épica, Legendaria) + registro de perks para el inventario de pausa
// buildPool(player, arsenal) -> todas las cartas ofrecibles ahora
// getChoices(player, arsenal, n, level) -> n cartas distintas (con rareza tirada al azar)
// recordPerk(lista, carta) / describePerk(entrada) -> inventario de mejoras obtenidas (menú de pausa)
// Carta = { group, rarity, tag, name, icon, lines, apply(player, arsenal) }
// (los textos no llevan tildes ni Ñ: la fuente bitmap solo tiene A-Z 0-9 : + - . ! / % , > ? ( ) )

import { WEAPONS, WEAPON_IDS, MAX_LEVEL } from './weapons.js';

export const RARITY = {
  common:    { name: 'COMUN',      color: '#C8D0E0', dark: '#3A4256' },
  rare:      { name: 'RARA',       color: '#2A7BFF', dark: '#14346E' },
  epic:      { name: 'EPICA',      color: '#B400FF', dark: '#4A0A6E' },
  legendary: { name: 'LEGENDARIA', color: '#FFE600', dark: '#6E6200' },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

// Estadísticas: 4 valores por familia (uno por rareza)
const STATS = [
  { id: 'dmg',    icon: 'explode',     name: 'DANO',              v: [10, 18, 30, 50],  text: v => `+${v}% DANO A TODAS LAS ARMAS`,              apply: (p, v) => { p.dmgMul += v / 100; } },
  { id: 'rate',   icon: 'pulse',       name: 'CADENCIA',          v: [8, 15, 25, 40],   text: v => `+${v}% VELOCIDAD DE DISPARO Y RECARGA`,      apply: (p, v) => { p.rateMul += v / 100; } },
  { id: 'speed',  icon: 'tesla',       name: 'PROPULSORES',       v: [8, 14, 22, 35],   text: v => `+${v}% VELOCIDAD DE LA NAVE`,                apply: (p, v) => { p.speedMul += v / 100; } },
  { id: 'magnet', icon: 'magnet',      name: 'IMAN DE CRISTALES', v: [25, 45, 70, 120], text: v => `+${v} DE ALCANCE PARA ATRAER CRISTALES`,     apply: (p, v) => { p.magnet += v; } },
  { id: 'area',   icon: 'singularity', name: 'AREA DE EFECTO',    v: [10, 20, 35, 55],  text: v => `+${v}% AREA DE EXPLOSIONES Y VORTICES`,      apply: (p, v) => { p.areaMul += v / 100; } },
  { id: 'xp',     icon: 'stat',        name: 'SINTONIA XP',       v: [10, 20, 35, 60],  text: v => `+${v}% EXPERIENCIA GANADA`,                  apply: (p, v) => { p.xpMul += v / 100; } },
];

// Vida: efecto distinto por rareza
const HP = [
  { text: 'RECUPERA 1 VIDA',              ok: p => p.hp < p.maxHp, apply: p => p.heal(1) },
  { text: '+1 VIDA MAXIMA Y CURA 1',      ok: p => p.maxHp < 12,   apply: p => { p.maxHp += 1; p.heal(1); } },
  { text: '+2 VIDA MAXIMA Y CURA 2',      ok: p => p.maxHp < 11,   apply: p => { p.maxHp += 2; p.heal(2); } },
  { text: '+3 VIDA MAXIMA Y CURA TOTAL',  ok: p => p.maxHp < 10,   apply: p => { p.maxHp += 3; p.hp = p.maxHp; } },
];

// Modificadores de proyectiles estilo Isaac (hasta 3 acumulaciones; la rareza sube con cada una)
const MODS = [
  { id: 'fan',     icon: 'fan',     name: 'ABANICO',     texts: ['+2 BALAS EN ABANICO POR DISPARO (45% DANO)', '+4 BALAS EN ABANICO POR DISPARO', '+6 BALAS EN ABANICO POR DISPARO'] },
  { id: 'bounce',  icon: 'bounce',  name: 'REBOTE',      texts: ['LAS BALAS REBOTAN 1 VEZ EN LOS BORDES', 'LAS BALAS REBOTAN 2 VECES', 'LAS BALAS REBOTAN 3 VECES'] },
  { id: 'pierce',  icon: 'pierce',  name: 'PERFORACION', texts: ['LAS BALAS ATRAVIESAN 1 ENEMIGO', 'LAS BALAS ATRAVIESAN 2 ENEMIGOS', 'LAS BALAS ATRAVIESAN 3 ENEMIGOS'] },
  { id: 'explode', icon: 'explode', name: 'EXPLOSION',   texts: ['LAS BALAS EXPLOTAN AL IMPACTO', 'EXPLOSION MAYOR AL IMPACTO', 'EXPLOSION DEVASTADORA AL IMPACTO'] },
];
const MOD_RARITY = ['rare', 'epic', 'legendary'];

export function buildPool(p, ar) {
  const pool = [];

  RARITY_ORDER.forEach((r, ri) => {
    for (const f of STATS) {
      pool.push({ group: 'stat:' + f.id, rarity: r, tag: 'ESTADISTICA', name: f.name, icon: f.icon, lines: f.text(f.v[ri]), apply: pl => f.apply(pl, f.v[ri]) });
    }
    const h = HP[ri];
    if (h.ok(p)) pool.push({ group: 'stat:hp', rarity: r, tag: 'ESTADISTICA', name: 'REPARACION', icon: 'heart', lines: h.text, apply: pl => h.apply(pl) });
  });

  for (const m of MODS) {
    const n = p.mods[m.id];
    if (n < 3) {
      pool.push({ group: 'mod:' + m.id, rarity: MOD_RARITY[n], tag: 'MODIFICADOR NIV ' + (n + 1), name: m.name, icon: m.icon, lines: m.texts[n], apply: pl => { pl.mods[m.id]++; } });
    }
  }

  for (const id of WEAPON_IDS) {
    const d = WEAPONS[id], w = ar.get(id);
    if (!w) {
      pool.push({ group: 'weapon:' + id, rarity: 'rare', tag: 'NUEVA ARMA', name: d.name, icon: d.icon, lines: d.text[0], apply: (pl, a) => a.add(id) });
    } else if (w.evolved) {
      continue;
    } else if (w.lvl >= MAX_LEVEL) {
      pool.push({ group: 'weapon:' + id, rarity: 'legendary', tag: 'EVOLUCION', name: d.evo, icon: d.icon, lines: d.evoText, apply: (pl, a) => a.evolve(id) });
    } else {
      const next = w.lvl + 1;
      pool.push({ group: 'weapon:' + id, rarity: next <= 3 ? 'common' : next === 4 ? 'rare' : 'epic', tag: 'MEJORA NIV ' + next, name: d.name, icon: d.icon, lines: d.text[w.lvl], apply: (pl, a) => a.add(id) });
    }
  }
  return pool;
}

// Probabilidad de rareza: las épicas y legendarias se vuelven más comunes al subir de nivel
function rollRarity(level) {
  const wts = [Math.max(30, 60 - level * 1.5), 28 + level * 0.7, Math.min(22, 8 + level * 0.6), Math.min(8, 2 + level * 0.15)];
  let r = Math.random() * wts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < wts.length; i++) { r -= wts[i]; if (r <= 0) return RARITY_ORDER[i]; }
  return 'common';
}

const pick = arr => arr[(Math.random() * arr.length) | 0];

export function getChoices(p, ar, n = 3, level = 1) {
  const pool = buildPool(p, ar), picks = [];
  const evos = pool.filter(c => c.tag === 'EVOLUCION');
  if (evos.length) picks.push(pick(evos)); // la evolución disponible siempre se ofrece

  while (picks.length < n) {
    const r = RARITY_ORDER.indexOf(rollRarity(level));
    const free = c => !picks.some(q => q.group === c.group);
    let cand = pool.filter(c => c.rarity === RARITY_ORDER[r] && free(c));
    for (let k = r - 1; !cand.length && k >= 0; k--) cand = pool.filter(c => c.rarity === RARITY_ORDER[k] && free(c));
    for (let k = r + 1; !cand.length && k < 4; k++) cand = pool.filter(c => c.rarity === RARITY_ORDER[k] && free(c));
    if (!cand.length) break;
    picks.push(pick(cand));
  }
  // Mezclar para que la evolución no quede siempre a la izquierda
  for (let i = picks.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [picks[i], picks[j]] = [picks[j], picks[i]]; }
  return picks;
}

// =====================================================================
// INVENTARIO DE PERKS (menú de pausa)
// Se registra cada carta elegida que NO sea de arma (las armas ya se listan con su nivel/evolución en Arsenal).
// Las cartas de la misma familia se agrupan: entrada = { group, name, icon, tag, rarity, count, lines[], cumulative }
//  - estadísticas: se suman, así que se muestran todas las líneas
//  - modificadores (mod:*): cada carta reemplaza a la anterior, así que se muestra solo la última
// =====================================================================
export function recordPerk(list, c) {
  if (!c || !c.group || c.group.startsWith('weapon:')) return null;
  let e = list.find(q => q.group === c.group);
  if (!e) {
    e = { group: c.group, name: c.name, icon: c.icon, tag: c.tag, rarity: c.rarity, count: 0, lines: [], cumulative: c.group.startsWith('mod:') };
    list.push(e);
  }
  e.count++; e.tag = c.tag; e.lines.push(c.lines);
  if (RARITY_ORDER.indexOf(c.rarity) > RARITY_ORDER.indexOf(e.rarity)) e.rarity = c.rarity;
  return e;
}

export function describePerk(e) {
  return e.cumulative ? [e.lines[e.lines.length - 1]] : e.lines.slice();
}
