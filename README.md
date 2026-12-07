# GridBreaker

Juego arcade 2D estilo *Space Invaders* combinado con mecánicas *roguelike* y combates contra jefes tipo *bullet-hell*. 

Este es un **proyecto personal experimental** desarrollado para poner a prueba flujos de trabajo asistidos por Inteligencia Artificial (generación modular de código, gráficos procedurales en pixel art mediante matrices y síntesis de audio 8-bit sin librerías externas).

---

## Jugar online
Puedes probar la versión actual directamente en el navegador a través de GitHub Pages:  
👉 **[Jugar GridBreaker](https://richard-leal.github.io/GridBreaker/)**

---

## Controles

| Acción | Tecla / Control |
| :--- | :--- |
| **Mover la nave** | `W` `A` `S` `D` o `Flechas` |
| **Modo Concentración** (movimiento lento y hitbox real visible) | `Shift` o `Clic derecho` |
| **Disparo manual** | `Espacio` o `Clic izquierdo` |
| **Alternar disparo automático** | `Q` |
| **Elegir mejora al subir de nivel** | `1`, `2`, `3` o `Clic` sobre la carta |
| **Pausar partida** | `P` o `Esc` |
| **Silenciar / activar sonido** | `M` |
| **Pantalla completa** | `F` |

---

## Características principales
* **Estética Cyber-Grid 8-bit:** Renderizado en HTML5 Canvas con escalado de píxeles nítido (`imageSmoothingEnabled = false`) y paleta neón por sectores.
* **Audio procedural:** Efectos de sonido y música chiptune generados en tiempo real usando la *Web Audio API* (sin archivos `.mp3` ni `.wav` externos).
* **Sistema Roguelike:** Recolección de cristales de experiencia, subida de nivel con selección de cartas por rareza, múltiples armas y modificadores de proyectiles.
* **Jefes Bullet-Hell:** Combates cada 5 oleadas con caja de esquiva delimitada, advertencias visuales y patrones especiales.

---

## Cómo ejecutarlo localmente
Al utilizar módulos nativos de JavaScript (`ES Modules`), el navegador requiere un servidor local para abrirlo:

1. Clona o descarga este repositorio.
2. Abre una terminal en la carpeta del proyecto y ejecuta:
   ```bash
   python -m http.server 8000
   ```
3. Abre `http://localhost:8000` en tu navegador (o usa la extensión **Live Server** en VS Code).
