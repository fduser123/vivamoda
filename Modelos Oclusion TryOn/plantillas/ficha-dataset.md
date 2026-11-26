# Ficha del dataset de oclusión

Rellena una ficha por conjunto de datos. Sin ella, dentro de dos meses no se
sabrá con qué se entrenó ni por qué el modelo se comporta así.

## Identidad

| Campo | Valor |
|---|---|
| Nombre | |
| Versión | v1.0.0 |
| Fecha | |
| Responsable del etiquetado | |
| Imágenes | |
| Máscaras | |
| SHA-256 del listado | |

## Origen

- Fuente (vídeo propio, fotos de catálogo, dataset público):
- Cámara y condiciones (webcam, móvil, resolución, luz):
- Distancia al sujeto y encuadre:
- ¿Personas reales? Consentimiento y base legal:
- ¿Se usó el modelo anterior para autoetiquetar? ¿Cuántas se revisaron a mano?

## Formato

- Imágenes: JPG/PNG RGB, tamaño original.
- Máscaras: PNG modo L o P, un índice 0–19 por píxel, 255 = ignorar.
- Ids: los de `parsing/config.json` (LIP-20).
- Split: `split.json`, determinista por nombre, estratificado por pose.

## Calidad

- Máscaras revisadas a mano: ___ de ___
- Clases con menos del 0,5 % de píxeles:
- Errores corregidos más frecuentes:
- Resultado de `scripts/verificar_dataset.py`: (pegar el resumen)

## Límites

- Qué **no** cubre (ropa de abrigo, velo, manos con guantes, sillas de ruedas...):
- Sesgos (siempre la misma persona, mismo fondo, misma altura de cámara):
- Riesgo de fuga entre train y val (secuencias repetidas):

## Cómo se regenera

```bash
# comandos exactos
```
