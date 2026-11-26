// =====================================================================
// DOCUMENTACIÓN OPENAPI
//
//   GET /api/docs             → Swagger UI
//   GET /api/docs/openapi.json → especificación
//
// El informe señalaba que la API de IA no estaba documentada ni validada.
// La especificación se escribe a mano (no hay generador en el proyecto) y
// cubre los endpoints de IA y de la cola; los esquemas coinciden con
// src/schemas/ai.js.
// =====================================================================
import { Router } from 'express';
import { config } from '../config.js';
import { requireRole } from '../middleware/auth.js';

const spec = {
  openapi: '3.1.0',
  info: {
    title: 'VivaModa · API de IA',
    version: '1.1.0',
    description:
      'Asistente de estilo, búsqueda visual, probador virtual y cola de trabajos. '
      + 'Los endpoints públicos están limitados por IP y los de administración exigen Bearer de rol admin.',
  },
  servers: [{ url: '/', description: 'Este servidor' }],
  tags: [
    { name: 'IA', description: 'Asistente y visión' },
    { name: 'Administración', description: 'Requiere rol admin' },
    { name: 'Sistema', description: 'Salud y documentación' },
  ],
  components: {
    securitySchemes: {
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          ok: { type: 'boolean', example: false },
          error: { type: 'string' },
          code: { type: 'string', example: 'VALIDACION' },
        },
      },
      ChatRequest: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', maxLength: 1200, example: '¿Qué me pongo para una boda en la playa?' },
          productContext: { type: 'string', maxLength: 40, example: 'VM-DAM-001' },
          sessionKey: { type: 'string', maxLength: 120 },
          history: {
            type: 'array',
            maxItems: 20,
            items: {
              type: 'object',
              required: ['role', 'content'],
              properties: {
                role: { type: 'string', enum: ['user', 'assistant', 'system'] },
                content: { type: 'string', maxLength: 4000 },
              },
            },
          },
        },
      },
      Job: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 12 },
          kind: {
            type: 'string',
            enum: [
              'sales.sync', 'events.simulate', 'sidecar.probe', 'embeddings.rebuild',
              'attrs.extract', 'demand.forecast', 'drift.check',
            ],
          },
          status: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled'] },
          attempts: { type: 'integer' },
          max_attempts: { type: 'integer' },
          duration_ms: { type: ['integer', 'null'] },
          last_error: { type: ['string', 'null'] },
        },
      },
    },
    responses: {
      Validacion: {
        description: 'Cuerpo inválido',
        content: {
          'application/json': {
            schema: {
              allOf: [
                { $ref: '#/components/schemas/Error' },
                {
                  type: 'object',
                  properties: {
                    detalles: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: { campo: { type: 'string' }, mensaje: { type: 'string' } },
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      },
      RateLimit: {
        description: 'Demasiadas peticiones o presupuesto de IA agotado (429)',
        headers: {
          'Retry-After': { schema: { type: 'integer' }, description: 'Segundos de espera' },
        },
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                ok: { type: 'boolean', example: false },
                error: { type: 'string' },
                code: { type: 'string', example: 'RATE_LIMITED' },
              },
            },
          },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Sistema'],
        summary: 'Estado del servicio y de la base',
        responses: { 200: { description: 'OK' }, 503: { description: 'Base no disponible' } },
      },
    },
    '/api/ai/chat': {
      post: {
        tags: ['IA'],
        summary: 'Conversación con la estilista (respuesta completa)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatRequest' } } },
        },
        responses: {
          200: { description: 'Respuesta con sugerencias, memoria y motor usado' },
          400: { $ref: '#/components/responses/Validacion' },
          429: { $ref: '#/components/responses/RateLimit' },
        },
      },
    },
    '/api/ai/chat/stream': {
      post: {
        tags: ['IA'],
        summary: 'Igual que /chat pero en Server-Sent Events',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatRequest' } } },
        },
        responses: {
          200: { description: 'Flujo text/event-stream con eventos start, delta, done y error' },
          400: { $ref: '#/components/responses/Validacion' },
          429: { $ref: '#/components/responses/RateLimit' },
        },
      },
    },
    '/api/ai/feedback': {
      post: {
        tags: ['IA'],
        summary: 'Registra interés implícito (clic, carrito, compra)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sku'],
                properties: {
                  sku: { type: 'string', example: 'VM-DAM-001' },
                  event: { type: 'string', enum: ['clicked', 'added_to_cart', 'purchased', 'viewed'] },
                  sessionKey: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Evento registrado' }, 400: { $ref: '#/components/responses/Validacion' } },
      },
    },
    '/api/ai/size': {
      post: {
        tags: ['IA'],
        summary: 'Calculadora de tallas',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  height: { type: 'number', example: 168 },
                  weight: { type: 'number', example: 60 },
                  bust: { type: 'number', example: 90 },
                  hips: { type: 'number', example: 96 },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Talla y confianza' }, 400: { $ref: '#/components/responses/Validacion' } },
      },
    },
    '/api/ai/style-chat': {
      post: {
        tags: ['IA'],
        summary: 'Asesor de estilismo con RAG (Fase 1)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', maxLength: 1200 },
                  session_id: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Respuesta, productos recuperados y trazas de fases' },
          400: { $ref: '#/components/responses/Validacion' },
          503: { description: 'Sidecar de embeddings no disponible' },
        },
      },
    },
    '/api/ai/visual-search': {
      post: {
        tags: ['IA'],
        summary: 'Busca prendas parecidas a una foto',
        description: 'Acepta JSON { image: dataURL } o binario image/*. La imagen no se guarda.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['image'],
                properties: { image: { type: 'string', description: 'dataURL JPEG/PNG ≤ 512 KB' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Resultados con similitud' },
          413: { description: 'Imagen demasiado grande' },
          422: { description: 'No es una imagen válida' },
          429: { $ref: '#/components/responses/RateLimit' },
        },
      },
    },
    '/api/ai/stats': {
      get: {
        tags: ['Administración'],
        summary: 'KPIs reales de IA (CSAT, latencia, coste)',
        security: [{ bearer: [] }],
        responses: {
          200: { description: 'Métricas de 30 días; null cuando no hay base' },
          403: { description: 'Requiere admin' },
        },
      },
    },
    '/api/admin/ia/jobs': {
      get: {
        tags: ['Administración'],
        summary: 'Estado de la cola y últimos trabajos',
        security: [{ bearer: [] }],
        parameters: [
          { name: 'estado', in: 'query', schema: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled'] } },
          { name: 'limite', in: 'query', schema: { type: 'integer', default: 25, maximum: 100 } },
        ],
        responses: {
          200: { description: 'Resumen por estado + trabajos' },
          403: { description: 'Requiere admin' },
        },
      },
      post: {
        tags: ['Administración'],
        summary: 'Encola un trabajo (dedupe por tipo por defecto)',
        security: [{ bearer: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['kind'],
                properties: {
                  kind: {
                    type: 'string',
                    enum: [
                      'sales.sync', 'events.simulate', 'sidecar.probe', 'embeddings.rebuild',
                      'attrs.extract', 'demand.forecast', 'drift.check',
                    ],
                  },
                  params: { type: 'object', additionalProperties: true },
                  priority: { type: 'integer', minimum: -10, maximum: 10 },
                  maxAttempts: { type: 'integer', minimum: 1, maximum: 10 },
                  dedupeKey: { type: ['string', 'null'], description: 'null desactiva la deduplicación' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Ya había uno igual encolado' },
          202: { description: 'Trabajo encolado' },
          400: { $ref: '#/components/responses/Validacion' },
          403: { description: 'Requiere admin' },
        },
      },
    },
    '/api/admin/ia/jobs/{id}': {
      get: {
        tags: ['Administración'],
        summary: 'Detalle de un trabajo con log y resultado',
        security: [{ bearer: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Trabajo' },
          404: { description: 'No existe' },
        },
      },
    },
    '/api/admin/ia/jobs/{id}/retry': {
      post: {
        tags: ['Administración'],
        summary: 'Reencola un trabajo failed o cancelled',
        security: [{ bearer: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Reencolado' },
          409: { description: 'El trabajo no está en un estado reintentable' },
        },
      },
    },
  },
};

const router = Router();

// En producción el contrato no se publica: describe rutas internas y sirve de
// mapa para un atacante. En desarrollo sigue abierto para poder revisarlo.
if (config.docsRequireAdmin) router.use(requireRole('admin'));

router.get('/openapi.json', (_req, res) => res.json(spec));

router.get('/', (_req, res) => {
  res.type('html').send(`<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>API de IA · VivaModa</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"/>
<style>body{margin:0;background:#fcf8fb}</style></head>
<body><div id="swagger"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>
  window.ui = SwaggerUIBundle({
    url: '/api/docs/openapi.json',
    dom_id: '#swagger',
    deepLinking: true,
    docExpansion: 'list',
    defaultModelsExpandDepth: 0
  });
</script>
</body></html>`);
});

export default router;
