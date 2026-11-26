# Dataset de camisetas de varones para el probador AR

Tres herramientas para conseguir imágenes **con licencia o propias**, etiquetarlas
por vista y dejarlas listas para el entrenamiento o la validación del probador.

Todo se ejecuta con el entorno propio del directorio (no toca el Python del
sistema ni el venv de `backend/ai`):

```bash
cd "proyecto 1"
VENV=backend/tools/dataset-camisetas/.venv/bin/python
```

## 1. Grabar o reunir el material

| Vía | Comando | Qué aporta |
|---|---|---|
| **Vídeo propio** (recomendado) | `desde-video.py` | Todas las vistas de la misma prenda, con luz y distancia constantes |
| Fotos con licencia | `recolectar.py` | Volumen y variedad de personas, pero casi todo de frente |
| Pexels (clave gratuita) | `PEXELS_KEY=... recolectar.py` | 80 fotos por página; la única fuente que llega a 1500 rápido |

```bash
# un vídeo, o una carpeta entera: saca 4 fotogramas por segundo
$VENV backend/tools/dataset-camisetas/desde-video.py --video giro-polo.mp4 --fps 4

# fotos de Openverse + Commons (respeta 429 y es reanudable)
$VENV backend/tools/dataset-camisetas/recolectar.py --objetivo 1500

# sólo Pexels
PEXELS_KEY=xxxx $VENV backend/tools/dataset-camisetas/recolectar.py --objetivo 1500 --solo pexels
```

El extractor de vídeo descarta fotogramas borrosos (varianza del laplaciano por
debajo de `--nitidez`, 45 por defecto) y los casi idénticos al anterior (hash
perceptual de 64 bits, distancia ≤ 4). Los fotogramas de vídeo se anotan con
licencia **propia**, nunca como material de terceros.

## 2. Etiquetar por vista y encuadre

```bash
$VENV backend/tools/dataset-camisetas/etiquetar.py \
     --carpeta datasets/camisetas-varones --copiar
```

Usa MediaPipe PoseLandmarker (BlazePose) y deriva:

- **vista**: `frente`, `espalda`, `perfil` (≥ 62° de yaw) o `tres-cuartos`;
- **encuadre**: `completo`, `torso` o `detalle`;
- **medidas de control**: yaw de hombros en grados y visibilidad de cara, hombros
  y caderas en cada foto.

Con `--copiar` deja enlaces duros en `por-vista/<vista>/` para revisar a ojo.

## 3. Dónde queda todo

```
datasets/camisetas-varones/
  imagenes/         0001_<hash8>.jpg …
  manifiesto.jsonl  una línea por imagen: fuente, licencia, autor, URL, hash
  atribucion.csv    lo mismo en CSV, para citar en la memoria
  etiquetas.csv     vista, encuadre, yaw y visibilidades por fichero
  resumen.json      recuento por vista/encuadre y motivos de descarte
  estado.json       contadores del recolector
```

`datasets/` está en `.gitignore`: son cientos de MB de imágenes de terceros.

## Límites medidos (noviembre 2026)

| Fuente | Límite real |
|---|---|
| Wikimedia Commons | `429` con `Retry-After: 600`; ~198 archivos en la categoría de hombres con camiseta |
| Openverse | 20 peticiones/minuto de ráfaga y 200/día (20 resultados por página) |
| Pexels | 200 peticiones/hora, 80 fotos por página (requiere clave gratuita) |

## Protocolo de grabación que funciona con el extractor

1. Móvil en trípode o apoyado, a 2–2,5 m, a la altura del pecho.
2. Luz difusa y constante (ventana grande o dos focos), sin flash ni contraluz.
3. La persona gira **lento y completo**: una vuelta en 15–20 s, sin parar.
4. Dos pasadas: cuerpo entero y de cintura para arriba.
5. Fondo liso y ropa ajustada debajo de la camiseta, para que la silueta se lea.
6. 1080p como mínimo; a 4 fps una vuelta de 90 s deja ~150–250 fotos útiles.

Un vídeo aporta todas las vistas de **una** prenda y **una** persona. Para que el
modelo generalice hacen falta varias personas y varias prendas: el etiquetador
te dirá cuántas fotos de espalda y de perfil tienes de verdad.
