#!/usr/bin/env python3
"""
Entrena el perfil de la prenda a partir de los fotogramas etiquetados.

Qué se aprende: para cada ángulo del cuerpo (yaw de hombros), el ancho de la
prenda en 18 bandas horizontales, medido en unidades de ancho de hombros. Es
justo lo que usa `prenda2d.js` cuando no hay máscara fresca: hoy cae a un perfil
antropométrico escrito a mano; con este modelo usa el perfil medido de TU prenda.

Cómo se mide cada fotograma:
  1. PoseLandmarker → hombros, caderas y yaw.
  2. ImageSegmenter multiclase → clase 4 (ropa) y resto del cuerpo.
  3. Ancho de la clase ropa en 18 bandas entre la línea de hombros y la cadera,
     normalizado por el ancho de hombros en píxeles.

Modelo: regresión ridge sobre una base de Fourier del ángulo
(1, cos kθ, sin kθ para k = 1..3). Es pequeño, se entrena en segundos en CPU y
extrapola de forma suave entre las vistas que existan.

Salida: `perfil-prenda.json` con coeficientes, métricas y el reparto de vistas.

Uso:
  .venv/bin/python entrenar-perfil.py --carpeta ../../../datasets/polo-video
"""
import argparse
import csv
import json
import math
import os
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

AQUI = os.path.dirname(os.path.abspath(__file__))
POSE = os.path.join(AQUI, "pose_landmarker_lite.task")
SEG = os.path.join(AQUI, "selfie_multiclass_256x256.tflite")

BANDAS = 18
GRADO = 3
LAMBDA = 1.0
CLASE_ROPA = 4


def base_angular(yaw_grados):
    """[1, cos kθ, sin kθ] con θ en radianes, para k = 1..GRADO."""
    t = math.radians(yaw_grados)
    f = [1.0]
    for k in range(1, GRADO + 1):
        f.append(math.cos(k * t))
        f.append(math.sin(k * t))
    return f


def realzar(bgr):
    """CLAHE sobre la luminancia: el vídeo de móvil llega muy oscuro y sin este
    paso el segmentador confunde la prenda con el fondo."""
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    l = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(l)
    return cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)


def perfil_de_frame(ruta, pose, seg, realce=True):
    """Devuelve (yaw, [18 anchos normalizados], diagnóstico) o None."""
    try:
        bgr = cv2.imread(ruta)
        if bgr is None:
            return None
        if realce:
            bgr = realzar(bgr)
        img = mp.Image(image_format=mp.ImageFormat.SRGB,
                       data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        rp = pose.detect(img)
        rs = seg.segment(img)
    except Exception:  # noqa: BLE001
        return None
    if not rp.pose_landmarks:
        return None
    lm = rp.pose_landmarks[0]
    mundo = (rp.pose_world_landmarks or [None])[0]

    vh = (getattr(lm[11], "visibility", 1) + getattr(lm[12], "visibility", 1)) / 2
    if vh < 0.5:
        return None

    yaw = None
    if mundo:
        dx = mundo[12].x - mundo[11].x
        dz = mundo[12].z - mundo[11].z
        yaw = math.degrees(math.atan2(abs(dz), abs(dx)))
    if yaw is None:
        return None

    try:
        mascara = rs.category_mask.numpy_view()
    except Exception:  # noqa: BLE001
        return None
    if mascara.ndim == 3:
        mascara = mascara[..., 0]
    alto_m, ancho_m = mascara.shape[:2]

    sy = (lm[11].y + lm[12].y) / 2 * alto_m
    hy = (lm[23].y + lm[24].y) / 2 * alto_m
    if hy - sy < alto_m * 0.1:
        return None
    sx_izq, sx_der = lm[11].x * ancho_m, lm[12].x * ancho_m
    hombros_px = abs(sx_der - sx_izq)
    if hombros_px < ancho_m * 0.05:
        return None
    cx = (sx_izq + sx_der) / 2

    anchos = []
    for i in range(BANDAS):
        y = sy + (hy - sy) * (i / (BANDAS - 1))
        fila = int(round(min(max(y, 0), alto_m - 1)))
        banda = mascara[max(0, fila - 2):fila + 3, :] == CLASE_ROPA
        if not banda.any():
            anchos.append(None)
            continue
        cols = np.where(banda.any(axis=0))[0]
        anchos.append(round(float(cols.max() - cols.min() + 1) / hombros_px, 4))

    if sum(a is not None for a in anchos) < BANDAS * 0.6:
        return None
    # huecos: se interpolan para no perder el fotograma
    validos = [(i, a) for i, a in enumerate(anchos) if a is not None]
    idx = [i for i, _ in validos]
    val = [a for _, a in validos]
    anchos = [float(np.interp(i, idx, val)) for i in range(BANDAS)]
    return yaw, anchos, {"centro": float(cx / ancho_m), "encuadre": float((hy - sy) / alto_m)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--carpeta", default="datasets/polo-video")
    ap.add_argument("--lambda", dest="lam", type=float, default=LAMBDA)
    ap.add_argument("--semilla", type=int, default=7)
    # El CLAHE se probó con el vídeo oscuro y empeoró el resultado (9 fotogramas
    # válidos frente a 25): amplifica el fondo y el segmentador confunde la
    # prenda. Queda como opción, no como valor por defecto.
    ap.add_argument("--realce", action="store_true")
    args = ap.parse_args()

    for f in (POSE, SEG):
        if not os.path.exists(f):
            sys.exit(f"falta el modelo {os.path.basename(f)}")
    imagenes = os.path.join(args.carpeta, "imagenes")
    etiquetas = os.path.join(args.carpeta, "etiquetas.csv")
    if not os.path.isdir(imagenes):
        sys.exit(f"no existe {imagenes}")

    vistas = {}
    if os.path.exists(etiquetas):
        with open(etiquetas, encoding="utf-8") as f:
            for r in csv.DictReader(f):
                vistas[r["fichero"]] = r.get("vista", "?")

    ficheros = sorted(x for x in os.listdir(imagenes) if os.path.isfile(os.path.join(imagenes, x)))
    print(f"[ent] {len(ficheros)} fotogramas en {imagenes}", flush=True)

    op_pose = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=POSE),
        running_mode=vision.RunningMode.IMAGE, num_poses=1)
    op_seg = vision.ImageSegmenterOptions(
        base_options=mp_python.BaseOptions(model_asset_path=SEG),
        running_mode=vision.RunningMode.IMAGE,
        output_category_mask=True, output_confidence_masks=False)

    X, Y, YAW, NOMBRES = [], [], [], []
    with vision.PoseLandmarker.create_from_options(op_pose) as pose, \
            vision.ImageSegmenter.create_from_options(op_seg) as seg:
        for i, nombre in enumerate(ficheros, 1):
            ruta = os.path.join(imagenes, nombre)
            r = perfil_de_frame(ruta, pose, seg, realce=args.realce)
            if not r:
                continue
            yaw, anchos, _ = r
            X.append(base_angular(yaw))
            Y.append(anchos)
            YAW.append(yaw)
            NOMBRES.append(nombre)
            if i % 20 == 0:
                print(f"  {i}/{len(ficheros)} · válidos {len(X)}", flush=True)

    if len(X) < 20:
        sys.exit(f"sólo {len(X)} fotogramas útiles; hacen falta al menos 20")
    X = np.array(X, dtype=np.float64)
    Y = np.array(Y, dtype=np.float64)
    YAW = np.array(YAW)

    rng = np.random.default_rng(args.semilla)
    idx = rng.permutation(len(X))
    corte = max(5, int(len(X) * 0.2))
    test, train = idx[:corte], idx[corte:]

    A = X[train]
    coefs = np.linalg.solve(A.T @ A + args.lam * np.eye(A.shape[1]), A.T @ Y[train])
    # Un ancho de prenda no puede ser negativo ni mayor que dos hombros: fuera
    # de ese rango la predicción es un artefacto de extrapolación, no una medida.
    LIMITES = (0.12, 1.8)
    yaw_min, yaw_max = float(YAW.min()), float(YAW.max())
    pred_test = np.clip(X[test] @ coefs, *LIMITES)
    mae = float(np.mean(np.abs(pred_test - Y[test])))
    base = float(np.mean(np.abs(Y[test] - Y[train].mean(axis=0))))
    ss_res = float(np.sum((Y[test] - pred_test) ** 2))
    ss_tot = float(np.sum((Y[test] - Y[test].mean(axis=0)) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot else 0.0

    perfil_medio = np.clip(coefs[0], *LIMITES).round(4).tolist()
    curvas = {}
    extrapolado = {}
    for vista, grados in (("frente", 0), ("tres-cuartos", 45), ("perfil", 90), ("espalda", 180)):
        vals = np.clip(np.array(base_angular(grados)) @ coefs, *LIMITES)
        curvas[vista] = [round(float(v), 4) for v in vals]
        # fuera del rango observado el valor es una extrapolación, no una medida
        extrapolado[vista] = not (yaw_min - 5 <= grados <= yaw_max + 5)

    salida = {
        "generado": True,
        "fotogramas_validos": len(X),
        "bandas": BANDAS,
        "base": f"fourier grado {GRADO} sobre yaw; ridge lambda {args.lam}",
        "coeficientes": coefs.round(5).tolist(),
        "perfil_medio": perfil_medio,
        "perfil_por_vista": curvas,
        "extrapolado": extrapolado,
        "rango_yaw_observado": [round(yaw_min, 1), round(yaw_max, 1)],
        "limites_ancho": list(LIMITES),
        "realce_clahe": bool(args.realce),
        "metricas": {
            "mae_test": round(mae, 4),
            "mae_base_constante": round(base, 4),
            "mejora_relativa": round(1 - mae / base, 4) if base else None,
            "r2_test": round(r2, 4),
            "n_train": int(len(train)),
            "n_test": int(len(test)),
            "yaw_min": round(float(YAW.min()), 1),
            "yaw_max": round(float(YAW.max()), 1),
        },
        "reparto_vistas": {v: sum(1 for n in NOMBRES if vistas.get(n) == v)
                           for v in ("frente", "tres-cuartos", "perfil", "espalda")},
    }
    destino = os.path.join(args.carpeta, "perfil-prenda.json")
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(salida, f, indent=2, ensure_ascii=False)
    print(json.dumps(salida["metricas"], indent=2, ensure_ascii=False))
    print(f"[ent] modelo guardado en {destino}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
