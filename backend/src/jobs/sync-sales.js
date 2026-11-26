// =====================================================================
// Puente de ventas reales → sales_history
//
// El informe detecta que las 138.944 filas de sales_history son sintéticas
// (is_synthetic = TRUE). Mientras no exista este puente, todo pronóstico
// entrena sobre el simulador y las decisiones de compra no valen.
//
// Este job recalcula, desde cero, lo que realmente se vendió: agrupa los
// pedidos pagados por SKU, tienda y semana, y escribe esa celda con
// source = 'pos'. Si la celda existía como sintética, la reemplaza; si ya
// era real, no la toca (por eso es idempotente).
//
//   npm run sales:sync
// =====================================================================
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, runMigrations } from '../db.js';

/**
 * Recalcula las celdas reales de sales_history a partir de los pedidos.
 * @returns {Promise<{filas:number, reales:number, sinteticas:number}>}
 */
export async function syncSales() {
  const { rowCount } = await pool.query(`
    INSERT INTO sales_history (
      sku, store_code, week_start, units_sold, revenue, price,
      promo_flag, promo_depth, is_synthetic, source, generated_at
    )
    SELECT
      oi.sku,
      s.code,
      date_trunc('week', o.created_at)::date,
      SUM(oi.qty)::int,
      ROUND(SUM(oi.unit_price * oi.qty)::numeric, 2),
      ROUND(AVG(oi.unit_price)::numeric, 2),
      bool_or(o.discount > 0),
      ROUND(COALESCE(AVG(CASE WHEN o.subtotal > 0 THEN o.discount / o.subtotal ELSE 0 END), 0)::numeric, 2),
      FALSE,
      'pos',
      now()
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN stores s ON s.id = o.store_id
    -- Los pedidos reconstruidos por ai/pedidos_sinteticos.py llevan esta
    -- marca. Sin excluirlos, el puente convertía 1.339 pedidos simulados en
    -- "ventas reales" y contaminaba el histórico con el que se entrena.
    WHERE o.paid = TRUE
      AND (o.notes IS NULL OR o.notes <> '[sintético]')
    GROUP BY oi.sku, s.code, date_trunc('week', o.created_at)::date
    ON CONFLICT (sku, store_code, week_start) DO UPDATE
       SET units_sold   = EXCLUDED.units_sold,
           revenue      = EXCLUDED.revenue,
           price        = EXCLUDED.price,
           promo_flag   = EXCLUDED.promo_flag,
           promo_depth  = EXCLUDED.promo_depth,
           is_synthetic = FALSE,
           source       = 'pos',
           generated_at = now()
     WHERE sales_history.is_synthetic = TRUE
  `);

  const { rows } = await pool.query(`
    SELECT COUNT(*) FILTER (WHERE is_synthetic)::int AS sinteticas,
           COUNT(*) FILTER (WHERE NOT is_synthetic)::int AS reales
      FROM sales_history`);

  return { filas: rowCount, ...rows[0] };
}

const esDirecto = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (esDirecto) {
  try {
    await runMigrations();
    const r = await syncSales();
    const semanas = await pool.query(
      `SELECT COUNT(DISTINCT week_start)::int AS n FROM sales_history WHERE NOT is_synthetic`);
    console.log(`[ventas] ${r.filas} celdas SKU/tienda/semana escritas desde pedidos pagados`);
    console.log(`[ventas] histórico: ${r.reales} reales · ${r.sinteticas} sintéticas · ${semanas.rows[0].n} semanas con dato real`);
    if (r.reales === 0) {
      console.log('[ventas] no hay pedidos pagados todavía: el puente queda listo para la primera venta');
    }
  } catch (err) {
    console.error('[ventas] error:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
