-- ============================================================
-- 003 · Cola de trabajos de IA
--
-- El informe detecta que los procesos largos (atributos ~16 min,
-- embeddings ~1,2 min, entrenamiento de demanda) corren en primer plano:
-- bloquean, no se pueden reintentar y no dejan rastro. Esta tabla es la
-- cola: cada fila es un trabajo con estado, intentos, bloqueo y resultado.
--
-- Se implementa sobre PostgreSQL (FOR UPDATE SKIP LOCKED) y no sobre
-- Redis/BullMQ porque el despliegue gratuito ya tiene Postgres y no puede
-- pagar otro servicio. El contrato es el mismo: encolar, reclamar, completar
-- o fallar con reintento exponencial.
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_jobs (
  id              BIGSERIAL PRIMARY KEY,
  kind            TEXT NOT NULL,
  params          JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  priority        INT NOT NULL DEFAULT 0,
  attempts        INT NOT NULL DEFAULT 0,
  max_attempts    INT NOT NULL DEFAULT 2,
  dedupe_key      TEXT,
  -- Bloqueo: solo el worker que reclama el trabajo puede completarlo.
  locked_by       TEXT,
  locked_at       TIMESTAMPTZ,
  -- Un trabajo que quedó 'running' más de N minutos se devuelve a la cola
  -- (reinicio del servidor, despliegue, caída del proceso).
  run_after       TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at      TIMESTAMPTZ,
  finished_at     TIMESTAMPTZ,
  duration_ms     INT,
  last_error      TEXT,
  result          JSONB,
  log             TEXT,
  created_by      INT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- La consulta de reclamo: los que ya toca ejecutar, por prioridad y orden.
CREATE INDEX IF NOT EXISTS ai_jobs_queue_idx
  ON ai_jobs (status, run_after, priority DESC, id);

-- Permite decir "ya hay uno encolado/corriendo de esto, no dupliques".
-- Es un índice parcial: los trabajos terminados no bloquean los nuevos.
CREATE UNIQUE INDEX IF NOT EXISTS ai_jobs_dedupe_idx
  ON ai_jobs (dedupe_key)
  WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS ai_jobs_created_idx
  ON ai_jobs (created_at DESC);
