-- Ranking online del reto diario (Fase 2): una fila por jugador, día y
-- dificultad. El Worker solo actualiza la fila si el nuevo tiempo mejora.
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jugador_id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  dia TEXT NOT NULL,
  dificultad TEXT NOT NULL,
  tiempo_ms INTEGER NOT NULL,
  puntos INTEGER NOT NULL,
  seed INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (jugador_id, dia, dificultad)
);

CREATE INDEX IF NOT EXISTS idx_scores_dia_dificultad_tiempo
  ON scores (dia, dificultad, tiempo_ms, puntos DESC);
