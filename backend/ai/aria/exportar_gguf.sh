#!/usr/bin/env bash
# =====================================================================
# EXPORTACIÓN A OLLAMA — adaptador LoRA -> GGUF -> modelo vivamoda-aria
#
#   bash ai/aria/exportar_gguf.sh
#
# Variables opcionales:
#   BASE        modelo base usado en el entrenamiento (por defecto Qwen2.5-3B-Instruct)
#   ADAPTADOR   carpeta del adaptador (por defecto ai/models/aria-lora)
#   PY          intérprete de Python con torch/transformers/peft (por defecto python3)
#   SIN_CUANTIZAR=1  se queda en GGUF f16 (más pesado, sin compilar llama.cpp)
# =====================================================================
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$(cd "$AQUI/../.." && pwd)"
BASE="${BASE:-Qwen/Qwen2.5-3B-Instruct}"
ADAPTADOR="${ADAPTADOR:-$BACKEND/ai/models/aria-lora}"
FUSION="${FUSION:-$BACKEND/ai/models/aria-fusion}"
LLAMA="$AQUI/llama.cpp"
PY="${PY:-python3}"
GGUF_F16="$AQUI/aria-f16.gguf"
GGUF_Q4="$AQUI/aria-q4_k_m.gguf"

echo "[aria] 1/4 fusionando adaptador"
"$PY" "$AQUI/fusionar_lora.py" --base "$BASE" --adapter "$ADAPTADOR" --salida "$FUSION"

echo "[aria] 2/4 preparando llama.cpp"
if [ ! -d "$LLAMA" ]; then
  git clone --depth 1 https://github.com/ggml-org/llama.cpp "$LLAMA"
fi
"$PY" -m pip install -q -r "$LLAMA/requirements/requirements-convert_hf_to_gguf.txt"

echo "[aria] 3/4 convirtiendo a GGUF"
"$PY" "$LLAMA/convert_hf_to_gguf.py" "$FUSION" --outfile "$GGUF_F16" --outtype f16

GGUF="$GGUF_F16"
if [ "${SIN_CUANTIZAR:-0}" != "1" ] && command -v cmake >/dev/null 2>&1; then
  echo "[aria] cuantizando a Q4_K_M"
  cmake -S "$LLAMA" -B "$LLAMA/build" -DLLAMA_CURL=OFF -DCMAKE_BUILD_TYPE=Release >/dev/null
  cmake --build "$LLAMA/build" --target llama-quantize -j "$(nproc)" >/dev/null
  "$LLAMA/build/bin/llama-quantize" "$GGUF_F16" "$GGUF_Q4" Q4_K_M
  GGUF="$GGUF_Q4"
elif [ "${SIN_CUANTIZAR:-0}" != "1" ]; then
  echo "[aria] cmake no disponible: se usará el GGUF f16 (más pesado)" >&2
fi

echo "[aria] 4/4 recreando el modelo en Ollama"
cd "$BACKEND"
node ai/aria/construir_modelo.mjs --base "$GGUF" --ejemplos 14

echo "[aria] listo. El modelo vivamoda-aria ahora usa los pesos ajustados."
echo "[aria] verifica: curl -s http://127.0.0.1:11434/v1/chat/completions \\"
echo '  -d "{\"model\":\"vivamoda-aria\",\"messages\":[{\"role\":\"user\",\"content\":\"Hola\"}]}"'
