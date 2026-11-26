#!/usr/bin/env python3
"""
Convierte un vídeo en fotogramas útiles para el dataset de camisetas.

Por qué un vídeo y no fotos sueltas: tú controlas la luz, la distancia y el
giro, y una sola grabación de 360° da todas las vistas de la MISMA prenda.
Lo que no arregla es la variedad de personas y prendas: eso pide varios vídeos.

Por cada fotograma candidato:
  · muestrea a los fps pedidos (4 por defecto: ~240 fotos de un minuto),
  · descarta los borrosos (varianza del laplaciano por debajo del umbral),
  · descarta los casi idénticos al anterior (hash perceptual de 64 bits),
  · recorta el ancho máximo y guarda JPEG de calidad 92,
  · lo anota en el manifiesto y la atribución del recolector, con
    licencia «propia» para que nunca se confunda con material de terceros.

Uso (desde la raíz del proyecto):
  backend/tools/dataset-camisetas/.venv/bin/python \\
      backend/tools/dataset-camisetas/desde-video.py --video giro-polo.mp4
  ... --video grabaciones/ --fps 6 --max 500 --nitidez 60
"""
import argparse
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from recolectar import Acumulador  # noqa: E402

EXTENSIONES = (".mp4", ".mov", ".m4v", ".avi", ".mkv", ".webm")


def ahash(gris):
    """Hash perceptual de 64 bits: inmune a ruido leve y a reencuadres suaves."""
    peque = cv2.resize(gris, (8, 8), interpolation=cv2.INTER_AREA)
    media = peque.mean()
    bits = (peque > media).flatten()
    valor = 0
    for b in bits:
        valor = (valor << 1) | int(b)
    return valor


def distancia(a, b):
    return bin((a ^ b) & ((1 << 64) - 1)).count("1")


def videos_de(ruta):
    if os.path.isfile(ruta):
        return [ruta]
    salida = []
    for raiz, _, ficheros in os.walk(ruta):
        for f in sorted(ficheros):
            if f.lower().endswith(EXTENSIONES):
                salida.append(os.path.join(raiz, f))
    return sorted(salida)


def extraer(ruta, fps_objetivo, nitidez_min, ancho_max, maximo):
    cap = cv2.VideoCapture(ruta)
    if not cap.isOpened():
        print(f"  ! no se pudo abrir {ruta}")
        return
    fps_src = cap.get(cv2.CAP_PROP_FPS) or 25.0
    salto = max(1, int(round(fps_src / max(fps_objetivo, 0.5))))
    print(f"  {os.path.basename(ruta)}: {fps_src:.1f} fps · muestreo 1 de cada {salto}")
    previo = None
    i = 0
    guardados = 0
    borrosos = 0
    repetidos = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % salto == 0:
            gris = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            nitidez = float(cv2.Laplacian(gris, cv2.CV_64F).var())
            if nitidez < nitidez_min:
                borrosos += 1
            else:
                h = ahash(gris)
                if previo is not None and distancia(h, previo) <= 4:
                    repetidos += 1
                else:
                    previo = h
                    if frame.shape[1] > ancho_max:
                        k = ancho_max / frame.shape[1]
                        frame = cv2.resize(frame, (ancho_max, int(frame.shape[0] * k)),
                                           interpolation=cv2.INTER_AREA)
                    okj, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
                    if okj:
                        yield buf.tobytes(), i, nitidez
                        guardados += 1
                        if maximo and guardados >= maximo:
                            break
        i += 1
    cap.release()
    print(f"    leídos {i} · descartados {borrosos} borrosos · {repetidos} repetidos")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True, help="fichero o carpeta de vídeos")
    ap.add_argument("--salida", default="datasets/camisetas-varones")
    ap.add_argument("--fps", type=float, default=4.0, help="fotogramas por segundo a conservar")
    ap.add_argument("--nitidez", type=float, default=45.0, help="varianza mínima del laplaciano")
    ap.add_argument("--ancho", type=int, default=1600)
    ap.add_argument("--max", type=int, default=0, help="tope de fotos por vídeo (0 = sin tope)")
    args = ap.parse_args()

    lista = videos_de(args.video)
    if not lista:
        sys.exit(f"no hay vídeos en {args.video}")

    acc = Acumulador(args.salida, objetivo=10 ** 9)
    print(f"[vídeo] {len(lista)} archivo(s) · ya hay {acc.total} imágenes en {args.salida}")
    añadidas = 0
    for ruta in lista:
        nombre = os.path.basename(ruta)
        print(f"→ {nombre}")
        for datos, indice, nitidez in extraer(ruta, args.fps, args.nitidez, args.ancho, args.max):
            antes = acc.total
            if acc.añadir(datos, {
                "id": f"video:{nombre}#{indice}",
                "fuente": "video",
                "titulo": f"{nombre} · fotograma {indice}",
                "licencia": "propia (grabación del autor)",
                "autor": "",
                "url": "",
                "pagina": "",
                "ancho": None,
                "alto": None,
            }):
                añadidas += 1
            elif acc.total != antes:
                añadidas += 1
    acc.cerrar()
    print(f"[vídeo] fotogramas añadidos: {añadidas} · total en el dataset: {acc.total}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
