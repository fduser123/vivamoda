-- ============================================================
-- 005 · Medidas corporales estimadas en el espejo AR
-- ------------------------------------------------------------
-- Guarda la última (y las anteriores) mediciones que el cliente
-- obtiene con la cámara, para no repetirlas en cada visita y para
-- poder pasarlas a la calculadora de tallas y al estilista.
-- Son estimaciones orientativas: `confidence` y `calibrated` viajan
-- con cada fila para que el resto del sistema sepa cuánto fiarse.
-- ============================================================

CREATE TABLE IF NOT EXISTS user_measurements (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  height_cm       NUMERIC(5,1) NOT NULL,
  bust_cm         NUMERIC(5,1),
  waist_cm        NUMERIC(5,1),
  hip_cm          NUMERIC(5,1),
  shoulder_cm     NUMERIC(5,1),
  torso_volume_l  NUMERIC(6,2),
  confidence      NUMERIC(3,2),
  calibrated      BOOLEAN NOT NULL DEFAULT FALSE,
  method          TEXT NOT NULL DEFAULT 'silueta-ar',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- El caso de uso es siempre "la última medición de este usuario".
CREATE INDEX IF NOT EXISTS idx_user_measurements_user
  ON user_measurements (user_id, created_at DESC);
