#!/usr/bin/env python3
"""Mide lo que de verdad decide la oclusión, con los dos modelos de esta carpeta.

Para cada imagen calcula:
  · máscaras por parte del cuerpo (parsing SCHP, 20 clases a 473 px);
  · mapa de profundidad relativa (Depth Anything V2 cuantizado, 192 px);
  · si los píxeles de brazo quedan MÁS CERCA que el torso, que es la decisión
    que toma la lente para recortar la manga.

No es un benchmark de precisión: no hay verdad de referencia. Es un diagnóstico
reproducible para comparar versiones del modelo con las mismas imágenes.

Uso:
    backend/ai/.venv/bin/python scripts/medir_oclusion.py ../ar-lens/retrato.jpg
    backend/ai/.venv/bin/python scripts/medir_oclusion.py --json mediciones/oclusion.json ../ar-lens/*.jpg
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent

# Ids del config.json de parsing/ (LIP-20).
NOMBRES = {
    0: "Background", 1: "Hat", 2: "Hair", 3: "Glove", 4: "Sunglasses",
    5: "Upper-clothes", 6: "Dress", 7: "Coat", 8: "Socks", 9: "Pants",
    10: "Jumpsuits", 11: "Scarf", 12: "Skirt", 13: "Face", 14: "Left-arm",
    15: "Right-arm", 16: "Left-leg", 17: "Right-leg", 18: "Left-shoe",
    19: "Right-shoe",
}
TORSO = (5, 6, 7, 10)      # Upper-clothes, Dress, Coat, Jumpsuits
BRAZO = (14, 15)           # Left-arm, Right-arm
GUANTE = (3,)

MEDIA_IMGNET = np.array([0.485, 0.456, 0.406], dtype=np.float32)
DESV_IMGNET = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def tensor(img, lado, media=MEDIA_IMGNET, desv=DESV_IMGNET):
    a = np.asarray(img.resize((lado, lado), Image.BILINEAR), dtype=np.float32) / 255.0
    a = (a - media) / desv
    return a.transpose(2, 0, 1)[None].astype(np.float32)


def cargar(ruta):
    if not Path(ruta).is_file():
        sys.exit(f"No existe {ruta}")
    s = ort.InferenceSession(str(ruta), providers=["CPUExecutionProvider"])
    return s, s.get_inputs()[0].name


def medir_imagen(ruta, sesion_depth, entrada_depth, sesion_parsing, entrada_parsing, lado):
    img = Image.open(ruta).convert("RGB")

    # ---- parsing: qué es cada píxel
    t0 = time.time()
    logits = sesion_parsing.run(None, {entrada_parsing: tensor(img, 473)})[0][0]
    ms_parsing = (time.time() - t0) * 1000
    clases = logits.argmax(0)
    total = clases.size
    torso = np.isin(clases, TORSO)
    brazo = np.isin(clases, BRAZO) | np.isin(clases, GUANTE)

    # ---- profundidad: quién está delante (mayor = más cerca en DA V2)
    t0 = time.time()
    disp = sesion_depth.run(None, {entrada_depth: tensor(img, lado)})[0][0]
    ms_depth = (time.time() - t0) * 1000

    # El mapa de profundidad tiene otra resolución: se muestrea en los píxeles
    # de cada máscara llevando sus coordenadas al mapa.
    h, w = disp.shape
    ys, xs = np.nonzero(torso)
    if ys.size:
        ty = (ys / clases.shape[0] * h).astype(np.int32).clip(0, h - 1)
        tx = (xs / clases.shape[1] * w).astype(np.int32).clip(0, w - 1)
        d_torso = disp[ty, tx]
    else:
        d_torso = np.array([])

    ys, xs = np.nonzero(brazo)
    if ys.size:
        ay = (ys / clases.shape[0] * h).astype(np.int32).clip(0, h - 1)
        ax = (xs / clases.shape[1] * w).astype(np.int32).clip(0, w - 1)
        d_brazo = disp[ay, ax]
    else:
        d_brazo = np.array([])

    # Normaliza por fotograma (0 = lo más lejano, 1 = lo más cercano), como profundo.js.
    lo, hi = float(disp.min()), float(disp.max())
    rango = (hi - lo) or 1.0
    def norm(d):
        return (d - lo) / rango

    resultado = {
        "imagen": str(ruta),
        "parsing_ms": round(ms_parsing, 1),
        "depth_ms": round(ms_depth, 1),
        "lado_depth": lado,
        "fondo_pct": round(100.0 * float((clases == 0).sum()) / total, 1),
        "torso_pct": round(100.0 * float(torso.sum()) / total, 1),
        "brazo_pct": round(100.0 * float(brazo.sum()) / total, 1),
        "clases_top": {},
        "depth_torso": None,
        "depth_brazo": None,
        "brazo_mas_cerca_pct": None,
        "veredicto": "sin datos",
    }

    vals, cuentas = np.unique(clases, return_counts=True)
    for v, c in sorted(zip(vals.tolist(), cuentas.tolist()), key=lambda x: -x[1]):
        if 100.0 * c / total >= 1.0:
            resultado["clases_top"][NOMBRES.get(v, str(v))] = round(100.0 * c / total, 1)

    if d_torso.size and d_brazo.size:
        nt, nb = norm(d_torso), norm(d_brazo)
        umbral = float(np.median(nt))
        mas_cerca = float((nb > umbral).mean())
        resultado.update(
            depth_torso=round(float(nt.mean()), 3),
            depth_brazo=round(float(nb.mean()), 3),
            brazo_mas_cerca_pct=round(100.0 * mas_cerca, 1),
            # El margen 0,10 es el que usa la lente para recortar la manga.
            veredicto=(
                "brazo delante del torso"
                if float(nb.mean()) - umbral > 0.10
                else "sin oclusión clara"
            ),
        )
    elif not d_brazo.size:
        resultado["veredicto"] = "no se detecta brazo (encuadre o pose)"
    elif not d_torso.size:
        resultado["veredicto"] = "no se detecta torso"

    return resultado


def main():
    ap = argparse.ArgumentParser(description="Diagnóstico de oclusión brazo/torso")
    ap.add_argument("imagenes", nargs="+")
    ap.add_argument("--depth", default=str(RAIZ / "depth" / "model_quantized.onnx"))
    ap.add_argument("--parsing", default=str(RAIZ / "parsing" / "schp-lip-20-int8.onnx"))
    ap.add_argument("--lado", type=int, default=182,
                    help="lado de entrada del mapa de profundidad; la red devuelve 14·⌊lado/14⌋")
    ap.add_argument("--json", default="")
    a = ap.parse_args()

    if a.lado < 28:
        sys.exit("--lado demasiado pequeño (mínimo 28)")
    lado = a.lado
    efectivo = 14 * (lado // 14)
    if efectivo != lado:
        print(f"aviso: {lado} no es múltiplo de 14; la red devuelve {efectivo}×{efectivo}")

    sd, ed = cargar(a.depth)
    sp, ep = cargar(a.parsing)
    # Calentar: la primera pasada incluye la inicialización del grafo.
    dummy = tensor(Image.new("RGB", (64, 64), (128, 128, 128)), lado)
    sd.run(None, {ed: dummy})
    sp.run(None, {ep: tensor(Image.new("RGB", (64, 64), (128, 128, 128)), 473)})

    filas = []
    for ruta in a.imagenes:
        r = medir_imagen(ruta, sd, ed, sp, ep, lado)
        filas.append(r)
        print(
            f"{Path(ruta).name:<28} brazo {r['brazo_pct']:>5.1f}%  torso {r['torso_pct']:>5.1f}%  "
            f"fondo {r['fondo_pct']:>5.1f}%  brazo/torso {r['depth_brazo']} / {r['depth_torso']}  "
            f"→ {r['veredicto']}"
        )
        print(f"{'':28} depth {r['depth_ms']:.0f} ms · parsing {r['parsing_ms']:.0f} ms · {r['clases_top']}")

    if a.json:
        destino = Path(a.json)
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(json.dumps({"modelos": {"depth": a.depth, "parsing": a.parsing}, "resultados": filas},
                                      indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\ninforme: {destino}")

    print("\nNota: sin verdad de referencia esto es un diagnóstico, no una métrica de precisión.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
