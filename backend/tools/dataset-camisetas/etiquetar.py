#!/usr/bin/env python3
"""
Etiqueta el dataset de camisetas por vista y encuadre, con un modelo entrenado.

Usa MediaPipe PoseLandmarker (BlazePose, Apache-2.0) sobre cada imagen y deriva:
  · vista: frente | espalda | perfil | tres-cuartos
  · encuadre: completo | torso | detalle
  · medidas de control: yaw de hombros, visibilidad de cara y hombros

El yaw sale de los landmarks en metros (pose_world_landmarks): el eje de hombros
proyectado sobre el plano XZ. 0° = hombros paralelos a la cámara (de frente o de
espaldas) y 90° = perfil puro. El frente/espalda lo decide la cara: de espaldas
el modelo sigue viendo la cabeza, pero la nariz y los ojos bajan de visibilidad.

Salida:
  etiquetas.csv     fichero, vista, encuadre, yaw, visibilidades
  resumen.json      recuento por vista y por encuadre, y descartes
  por-vista/...     copias (o enlaces) agrupadas, con --copiar

Uso:
  .venv/bin/python etiquetar.py --carpeta ../../../datasets/camisetas-varones --copiar
"""
import argparse
import csv
import json
import math
import os
import shutil
import sys

from PIL import Image

import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELO = os.path.join(AQUI, "pose_landmarker_lite.task")

HOMBRO_IZQ, HOMBRO_DER = 11, 12
CADERA_IZQ, CADERA_DER = 23, 24
NARIZ, OJO_IZQ, OJO_DER = 0, 2, 5
TOBILLO_IZQ, TOBILLO_DER = 27, 28


def vis(lm, i):
    v = getattr(lm[i], "visibility", None)
    return 1.0 if v is None else float(v)


def clasificar(res):
    """Devuelve (vista, encuadre, metricas) o (None, motivo, {}) si no sirve."""
    if not res.pose_landmarks:
        return None, "sin_pose", {}
    lm = res.pose_landmarks[0]
    mundo = (res.pose_world_landmarks or [None])[0]

    v_hombros = (vis(lm, HOMBRO_IZQ) + vis(lm, HOMBRO_DER)) / 2
    v_caderas = (vis(lm, CADERA_IZQ) + vis(lm, CADERA_DER)) / 2
    v_cara = (vis(lm, NARIZ) + vis(lm, OJO_IZQ) + vis(lm, OJO_DER)) / 3

    if v_hombros < 0.5:
        return None, "sin_hombros", {"v_hombros": round(v_hombros, 3)}
    if v_caderas < 0.35 and v_hombros < 0.7:
        return None, "cuerpo_ilegible", {"v_caderas": round(v_caderas, 3)}

    yaw = None
    if mundo and len(mundo) > HOMBRO_DER:
        dx = mundo[HOMBRO_DER].x - mundo[HOMBRO_IZQ].x
        dz = mundo[HOMBRO_DER].z - mundo[HOMBRO_IZQ].z
        if abs(dx) + abs(dz) > 1e-6:
            yaw = math.degrees(math.atan2(abs(dz), abs(dx)))

    if yaw is None:
        # Sin mundo: el ancho de hombros normalizado por el alto del torso.
        alto = abs(lm[CADERA_IZQ].y - lm[HOMBRO_IZQ].y) or 1e-6
        ancho = abs(lm[HOMBRO_DER].x - lm[HOMBRO_IZQ].x)
        yaw = math.degrees(math.acos(max(0.0, min(1.0, ancho / (alto * 0.62)))))

    if yaw >= 62:
        vista = "perfil"
    elif yaw >= 34:
        vista = "tres-cuartos"
    else:
        vista = "frente" if v_cara >= 0.5 else "espalda"

    encuadre = "completo" if min(vis(lm, TOBILLO_IZQ), vis(lm, TOBILLO_DER)) >= 0.5 else (
        "torso" if v_caderas >= 0.5 else "detalle")

    return vista, encuadre, {
        "yaw": round(yaw, 1),
        "v_cara": round(v_cara, 3),
        "v_hombros": round(v_hombros, 3),
        "v_caderas": round(v_caderas, 3),
    }


def preparar(ruta):
    """MediaPipe no abre WebP: se convierte a JPEG temporal."""
    if not ruta.lower().endswith(".webp"):
        return ruta, None
    tmp = ruta + ".tmp.jpg"
    try:
        Image.open(ruta).convert("RGB").save(tmp, "JPEG", quality=92)
        return tmp, tmp
    except Exception:  # noqa: BLE001
        return ruta, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--carpeta", default="datasets/camisetas-varones")
    ap.add_argument("--copiar", action="store_true", help="agrupa copias en por-vista/")
    ap.add_argument("--limite", type=int, default=0)
    args = ap.parse_args()

    if not os.path.exists(MODELO):
        sys.exit(f"falta el modelo {MODELO} (descárgalo con obtener-modelo.sh)")
    origen = os.path.join(args.carpeta, "imagenes")
    if not os.path.isdir(origen):
        sys.exit(f"no existe {origen}")

    ficheros = sorted(f for f in os.listdir(origen) if os.path.isfile(os.path.join(origen, f)))
    if args.limite:
        ficheros = ficheros[: args.limite]
    print(f"[etq] {len(ficheros)} imágenes en {origen}", flush=True)

    opciones = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=MODELO),
        running_mode=vision.RunningMode.IMAGE,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_pose_presence_confidence=0.5,
    )

    salida = os.path.join(args.carpeta, "etiquetas.csv")
    por_vista = {"frente": 0, "espalda": 0, "perfil": 0, "tres-cuartos": 0}
    por_encuadre = {"completo": 0, "torso": 0, "detalle": 0}
    descartes = {}
    con, sin = 0, 0

    with vision.PoseLandmarker.create_from_options(opciones) as det, \
            open(salida, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["fichero", "vista", "encuadre", "yaw", "v_cara", "v_hombros", "v_caderas"])
        for i, nombre in enumerate(ficheros, 1):
            ruta = os.path.join(origen, nombre)
            ruta_uso, tmp = preparar(ruta)
            try:
                img = mp.Image.create_from_file(ruta_uso)
                res = det.detect(img)
            except Exception as e:  # noqa: BLE001 - imagen corrupta
                descartes[f"error:{type(e).__name__}"] = descartes.get(f"error:{type(e).__name__}", 0) + 1
                sin += 1
                continue
            finally:
                if tmp and os.path.exists(tmp):
                    try:
                        os.unlink(tmp)
                    except OSError:
                        pass

            vista, extra, met = clasificar(res)
            if vista is None:
                descartes[extra] = descartes.get(extra, 0) + 1
                sin += 1
                continue

            w.writerow([nombre, vista, extra, met.get("yaw"), met.get("v_cara"),
                        met.get("v_hombros"), met.get("v_caderas")])
            por_vista[vista] = por_vista.get(vista, 0) + 1
            por_encuadre[extra] = por_encuadre.get(extra, 0) + 1
            con += 1

            if args.copiar:
                destino = os.path.join(args.carpeta, "por-vista", vista)
                os.makedirs(destino, exist_ok=True)
                dst = os.path.join(destino, nombre)
                if not os.path.exists(dst):
                    try:
                        os.link(ruta, dst)
                    except OSError:
                        shutil.copy2(ruta, dst)

            if i % 50 == 0:
                print(f"  {i}/{len(ficheros)} · válidas {con} · descartes {sin}", flush=True)

    resumen = {
        "total": len(ficheros),
        "validas": con,
        "descartadas": sin,
        "por_vista": por_vista,
        "por_encuadre": por_encuadre,
        "motivos_descarte": descartes,
        "modelo": "MediaPipe PoseLandmarker lite (BlazePose)",
    }
    with open(os.path.join(args.carpeta, "resumen.json"), "w", encoding="utf-8") as f:
        json.dump(resumen, f, indent=2, ensure_ascii=False)
    print(json.dumps(resumen, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
