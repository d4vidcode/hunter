# Servidor del ranking online (Fase 2)

Worker de Cloudflare + base de datos D1 con el ranking del reto diario:
top 10 por fecha (America/Lima) y dificultad, ordenado por menor tiempo
completando las 3 metas. El Worker reutiliza la lógica pura del juego
(`src/game/ranking.ts` y `src/game/seed.ts`), así cliente y servidor
validan exactamente igual.

## Despliegue (una sola vez)

Requisitos: cuenta de Cloudflare y `wrangler` autenticado (`npx wrangler login`).

```powershell
cd server
npm install

# 1. Crear la base D1 y copiar el database_id que imprime en wrangler.toml
npm run db:create

# 2. Crear la tabla (remoto)
npm run db:remote

# 3. Desplegar el Worker
npm run deploy
```

Tras el despliegue, `wrangler deploy` imprime la URL del Worker
(`https://hunter-ranking.<tu-cuenta>.workers.dev`). Ponla en la raíz del
repo, en `.env.local` (o en el panel de tu hosting como variable de entorno):

```
VITE_RANKING_API_URL=https://hunter-ranking.<tu-cuenta>.workers.dev
```

Y recompila el juego (`npm run build`) para que Vite la incruste.

## Desarrollo local

```powershell
cd server
npm install
npm run db:local     # crea la tabla en la D1 local
npm run dev          # http://localhost:8787
```

Probar a mano:

```powershell
curl.exe http://localhost:8787/api/health
curl.exe "http://localhost:8787/api/scores?dia=2026-12-03&dificultad=normal"
```

## API

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | `{ ok, dia }` con el día actual en Lima |
| GET | `/api/scores?dia=&dificultad=&jugadorId=` | Top 10 + `posicionPropia` + `total` |
| POST | `/api/scores` | Registra/mejora un tiempo (solo el reto de hoy) |

El POST espera `{ jugadorId, nombre, dia, dificultad, tiempoMs, puntos, seed }`
y responde `400` si no supera `validarEnvioRanking` (día/semilla de hoy en
Lima, dificultad derivada de la semilla, tiempo entre 5 s y 30 min y puntos
plausibles para ese tiempo). Una fila por jugador/día/dificultad: reenviar
solo actualiza si el tiempo mejora (o empata y suben los puntos).

## Notas

- El tiempo lo mide el cliente (tiempo activo de partida, sin pausas): el
  servidor valida plausibilidad, pero un cliente modificado podría falsearlo
  dentro de los límites. Es un ranking entre amigos, no un anti-cheat duro.
- Sin `VITE_RANKING_API_URL` el juego funciona igual que antes: no envía
  nada y la pestaña Ranking muestra el ranking local.
