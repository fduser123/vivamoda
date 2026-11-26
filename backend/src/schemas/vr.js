// =====================================================================
// Esquemas de entrada de la realidad aumentada (zod)
//
// El espejo de medidas calcula en el navegador y sólo envía números:
// nunca llega vídeo ni imagen. Aun así se valida todo, porque un cliente
// modificado podría mandar cualquier cosa y esos valores acaban en la
// calculadora de tallas y en el perfil del cliente.
// =====================================================================
import { z } from 'zod';

const cm = (min, max) => z.coerce.number().min(min).max(max);

/** POST /api/vr/medidas — medida estimada por el espejo AR */
export const medidasSchema = z.object({
  height: cm(100, 250),
  bust: cm(50, 200).nullish(),
  waist: cm(50, 200).nullish(),
  hips: cm(50, 200).nullish(),
  shoulders: cm(20, 80).nullish(),
  volume: cm(5, 200).nullish(),
  confidence: z.coerce.number().min(0).max(1).nullish(),
  calibrated: z.coerce.boolean().optional(),
  method: z.literal('silueta-ar').optional(),
});
