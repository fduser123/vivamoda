// =====================================================================
// Validación de cuerpos con zod
//
// Devuelve 400 con la lista de campos inválidos en vez de dejar que un
// handler falle a mitad o que un `Number(undefined)` se convierta en NaN.
// El cuerpo validado SUSTITUYE a req.body: los campos desconocidos se
// descartan y no llegan a la lógica.
// =====================================================================
export function validar(schema, fuente = 'body') {
  return (req, res, next) => {
    const resultado = schema.safeParse(req[fuente] ?? {});
    if (!resultado.success) {
      const detalles = resultado.error.issues.map((i) => ({
        campo: i.path.join('.') || '(cuerpo)',
        mensaje: i.message,
      }));
      return res.status(400).json({
        ok: false,
        error: 'Datos inválidos',
        code: 'VALIDACION',
        detalles,
      });
    }
    req[fuente] = resultado.data;
    return next();
  };
}
