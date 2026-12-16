/**
 * Worker del ranking online del reto diario (Fase 2).
 *
 * Endpoints:
 *  - GET  /api/health   → { ok, dia } (día actual en America/Lima)
 *  - GET  /api/scores?dia=YYYY-MM-DD&dificultad=normal|hard&jugadorId=…
 *      → top 10 del día/dificultad + posición propia y total
 *  - POST /api/scores   → registra (o mejora) el tiempo de un jugador hoy;
 *      valida con la MISMA lógica pura del cliente (src/game/ranking.ts)
 *
 * Una fila por jugador/día/dificultad (UNIQUE en schema.sql): reenviar solo
 * actualiza si el nuevo tiempo es mejor (o empata y mejora los puntos).
 */
import {
  compararRanking,
  mejorPorJugador,
  ordenarRanking,
  RANKING_TOP,
  validarEnvioRanking,
  type EntradaRanking,
} from '../../src/game/ranking.ts';
import { claveHoyLima, semillaDeClave, varianteReto } from '../../src/game/seed.ts';

/* Tipos mínimos de D1: suficientes para compilar sin instalar
   @cloudflare/workers-types; el runtime de Workers los satisface. */
interface D1Result<T> {
  results: T[];
}
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T>(): Promise<D1Result<T>>;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB: D1Database;
}

interface FilaScore {
  jugador_id: string;
  nombre: string;
  dia: string;
  dificultad: string;
  tiempo_ms: number;
  puntos: number;
  seed: number;
  created_at: string;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(datos: unknown, estado = 200): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function filaAEntrada(fila: FilaScore): EntradaRanking {
  return {
    jugadorId: fila.jugador_id,
    nombre: fila.nombre,
    dia: fila.dia,
    dificultad: fila.dificultad === 'hard' ? 'hard' : 'normal',
    tiempoMs: fila.tiempo_ms,
    puntos: fila.puntos,
    seed: fila.seed,
    llegada: fila.created_at,
  };
}

async function rankingOrdenado(
  env: Env,
  dia: string,
  dificultad: string,
): Promise<EntradaRanking[]> {
  const { results } = await env.DB.prepare(
    'SELECT jugador_id, nombre, dia, dificultad, tiempo_ms, puntos, seed, created_at ' +
      'FROM scores WHERE dia = ? AND dificultad = ?',
  )
    .bind(dia, dificultad)
    .all<FilaScore>();
  return ordenarRanking(mejorPorJugador(results.map(filaAEntrada)));
}

function posicionDe(ordenadas: EntradaRanking[], jugadorId: string | null): number | null {
  if (!jugadorId) return null;
  const indice = ordenadas.findIndex((e) => e.jugadorId === jugadorId);
  return indice >= 0 ? indice + 1 : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS });
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true, dia: claveHoyLima() });
    }

    if (url.pathname !== '/api/scores') {
      return json({ error: 'Ruta no encontrada.' }, 404);
    }

    if (request.method === 'GET') {
      const dia = url.searchParams.get('dia') ?? claveHoyLima();
      const dificultad = url.searchParams.get('dificultad') ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
        return json({ error: 'Fecha no válida.' }, 400);
      }
      if (dificultad !== 'normal' && dificultad !== 'hard') {
        return json({ error: 'Dificultad no válida.' }, 400);
      }
      if (varianteReto(semillaDeClave(dia)).dificultad !== dificultad) {
        return json({ error: 'Esa dificultad no es la del reto de ese día.' }, 400);
      }
      const ordenadas = await rankingOrdenado(env, dia, dificultad);
      return json({
        dia,
        dificultad,
        top: ordenadas.slice(0, RANKING_TOP),
        posicionPropia: posicionDe(ordenadas, url.searchParams.get('jugadorId')),
        total: ordenadas.length,
      });
    }

    if (request.method === 'POST') {
      let datos: unknown;
      try {
        datos = await request.json();
      } catch {
        return json({ error: 'Cuerpo JSON no válido.' }, 400);
      }
      const validacion = validarEnvioRanking(datos);
      if (!validacion.ok) {
        return json({ error: validacion.error }, 400);
      }
      const envio = validacion.envio;
      const llegada = new Date().toISOString();
      const nueva: EntradaRanking = { ...envio, llegada };

      const previaFila = await env.DB.prepare(
        'SELECT jugador_id, nombre, dia, dificultad, tiempo_ms, puntos, seed, created_at ' +
          'FROM scores WHERE jugador_id = ? AND dia = ? AND dificultad = ?',
      )
        .bind(envio.jugadorId, envio.dia, envio.dificultad)
        .first<FilaScore>();

      // Solo reemplaza si mejora (menor tiempo, o empate con más puntos).
      if (!previaFila || compararRanking(nueva, filaAEntrada(previaFila)) < 0) {
        await env.DB.prepare(
          'INSERT INTO scores (jugador_id, nombre, dia, dificultad, tiempo_ms, puntos, seed, created_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
            'ON CONFLICT(jugador_id, dia, dificultad) DO UPDATE SET ' +
            'nombre = excluded.nombre, tiempo_ms = excluded.tiempo_ms, puntos = excluded.puntos, ' +
            'seed = excluded.seed, created_at = excluded.created_at',
        )
          .bind(
            envio.jugadorId,
            envio.nombre,
            envio.dia,
            envio.dificultad,
            envio.tiempoMs,
            envio.puntos,
            envio.seed,
            llegada,
          )
          .run();
      }

      const ordenadas = await rankingOrdenado(env, envio.dia, envio.dificultad);
      return json({
        ok: true,
        posicion: posicionDe(ordenadas, envio.jugadorId),
        entrada: ordenadas.find((e) => e.jugadorId === envio.jugadorId) ?? nueva,
      });
    }

    return json({ error: 'Método no permitido.' }, 405);
  },
};
