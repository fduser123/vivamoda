-- ============================================================
-- 002 · Procedencia de los datos de IA
--
-- El informe detecta que las 138.944 filas de sales_history son sintéticas.
-- El booleano is_synthetic ya existía, pero no decía de dónde venía cada
-- fila ni cuándo se generó, y ai_events no distinguía eventos reales de
-- simulados. Sin esa distinción no se puede entrenar ni decidir sin mezclar
-- realidad y simulación.
-- ============================================================

ALTER TABLE sales_history ADD COLUMN IF NOT EXISTS source       TEXT NOT NULL DEFAULT 'synthetic';
ALTER TABLE sales_history ADD COLUMN IF NOT EXISTS generated_at TIMESTAMPTZ;

-- Las filas marcadas como no sintéticas que ya existieran son de POS/web.
UPDATE sales_history
   SET source = 'pos'
 WHERE is_synthetic = FALSE
   AND source = 'synthetic';

ALTER TABLE ai_events ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'real';

CREATE INDEX IF NOT EXISTS ai_events_source_idx ON ai_events (source, created_at);
CREATE INDEX IF NOT EXISTS sales_hist_source_idx ON sales_history (source, week_start);
