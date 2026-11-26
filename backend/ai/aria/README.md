# Entrenamiento de Aria

Kit para pasar del modelo actual (persona + ejemplos en Ollama) a un **LoRA de
pesos** entrenado con el catálogo real de VivaModa.

## 1. Generar los datos

```bash
cd backend
npm run ai:aria:dataset     # consulta PostgreSQL y escribe dataset.jsonl
npm run ai:aria:preparar    # split train/val + manifiesto.json
```

Salida en `ai/datos/aria/` (ignorada por git):

| Archivo | Contenido |
|---|---|
| `dataset.jsonl` | todos los pares, con `kind` y `synthetic: true` |
| `train.jsonl` | ~90 %, solo `{messages:[...]}` |
| `val.jsonl` | ~10 %, estratificado por tipo, sin fuga con train |
| `resumen.json` | conteo por tipo y fuente |
| `manifiesto.json` | hashes, hiperparámetros y rutas de todo el kit |

Tipos incluidos: precio, tallas, colores, stock, descripción, cuidado, oferta,
talla por tienda, combinación, categoría, ocasión (boda, cóctel, oficina,
casual, deporte, niños, regalo, calzado), envío, devoluciones, retiro, tiendas,
ofertas, pedidos, saludo y fuera de alcance.

## 2. Entrenar (GPU)

```bash
python -m venv .venv-entreno && source .venv-entreno/bin/activate
pip install -r ai/aria/requirements-entrenamiento.txt
python ai/aria/entrenar_lora.py --base Qwen/Qwen2.5-3B-Instruct
```

- QLoRA 4-bit, r=16, alpha=32, lr=2e-4, 3 épocas, secuencia 1024.
- Guarda el adaptador en `ai/models/aria-lora` y `entrenamiento.json` con la
  pérdida de entrenamiento y validación.
- En CPU el script se detiene: un 3B no es viable. En Colab T4 tarda del orden
  de 15-30 min con este dataset.

`--base` debe ser el mismo modelo que luego se exporte. Alternativa si quieres
seguir en la familia del modelo actual: `meta-llama/Llama-3.2-3B-Instruct`
(requiere aceptar la licencia en HuggingFace). Qwen2.5-3B-Instruct es Apache-2.0
y no está restringido.

## 3. Exportar y sustituir el modelo

```bash
bash ai/aria/exportar_gguf.sh
```

Hace cuatro pasos: fusiona el adaptador (`fusionar_lora.py`), clona y prepara
`llama.cpp`, convierte a GGUF y cuantiza a Q4_K_M si hay `cmake`, y recrea
`vivamoda-aria` en Ollama con la persona y los ejemplos de
`construir_modelo.mjs`. El backend no cambia: sigue apuntando a
`LLM_MODEL=vivamoda-aria`.

Requisitos: `git`, `cmake` (opcional pero recomendado) y ~8 GB de disco libre.
Con `SIN_CUANTIZAR=1` se queda en f16, que Ollama también acepta pero ocupa el
doble.

## 4. Verificar

```bash
ollama show vivamoda-aria
curl -s http://127.0.0.1:3000/api/ai/chat -H 'Content-Type: application/json' \
  -d '{"message":"¿Cuánto cuesta la Chaqueta Hombre de Algodón?"}'
```

La respuesta debe traer `model: "vivamoda-aria"`, `llmError: null` y el precio
real del catálogo.

## Volver al modelo anterior

```bash
cd backend
node ai/aria/construir_modelo.mjs --base llama3.2:3b --ejemplos 14
```

## Límites

- El dataset es sintético en su redacción: no hay conversaciones reales de
  clientes ni datos personales.
- El split es determinista por hash; si cambia el catálogo, el reparto cambia y
  hay que regenerar todo con `npm run ai:aria:kit`.
- Entrenar no garantiza mejor calidad: mide la pérdida de validación en
  `entrenamiento.json` y compara respuestas contra el modelo actual antes de
  dejarlo en producción.
