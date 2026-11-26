"""Descarga pares RGB-profundidad reales de NYUv2 a una carpeta aparte.

Fuente: `vikhyatk/nyu_depth_v2` en HuggingFace (parquet con PNG + TIFF float).
Es el mismo dataset etiquetado que los 60 pares de `datos/depth/nuy/`, pero
completo: 1.449 pares (654 validación + 795 entrenamiento).

Se lee en *streaming*, así que el tamaño descargado crece con las imágenes que
se van tomando, no con los shards enteros. Cada par se guarda como `.h5` con el
mismo esquema que ya lee `entrenar_dav2.py`:

    rgb    (3, 480, 640) uint8
    depth  (480, 640)    float32   (metros, 0 = sin medida)

Es reanudable: si un `.h5` ya existe, se salta.
"""
import argparse
import time
from pathlib import Path

import h5py
import numpy as np
from datasets import load_dataset

REPO = "vikhyatk/nyu_depth_v2"
SPLITS = ["validation", "train"]


def guardar(rgb, prof, destino):
    with h5py.File(destino, "w") as h:
        h.create_dataset("rgb", data=np.transpose(rgb, (2, 0, 1)).astype(np.uint8))
        h.create_dataset("depth", data=prof.astype(np.float32))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default="datos/depth/nyu-ampliado")
    ap.add_argument("--max", type=int, default=0, help="0 = todos")
    ap.add_argument("--minutos", type=float, default=45.0)
    args = ap.parse_args()

    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)
    limite = time.time() + args.minutos * 60
    total = 0
    t0 = time.time()

    for split in SPLITS:
        if time.time() > limite:
            break
        print(f"== split {split} ==", flush=True)
        ds = load_dataset(REPO, split=split, streaming=True)
        for i, ex in enumerate(ds):
            if time.time() > limite or (args.max and total >= args.max):
                print(f"límite alcanzado tras {total} pares", flush=True)
                return
            destino = salida / f"{split}_{i:05d}.h5"
            if destino.exists():
                continue
            rgb = np.asarray(ex["image"].convert("RGB"))
            prof = np.asarray(ex["depth_map"], dtype=np.float32)
            if rgb.shape[:2] != prof.shape[:2]:
                print(f"  {destino.name}: formas {rgb.shape[:2]} vs {prof.shape[:2]}, se omite", flush=True)
                continue
            if not np.isfinite(prof).all() or prof.max() <= 0:
                continue
            guardar(rgb, prof, destino)
            total += 1
            if total % 25 == 0:
                vel = total / max(1e-6, time.time() - t0)
                print(f"  {total} pares · {vel * 60:.1f}/min · quedan {int(limite - time.time())}s", flush=True)

    print(f"terminado: {total} pares nuevos en {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
