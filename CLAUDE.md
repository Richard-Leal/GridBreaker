# CYBER INVADERS — CLAUDE.md

Juego arcade 2D neón 8-bit: Space Invaders + roguelite (Vampire Survivors/Brotato/Isaac/Hades) + jefes estilo Undertale.
Stack: HTML5 Canvas + JavaScript vanilla (ES Modules) + Web Audio API. Sin librerías ni bundlers.
Se ejecuta con Live Server o `python -m http.server` (los ES Modules no cargan con `file://`).

## Reglas de trabajo
- Trabajar por fases; nunca todo en una respuesta (plan gratuito, 2-3 días). Escribir los archivos grandes por partes y unirlos.
- Archivos modulares pequeños. Al editar, entregar el archivo completo (o el bloque exacto) listo para pegar.
- Al final de cada sesión, entregar este CLAUDE.md actualizado.
- Todo sprite es procedural (matrices de píxeles en `sprites.js`). Cero imágenes externas. Cero archivos de audio.
- Textos en pantalla SIN tildes ni Ñ (la fuente bitmap solo tiene A-Z 0-9 y `: + - . ! / % , > ? ( ) [ ]`).

## Estado actual: FASE 3 COMPLETA (probada con simulación en Node y Chromium, ver "Pruebas")
Archivos: `index.html`, `style.css`, `sprites.js`, `audio.js`, `weapons.js`, `upgrades.js`, `entities.js`, `bosses.js`, `main.js`.
Sin cambios en la Fase 3: `index.html`, `style.css`, `weapons.js`, `upgrades.js`.
Orden de imports (sin ciclos): `sprites` <- `entities` <- `weapons` <- `upgrades`; `bosses` importa `sprites` + `entities`; `main` importa todo; `audio` es independiente.

### Correcciones de la Fase 2 (hechas en la Fase 3)
- **Daño al jugador**: se eliminó por completo el empuje de enemigos hacia arriba (`formation.oy -= 70` y la "invasión"). Ahora `hitPlayer()` crea un `ShieldPulse` (anillo neón, radio 92): borra las balas enemigas que va tocando y daña 2 (una vez) a enemigos adyacentes (no al jefe). Ya no se vacía `eBullets`. La formación deja de descender al llegar a `limitY = H - 76` (solo sigue moviéndose a los lados).
- **Escudo neón**: `Player.drawShield()` dibuja un aro pixelado + relleno tenue + 3 arcos giratorios durante toda la invulnerabilidad (1.4 s); en los últimos 0.4 s parpadea (y se vuelve amarillo). La nave ya no parpadea: siempre se ve.
- **Cristales de XP**: sin rectángulo de fondo; aura de rombo pixelado (`drawAura` en `sprites.js`, dos anillos) con pulso suave de 1 px.
- **Fondo frío**: estrellas azul/cian oscuras y tenues (`#2A3F7A`, `#1F5F8F`, `#2C7AA8`, alpha ~0.3) para no confundirse con las balas magenta/blancas.
- **4 enemigos nuevos** (`ENEMY_TYPES` en `entities.js`, sprites `kamikaze|gunner|sniper|tank`):
  | Tipo | Dónde | Patrón |
  |---|---|---|
  | Kamikaze | suelto (desde oleada 2, cada ~7 s) | baja, línea naranja punteada de aviso siguiendo al jugador 0.65 s + 0.3 s bloqueada y vibrando, embiste en vertical; no cuenta como baja si sale |
  | Artillero | en formación, fila 2 (desde oleada 4) | destello de carga 0.4 s y abanico fijo de 3 balas (±0.42 rad) |
  | Francotirador | suelto, hover arriba (desde oleada 4; 2 desde la 9) | línea de mira violeta que sigue 1 s y se bloquea 0.3 s; dispara 1 bala `snipe` rápida |
  | Tanque | suelto, lento (oleadas impares >=3; 2 desde la 8) | HP 24, `armor 0.6` (recibe 60% del daño), 2 balas `big` verticales con destello previo |

### Fase 3: Sectores y jefes
- **Sectores** (`SECTORS`, `sectorInfo(wave)` en `entities.js`): 1 sector = 5 oleadas (la 5ª es el jefe). 5 paletas de rejilla (NEON GRID, ACID NEBULA, SOLAR FORGE, CRIMSON VOID, DEEP SPECTRUM) con multiplicadores `hp`, `fire` (menor = dispara más) y `speed`; tras el 5º sector la paleta se repite con `loop` (+60% HP, -0.12 fire, +0.1 speed). `G.sector` se actualiza en `startWave`; `g.fireMul`/`g.bulletMul` llegan a los enemigos. Banner de sector (3 s) en la primera oleada de cada sector.
- **Jefes** (`bosses.js`, clase `Boss`): `new Boss(sectorIdx, wave, W, H, {hpMul})`. Índice = sector (CENTINELA, ARACNO-REINA, FORJA-X, LEVIATAN, VACIO, y vuelta). HP base 340/420/500/580/680 x `hpMul` del sector.
  - Ciclo: `intro` (3.2 s, cartel ADVERTENCIA + sirena) -> **ATACA** 15 s (caja ancha 400x124, patrones suaves, el jefe recibe daño, armas activas) -> transición 1.15 s -> **SOBREVIVE** 11-14 s (caja 164x112, armas congeladas, jefe inmune con escudo, patrones densos) -> transición -> ATACA... Al bajar de 50% de HP: FURIA (+12% dificultad).
  - **Caja de esquiva**: `boss.box` (animada); `pullIntoBox()` en `main.js` empuja la nave hacia dentro (320 px/s). Las balas de jefe (`clip`) mueren al salir de la caja.
  - **Patrones** (`ATK` en `bosses.js`; cada uno devuelve `{dur, upd, drw}` y avisa antes de actuar): `wall` (pared con hueco verde, también lateral), `rain` (lluvia dirigida con `!`), `spiral` (brazos giratorios tras anillo de carga), `ring` (anillos con hueco verde hacia el jugador), `beams` (rayos verticales con línea de aviso y texto WARNING), `sweep` (rayo barrido desde una esquina con arco de alcance punteado; refugio en el rincón opuesto), `colorwave` (bandas CIAN/NARANJA sin hueco con aviso QUIETO / MUEVETE).
  - **Reglas de color** (`Bullet.kind`): `cyan` (aro hueco) solo daña si la nave se mueve; `orange` (rombo) solo daña si está quieta (`player.moving`); `normal` magenta siempre; carriles seguros en VERDE. Núcleo 4x4 (`b.hr` = 3.5; `big` 4.8; `snipe` 3).
  - Láseres: clase interna `Laser` (aviso -> disparo -> desvanecimiento); `boss.hitsPlayer(player)` se comprueba en `main.js`.
  - Compatibilidad con armas: `x,y,w,h,dead,active,take(dmg),T.colors,T.score,T.xp,form=null` (+ `lastDmg`). `active` solo es true en ATACA. Los drones/Singularidad sí bloquean balas del jefe en ATACA (premio de build).
  - Al morir: `bossDown()` -> explosión, 14 cristales de 5 XP que vuelan a la nave, +2 vida, `SECTOR n COMPLETO` y 3.6 s hasta el siguiente sector.
- **Audio nuevo** (`audio.js`): `pulse` (pulso de escudo), `warn`, `snipe`, `snipeshot`, `bossalert` (sirena), `laserwarn`, `laser`, `charge`, `bossshot`, `phase`, `sector`, `bossdie`. Música de jefe (`setMusic(on, 'boss')`: Dm-Bb-C-A a 152 bpm con bajo en diente de sierra) que cambia en caliente.
- **Depuración** en consola: `CYBER.goto(5)` (primer jefe), `CYBER.goto(10)`, `CYBER.boss`, `CYBER.enemies`, `CYBER.eBullets`, `CYBER.player.hp = 99`, `CYBER.arsenal.add('tesla')`, `CYBER.G.pending = 1`.

### Lo que sigue funcionando (Fases 1-2)
- Canvas 100vw x 100vh, tecla `F` y botón HUD para pantalla completa. Resolución lógica entera `Z = round(min(w,h)/360)`; 1080p: Z=3, mundo 640x360.
- Nave "Interceptor": WASD/flechas, 5 HP, Modo Concentración (`Shift`/clic derecho; velocidad 150 -> 58, núcleo 4x4 visible). Auto-disparo (`Q`), `P` pausa, `M` silencio.
- Roguelike: cristales de XP con imán, cartas por rareza al subir de nivel (A/D/flechas+Enter, 1/2/3 o clic), 6 armas con evolución (pulse, shotgun, missiles, drones, tesla, singularity), modificadores Isaac (fan, bounce, pierce, explode). Ver `weapons.js` / `upgrades.js` (sin cambios).

## Arquitectura (resumen de lo nuevo)
### sprites.js
`SPRITES` añade `kamikaze, gunner, sniper, tank, boss0..boss4` (jefes a escala x3, 48x30). Nueva `drawAura(ctx,cx,cy,rx,ry,color,alpha)` (contorno de rombo pixelado).
### entities.js
`SECTORS, sectorInfo, sectorIndex, WAVES_PER_SECTOR`; `Bullet` con `kind, clip, hr, ttl`; `ShieldPulse`; `Player.moving` y `Player.drawShield`; `Formation.limitY`; `Enemy` con IA propia (`aiKamikaze, aiSniper, aiTank`), `take()` con `armor`, `drawFx(ctx)` para avisos (usa composición 'lighter'); `T.counts` = hay que eliminarlo para terminar la oleada.
### bosses.js
`Boss`, `BOSS_DEFS`, `BOSS_EVERY = 5`. API usada por `main.js`: `update(dt,g)`, `draw`, `drawBox`, `drawFx`, `drawUI(ctx,W,H)`, `hitsPlayer(p)`, `take`, `active`, `canFire`, `noWeapons`, `box`.
### main.js
`startWave(n)` decide entre formación y `Boss`; `spawnSpecial(type)`; `bossDown`; `updatePulses`; `pullIntoBox`. Orden de dibujo: fondo -> caja del jefe -> cristales -> enemigos -> armas 'under' -> jugador (con escudo) -> armas 'over' -> (lighter) avisos `drawFx`, balas, pulsos, partículas -> textos -> HUD -> UI del jefe -> overlays.

## Pruebas realizadas
- Node (DOM y AudioContext simulados, armas/mejoras reemplazadas por stubs mínimos): oleadas 1-12 sin errores; los 6 arquetipos aparecen y actúan (kamikaze embiste, francotirador apunta y dispara, tanque dispara); daño al jugador: 1 de vida, invulnerabilidad 1.4 s, pulso borra balas cercanas y respeta las lejanas, los enemigos NO suben (0 px); jefe: intro -> ATACA -> SOBREVIVE -> ATACA con caja 400 -> 164 px, armas congeladas en SOBREVIVE, nave siempre dentro de la caja; reglas cian/naranja; los 5 jefes con sus patrones, sin NaN; derrota de jefe -> oleada 11 / sector 3.
- Chromium (Playwright): capturas de oleada con enemigos nuevos, escudo + pulso, caja del jefe en SOBREVIVE; 0 errores de página.
- NO probado: sonido real, rendimiento con builds enormes (balas de jefe llegan a ~230 a la vez) y balance de HP/daño de jefes con las 6 armas reales (solo se probó con armas simuladas). Si un jefe es demasiado fácil/difícil, ajustar `hp` en `BOSS_DEFS` o la duración de fase en `phaseDur()`.

## Plan de 5 fases
1. **Núcleo jugable** (HECHA).
2. **Roguelike en partida** (HECHA).
3. **Jefes y sectores** (HECHA): jefe cada 5 oleadas, sectores de 5 oleadas con paleta y dificultad propias.
4. **Meta-progresión**: créditos al morir/derrotar jefes, árbol de habilidades permanente con nodos conectados, 4 naves desbloqueables (Interceptor, Tanque Blindado, Swarmer, Cañón de Cristal) con pasivas, menú principal, Modo Infinito, guardado completo en `localStorage`.
5. **Pulido**: balance, más enemigos/jefes/sectores, opciones (volumen, shake), rendimiento, accesibilidad (daltonismo en cian/naranja: las formas ya difieren, aro vs rombo), refactor.

## Siguiente paso (Fase 4, sesión 4)
Crear `meta.js` (créditos, árbol de habilidades, naves, guardado) y un menú principal; enganchar créditos en `gameOver()` y `bossDown()` de `main.js`; aplicar pasivas de nave al construir `Player`/`Arsenal` en `startGame()`. Probar primero con simulación en Node (hay un harness reutilizable: DOM falso con `Proxy` como contexto 2D, `window.addEventListener` capturado y `requestAnimationFrame` manual) y revisar el balance real de los jefes con las 6 armas.

## Notas / decisiones
- Alcance: Tesla nivel 1 = 210 px y Escopeta ~210 px (la nave empieza abajo y las filas superiores quedan a ~230 px).
- Partículas capadas a 700; textos flotantes a 40.
- La nave tras elegir carta tiene 0.8 s de invulnerabilidad (también muestra el escudo).
- La Singularidad atrae a todo enemigo suelto (`!e.form`), incluidos tanque, francotirador y jefe; sus IAs recalculan la posición cada frame, así que el efecto es solo un leve temblor. Si molesta, añadir una marca `pinned` en `weapons.js`.
