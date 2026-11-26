"""Instala y prueba Depth Anything V2 Small (Apache-2.0).

Carga el modelo desde Hugging Face, estima profundidad de una foto del proyecto,
guarda el mapa de profundidad y mide latencia en CPU.
"""
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

RAIZ = Path(__file__).resolve().parent
SALIDA = RAIZ / "models" / "depth-dav2"
MODELO = "depth-anything/Depth-Anything-V2-Small-hf"
FOTO = RAIZ.parent.parent / "ar-lens" / "cuerpo.jpg"


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    print(f"descargando {MODELO} ...")
    t0 = time.time()
    proc = AutoImageProcessor.from_pretrained(MODELO)
    model = AutoModelForDepthEstimation.from_pretrained(MODELO)
    model.eval()
    print(f"modelo cargado en {time.time() - t0:.1f}s")

    n = sum(p.numel() for p in model.parameters())
    print(f"parámetros: {n / 1e6:.1f} M")

    foto = Image.open(FOTO).convert("RGB") if FOTO.exists() else Image.new("RGB", (480, 640), "gray")
    print(f"imagen: {foto.size}")

    with torch.no_grad():
        entradas = proc(images=foto, return_tensors="pt")
        for i in range(3):
            t = time.time()
            salida = model(**entradas).predicted_depth
            print(f"pasada {i + 1}: {time.time() - t:.2f}s")

    d = torch.nn.functional.interpolate(
        salida.unsqueeze(1), size=foto.size[::-1], mode="bicubic", align_corners=False
    ).squeeze()
    d = d.numpy()
    norm = (d - d.min()) / (d.max() - d.min() + 1e-8)
    Image.fromarray((norm * 255).astype(np.uint8)).save(SALIDA / "profundidad-cuerpo.png")
    print(f"rango de profundidad: {d.min():.2f} .. {d.max():.2f}")
    print(f"mapa guardado en {SALIDA / 'profundidad-cuerpo.png'}")


if __name__ == "__main__":
    main()
