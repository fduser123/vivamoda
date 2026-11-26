# Formatos de datos para entrenar modelos

Esta carpeta contiene un archivo de ejemplo por cada formato que se usa de
verdad para entrenar o afinar un modelo. Los ejemplos no son inventados: salen
del catálogo y del dataset de VivaModa, y las cifras están en
`../datos/mediciones.json` con el comando que las produce.

| Archivo | Formato | Para qué sirve | Quién lo consume |
|---|---|---|---|
| `chat-sft.jsonl` | JSONL de conversación (`messages`) | Enseñar tono, persona y respuestas de dominio | `SFTTrainer` (TRL), `ollama create`, `entrenar_lora.py` |
| `instrucciones-alpaca.jsonl` | JSONL `instruction/input/output` | Ajuste fino genérico, compatible con casi todo | `datasets`, Axolotl, LLaMA-Factory |
| `preferencias-dpo.jsonl` | JSONL `prompt/chosen/rejected` | Enseñar *cuál* respuesta es mejor (alineamiento) | `DPOTrainer` (TRL) |
| `vision-clasificacion.csv` | CSV | Etiquetar imágenes para clasificación | `entrenar_reconocedor.mjs`, cualquier script |
| `vision-registro.json` | JSON con vector de 512 d | Registro individual imagen → etiquetas | `image-recognizer.js` |
| `esquema-dataset.schema.json` | JSON Schema | Validar el dataset antes de entrenar | `ajv`, editores, CI |
| `config-qlora.yaml` | YAML | Reproducir el entrenamiento con los mismos hiperparámetros | `entrenar_lora.py`, lectura humana |
| `ficha-dataset.md` | Markdown | Documentar origen, licencia y límites del dataset | Personas y auditorías |

## Reglas que valen para todos

1. **UTF-8 sin BOM.** Una fila = una línea = un JSON válido (o una fila CSV).
2. **Sin líneas en blanco** al final de un JSONL: algunos cargadores las cuentan
   como ejemplo vacío.
3. **Sin duplicados exactos.** En el dataset del proyecto hay 54 preguntas
   repetidas de 2.011 (2,7 %): se toleran, pero se miden.
4. **El último turno siempre es del asistente**: es lo que el modelo aprende a
   predecir.
5. **Etiquetas normalizadas** (minúsculas, sin tildes, sin espacios dobles) para
   que "Marrón" y "marron" no se conviertan en dos clases.
6. **Cada fila debe poder rastrearse** hasta su origen (tabla, SKU o documento).

## Cómo validar

```bash
cd backend
# JSON válido línea a línea y campos obligatorios
node -e "const fs=require('fs');fs.readFileSync('ai/datos/aria/dataset.jsonl','utf8').trim().split('\n').forEach((l,i)=>{const r=JSON.parse(l);if(!r.messages?.length)throw new Error('fila '+i)})"
# conteo y tipos
node ai/aria/preparar_entrenamiento.mjs
```

Si el esquema no valida, no se entrena: se corrige el dato.
