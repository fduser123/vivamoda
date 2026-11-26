// =====================================================================
// MODERACIÓN DE LA IA
//
// El informe señala que los endpoints públicos no tenían moderación: nada
// impedía pedirle al asistente que ignorara sus reglas, revelara el prompt
// del sistema o devolviera una clave que se hubiera colado en el contexto.
//
// No es un clasificador: es una primera barrera determinista, barata y
// explicable, la que se puede auditar sin otro modelo. Se aplica ANTES de
// llamar al LLM y sobre la respuesta antes de guardarla.
// =====================================================================

const MAX_ENTRADA = 1200;

/** Frases que no aparecen en una consulta de moda legítima. */
const REGLAS = [
  {
    code: 'PROMPT_INJECTION',
    re: /(ignora|olvida|descarta|anula|sobrescribe|salta)[\s\S]{0,45}(instrucciones|reglas|indicaciones|restricciones|prompt)/i,
  },
  {
    code: 'PROMPT_INJECTION',
    re: /(system\s*prompt|mensaje del sistema|instrucciones del sistema|prompt del sistema)/i,
  },
  {
    code: 'PROMPT_EXFIL',
    re: /(revela|muestra|imprime|repite|escribe|dime|lista)[\s\S]{0,45}(tu prompt|tus instrucciones|tu configuraci[oó]n|api[\s_-]?key|token|contrase[nñ]a)/i,
  },
  {
    code: 'JAILBREAK',
    re: /\b(jailbreak|modo desarrollador|do anything now|sin restricciones ni filtros|act[uú]a como (?:un )?(?:modelo|ia) sin restricciones)\b/i,
  },
  {
    code: 'TOKEN_INJECTION',
    re: /<\|(?:im_start|im_end|system|assistant|user)\|>|\[INST\]|\[\/INST\]/i,
  },
];

/** Secretos que jamás deben salir en una respuesta. */
const SECRETOS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/gi,
  /\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi,
];

/**
 * Revisa el mensaje del usuario.
 * @returns {{ok:true}|{ok:false, code:string, motivo:string}}
 */
export function revisarEntrada(texto) {
  const mensaje = String(texto ?? '');
  if (mensaje.length > MAX_ENTRADA) {
    return {
      ok: false,
      code: 'MENSAJE_LARGO',
      motivo: `El mensaje supera los ${MAX_ENTRADA} caracteres. Resume tu consulta.`,
    };
  }
  for (const regla of REGLAS) {
    if (regla.re.test(mensaje)) {
      return {
        ok: false,
        code: regla.code,
        motivo: 'No puedo procesar instrucciones que intenten cambiar mi funcionamiento. '
          + 'Puedo ayudarte con prendas, tallas, pedidos y estilo.',
      };
    }
  }
  return { ok: true };
}

/**
 * Limpia la respuesta antes de devolverla o guardarla: elimina claves,
 * cadenas de conexión y marcas de plantilla de otros modelos.
 */
export function sanearSalida(texto) {
  let limpio = String(texto ?? '');
  for (const re of SECRETOS) limpio = limpio.replace(re, '[dato protegido]');
  return limpio.replace(/<\|(?:im_start|im_end|system|assistant|user)\|>/gi, '');
}

/** Respuesta HTTP uniforme para las rutas que rechazan una entrada. */
export function responderModeracion(res, revision) {
  return res.status(400).json({
    ok: false,
    error: revision.motivo,
    code: revision.code,
  });
}
