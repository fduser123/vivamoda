"""Exporta Depth Anything V2 Small a ONNX para el probador AR.

Salida estática 192x192 (la resolución con la que se va a inferir en el
navegador: 256 tardaba 662 ms por mapa y 192 baja a ~340 ms). Genera dos
variantes y las compara:

  depth-dav2-192.onnx        fp32, la que usa la lente
  depth-dav2-192-int8.onnx   cuantización dinámica, 27 MB

Valida que ONNX reproduce la salida de PyTorch y mide latencia en CPU.
"""
import time
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from PIL import Image
from torch import nn
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

RAIZ = Path(__file__).resolve().parent
ORIGEN = RAIZ / "models" / "depth-dav2-finetuned"
# El modelo base es el que se validó con fotos arbitrarias; el fine-tune solo
# vio interiores de NYUv2, así que no se usa para el navegador.
BASE = "depth-anything/Depth-Anything-V2-Small-hf"
SALIDA = RAIZ.parent.parent / "ar-lens" / "modelos"
TAM = 192


class Envoltorio(nn.Module):
    def __init__(self, modelo):
        super().__init__()
        self.modelo = modelo

    def forward(self, pixel_values):
        return self.modelo(pixel_values=pixel_values).predicted_depth


def exportar():
    SALIDA.mkdir(parents=True, exist_ok=True)
    proc = AutoImageProcessor.from_pretrained(BASE)
    modelo = AutoModelForDepthEstimation.from_pretrained(BASE).eval()
    env = Envoltorio(modelo).eval()

    ruta = SALIDA / f"depth-dav2-{TAM}.onnx"
    dummy = torch.randn(1, 3, TAM, TAM)
    print(f"exportando {ruta.name} ...", flush=True)
    with torch.no_grad():
        torch.onnx.export(
            env,
            dummy,
            ruta,
            opset_version=17,
            input_names=["pixel_values"],
            output_names=["predicted_depth"],
            do_constant_folding=True,
            dynamo=False,
        )
    print(f"fp32: {ruta.stat().st_size / 1e6:.1f} MB", flush=True)
    return ruta, modelo, proc, dummy


def cuantizar(ruta):
    from onnxruntime.quantization import QuantType, quantize_dynamic

    destino = ruta.with_name(ruta.stem + "-int8.onnx")
    quantize_dynamic(str(ruta), str(destino), weight_type=QuantType.QInt8)
    print(f"int8: {destino.stat().st_size / 1e6:.1f} MB", flush=True)
    return destino


def validar(ruta, modelo, proc, dummy):
    sesion = ort.InferenceSession(str(ruta), providers=["CPUExecutionProvider"])
    with torch.no_grad():
        ref = Envoltorio(modelo)(dummy).numpy()

    entrada = dummy.numpy()
    t = time.time()
    salida = sesion.run(None, {"pixel_values": entrada})[0]
    ms = (time.time() - t) * 1000

    forma_ok = salida.shape == ref.shape
    # DA V2 da profundidad relativa: se comparan las formas y la correlación,
    # no los valores absolutos (la escala es libre).
    a, b = salida.ravel(), ref.ravel()
    corr = float(np.corrcoef(a, b)[0, 1])
    dif = float(np.abs(a - b).max())
    print(
        f"  {ruta.name}: forma {salida.shape} {'OK' if forma_ok else 'DISTINTA'} · "
        f"correlación {corr:.6f} · dif máx {dif:.2e} · {ms:.0f} ms por pasada",
        flush=True,
    )
    return {"forma": list(salida.shape), "correlacion": round(corr, 6), "ms": round(ms, 1)}


def main():
    ruta, modelo, proc, dummy = exportar()
    onnx.checker.check_model(str(ruta))
    print("onnx.checker: OK", flush=True)

    fp32 = validar(ruta, modelo, proc, dummy)
    int8 = validar(cuantizar(ruta), modelo, proc, dummy)

    # Una imagen real para confirmar que el mapa tiene sentido.
    foto = Image.open(RAIZ.parent.parent / "ar-lens" / "cuerpo.jpg").convert("RGB")
    ent = proc(images=foto, size={"height": TAM, "width": TAM}, return_tensors="np")
    sesion = ort.InferenceSession(str(ruta), providers=["CPUExecutionProvider"])
    d = sesion.run(None, {"pixel_values": ent["pixel_values"]})[0][0]
    print(f"\nfoto real: mapa {d.shape} rango {d.min():.2f}..{d.max():.2f}", flush=True)

    import json

    (SALIDA / "depth-dav2-onnx.json").write_text(
        json.dumps({"resolucion": TAM, "fp32": fp32, "int8": int8}, indent=2)
    )


if __name__ == "__main__":
    main()
