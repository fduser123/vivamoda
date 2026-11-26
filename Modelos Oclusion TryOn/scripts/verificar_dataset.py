#!/usr/bin/env python3
"""Valida un dataset de segmentación (imágenes + máscaras) antes de entrenar.

Comprueba lo que rompe entrenamientos y no se ve hasta la época 10: máscaras
que faltan, desalineadas, en color en vez de índices, con etiquetas fuera de
rango, clases vacías o imágenes repetidas entre train y validación.

Uso:
    backend/ai/.venv/bin/python scripts/verificar_dataset.py --raiz ../datos/parsing

Estructura esperada:
    <raiz>/imagenes/0001.jpg
    <raiz>/mascaras/0001.png      (modo L o P, un índice 0..N-1 por píxel, 255 = ignorar)
    <raiz>/split.json             (opcional) {"train": [...], "val": [...]}

Sale con código 1 si hay errores; 0 si solo hay avisos.
"""
import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

EXT_IMG = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
EXT_MASK = {".png", ".bmp", ".tif", ".tiff"}


def sha(ruta, trozo=1 << 20):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        while True:
            b = f.read(trozo)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def listar(carpeta, ext):
    if not carpeta.is_dir():
        return {}
    return {p.stem: p for p in sorted(carpeta.iterdir()) if p.is_file() and p.suffix.lower() in ext}


def main():
    ap = argparse.ArgumentParser(description="Valida imágenes + máscaras de segmentación")
    ap.add_argument("--raiz", required=True)
    ap.add_argument("--imagenes", default="imagenes")
    ap.add_argument("--mascaras", default="mascaras")
    ap.add_argument("--clases", type=int, default=20, help="número de clases (ids 0..clases-1)")
    ap.add_argument("--ignorar", type=int, default=255)
    ap.add_argument("--split", default="split.json")
    ap.add_argument("--min-por-clase", type=int, default=0,
                    help="avisa si una clase tiene menos píxeles que esto en todo el dataset")
    ap.add_argument("--json", default="", help="escribe el informe en esta ruta")
    a = ap.parse_args()

    raiz = Path(a.raiz)
    imgs = listar(raiz / a.imagenes, EXT_IMG)
    msks = listar(raiz / a.mascaras, EXT_MASK)
    errores, avisos = [], []

    if not imgs:
        print(f"ERROR: no hay imágenes en {raiz / a.imagenes}", file=sys.stderr)
        return 1

    huerfanas = sorted(set(msks) - set(imgs))
    faltan = sorted(set(imgs) - set(msks))
    if faltan:
        errores.append(f"{len(faltan)} imágenes sin máscara (p. ej. {faltan[:5]})")
    if huerfanas:
        avisos.append(f"{len(huerfanas)} máscaras sin imagen (p. ej. {huerfanas[:5]})")

    pixeles = Counter()
    total = 0
    for nombre in sorted(set(imgs) & set(msks)):
        ruta_img, ruta_msk = imgs[nombre], msks[nombre]
        try:
            img = Image.open(ruta_img)
            img.load()
        except Exception as e:
            errores.append(f"{ruta_img.name}: no se puede leer ({e})")
            continue
        try:
            msk = Image.open(ruta_msk)
            msk.load()
        except Exception as e:
            errores.append(f"{ruta_msk.name}: no se puede leer ({e})")
            continue

        if msk.mode not in {"L", "P", "I", "I;16"}:
            errores.append(f"{ruta_msk.name}: modo {msk.mode}; se espera L o P (índices, no color)")
            continue
        if msk.size != img.size:
            errores.append(f"{nombre}: imagen {img.size} y máscara {msk.size} no coinciden")
            continue

        arr = np.asarray(msk)
        if arr.ndim != 2:
            errores.append(f"{ruta_msk.name}: {arr.ndim} canales; la máscara debe ser de un canal")
            continue
        vals, cuentas = np.unique(arr, return_counts=True)
        for v, c in zip(vals.tolist(), cuentas.tolist()):
            if v == a.ignorar:
                continue
            if v < 0 or v >= a.clases:
                errores.append(f"{ruta_msk.name}: etiqueta {v} fuera de 0..{a.clases - 1}")
                continue
            pixeles[v] += c
            total += c

    # Duplicados entre train y val: la fuga más común.
    ruta_split = raiz / a.split
    split_info = None
    if ruta_split.is_file():
        try:
            split = json.loads(ruta_split.read_text(encoding="utf-8"))
            train, val = set(split.get("train", [])), set(split.get("val", []))
            comunes = sorted(train & val)
            if comunes:
                errores.append(f"{len(comunes)} imágenes en train y val a la vez (p. ej. {comunes[:5]})")
            fuera = sorted((train | val) - set(imgs))
            if fuera:
                avisos.append(f"{len(fuera)} nombres del split no existen en imagenes/")
            sin_split = sorted(set(imgs) - train - val)
            if sin_split:
                avisos.append(f"{len(sin_split)} imágenes no aparecen en split.json")
            split_info = {"train": len(train), "val": len(val), "test": len(split.get("test", []))}
        except Exception as e:
            errores.append(f"split.json ilegible: {e}")
    else:
        avisos.append("no hay split.json: no se puede comprobar fuga train/val")

    # Duplicados exactos de contenido (mismo archivo con otro nombre).
    vistos, repetidos = {}, []
    for nombre, ruta in imgs.items():
        h = sha(ruta)
        if h in vistos:
            repetidos.append((vistos[h], nombre))
        else:
            vistos[h] = nombre
    if repetidos:
        avisos.append(f"{len(repetidos)} imágenes duplicadas por contenido (p. ej. {repetidos[:3]})")

    print(f"imágenes {len(imgs)} · máscaras {len(msks)} · píxeles etiquetados {total:,}".replace(",", "."))
    if split_info:
        print(f"split: train {split_info['train']} · val {split_info['val']} · test {split_info['test']}")
    if total:
        print("\nclase   % píxeles")
        for c in range(a.clases):
            pct = 100.0 * pixeles.get(c, 0) / total
            marca = "  <-- vacía" if pct == 0 else ("  <-- escasa" if pct < 0.5 else "")
            print(f"{c:>5}   {pct:6.2f}{marca}")
            if pixeles.get(c, 0) < a.min_por_clase:
                avisos.append(f"clase {c} con {pixeles.get(c, 0)} píxeles (< {a.min_por_clase})")
        vacias = [c for c in range(a.clases) if pixeles.get(c, 0) == 0]
        if vacias:
            avisos.append(f"clases sin ningún píxel: {vacias}")

    for e in errores:
        print(f"ERROR   {e}")
    for w in avisos:
        print(f"AVISO   {w}")

    informe = {
        "raiz": str(raiz),
        "imagenes": len(imgs),
        "mascaras": len(msks),
        "pixeles": {str(k): v for k, v in sorted(pixeles.items())},
        "split": split_info,
        "errores": errores,
        "avisos": avisos,
        "ok": not errores,
    }
    if a.json:
        Path(a.json).parent.mkdir(parents=True, exist_ok=True)
        Path(a.json).write_text(json.dumps(informe, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\ninforme: {a.json}")

    print("\n" + ("LISTO para entrenar" if not errores else "CORRIGE los errores antes de entrenar"))
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())
