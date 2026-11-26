#!/usr/bin/env python3
"""Fusiona un adaptador LoRA con su modelo base en un checkpoint completo.

Es el paso previo a convertir a GGUF: llama.cpp necesita los pesos ya
fusionados. Se ejecuta en CPU (un 3B en fp16 ocupa ~6 GB de RAM).

    python ai/aria/fusionar_lora.py --base Qwen/Qwen2.5-3B-Instruct \
        --adapter ai/models/aria-lora --salida ai/models/aria-fusion
"""
import argparse
import sys
from pathlib import Path


def main():
    p = argparse.ArgumentParser(description="Fusionar LoRA con el modelo base")
    p.add_argument("--base", default="Qwen/Qwen2.5-3B-Instruct")
    p.add_argument("--adapter", required=True)
    p.add_argument("--salida", required=True)
    a = p.parse_args()

    if not Path(a.adapter).exists():
        sys.exit(f"No existe el adaptador {a.adapter}. Entrena primero con entrenar_lora.py")

    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    print(f"[aria] cargando {a.base} en fp16 (CPU)…")
    modelo = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.float16, device_map="cpu")
    modelo = PeftModel.from_pretrained(modelo, a.adapter)
    print("[aria] fusionando adaptador…")
    fusionado = modelo.merge_and_unload()
    Path(a.salida).mkdir(parents=True, exist_ok=True)
    fusionado.save_pretrained(a.salida, safe_serialization=True)
    AutoTokenizer.from_pretrained(a.base).save_pretrained(a.salida)
    print(f"[aria] checkpoint fusionado en {a.salida}")


if __name__ == "__main__":
    main()
