// =====================================================================
// Catálogo de trabajos que sabe ejecutar la cola.
//
// Un solo sitio declara qué se puede encolar, si necesita Python y cuánto
// tarda de referencia. Lo usan el worker, el panel de administración y el
// mensaje de error de un kind desconocido.
// =====================================================================

export const KINDS = {
  'sales.sync': {
    label: 'Sincronizar ventas reales',
    description: 'Recalcula sales_history desde los pedidos pagados. Idempotente.',
    python: false,
    estimatedMin: 1,
  },
  'events.simulate': {
    label: 'Simular eventos de navegación',
    description: 'Genera secuencias vista → clic → carrito marcadas source=synthetic.',
    python: false,
    estimatedMin: 1,
  },
  'sidecar.probe': {
    label: 'Comprobar sidecar de embeddings',
    description: 'Pregunta /health al servicio FashionCLIP y guarda el resultado.',
    python: false,
    estimatedMin: 1,
  },
  'embeddings.rebuild': {
    label: 'Regenerar embeddings',
    description: 'Vectoriza catálogo y atributos con FashionCLIP (sidecar).',
    python: true,
    estimatedMin: 3,
  },
  'attrs.extract': {
    label: 'Extraer atributos de producto',
    description: 'Atributos visuales con el modelo de visión. Tarda ~16 min.',
    python: true,
    estimatedMin: 20,
  },
  'demand.forecast': {
    label: 'Reentrenar previsión de demanda',
    description: 'Features + Two-Stage XGBoost + métricas.',
    python: true,
    estimatedMin: 10,
  },
  'drift.check': {
    label: 'Comprobar deriva del modelo',
    description: 'Calcula drift_metrics y el informe de futuro.',
    python: true,
    estimatedMin: 5,
  },
};

export const KIND_NAMES = Object.keys(KINDS);

export function esKindValido(kind) {
  return Object.prototype.hasOwnProperty.call(KINDS, kind);
}
