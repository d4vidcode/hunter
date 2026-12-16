# 🦆 Hunter — Caza de Aves AR

![Estado](https://img.shields.io/badge/estado-funcional-brightgreen)

**Hunter** es un juego de caza estilo _Duck Hunt_ que se juega en el navegador con tu
**webcam**: tu mano hace de pistola. El dedo índice extendido apunta y la mira pixelada sigue la
dirección de tu dedo; acercas el pulgar al índice para disparar (mover o retroceder la mano no
dispara). La detección de la
mano se ejecuta íntegramente en tu dispositivo con **MediaPipe HandLandmarker** (el video nunca
sale del navegador).

Vuela una docena de **especies en pixel art** (pato, paloma, cóndor, cuervo, águila, búho…), pero
solo dos se pueden cazar: **pato y paloma**. Las demás están **protegidas** —si alcanzas una,
huye asustada y pierdes puntos—. Las aves entran por los costados o desde abajo, giran siguiendo
rutas orgánicas y su tamaño/velocidad en pantalla cambian con la **profundidad** (lejos se ven
pequeñas y lentas; al acercarse, grandes y rápidas).

## Cómo jugar

1. Pulsa **▶ Jugar** y concede el permiso de cámara.
2. **Calibración**: mantén el gesto pistola durante 2 segundos. Además de validar la detección,
   se mide la confianza de tu mano y la velocidad natural de tu recoil para ajustar la
   sensibilidad a tu estilo (mano lenta → más sensible; brusca → más estricta). Si tu pulgar no
   se detecta bien por extensión, el gatillo por proximidad al índice se refuerza. El resultado se guarda en el
   navegador (o pulsa _Empezar ahora_ para saltarla).
3. **Ajustes (tecla S)**: sensibilidad de recoil, facilidad de acierto (radio de impacto),
   volumen/silencio, modo zurdo, **frecuencia de aparición de cada ave** (0–300 %), probabilidad
   de ave dorada y penalización por ave protegida. También desde el botón «⚙ Ajustes» del inicio
   o de la pausa, donde se muestra el diagrama del gesto.
4. **Modo práctica**: oleadas de aves sin rondas, vidas ni límite de tiempo, para probar el
   gesto y el disparo con calma.
5. **Forma la pistola**: índice y anular extendidos apuntando a la pantalla y pulgar hacia
   arriba. El resto de dedos quedan cerrados.
6. **Apunta** moviendo la mano: la mira es la prolongación del cañón (índice), suavizada de
   forma adaptativa para que no tiemble cuando estás quieto pero responda al moverte rápido.
7. **Dispara** acercando el pulgar al índice, como el martillo de una pistola real. Es la única
   señal de disparo: mover o retroceder la mano para apuntar nunca dispara.
8. **Reglas de ronda**: munición limitada (4 balas por ave en modo normal, 2 en difícil),
   **3 vidas** y **35 s por ronda** (28 s en difícil). Al quedarte sin balas —y sin ninguna en
   vuelo— la ronda se cierra en el acto. Cada ave abatida suma 100 puntos (+50 extra si es con
   el primer disparo de la ronda); las escapadas no restan. Para superar una ronda hay que
   abatir al menos el **50 % de las aves abatibles aparecidas en normal** (60 % en difícil) (patos y palomas); si no lo
   consigues, pierdes una vida. Desde la ronda 3 vuelan 2 aves a la vez y la velocidad crece
   un 8 % por ronda en normal. La configuración completa vive en `src/game/config.ts`.
9. **Aves protegidas** 🛡️ (cóndor, cuervo, gallito, águila, búho, guacamayo, pelícano, cigüeña,
   carpintero y colibrí): no se pueden matar. Si una bala las alcanza, huyen y restan
   **200 puntos** (configurable). Son raras por diseño: por defecto solo el 8 % de las
   apariciones son protegidas (pato 64 %, paloma 28 %, cada protegida 0,8 %); cambia la mezcla
   con los deslizadores de **Frecuencia de aves**.
10. **Ave dorada**: un pato dorado vale ×5 puntos y vuela más rápido (en modo difícil aparece
    mucho; en normal, raramente). Su frecuencia también es ajustable.
11. **¡No dispares al perro!** 🐕 Cruza el suelo un perro dibujado por código que se esconde
    entre la hierba y recoge las aves abatidas. Si le alcanzas —también mientras las recoge—
    reacciona con un ladrido sobresaltado y un quejido («¡AUUU! ¡AUUU!»): pierdes 100 puntos,
    el perro suelta el ave y huye.
12. Al terminar, si tu puntuación entra en el **top 5 local**, puedes guardar tu nombre en el
    leaderboard (también visible en la pantalla de inicio).

En móvil con vibración soportada, el juego vibra al disparar y al acertar.

### Versus 1vs1 a distancia ⚔️

Desde el botón **⚔️ 1 VS 1** de la pantalla de inicio:

1. **Crea sala**: recibirás un código de 6 caracteres (sin letras ambiguas). Dáselo a tu rival.
2. **O únete** introduciendo el código de la sala de otra persona.
3. Cuando el rival entra, el anfitrión pulsa **▶ Empezar la partida**: el juego le envía una
   semilla y **ambos jugáis a la vez la misma secuencia de aves** (mismo reto, duelo justo).
4. Durante la partida, el chip **⚔️ Rival: N pts** muestra el marcador en directo del oponente.
5. Al terminar ambos, la pantalla final declara el ganador: más puntos (desempate: ronda
   alcanzada y aciertos). Si el rival cierra la sala, ganas por abandono.
6. **⚔️ Revancha**: el anfitrión la inicia al instante con una semilla nueva; si eres el
   invitado, pídesela con el botón de revancha y se reiniciará para los dos.

La conexión es WebRTC directa entre navegadores vía [PeerJS](https://peerjs.com/) (broker en la
nube solo para el primer contacto): requiere internet en ambos dispositivos, pero las imágenes de
cámara y el desarrollo de la partida nunca pasan por ningún servidor. Sin cuentas ni registro.

### Especies

| Especie    | Estado    | Abatible | Aparición base |
| ---------- | --------- | -------- | -------------- |
| Pato       | Común     | ✅       | 64 %           |
| Paloma     | Común     | ✅       | 28 %           |
| Cuervo     | Protegida | ❌       | 0,8 %          |
| Cóndor     | Protegida | ❌       | 0,8 %          |
| Gallito    | Protegida | ❌       | 0,8 %          |
| Águila     | Protegida | ❌       | 0,8 %          |
| Búho       | Protegida | ❌       | 0,8 %          |
| Guacamayo  | Protegida | ❌       | 0,8 %          |
| Pelícano   | Protegida | ❌       | 0,8 %          |
| Cigüeña    | Protegida | ❌       | 0,8 %          |
| Carpintero | Protegida | ❌       | 0,8 %          |
| Colibrí    | Protegida | ❌       | 0,8 %          |

Los pesos base están en `SPECIES_SPAWN_WEIGHTS` y las reglas ecológicas en `SPECIES_RULES`
(ambos en `src/game/config.ts`); los multiplicadores de los ajustes se aplican en caliente
sobre esa base. Cada especie tiene su sprite pixel-art con aleteo propio en
`src/sprites/birds.ts`, dibujado a un tamaño según su `talla` y su profundidad.

### El gesto pistola en detalle

- **Índice extendido** (con el anular apoyando): define la dirección de tiro. La mira se
  proyecta desde la base del cañón hacia la punta y más allá, por eso «apuntas» con todo el
  dedo, no solo con la yema; la bala nace en la yema de tu índice.
- **Pulgar hacia arriba**: arma el disparo manteniendo la forma estable.
- **Bajada rápida del pulgar** o acercarlo al índice: dispara. El sistema usa histéresis
  (picos, tiempos de permanencia y ventana de gesto rápido) para que relajarse o mover la
  mano no dispare por accidente; barrer lateralmente apuntando tampoco dispara.
- Si la mano sale del cuadro durante 3 segundos, el juego se **pausa automáticamente**;
  al volver a mostrar la mano se reanuda solo.

### Teclas

| Tecla | Acción                                                           |
| ----- | ---------------------------------------------------------------- |
| `P`   | Pausar / reanudar                                                |
| `M`   | Silenciar / activar sonido                                       |
| `S`   | Ajustes (sensibilidad, facilidad, volumen, zurdo, aves y reglas) |
| `D`   | Modo debug (landmarks, FPS de tracking y de render; botón 🐞 en pantalla en móvil) |
| `G`   | Debug del mundo 3D (rayo, esferas, profundidad)                  |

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
| `npm test`        | Tests de lógica (gesto, ajustes y motor)      |
| `npm run format`  | Prettier sobre el proyecto                    |

Prueba rápida del build de producción:

```bash
npm run build && npm run preview
```

## Stack

| Capa         | Tecnología                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------ |
| UI           | React 19 + TypeScript (estricto) + Tailwind CSS v4                                               |
| Build        | Vite 6 (`@vitejs/plugin-react`, `@tailwindcss/vite`)                                             |
| Visión       | `@mediapipe/tasks-vision` 1.4 — HandLandmarker (GPU con fallback CPU)                            |
| Render       | Canvas 2D a pantalla completa (resolución adaptativa, DPR capado a 2 y borde largo máx. 2560 px) |
| Sprites      | Pixel art por código en `src/sprites/birds.ts` (12 especies, paletas y aleteo propios)           |
| Audio        | WebAudio sintetizado (sin archivos)                                                              |
| Persistencia | Récord, leaderboard y ajustes en `localStorage`                                                  |

El modelo (`public/models/hand_landmarker.task`) y los WASM de MediaPipe
(`public/mediapipe/wasm/`) se sirven desde el propio origen: no se descarga nada de
terceros en tiempo de juego y no hay tracking de ningún tipo.

### Rendimiento

- La inferencia se ejecuta sobre una copia del video con su misma relación de aspecto
  (los landmarks son coordenadas normalizadas, así que la proyección a pantalla no se
  ve afectada), mientras el fondo de cámara y el render van a resolución de pantalla.
- Si el delegate GPU falla o no hay WebGL, MediaPipe se recrea automáticamente en CPU.
- El HUD está memoizado y el overlay de debug se dibuja a mitad de frames.
- Objetivo: **30–60 FPS** de tracking/render en hardware de gama media. Puedes medirlo
  con la tecla `D` (muestra ambos FPS).

### Estructura del proyecto

```
src/
  components/   Pantallas (Welcome, Calibration, GameStage, Hud, GameOver) y diagrama del gesto
  game/         Motor: lógica de aves (duck), gameState (reducer de rondas), config (reglas y
                especies), render (escena NES, perro, balas), sound, highscore, leaderboard
  sprites/      Aves en pixel art: cuadros, paletas, tallas y drawDucks por especie
  hooks/        useCamera, useHandTracking, usePistolTrigger, useGameLoop
  vision/       Detección del gesto pistola, rayo de apuntado y proyección de la mira
  settings.ts   Ajustes persistentes (sensibilidad, frecuencias de aves, reglas) y calibración
  types/        Tipos compartidos (fases, HUD, banners)
  styles/       CSS global (Tailwind + tokens NES)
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

## Jugar sin conexión (PWA)

Hunter es instalable y funciona offline (salvo el versus 1vs1, que necesita internet):

1. Sirve la versión compilada (`npm run build && npm run preview`, o el despliegue en
   Vercel/Netlify) y ábrela **una vez online** en el navegador (HTTPS o `localhost`).
2. El service worker (`public/sw.js`) precachea la app completa al instalarse (HTML,
   JS/CSS, fuentes autohospedadas en `public/fonts/`, iconos y manifiesto; la lista la
   genera `scripts/gen-sw.mjs` durante el build). La primera vez que usas la **cámara**
   también se cachean en runtime el modelo y el WASM de MediaPipe (~36 MB).
3. A partir de ahí puedes abrir la app instalada (o recargar) **sin conexión** y jugar:
   modo cámara/puntero, práctica, reto diario, logros y récords locales.

Notas:

- En `npm run dev` el service worker no se registra (cachearía el HMR en caliente);
  usa `npm run preview` para probar el modo offline.
- Cada build genera un nombre de caché nuevo (`hunter-<hash>`), así que las
  actualizaciones no sirven archivos viejos.
- Asume despliegue en la raíz del dominio (`/`); bajo un subdirectorio (GitHub Pages)
  el juego online funciona, pero el precacheo del SW no aplica.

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
y no se comparte con ningún servidor. Los únicos datos persistidos son tu récord, el
leaderboard local y tus ajustes en el `localStorage` de tu propio navegador (claves
`mata-patos-ar.*`, mantenidas por compatibilidad con versiones anteriores).

## Roadmap de mejoras

- [ ] Modo de fondo con ratón/táctil para dispositivos sin cámara.
- [ ] Más configuración en caliente desde el panel (munición, tiempo de ronda, velocidad…).
- [x] PWA instalable y funcionamiento offline (caché de modelo/WASM).
- [ ] Internacionalización (i18n) y auditoría de accesibilidad (contraste, navegación por teclado).
- [ ] Despliegue público del juego enlazado desde este repo.
