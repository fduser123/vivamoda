# Modelos Oclusion TryOn

Dos modelos para que una prenda quede tapada cuando el cuerpo pasa por delante.
Uno dice **qué es cada píxel** (parsing); el otro, **quién está más cerca**
(profundidad).

## Qué hay

| Archivo | Tamaño | Entrada → salida (leída del ONNX) |
|---|---|---|
| `depth/model_quantized.onnx` | 27,3 MB | `pixel_values [B,3,H,W]` → `predicted_depth [B, 14·⌊H/14⌋, 14·⌊W/14⌋]` |
| `depth/preprocessor_config.json` | — | `DPTImageProcessor`: 518×518, múltiplo de 14, media/desv. ImageNet |
| `parsing/schp-lip-20-int8.onnx` | 68,3 MB | `pixel_values [N,3,473,473]` → `logits [N,20,473,473]` |
| `parsing/config.json` | — | SCHP ResNet-101, 20 clases LIP (ids en `id2label`) |
| `parsing/preprocessor_config.json` | — | `SCHPImageProcessor`: 473×473, media `[0.406,0.456,0.485]` (orden BGR) |
| `scripts/medir_oclusion.py` | — | diagnóstico con los dos modelos |
| `scripts/verificar_dataset.py` | — | valida imágenes y máscaras antes de entrenar |
| `plantillas/split.json`, `plantillas/ficha-dataset.md` | — | reparto y documentación del dataset |
| `mediciones/oclusion-base.json` | — | primeras medidas, para comparar versiones |

Base de la profundidad: Depth Anything V2 Small (DINOv2-S). Base del parsing:
SCHP-LIP, el estándar de *human parsing* con 20 partes del cuerpo.

## Ya están integrados en los probadores

Los dos ONNX se sirven desde `ar-lens/modelos/` y corren en el navegador con
onnxruntime-web 1.20.1 (WASM, un hilo), sin backend ni llamadas a la API:

| Modelo de esta carpeta | Copia servida | Consumidor |
|---|---|---|
| `depth/model_quantized.onnx` | `ar-lens/modelos/depth-oclusion-int8.onnx` (27 MB) | `ar-lens/profundo.js` → `depth-worker.js`; también `mindar-pruebas/cuerpo/` por enlace |
| `parsing/schp-lip-20-int8.onnx` | `ar-lens/modelos/parsing-lip20-int8.onnx` (66 MB) | `ar-lens/parsing.js` → `parsing-worker.js` |

La lente usa profundidad para decidir **cuándo** recortar la manga y parsing para
decidir **dónde** (solo brazo/guante sobre torso). Si la máscara no está vigente,
sigue funcionando con profundidad sola. Medido en este equipo: 275 ms por mapa de
profundidad, ~3 s por máscara de parsing. El banco `mindar-pruebas/cuerpo/` usa el
mismo ONNX de profundidad para su oclusión WebGL.

Comprobación previa: ambos modelos cargan e infieren en el navegador; el de
profundidad da correlación de orden −0,734 en 20 pares de validación NYU frente a
−0,714 del ONNX que se usaba antes. `node ar-lens/test/test-oclusion.mjs` pasa con
los casos de profundidad y los nuevos casos de filtrado por parsing.

## Qué papel juega cada uno en la oclusión

- **Profundidad** = *orden*. Relativa, no metros: 1 = lo más cercano del
  fotograma. Sirve para decidir si la manga va detrás del brazo.
- **Parsing** = *identidad*. Da máscaras de brazo, mano, cara, pelo y prenda con
  bordes nítidos a 473 px, pero no dice quién está delante.

La combinación útil es **parsing para saber qué recortar** (brazos, manos, cuello)
y **profundidad para decidir cuándo**. Además, recortar a la persona antes de
inferir mejora más el orden de capas que reentrenar: en `ar-lens/retrato.jpg` el
parsing detecta torso y brazo; en `ar-lens/cuerpo.jpg` (cuerpo entero, persona
pequeña) devuelve 95,8 % de fondo.

## Latencias (medidas, onnxruntime 1.32, CPU de este equipo)

| Modelo | Resolución | ms por pasada |
|---|---|---|
| Profundidad | 182 px | 50–114 |
| Profundidad | 518 px | 397 |
| Parsing SCHP int8 | 473 px | 290–343 |

En el navegador, con WASM de un solo hilo, la lente mide ~340 ms por mapa y
actualiza a 2–3 Hz. Ninguno de los dos modelos puede correr por frame: son capas
lentas que se reutilizan. La carpeta nueva trae la profundidad en 27,3 MB frente
a los 99 MB fp32 que carga hoy `ar-lens/modelos/depth-dav2-192.onnx`.

El CSP del backend ya permite `worker-src 'self' blob:` y
`script-src 'wasm-unsafe-eval'` (`backend/src/middleware/security.js`), así que
no hay bloqueo para correrlos en el navegador desde la app.

## Entrenar la profundidad

El circuito ya existe en `backend/ai/`: `descargar_profundidad.py` →
`entrenar_dav2_ampliado.py` → `exportar_dav2_onnx.py`.

```bash
cd backend
ai/.venv/bin/python ai/descargar_profundidad.py --salida ai/datos/depth/nyu-ampliado
ai/.venv/bin/python ai/entrenar_dav2_ampliado.py --train 400 --epocas 1 --lr 1e-6 --tam 192
ai/.venv/bin/python ai/exportar_dav2_onnx.py      # 192 px, fp32 + int8, valida correlación
```

Receta: se **congela el backbone** DINOv2 y se entrenan `neck` + `head` (2,73 M
parámetros). Pérdida **afín en disparidad**: se ajustan `a` y `b` por mínimos
cuadrados entre predicción y verdad y se mide L1 relativa solo en píxeles
válidos (`depth > 0,1`; los 0 son "sin medida", no 10 cm). Métricas: AbsRel,
RMSE, δ1.

Resultados ya registrados en `backend/ai/models/depth-*/**.json`:

| Experimento | Config | Resultado | ¿Adoptado? |
|---|---|---|---|
| 60 pares NYU, 392 px | 8 épocas, lr 5e-5 | AbsRel 0,0829 → 0,0727, pero RMSE 0,4707 → 0,5016 | Solo como prueba |
| 1.800 pares, 192 px | 2 épocas, lr 1e-5 | AbsRel 0,1068 → **0,1818** | No: degrada |
| 400 pares, 192 px | 1 época, lr 1e-6 | AbsRel → **0,0998**, RMSE → 0,4402, δ1 → 0,9035 | **Sí, el mejor** |
| 1.200 pares, 192 px | 1 época, lr 1e-6 | AbsRel 0,1040, RMSE y δ1 empeoran | No |
| Destilación con vídeo propio | 5 épocas, lr 1e-5 | Acuerdo con el profesor 0,0220 → 0,0220 | No |

Lecciones: con datos genéricos de interior el modelo ya está en su techo; más
épocas o más `lr` degradan. Entrena a la resolución a la que vas a inferir. No
valides con pares que están dentro del train (los 60 de `datos/depth/nuy` lo
están). La destilación sin verdad de referencia solo puede copiar al profesor.

## Entrenar el parsing

No hay script en el repo todavía; esta es la receta que encaja con el
`config.json` de la carpeta.

- **Datos públicos**: LIP (50.000 imágenes, las mismas 20 clases), ATR, CIHP,
  Pascal-Person-Part.
- **Datos propios**: 500–1.000 imágenes de cuerpo completo con el brazo delante
  del torso. Con menos no se aprende la pose que importa; se puede autoetiquetar
  con el modelo actual y revisar 100 a mano.
- **Etiquetas**: PNG modo L o P, un índice `0–19` por píxel, `255` = ignorar.
  Nunca una máscara en color: el entrenamiento leería índices al azar.
- **Entrenamiento**: entropía cruzada por píxel con pesos por clase + OHEM,
  `ignore_index=255`, SGD con política `poly` (0,9), lr 1e-3 en fine-tune
  (1e-2 desde cero multi-GPU), lote 8, 473×473, 3–5 épocas con backbone
  congelado las dos primeras.
- **Métrica**: mIoU global **y por clase**, sobre todo `Left-arm`, `Right-arm` y
  `Glove`. El mIoU global lo dominan `Background` y `Upper-clothes`.
- **Export**: `torch.onnx.export(..., opset_version=17, input_names=["pixel_values"], output_names=["logits"])`
  y cuantización dinámica int8. Si el int8 baja el mIoU más de un punto, quédate
  en fp32.

## Qué datos y tipos de archivo usar

| Objetivo | Datos | Formato |
|---|---|---|
| Fine-tune de profundidad | 300–2.000 pares RGB + profundidad real | HDF5 `rgb (3,H,W) uint8` + `depth (H,W) float32` en metros, 0 = sin medida (el de `entrenar_dav2.py`); alternativa: JPG + PNG 16 bits en mm, TIFF float32 o NPY |
| Destilación sin GT | vídeo propio del dominio + profesor | `.mp4` → frames `.jpg` a 1 fps |
| Fine-tune de parsing | 500–1.000 imágenes + máscaras | `.jpg` + PNG **L/P 0–19** (255 ignorar) + `labels.json` (`parsing/config.json`) |
| Servir en navegador | modelo exportado | carpeta con `config.json` + `preprocessor_config.json` + `.onnx` |

Estructura recomendada para lo que añadas:

```
datos/oclusion/
  depth/<dominio>/rgb/0001.jpg        + depth/0001.png     (16 bits, mm)
  parsing/<dominio>/imagenes/0001.jpg + mascaras/0001.png  (L, 0-19)
  split.json      # train/val/test por nombre, determinista
  ficha.md        # origen, licencia, quién etiquetó, qué NO cubre
```

## Los dos scripts

```bash
cd "Modelos Oclusion TryOn"
PY=../backend/ai/.venv/bin/python

# 1. Diagnóstico: ¿el brazo queda más cerca que el torso?
$PY scripts/medir_oclusion.py ../ar-lens/retrato.jpg ../ar-lens/cuerpo.jpg \
    --lado 182 --json mediciones/oclusion-base.json

# 2. Antes de entrenar: valida imágenes, máscaras y split
$PY scripts/verificar_dataset.py --raiz ../datos/parsing --clases 20
```

`verificar_dataset.py` sale con código 1 si encuentra imágenes sin máscara,
máscaras en color, etiquetas fuera de rango o la misma imagen en train y val.
Comprobado con un dataset sintético correcto (sale 0) y uno roto (detecta los
cuatro fallos y sale 1).

`medir_oclusion.py` sobre las dos fotos de prueba:

| Imagen | brazo | torso | fondo | profundidad brazo/torso | veredicto |
|---|---|---|---|---|---|
| `retrato.jpg` | 2,6 % | 37,6 % | 52,5 % | 0,896 / 0,729 | brazo delante del torso |
| `cuerpo.jpg` | 0,2 % | 2,6 % | 95,8 % | 0,43 / 0,444 | sin oclusión clara |

Es un diagnóstico reproducible, **no** una métrica de precisión: no hay verdad
de referencia.

## Cómo seguir mejorando sin engañarte

1. **Fija el conjunto de validación** (60–200 imágenes) y no lo toques.
2. **Mide antes y después** con el mismo script y la misma resolución; los JSON
   de entrenamiento ya hacen `ANTES` / `DESPUÉS`.
3. **Añade la métrica del producto**: acierto de orden (brazo delante del torso)
   y estabilidad temporal entre frames. Un mejor AbsRel con parpadeo se ve peor.
4. **Adopta o descarta explícitamente** (`"adoptar": true/false` + `"motivo"`),
   como ya está en los JSON de `backend/ai/models/depth-*`.
5. **Versiona**: `depth-oclusion-v1`, `-v2`, cada uno con su informe y su ONNX.
6. **Prueba lo barato antes de la GPU**: recortar a la persona, y comparar la Z
   de muñeca/codo con la de hombro/cadera usando `pose_world_landmarks` de
   MediaPipe (metros), que ya corre a 30 fps en la lente. Puede resolver el caso
   del brazo sin 27 MB de ONNX ni 50 ms por mapa.

## Límites de esta carpeta

- Los dos ONNX están **exportados, no entrenados aquí**: no hay script de
  entrenamiento del parsing todavía.
- `medir_oclusion.py` usa el umbral 0,10 de la lente; sirve para comparar
  versiones, no para certificar precisión.
- En `retrato.jpg` el parsing reparte 19,6 % en `Upper-clothes` y 18,1 % en
  `Dress`: LIP no distingue bien prendas largas de vestido. Si la oclusión va a
  depender de esa frontera, hay que anotar el dominio propio.
