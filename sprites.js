// sprites.js — Sprites 8-bit procedurales (matrices de píxeles) + fuente bitmap 3x5 (Fase 3)
// Cada letra de las matrices es un color de PAL; '.' = transparente.
// Los sprites simétricos se escriben solo con su MITAD izquierda y se espejan.

export const PAL = {
  c: '#00F5FF', C: '#0088AA',            // cian eléctrico / cian oscuro
  w: '#FFFFFF',                           // blanco
  p: '#FF2A85', P: '#A8104F',            // magenta / magenta oscuro
  v: '#B400FF', V: '#6A0DAD',            // violeta
  g: '#39FF14', G: '#1E9E0A',            // verde ácido
  y: '#FFE600', o: '#FF8A00',            // amarillo / naranja
  b: '#2A7BFF', B: '#1A3FA0',            // azul
};

// ---------- utilidades de construcción ----------
const mirror = (half, odd) =>
  half.map(r => r + [...r].reverse().slice(odd ? 1 : 0).join(''));

function bake(rows, scale) {
  const h = rows.length, w = rows[0].length;
  const cv = document.createElement('canvas');
  cv.width = w * scale; cv.height = h * scale;
  const g = cv.getContext('2d');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = PAL[rows[y][x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return cv;
}

// Silueta blanca (para el flash de daño)
function silhouette(cv) {
  const f = document.createElement('canvas');
  f.width = cv.width; f.height = cv.height;
  const g = f.getContext('2d');
  g.drawImage(cv, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, f.width, f.height);
  return f;
}

// sym: espejar mitad izquierda · odd: la columna central es única (ancho impar)
function sprite(frames, { sym = true, odd = false, scale = 2 } = {}) {
  const cvs = frames.map(f => bake(sym ? mirror(f, odd) : f, scale));
  return { frames: cvs, flash: cvs.map(silhouette), w: cvs[0].width, h: cvs[0].height };
}

// Icono 7x7 sin espejo (se dibuja a 14x14; en las cartas se amplía x2)
const ico = rows => sprite([rows], { sym: false });

// ---------- SPRITES ----------
export const SPRITES = {
  // Nave aliada "Interceptor" (12x11 px de sprite, x2)
  player: sprite([[
    '.....c',
    '.....w',
    '....cc',
    '...ccC',
    '...cvv',
    '..ccvv',
    '.cccCc',
    'cccCCc',
    'ccC.cC',
    'cC...C',
    'C.....',
  ]]),

  // Invasor clásico (verde ácido) — 11x8, 2 frames
  crab: sprite([
    ['..g...', '...g..', '..gggg', '.ggpgg', 'gggggg', 'g.gggg', 'g.g...', '...gg.'],
    ['..g...', 'g..g..', 'g.gggg', 'gggpgg', 'gggggg', '.ggggg', '..g...', '.g....'],
  ], { odd: true }),

  // Araña magenta (dispara abanicos dirigidos) — 12x7, 2 frames
  spider: sprite([
    ['...ppp', '..pppp', '.ppgpp', '.pppvp', 'ppppPP', 'p.pP..', 'p.p...'],
    ['...ppp', '..pppp', '.ppgpp', '.pppvp', 'ppppPP', '.pP.p.', 'p.p..p'],
  ]),

  // Avispa azul (se lanza en picado) — 10x7, 2 frames
  wasp: sprite([
    ['c...b', 'cb.bb', '.bbbc', '..bgb', '..bbb', '...bb', '....b'],
    ['.....', '.c.bb', 'cbbbc', '.bbgb', '..bbb', '...bb', '....b'],
  ]),

  // Corazón del HUD — 7x6 (sin espejo)
  heart: sprite([[
    '.pp.pp.',
    'pwppppp',
    'ppppppp',
    '.ppppp.',
    '..ppp..',
    '...p...',
  ]], { sym: false }),

  // ----- Fase 2 -----
  // Cristales de XP (3x5 px de sprite, x2): azul = poco, verde = medio, amarillo = mucho
  crystalB: sprite([['.w', 'bw', 'bb', 'Bb', '.B']], { odd: true }),
  crystalG: sprite([['.w', 'gw', 'gg', 'Gg', '.G']], { odd: true }),
  crystalY: sprite([['.w', 'yw', 'yy', 'oy', '.o']], { odd: true }),

  // Dron orbital (5x5 px de sprite, x2)
  drone: sprite([['..c', '.cw', 'cww', '.cC', '..C']], { odd: true }),

  // Iconos de armas, modificadores y estadísticas (cartas + HUD)
  ico_pulse: ico(['.c...c.', 'cwc.cwc', '.w...w.', '.c...c.', '.c...c.', '.C...C.', '.C...C.']),
  ico_shotgun: ico(['y..y..y', '.y.y.y.', '..yyy..', '...y...', '...o...', '..ooo..', '...o...']),
  ico_missiles: ico(['...w...', '..www..', '..ppp..', '..pwp..', '..ppp..', '.o.o.o.', '..y.y..']),
  ico_drones: ico(['..ccc..', '.c...c.', 'c..w..c', 'c.www.c', 'c..w..c', '.c...c.', '..ccc..']),
  ico_tesla: ico(['....yy.', '...yy..', '..yy...', '.yyyyy.', '...yy..', '..yy...', '.y.....']),
  ico_singularity: ico(['..vvv..', '.v...v.', 'v.vvv.v', 'v.vwv.v', 'v.vvv.v', '.v...v.', '..vvv..']),
  ico_fan: ico(['c..c..c', '.c.c.c.', '..ccc..', '...c...', '...w...', '...w...', '.......']),
  ico_bounce: ico(['c.....c', '.c...c.', '..c.c..', '...c...', '...w...', '.......', 'ccccccc']),
  ico_pierce: ico(['...w...', '..www..', '.wwwww.', '...p...', 'ppppppp', '...p...', '...p...']),
  ico_explode: ico(['o..y..o', '.o.y.o.', '..oyo..', 'yyywyyy', '..oyo..', '.o.y.o.', 'o..y..o']),
  ico_stat: ico(['...g...', '...g...', '...g...', 'ggggggg', '...g...', '...g...', '...g...']),
  ico_magnet: ico(['p.....p', 'p.....p', 'w.....w', 'b.....b', 'bb...bb', '.bbbbb.', '..bbb..']),

  // ----- Fase 3: nuevos enemigos (colores propios para no confundirse con las balas magenta) -----
  // Kamikaze naranja: dardo con aletas (avisa y embiste hacia abajo) — 10x7, 2 frames
  kamikaze: sprite([
    ['o...o', 'oo.oo', '.oooy', '..ooy', '..opw', '...pw', '....p'],
    ['o...o', 'oo.oo', '.oooy', '..ooy', '..opw', '...ow', '.....'],
  ]),
  // Artillero azul: torreta con 3 cañones (abanico de 3 balas) — 12x7, 2 frames
  gunner: sprite([
    ['.b..bb', '.b.bbc', 'bbbbbb', 'bBbbcw', 'bbbbbb', '.Bb.Bb', '.B...B'],
    ['.b..bb', '.b.bbc', 'bbbbbb', 'bBbbcw', 'bbbbbb', 'B.b.Bb', 'B....B'],
  ]),
  // Francotirador violeta: esbelto, con ojo amarillo (traza línea de mira) — 8x9, 2 frames
  sniper: sprite([
    ['...v', '...w', '..vv', '.vvy', '.vVy', '.vvv', '..vv', '..V.', '..V.'],
    ['...v', '...w', '..vv', '.vvp', '.vVp', '.vvv', '..vv', '..V.', '..V.'],
  ]),
  // Tanque verde oscuro: lento, mucho HP y blindaje — 12x8, 2 frames
  tank: sprite([
    ['..GGGG', '.GGgGG', 'GGGgwG', 'GBBBBB', 'GBGGGG', 'GGGGGG', 'oGGGGG', 'oo.GGG'],
    ['..GGGG', '.GGgGG', 'GGGgwG', 'GBBBBB', 'GBGGGG', 'GGGGGG', 'GoGGGG', 'oo.GGG'],
  ]),

  // ----- Fase 3: jefes (escala x3, 16x10 px de sprite -> 48x30) -----
  // 0 CENTINELA: casco azul con ojo magenta
  boss0: sprite([
    ['.......w', '.....bbb', '...bbbbb', '..bbBbbb', '.bbBBbpp', 'bbbbbppw', 'bBbbbppp', 'bB.bbbbb', 'b..bB.bb', '.....B.B'],
    ['.......w', '.....bbb', '...bbbbb', '..bbBbbb', '.bbBBbpp', 'bbbbbppw', 'bBbbbppp', 'bB.bbbbb', 'b..bB.bb', '....B.B.'],
  ], { scale: 3 }),
  // 1 ARACNO-REINA: araña magenta con ojo verde
  boss1: sprite([
    ['..p.....', '.pp..ppp', 'pp.ppppp', 'p.ppPPpp', '..ppggpp', '.pppgwpp', 'pp.ppppp', 'p..pPppP', 'p...p..p', '.......p'],
    ['..p.....', '.pp..ppp', 'pp.ppppp', 'p.ppPPpp', '..ppggpp', '.pppgwpp', 'pp.ppppp', '.p.pPppP', '.p..p..p', 'p......p'],
  ], { scale: 3 }),
  // 2 FORJA-X: mecha naranja con núcleo magenta
  boss2: sprite([
    ['..oooooo', '.oyyyyyy', 'oyoooooo', 'oooPPPPP', 'oooPwwpp', 'oyoPppPP', 'ooooooyo', '.oo.oooo', '.o...o.o', 'oo....oo'],
    ['..oooooo', '.oyyyyyy', 'oyoooooo', 'oooPPPPP', 'oooPwwpp', 'oyoPppPP', 'ooooooyo', '.oo.oooo', 'o....o.o', '.oo....o'],
  ], { scale: 3 }),
  // 3 LEVIATAN: bestia violeta con ojo cian
  boss3: sprite([
    ['......vv', '....vvvv', '..vvvVvv', '.vvVVvcc', 'vvvVvccw', 'vvVvvcww', 'VvvvvVvv', '.VvvvvVv', '..V.VV.V', '....V...'],
    ['......vv', '....vvvv', '..vvvVvv', '.vvVVvcc', 'vvvVvccw', 'vvVvvcww', 'VvvvvVvv', '.VvvvvVv', '.V..VV.V', '...V....'],
  ], { scale: 3 }),
  // 4 VACIO: entidad violeta con núcleo blanco/magenta
  boss4: sprite([
    ['.....vvv', '...vvVVV', '..vVVVww', '.vVVwwpp', 'vVVwpppp', 'vVVwppwp', 'vVVVwwww', '.vVVVVVV', '..v..vVV', '.......v'],
    ['.....vvv', '...vvVVV', '..vVVVww', '.vVVwwpp', 'vVVwpppp', 'vVVwppwp', 'vVVVwwww', '.vVVVVVV', '.v..vVVV', '......vV'],
  ], { scale: 3 }),
};

// Aura pixelada en forma de rombo (se dibuja con globalCompositeOperation = 'lighter').
// rx/ry = semiejes del rombo en píxeles; deja globalAlpha modificado: restablecer después.
export function drawAura(ctx, cx, cy, rx, ry, color, alpha) {
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let dy = -ry; dy <= ry; dy++) {
    const hw = Math.round(rx * (1 - Math.abs(dy) / ry));
    ctx.fillRect(cx - hw, cy + dy, 1, 1);
    if (hw > 0) ctx.fillRect(cx + hw, cy + dy, 1, 1);
  }
}

// ---------- FUENTE BITMAP 3x5 ----------
// 15 caracteres por glifo (3 columnas x 5 filas, fila por fila)
const FONT = {
  ' ': '000000000000000',
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111',
  '3': '111001111001111', '4': '101101111001001', '5': '111100111001111',
  '6': '111100111101111', '7': '111001010010010', '8': '111101111101111',
  '9': '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011',
  D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111',
  J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101111011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111',
  V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  ':': '000010000010000', '+': '000010111010000', '-': '000000111000000',
  '.': '000000000000010', '!': '010010010000010', '/': '001001010100100',
  // Fase 2
  '%': '101001010100101', ',': '000000000010100', '>': '100010001010100',
  '?': '111001010000010', '(': '010100100100010', ')': '010001001001010',
  '[': '110100100100110', ']': '011001001001011',
};
export const FONT_DATA = FONT;

export function textWidth(text, scale = 1) {
  return String(text).length * 4 * scale - scale;
}

// Dibuja texto pixelado. opts: scale, color, shadow (color), align: left|center|right
export function drawText(ctx, text, x, y, { scale = 1, color = '#FFFFFF', shadow = null, align = 'left' } = {}) {
  text = String(text).toUpperCase();
  const w = textWidth(text, scale);
  if (align === 'center') x -= Math.round(w / 2);
  else if (align === 'right') x -= w;
  x = Math.round(x); y = Math.round(y);

  const pass = (col, ox, oy) => {
    ctx.fillStyle = col;
    for (let i = 0; i < text.length; i++) {
      const g = FONT[text[i]];
      if (!g) continue;
      const bx = x + i * 4 * scale + ox;
      for (let k = 0; k < 15; k++) {
        if (g[k] === '1') ctx.fillRect(bx + (k % 3) * scale, y + oy + Math.floor(k / 3) * scale, scale, scale);
      }
    }
  };
  if (shadow) pass(shadow, scale, scale);
  pass(color, 0, 0);
}
