# 🦆 Mata Patos AR

**Mata Patos AR** es un juego de caza de patos estilo _Duck Hunt_ que se juega en el navegador
con tu **webcam**: tu mano hace de pistola. El dedo índice extendido apunta y la mira sigue la
dirección de tu dedo; bajas el pulgar de golpe para disparar. La detección de la mano se ejecuta
íntegramente en tu dispositivo con **MediaPipe HandLandmarker** (el video nunca sale del
navegador).

![Estado](https://img.shields.io/badge/estado-funcional-brightgreen)

## Cómo jugar

1. Pulsa **▶ Jugar** y concede el permiso de cámara.
2. **Calibración**: mantén el gesto pistola durante 2 segundos. Además de validar la detección,
   se mide la confianza de tu mano y la velocidad natural de tu recoil para ajustar la
   sensibilidad a tu estilo (mano lenta → más sensible; brusca → más estricta). Si tu pulgar no
   se detecta bien, el disparo pasa a depender del micro-empujón. El resultado se guarda en el
   navegador (o pulsa _Empezar ahora_ para saltarla).
3. **Ajustes (tecla S)**: sensibilidad de recoil, facilidad de acierto (radio de impacto),
   volumen/silencio y modo zurdo (invierte el espejado del apuntado). También desde el botón
   «⚙ Ajustes» del inicio o de la pausa, donde se muestra el diagrama del gesto.
4. **Modo práctica**: oleadas de patos sin rondas, vidas ni límite de tiempo, para probar el
   gesto y el disparo con calma.
5. **Forma la pistola**: índice extendido apuntando a la pantalla y pulgar hacia arriba.
   El resto de dedos quedan cerrados.
6. **Apunta** moviendo la mano: la mira (punto de mira) es la prolongación del índice,
   suavizada para que no tiemble.
7. **Dispara** bajando el pulgar de golpe, como el martillo de una pistola real. También
   disparan plegar de golpe el dedo medio o el anular si los llevas extendidos.
8. Hay **munición limitada** (3 balas por pato), **3 vidas** y **30 segundos por ronda**.
   Cada pato abatido suma 100 puntos (y +50 extra si es con el primer disparo de la ronda);
   los escapados no restan puntos. Para superar una ronda hay que cazar al menos el 60 %
   de los patos; si no lo consigues, pierdes una vida. Desde la ronda 3 aparecen 2 patos a
   la vez y la velocidad crece un 12 % por ronda (tope a 8 unidades/s). La configuración
   completa de reglas y dificultad vive en `src/game/config.ts`.
9. **Modo difícil** (selector en la pantalla de inicio): patos dorados (×5 puntos, más
   rápidos), 2 balas por pato, 25 s por ronda y hay que cazar el 60 %. En modo normal los
   dorados aparecen raramente (5 %).
10. **¡No dispares al perro!** 🐕 De vez en cuando cruza el suelo un perro risueño. Si le
    alcanzas, pierdes 100 puntos y se ríe de ti («¡JAJA!») antes de huir.
11. Al terminar, si tu puntuación entra en el **top 5 local**, puedes guardar tu nombre en
    el leaderboard (también visible en la pantalla de inicio).

En móvil con vibración soportada, el juego vibra al disparar y al acertar.

### El gesto pistola en detalle

- **Índice extendido** (con el medio como apoyo del cañón): define la dirección de tiro. La
  mira se proyecta desde la base del índice hacia la punta y más allá, por eso «apuntas»
  con todo el dedo, no solo con la yema.
- **Pulgar hacia arriba**: arma el disparo. Debe mantenerse ≥300 ms con la forma estable.
- **Bajada rápida del pulgar** (plegado en menos de ~450 ms y sostenido unos frames):
  dispara. El sistema usa histéresis (picos, tiempos de permanencia y ventana de gesto
  rápido) para que relajarse o mover la mano no dispare por accidente.
- Si la mano sale del cuadro durante 3 segundos, el juego se **pausa automáticamente**;
  al volver a mostrar la mano se reanuda solo.

### Teclas

| Tecla | Acción                                              |
| ----- | --------------------------------------------------- |
| `P`   | Pausar / reanudar                                   |
| `M`   | Silenciar / activar sonido                          |
| `S`   | Ajustes (sensibilidad, facilidad, volumen, zurdo)   |
| `D`   | Modo debug (landmarks, FPS de tracking y de render) |
| `G`   | Debug del mundo 3D (rayo, esferas, profundidad)     |

## Requisitos

- **Navegador**: Chrome, Edge o Firefox reciente (se recomienda Chrome/Edge).
- **Cámara web** (o dispositivo de captura de video).
- **Contexto seguro (HTTPS o `http://localhost`)**: `getUserMedia` solo funciona en
  contextos seguros. En local, `http://localhost` cuenta como seguro; cualquier otro
  dominio debe servirse por **HTTPS** (Vercel/Netlify lo proporcionan por defecto).
  Abrirlo con `file://` o por HTTP sin TLS bloqueará la cámara.
- **Node.js ≥ 18** (se recomienda 20+) y npm, solo para desarrollo local.

## Desarrollo local

```bash
npm install     # instala dependencias
npm run dev     # servidor de desarrollo en http://localhost:5173
```

Scripts disponibles:

| Comando           | Descripción                                   |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Servidor de desarrollo (Vite)                 |
| `npm run build`   | Build de producción en `dist/` (`tsc` + Vite) |
| `npm run preview` | Sirve el build en http://localhost:4173       |
| `npm run lint`    | ESLint sobre todo el proyecto                 |
| `npm run format`  | Prettier sobre el proyecto                    |

Prueba rápida del build de producción:

```bash
npm run build && npm run preview
```

## Stack

| Capa         | Tecnología                                                            |
| ------------ | --------------------------------------------------------------------- |
| UI           | React 19 + TypeScript (estricto) + Tailwind CSS v4                    |
| Build        | Vite 6 (`@vitejs/plugin-react`, `@tailwindcss/vite`)                  |
| Visión       | `@mediapipe/tasks-vision` 1.4 — HandLandmarker (GPU con fallback CPU) |
| Render       | Canvas 2D (DPR capado a 2) + sprites SVG con animación de aleteo      |
| Audio        | WebAudio sintetizado (sin archivos)                                   |
| Persistencia | Récord en `localStorage` (`mata-patos-ar.highscore.v1`)               |

El modelo (`public/models/hand_landmarker.task`) y los WASM de MediaPipe
(`public/mediapipe/wasm/`) se sirven desde el propio origen: no se descarga nada de
terceros en tiempo de juego y no hay tracking de ningún tipo.

### Rendimiento

- La inferencia se ejecuta sobre una copia reutilizada a **640×480** (los landmarks son
  coordenadas normalizadas, así que la proyección a pantalla no se ve afectada); el fondo
  de cámara y el render van a resolución completa.
- Si el delegate GPU falla o no hay WebGL, MediaPipe se recrea automáticamente en CPU.
- El HUD está memoizado y el overlay de debug se dibuja a mitad de frames.
- Objetivo: **30–60 FPS** de tracking/render en hardware de gama media. Puedes medirlo
  con la tecla `D` (muestra ambos FPS).

### Estructura del proyecto

```
src/
  components/   Pantallas (Welcome, Calibration, GameStage, Hud, GameOver) y diagrama del gesto
  game/         Motor: duck, gameState (reducer de rondas), render, sound, highscore
  hooks/        useCamera, useHandTracking, usePistolGesture, useGameLoop
  vision/       Detección del gesto pistola y proyección de la mira a pantalla
  types/        Tipos compartidos (fases, HUD, banners)
  styles/       CSS global (Tailwind + animaciones)
public/
  models/       Modelo HandLandmarker (.task)
  mediapipe/    WASM de tasks-vision
```

## Despliegue

Es una SPA estática: basta publicar `dist/`. La raíz del repo ya incluye configuración
para **Vercel** (`vercel.json`) y **Netlify** (`netlify.toml`), incluidas la reescritura
SPA (fallback a `index.html`). Ambos proporcionan HTTPS automáticamente, imprescindible
para que la cámara funcione fuera de `localhost`.

### Vercel

1. Importa el repositorio en [vercel.com](https://vercel.com/new) (o ejecuta `npx vercel --prod`).
2. Framework **Vite**, build `npm run build`, output `dist/` (ya viene en `vercel.json`).
3. Despliega y abre la URL `https://…`: concede el permiso de cámara.

### Netlify

1. Importa el repositorio en [app.netlify.com](https://app.netlify.com/start) (o arrastra
   la carpeta `dist/` tras `npm run build`).
2. La configuración de `netlify.toml` aplica el build y el redirect SPA.
3. Despliega y prueba en la URL `https://…`.

### GitHub Pages

GitHub Pages sirve el sitio bajo un subpath (`/<repo>/`), así que hay que compilar con la
base adecuada (las rutas de assets ya usan `import.meta.env.BASE_URL`):

```bash
npx vite build --base=/<nombre-del-repo>/
# publica el contenido de dist/ en la rama gh-pages
```

## Solución de problemas

| Síntoma                                       | Causa probable / solución                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| «Permiso de cámara denegado»                  | Acepta el permiso en el navegador (icono de candado/cámara en la barra de direcciones) y pulsa Reintentar.               |
| «La cámara está en uso por otra aplicación»   | Cierra otras apps que usen la cámara (Zoom, Teams, Discord, otra pestaña) y reintenta.                                   |
| «No se encontró ninguna cámara»               | Conecta una webcam o habilita la cámara del sistema.                                                                     |
| La cámara no arranca en el dominio desplegado | El sitio no está en HTTPS (o lo abres por `file://`). Sirvelo por HTTPS o en `localhost`.                                |
| No se detecta la mano / FPS bajos             | Buena luz frontal, mano entera en cuadro, cierra pestañas pesadas. Pulsa `D` para ver el FPS de tracking y de render.    |
| La mira no sigue bien al dedo                 | Recalibra (vuelve a la pantalla inicial y entra de nuevo) y mantén el índice bien extendido y separado del pulgar/medio. |

## Privacidad

El video se procesa **solo en tu navegador** con MediaPipe local. No se graba, no se sube
y no se comparte con ningún servidor. El único dato persistido es tu récord, en el
`localStorage` de tu propio navegador.

## Roadmap de mejoras

- [ ] Arte final de patos (frames adicionales: giro, caída, escape) y fondo animado completo.
- [ ] Modo de fondo con ratón/táctil para dispositivos sin cámara.
- [ ] Ajustes de dificultad y sensibilidad del gesto (umbrales configurables).
- [ ] Eventos especiales: patos dorados, reloj, rondas contrarreloj.
- [ ] PWA instalable y funcionamiento offline (caché de modelo/WASM).
- [ ] Tests automáticos de lógica/UI, internacionalización (i18n) y auditoría de accesibilidad (contraste, navegación por teclado).
- [ ] Tabla de récords local (top 5) en lugar de una sola marca.
