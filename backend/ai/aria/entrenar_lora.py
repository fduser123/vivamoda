#!/usr/bin/env python3
"""Entrenamiento QLoRA del modelo de chat de Aria (VivaModa).

Lee los JSONL de ai/datos/aria (formato {messages:[...]}) y guarda un adaptador
LoRA en ai/models/aria-lora. No toca el modelo en producción: la sustitución se
hace después con exportar_gguf.sh.

Ejemplos:
    python ai/aria/entrenar_lora.py
    python ai/aria/entrenar_lora.py --base Qwen/Qwen2.5-1.5B-Instruct --epocas 2
    python ai/aria/entrenar_lora.py --sin-4bit --salida ai/models/aria-lora-fp16

Requiere GPU (12 GB+; Colab T4 sirve). En CPU un 3B no es viable: el script se
detiene salvo que se pase --permitir-cpu.
"""
import argparse
import json
import sys
import time
from pathlib import Path

AQUI = Path(__file__).resolve().parent
BACKEND = AQUI.parent.parent
DATOS = AQUI.parent / "datos" / "aria"


def argumentos():
    p = argparse.ArgumentParser(description="QLoRA del chat de Aria")
    p.add_argument("--base", default="Qwen/Qwen2.5-3B-Instruct")
    p.add_argument("--train", default=str(DATOS / "train.jsonl"))
    p.add_argument("--val", default=str(DATOS / "val.jsonl"))
    p.add_argument("--salida", default=str(BACKEND / "ai" / "models" / "aria-lora"))
    p.add_argument("--epocas", type=float, default=3)
    p.add_argument("--lr", type=float, default=2e-4)
    p.add_argument("--r", type=int, default=16)
    p.add_argument("--alpha", type=int, default=32)
    p.add_argument("--batch", type=int, default=1)
    p.add_argument("--acumulacion", type=int, default=8)
    p.add_argument("--max-seq", type=int, default=1024)
    p.add_argument("--sin-4bit", action="store_true", help="Sin cuantización 4-bit (necesita más VRAM)")
    p.add_argument("--permitir-cpu", action="store_true", help="Permite entrenar en CPU (muy lento)")
    return p.parse_args()


def main():
    a = argumentos()

    for ruta in (a.train, a.val):
        if not Path(ruta).exists():
            sys.exit(f"No existe {ruta}. Ejecuta: npm run ai:aria:kit")

    import torch
    from datasets import load_dataset
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
    from trl import SFTConfig, SFTTrainer

    if not torch.cuda.is_available() and not a.permitir_cpu:
        sys.exit(
            "No hay GPU visible (torch.cuda.is_available() == False).\n"
            "Entrena en Colab/GPU o usa --permitir-cpu solo para una prueba mínima."
        )

    print(f"[aria] base={a.base} salida={a.salida} 4bit={not a.sin_4bit}")

    tokenizer = AutoTokenizer.from_pretrained(a.base)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    cuantizacion = None
    if not a.sin_4bit and torch.cuda.is_available():
        cuantizacion = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=torch.bfloat16,
            bnb_4bit_use_double_quant=True,
        )

    modelo = AutoModelForCausalLM.from_pretrained(
        a.base,
        quantization_config=cuantizacion,
        device_map="auto",
        torch_dtype=torch.bfloat16 if torch.cuda.is_available() else torch.float32,
    )
    modelo.config.use_cache = False
    if cuantizacion is not None:
        modelo = prepare_model_for_kbit_training(modelo)

    lora = LoraConfig(
        r=a.r,
        lora_alpha=a.alpha,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )
    modelo = get_peft_model(modelo, lora)
    modelo.print_trainable_parameters()

    datos = load_dataset("json", data_files={"train": a.train, "validation": a.val})
    print(f"[aria] train={len(datos['train'])} val={len(datos['validation'])}")

    bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
    config = SFTConfig(
        output_dir=a.salida,
        num_train_epochs=a.epocas,
        per_device_train_batch_size=a.batch,
        per_device_eval_batch_size=1,
        gradient_accumulation_steps=a.acumulacion,
        learning_rate=a.lr,
        lr_scheduler_type="cosine",
        warmup_ratio=0.03,
        logging_steps=10,
        save_strategy="epoch",
        eval_strategy="epoch",
        save_total_limit=2,
        bf16=bf16,
        fp16=torch.cuda.is_available() and not bf16,
        max_seq_length=a.max_seq,
        packing=False,
        report_to="none",
        gradient_checkpointing=True,
    )

    entrenador = SFTTrainer(
        model=modelo,
        args=config,
        train_dataset=datos["train"],
        eval_dataset=datos["validation"],
        tokenizer=tokenizer,
    )

    inicio = time.time()
    resultado = entrenador.train()
    duracion = round(time.time() - inicio, 1)

    entrenador.save_model(a.salida)
    tokenizer.save_pretrained(a.salida)

    historial = [h for h in entrenador.state.log_history if "loss" in h or "eval_loss" in h]
    informe = {
        "base": a.base,
        "salida": a.salida,
        "metodo": "qlora" if cuantizacion is not None else "lora",
        "hiperparametros": {
            "r": a.r, "alpha": a.alpha, "dropout": 0.05, "lr": a.lr,
            "epocas": a.epocas, "batch": a.batch, "acumulacion": a.acumulacion,
            "max_seq": a.max_seq, "4bit": cuantizacion is not None,
        },
        "filas": {"train": len(datos["train"]), "val": len(datos["validation"])},
        "duracion_s": duracion,
        "metricas_finales": {k: v for k, v in vars(resultado).items() if isinstance(v, (int, float))},
        "historial": historial,
        "siguiente": "bash ai/aria/exportar_gguf.sh",
    }
    with open(Path(a.salida) / "entrenamiento.json", "w", encoding="utf-8") as f:
        json.dump(informe, f, ensure_ascii=False, indent=2)

    print(f"[aria] adaptador guardado en {a.salida} ({duracion} s)")
    print(f"[aria] informe: {Path(a.salida) / 'entrenamiento.json'}")


if __name__ == "__main__":
    main()
