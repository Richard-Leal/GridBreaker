# GRIDBREAKER — CLAUDE.md  (antes CYBER INVADERS)

Juego arcade 2D neón 8-bit: Space Invaders + roguelite (Vampire Survivors/Brotato/Isaac/Hades) + jefes estilo Undertale.
Stack: HTML5 Canvas + JavaScript vanilla (ES Modules) + Web Audio API. Sin librerías ni bundlers.
Se ejecuta con Live Server o `python -m http.server` (los ES Modules no cargan con `file://`).

## Reglas de trabajo
- Trabajar por fases; nunca todo en una respuesta (plan gratuito, 2-3 días). Escribir los archivos grandes por partes y unirlos.
- Archivos modulares pequeños. Al editar, entregar el archivo completo (o el bloque exacto) listo para pegar.
- Al final de cada sesión, entregar este CLAUDE.md actualizado.
- Todo sprite es procedural (matrices de píxeles en `sprites.js`). Cero imágenes externas. Cero archivos de audio.
- Textos en pantalla SIN tildes ni Ñ (la fuente bitmap solo tiene A-Z 0-9 y `: + - . ! / % , > ? ( ) [ ]`).
- Si el usuario pide no ejecutar simulaciones en Node, no se hacen (ahorro de contexto).

## Estado actual: FASE 3 CERRADA (balance de oleadas + 5 jefes únicos) + MEJORAS PARTE 1 (renombre a GRIDBREAKER). Partes 1 y 2 NO probadas en ejecución (sin simulación por petición del usuario)
Archivos: `index.html`, `style.css`, `sprites.js`, `audio.js`, `weapons.js`, `upgrades.js`, `entities.js`, `bosses.js`, `main.js`.
Orden de imports (sin ciclos): `sprites` <- `entities` <- `weapons` <- `upgrades`; `bosses` importa `sprites` + `entities`; `main` importa todo; `audio` es independiente.

### Cierre de Fase 3 / Parte 2: balance y jefes únicos
Tocados: `entities.js` (HP de enemigos) y `bosses.js` (reescrito). `main.js` NO cambió (API del jefe intacta).
- **HP de enemigos normales** (`entities.js`): base `crab 4 · spider 8 · wasp 3 · kamikaze 14 · gunner 16 · sniper 24 · tank 56` (antes 3/5/2/2/7/5/24). Además `waveHpFactor(wave)` = +10% por oleada (x1.0 en la 1 -> x1.9 en la 10, tope en la 10); se aplica una sola vez en el primer `Enemy.update` (la oleada solo se conoce ahí). Se suma al multiplicador `hp` del sector. Objetivo: que Kamikaze (aviso 0.95 s + embestida), Francotirador (1.5-3 s + 1.3 s de apuntado), Artillero y Tanque lleguen a mostrar su ataque.
- **HP de jefes** (`BOSS_DEFS.hp`, antes del multiplicador del sector; el comentario de cabecera de `bosses.js` tiene la tabla): CENTINELA 1100 · ARACNO-REINA 1700 · FORJA-X 2300 (pool: cuerpo 60% + 2 torretas 20% c/u, `bodyShare`) · LEVIATAN 2600 · VACIO 3100. Se calcularon con un DPS efectivo estimado (50/85/130/180/240 al llegar a cada jefe) y ~25 s de ventana ATACA => pelea total ~38-48 s (ciclo 15 s ATACA + 1.15 + 11-14 s SOBREVIVE + 1.15 + ATACA). Son estimaciones SIN probar: ajustar solo `hp` si salen cortos/largos.
- **Arquitectura nueva de `bosses.js`**: cada jefe tiene una *mecánica* (`MECH`: `mechOrbit|mechBrood|mechForge|mechWorm|mechVoid`) con interfaz `update, drawBack, drawFront, drawFx, hits(p), filter(dmg), onTrans, onDeath, ownsMove, kBonus` y una lista propia de patrones (`PAT`, sin patrones compartidos; `BOSS_DEFS.atk/sur`). Las partes del jefe (orbes, nidos, torretas, segmentos) se resuelven dentro de `bosses.js` con `scanParts(g, dt, partes, cb)`, que barre `g.pBullets` ANTES de que `main.js` compruebe colisiones (consume la bala; respeta perforación salvo bloqueo duro). Regla: un jefe nunca muere dentro de `scanParts`; la muerte siempre entra por `Boss.take()` para que `main.js` ejecute `bossDown()` (por eso `chip()` deja al Leviatán en 1 de vida mínimo). `Boss.pool` = vida total, `maxHp` = barra del jefe.
- **CENTINELA** — escudos orbitales: 6 orbes (anillo interior horario r30, exterior antihorario r52) que bloquean SIEMPRE los disparos del jugador (también perforantes; tesla/drones/misiles guiados los esquivan por ir directos al cuerpo). Patrones: `orbfire` (los orbes parpadean y disparan por turnos; en SOBREVIVE abanico de 3), `sentry` (ráfagas de 5 con anillo de carga), `nova` (orbes se contraen y estallan en abanicos radiales), `lance` (rayo apuntado con WARNING; solo SOBREVIVE).
- **ARACNO-REINA** — nidos + telarañas: `brood` invoca 1-2 nidos (máx. 4, HP ~1.2% de la vida del jefe) que disparan solos; se destruyen solo en ATACA y cada nido vivo reduce el daño recibido por la reina un 15% (tope 45%, `filter`). `fangs` (3 ráfagas; en la última disparan también los nidos), `weave` (3-4 hebras láser fijas de arriba abajo, sin cruzarse, 5.5 s; en ATACA + una hebra horizontal; máx. 4 láseres a la vez).
- **FORJA-X** — 2 torretas independientes (a ±74 px, 20% del pool c/u) con ataque propio: izquierda = ráfagas apuntadas de 3, derecha = chorro barrido en abanico. Cada torreta recibe daño solo por balas que la tocan; el daño sin posición (tesla, drones, explosiones, balas al cuerpo) se desvía a la torreta viva más cercana a la nave (`filter`) y solo con ambas destruidas llega al cuerpo ("NUCLEO EXPUESTO", +12% de dificultad por torreta caída). Patrones del cuerpo: `vents` (columnas de fuego con WARNING), `slag` (bandas NARANJA: muévete), `quench` (bandas alternas CIAN/NARANJA, solo SOBREVIVE).
- **LEVIATAN** — gusano de 13 segmentos que persigue un punto móvil (serpentea) o una ruta de zambullida (`queue`). Golpear segmentos daña al jefe al 60%; la cabeza al 100%. El contacto con cabeza/segmentos hiere (`hits`). Patrones: `spit` (abanicos desde la cabeza), `breach` (baja por una columna marcada, atraviesa la caja, da la vuelta y sube por otra), `tide` (cruza la caja en horizontal a una altura marcada; solo SOBREVIVE), `ink` (los segmentos superiores sueltan balas). `breach`/`tide` no se lanzan si el gusano ya está en una ruta (`busy()`).
- **VACIO** — gravedad + portales: `gravwell` (pozo que ATRAE o REPELE a la nave ~40 px/s, menos que la velocidad en modo concentración 58; llueven balas convergentes/divergentes), `flip` (el pozo alterna atrae/repele cada 1.4 s; solo SOBREVIVE), `portals` (par de portales 8 s: toda bala hostil que entra por uno sale por el otro apuntando al jugador; las balas del jugador salen apuntando al jefe; el jefe dispara a los portales), `collapse` (anillo elíptico que converge al centro con 2 carriles opuestos libres marcados en VERDE).
- Los jefes ya NO comparten patrones: el antiguo `ATK` (wall, rain, spiral, ring, beams, sweep, colorwave) quedó eliminado.

### Mejoras Parte 1 (sesión anterior)
Tocados: `index.html`, `entities.js`, `weapons.js`, `upgrades.js`, `main.js`, `CLAUDE.md`. Sin cambios: `style.css`, `sprites.js`, `audio.js`, `bosses.js`.
1. **Renombre**: título del navegador (`<title>` y `document.title`), aviso de `file://` y pantalla de inicio ahora dicen GRIDBREAKER (títulos "GRID" cian + "BREAKER" magenta). Las claves de `localStorage` (`cyberInvaders.best`, `cyberInvaders.muted`) y el objeto de depuración `window.CYBER` se conservan a propósito para no perder récord ni romper atajos.
2. **Cristales de XP** (`entities.js`): imán base del jugador 46 -> **95 px** (`Player.magnet`). `XpCrystal` ya no cae: tras el salto inicial deriva con un vaivén suave (seno/coseno) y se empuja suavemente hacia arriba si queda a menos de 44 px del borde inferior (`CRYSTAL_BOTTOM`), nunca bajo el HUD (`CRYSTAL_MIN_Y = 30`). Si pasan **3.5 s** (`CRYSTAL_AUTO_PULL`, exportada) sin recogerse, `pull = true` y vuela hacia la nave; una vez atraído no se suelta.
3. **Screen shake controlado** (`main.js`, `weapons.js`): solo hay 3 fuentes — recibir daño (`SHAKE_HIT = 5`, incluye la muerte de la nave), implosión de la Singularidad evolucionada (`SHAKE_SINGULARITY = 3`, `blast(x,y,r,dmg,skip,shake=true)` desde `weapons.js`) y muerte de jefe (`SHAKE_BOSS = 6`). Tope acumulable `SHAKE_MAX = 6`. Se eliminó el shake de muertes normales, misiles, balas explosivas y perforación (`blast` ya no sacude por defecto).
4. **Pausa con inventario** (`P`/`Escape`): panel con ARMAS (casilla con icono + `L<nivel>` o `EVO`) y MEJORAS Y MODIFICADORES (icono + `X<n>` si se tomó varias veces, color por rareza). Detalle abajo del elemento resaltado: con mouse (hover/clic) o teclado (A/D o flechas izq/der recorren; arriba/abajo saltan entre Armas y Mejoras). Armas: descripción base + lo que dio el nivel actual (o texto de evolución). Perks: todas las líneas acumuladas (estadísticas) o solo la última (modificadores `mod:*`, que se reemplazan).
   - `upgrades.js`: `recordPerk(lista, carta)` agrupa por `group` (ignora cartas `weapon:*`, ya visibles en el arsenal) y `describePerk(entrada)`. `G.perks` se reinicia en `startGame()`; `pickCard()` llama a `recordPerk`.
   - `main.js`: `pauseItems()`, `pauseLayout()`, `pauseTileAt()`, `pauseNavKey()`, `drawPause()`; `G.psel` = elemento resaltado.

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
- **Jefes** (`bosses.js`, clase `Boss`): `new Boss(sectorIdx, wave, W, H, {hpMul})`. Índice = sector (CENTINELA, ARACNO-REINA, FORJA-X, LEVIATAN, VACIO, y vuelta). HP base (OBSOLETO 340/420/500/580/680): ahora 1100/1700/2300/2600/3100 x `hpMul` del sector (ver Parte 2).
  - Ciclo: `intro` (3.2 s, cartel ADVERTENCIA + sirena) -> **ATACA** 15 s (caja ancha 400x124, patrones suaves, el jefe recibe daño, armas activas) -> transición 1.15 s -> **SOBREVIVE** 11-14 s (caja 164x112, armas congeladas, jefe inmune con escudo, patrones densos) -> transición -> ATACA... Al bajar de 50% de HP: FURIA (+12% dificultad).
  - **Caja de esquiva**: `boss.box` (animada); `pullIntoBox()` en `main.js` empuja la nave hacia dentro (320 px/s). Las balas de jefe (`clip`) mueren al salir de la caja.
  - **[OBSOLETO: ver "Cierre de Fase 3 / Parte 2"; los patrones compartidos ya no existen]** **Patrones** (`ATK` en `bosses.js`; cada uno devuelve `{dur, upd, drw}` y avisa antes de actuar): `wall` (pared con hueco verde, también lateral), `rain` (lluvia dirigida con `!`), `spiral` (brazos giratorios tras anillo de carga), `ring` (anillos con hueco verde hacia el jugador), `beams` (rayos verticales con línea de aviso y texto WARNING), `sweep` (rayo barrido desde una esquina con arco de alcance punteado; refugio en el rincón opuesto), `colorwave` (bandas CIAN/NARANJA sin hueco con aviso QUIETO / MUEVETE).
  - **Reglas de color** (`Bullet.kind`): `cyan` (aro hueco) solo daña si la nave se mueve; `orange` (rombo) solo daña si está quieta (`player.moving`); `normal` magenta siempre; carriles seguros en VERDE. Núcleo 4x4 (`b.hr` = 3.5; `big` 4.8; `snipe` 3).
  - Láseres: clase interna `Laser` (aviso -> disparo -> desvanecimiento); `boss.hitsPlayer(player)` se comprueba en `main.js`.
  - Compatibilidad con armas: `x,y,w,h,dead,active,take(dmg),T.colors,T.score,T.xp,form=null` (+ `lastDmg`). `active` solo es true en ATACA. Los drones/Singularidad sí bloquean balas del jefe en ATACA (premio de build).
  - Al morir: `bossDown()` -> explosión, 14 cristales de 5 XP que vuelan a la nave, +2 vida, `SECTOR n COMPLETO` y 3.6 s hasta el siguiente sector.
- **Audio nuevo** (`audio.js`): `pulse` (pulso de escudo), `warn`, `snipe`, `snipeshot`, `bossalert` (sirena), `laserwarn`, `laser`, `charge`, `bossshot`, `phase`, `sector`, `bossdie`. Música de jefe (`setMusic(on, 'boss')`: Dm-Bb-C-A a 152 bpm con bajo en diente de sierra) que cambia en caliente.
- **Depuración** en consola: `CYBER.goto(5)` (primer jefe), `CYBER.goto(10)`, `CYBER.boss`, `CYBER.enemies`, `CYBER.eBullets`, `CYBER.player.hp = 99`, `CYBER.arsenal.add('tesla')`, `CYBER.G.pending = 1`.

### Lo que sigue funcionando (Fases 1-2)
- Canvas 100vw x 100vh, tecla `F` y botón HUD para pantalla completa. Resolución lógica entera `Z = round(min(w,h)/360)`; 1080p: Z=3, mundo 640x360.
- Nave "Interceptor": WASD/flechas, 5 HP, Modo Concentración (`Shift`/clic derecho; velocidad 150 -> 58, núcleo 4x4 visible). Auto-disparo (`Q`), `P` pausa, `M` silencio.
- Roguelike: cristales de XP con imán, cartas por rareza al subir de nivel (A/D/flechas+Enter, 1/2/3 o clic), 6 armas con evolución (pulse, shotgun, missiles, drones, tesla, singularity), modificadores Isaac (fan, bounce, pierce, explode). Ver `weapons.js` / `upgrades.js`.

## Arquitectura (resumen)
### sprites.js
`SPRITES` incluye `kamikaze, gunner, sniper, tank, boss0..boss4` (jefes a escala x3, 48x30). `drawAura(ctx,cx,cy,rx,ry,color,alpha)` (contorno de rombo pixelado). Fuente bitmap 3x5.
### entities.js
`SECTORS, sectorInfo, sectorIndex, WAVES_PER_SECTOR`; `Bullet` con `kind, clip, hr, ttl`; `ShieldPulse`; `Player.moving`, `Player.drawShield`, `Player.magnet = 95`; `XpCrystal` (flotante + `CRYSTAL_AUTO_PULL`); `Formation.limitY`; `Enemy` con IA propia (`aiKamikaze, aiSniper, aiTank`), `take()` con `armor`, `drawFx(ctx)`; `T.counts` = hay que eliminarlo para terminar la oleada.
### weapons.js / upgrades.js
Armas con `update(w, dt, c)`; contexto `c = { player, enemies, eBullets, pBullets, particles, W, H, time, firing, hurt, blast, sfx }`. `blast(x, y, r, dmg, skip, shake)`: solo la implosión del Agujero Negro pasa `shake = true`. `upgrades.js` añade `recordPerk` / `describePerk`.
### bosses.js
`Boss`, `BOSS_DEFS`, `BOSS_EVERY = 5`, mecánicas `MECH`, patrones `PAT`, `Laser`, `scanParts`. API usada por `main.js` (sin cambios): `update(dt,g)`, `draw`, `drawBox`, `drawFx`, `drawUI(ctx,W,H)`, `hitsPlayer(p)`, `take`, `active`, `canFire`, `noWeapons`, `box`, `isBoss`, `T`.
### main.js
`startWave(n)` decide entre formación y `Boss`; `spawnSpecial(type)`; `bossDown`; `updatePulses`; `pullIntoBox`; menú de pausa (`pauseItems/pauseLayout/pauseTileAt/pauseNavKey/drawPause`). Orden de dibujo: fondo -> caja del jefe -> cristales -> enemigos -> armas 'under' -> jugador (con escudo) -> armas 'over' -> (lighter) avisos `drawFx`, balas, pulsos, partículas -> textos -> HUD -> UI del jefe -> overlays (cartas / pausa / game over).

## Pruebas realizadas
- Fase 3 (sesión anterior): simulación en Node (oleadas 1-12, 6 arquetipos, daño/escudo/pulso, ciclo de jefe, reglas cian/naranja, 5 jefes sin NaN) y Chromium con Playwright (0 errores de página).
- Parte 2 (HP de enemigos + 5 jefes únicos): NO se ejecutó nada. Riesgos a vigilar: rendimiento con `weave` + patrones en SOBREVIVE, el gusano saliéndose de ruta, portales con muchas balas, y que `scanParts` no deje pasar balas rápidas por las partes pequeñas.
- Parte 1: NO se ejecutó nada (petición del usuario). Revisar al abrir el juego: que la pausa dibuje bien con distintos tamaños de ventana (panel máx. 560x300 lógicos), que los cristales ya no se acumulen abajo y que el shake solo ocurra con daño recibido, implosión de Singularidad evolucionada y muerte de jefe.
- NO probado aún: sonido real, rendimiento con builds enormes (balas de jefe ~230 a la vez) y balance de HP/daño de jefes con las 6 armas reales. Si un jefe es demasiado fácil/difícil, ajustar `hp` en `BOSS_DEFS` o `phaseDur()`.

## Plan de 5 fases
1. **Núcleo jugable** (HECHA).
2. **Roguelike en partida** (HECHA).
3. **Jefes y sectores** (HECHA): jefe cada 5 oleadas, sectores de 5 oleadas con paleta y dificultad propias.
4. **Meta-progresión**: créditos al morir/derrotar jefes, árbol de habilidades permanente con nodos conectados, 4 naves desbloqueables (Interceptor, Tanque Blindado, Swarmer, Cañón de Cristal) con pasivas, menú principal, Modo Infinito, guardado completo en `localStorage`.
5. **Pulido**: balance, más enemigos/jefes/sectores, opciones (volumen, shake), rendimiento, accesibilidad (daltonismo en cian/naranja: las formas ya difieren, aro vs rombo), refactor.

## Siguiente paso
1. **Probar en el navegador** (CYBER.goto(5/10/15/20/25) para ver cada jefe): tiempos de pelea de 35-55 s, bloqueo de los orbes, nidos/telarañas, torretas, rutas del gusano (`breach`/`tide`) y portales/gravedad del Vacío. Ajustar `hp` en `BOSS_DEFS` y `waveHpFactor`. Después, si el usuario manda más mejoras (Parte 3), aplicarlas.
2. Después, Fase 4: crear `meta.js` (créditos, árbol de habilidades, naves, guardado) y un menú principal; enganchar créditos en `gameOver()` y `bossDown()` de `main.js`; aplicar pasivas de nave al construir `Player`/`Arsenal` en `startGame()`. Hay un harness de Node reutilizable (DOM falso con `Proxy` como contexto 2D, `window.addEventListener` capturado y `requestAnimationFrame` manual) para probar sin navegador.

## Notas / decisiones
- Alcance: Tesla nivel 1 = 210 px y Escopeta ~210 px (la nave empieza abajo y las filas superiores quedan a ~230 px).
- Partículas capadas a 700; textos flotantes a 40.
- La nave tras elegir carta tiene 0.8 s de invulnerabilidad (también muestra el escudo).
- La Singularidad atrae a todo enemigo suelto (`!e.form`), incluidos tanque, francotirador y jefe; sus IAs recalculan la posición cada frame, así que el efecto es solo un leve temblor. Si molesta, añadir una marca `pinned` en `weapons.js`.
- El inventario de pausa no repite las cartas de arma (nivel/evolución ya están en la sección ARMAS) y agrupa estadísticas repetidas con `X<n>`.
