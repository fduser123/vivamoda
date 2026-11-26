// =====================================================================
// Esquemas de entrada de la IA (zod)
//
// El informe pedía validación declarativa: antes cada handler repetía sus
// propios `if` y aceptaba campos de cualquier tipo. Estos esquemas son la
// definición única que también alimenta la documentación OpenAPI.
// =====================================================================
import { z } from 'zod';
import { KIND_NAMES } from '../jobs/kinds.js';

const texto = (max = 1200) => z.string().trim().min(1).max(max);
const idOpcional = z.string().trim().max(120).nullish();

/** POST /api/ai/chat y /chat/stream */
export const chatSchema = z.object({
  message: texto(),
  productContext: z.string().trim().max(40).nullish(),
  sessionKey: idOpcional,
  history: z.array(z.object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.string().max(4000),
  })).max(20).optional(),
});

/** POST /api/ai/feedback */
export const feedbackSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  event: z.enum(['clicked', 'added_to_cart', 'purchased', 'viewed']).optional(),
  sessionKey: idOpcional,
});

/** POST /api/ai/size */
export const sizeSchema = z.object({
  height: z.coerce.number().min(100).max(250).optional(),
  weight: z.coerce.number().min(30).max(250).optional(),
  bust: z.coerce.number().min(50).max(200).optional(),
  hips: z.coerce.number().min(50).max(200).optional(),
});

/** POST /api/ai/style-chat */
export const styleChatSchema = z.object({
  message: texto(),
  session_id: idOpcional,
});

/** POST /api/admin/ia/jobs */
export const jobSchema = z.object({
  kind: z.enum(KIND_NAMES),
  params: z.record(z.string(), z.unknown()).optional(),
  priority: z.coerce.number().int().min(-10).max(10).optional(),
  maxAttempts: z.coerce.number().int().min(1).max(10).optional(),
  dedupeKey: z.union([z.string().trim().max(120), z.null()]).optional(),
});
