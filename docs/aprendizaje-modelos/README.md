# Aprendizaje de modelos — cuaderno de VivaModa

Cuatro documentos en PDF, más las plantillas de datos y las mediciones que los
respaldan. Todo lo que aparece como cifra se puede reproducir con un comando;
el registro está en [`datos/mediciones.json`](datos/mediciones.json).

## Documentos

| PDF | Qué responde | Páginas |
|---|---|---|
| [`pdf/01-como-aprenden-los-modelos.pdf`](pdf/01-como-aprenden-los-modelos.pdf) | Qué es entrenar, qué etapas existen, qué es LoRA/QLoRA y cómo se lee una métrica | 7 |
| [`pdf/02-datos-y-formatos.pdf`](pdf/02-datos-y-formatos.pdf) | Qué datos entregar, en qué formato exacto y cuántos hacen falta | 6 |
| [`pdf/03-local-o-nube.pdf`](pdf/03-local-o-nube.pdf) | Si conviene entrenar en este equipo o en la nube, con memoria, tiempo y costo | 5 |
| [`pdf/04-kit-vivamoda.pdf`](pdf/04-kit-vivamoda.pdf) | El procedimiento completo de Aria y del reconocedor de imágenes, paso a paso | 5 |

## Plantillas de datos

En [`formatos/`](formatos/) hay un archivo por formato, con ejemplos reales del
catálogo: conversación (SFT), instrucción-respuesta, preferencias (DPO),
clasificación de imágenes (CSV), registro con vector, JSON Schema, configuración
QLoRA y ficha de dataset. Ver [`formatos/LEEME.md`](formatos/LEEME.md).

## Compilar los PDF

Requiere TeX Live con `pdflatex` (probado con pdfTeX 3.141592653-2.6-1.40.25,
TeX Live 2023/Debian).

```bash
cd docs/aprendizaje-modelos/latex
bash compilar.sh
```

Los PDF quedan en `../pdf/`. El script compila dos veces cada documento (para el
índice) y se detiene en el primer error.

## Cómo se comprueban las cifras

```bash
cd backend
# dataset de chat: filas, tamaños y hashes
wc -l ai/datos/aria/dataset.jsonl ai/datos/aria/train.jsonl ai/datos/aria/val.jsonl
sha256sum ai/datos/aria/dataset.jsonl
# métricas del reconocedor
node -e "const m=require('./ai/models/reconocedor-imagen/metricas.json');console.log(m.resumen)"
# hardware
lscpu | head -16; free -h; nvidia-smi
```

## Alcance

Estos documentos explican el aprendizaje **aplicado a este proyecto**: un modelo
de chat de 3B servido con Ollama y tres cabezas de clasificación sobre
embeddings de FashionCLIP. No son un manual de entrenamiento desde cero: ese
caso (preentrenamiento) se describe solo para situar las etapas y se descarta
explícitamente por costo.
