"""Adapta Depth Anything V2 Small al vídeo del usuario.

No hay profundidad de referencia para ese vídeo, así que esto **no es un
entrenamiento supervisado**: el profesor es el propio modelo base congelado. El
alumno (misma red, solo `neck` + `head` entrenables) aprende a reproducir la
predicción del profesor sobre la versión alterada del fotograma (brillo,
contraste y gamma), es decir, a ser invariante a la iluminación de esa escena.

Lo que se mide, y lo que no:

  · acuerdo alumno↔profesor en fotogramas no vistos   → debe subir
  · AbsRel contra profundidad real (NYUv2, 12 fotos)  → control de olvido

Ninguna de las dos demuestra "más precisión" en el vídeo: sin verdad de
referencia, el techo es el profesor.
"""
import json
import time
from pathlib import Path

import h5py
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageEnhance
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

RAIZ = Path(__file__).resolve().parent
FRAMES = RAIZ / "datos" / "video-usuario" / "frames"
NYU = RAIZ / "datos" / "depth" / "nuy"
SALIDA = RAIZ / "models" / "depth-dav2-video"
BASE = "depth-anything/Depth-Anything-V2-Small-hf"

TAM = 192
EPOCAS = 5
LR = 1e-5
SEMILLA = 7
MIN_VALIDO = 0.1
# Jitter fijo para evaluar invariancia: el mismo en todas las comparaciones.
JITTER_EVAL = (0.8, 1.2, 1.05)


def predecir(modelo, proc, img):
    ent = proc(images=img, size={"height": TAM, "width": TAM}, return_tensors="pt")
    with torch.no_grad():
        d = modelo(**ent).predicted_depth.unsqueeze(1)
    return F.interpolate(d, size=(TAM, TAM), mode="bicubic", align_corners=False).squeeze(1).squeeze(0)


def predecir_grad(modelo, proc, img):
    ent = proc(images=img, size={"height": TAM, "width": TAM}, return_tensors="pt")
    d = modelo(**ent).predicted_depth.unsqueeze(1)
    return F.interpolate(d, size=(TAM, TAM), mode="bicubic", align_corners=False).squeeze(1).squeeze(0)


def alterar(img, brillo, contraste, gamma):
    out = ImageEnhance.Brightness(img).enhance(brillo)
    out = ImageEnhance.Contrast(out).enhance(contraste)
    arr = np.asarray(out).astype(np.float32) / 255.0
    arr = np.clip(arr ** gamma, 0, 1) * 255.0
    return Image.fromarray(arr.astype(np.uint8))


def augmentar(img):
    return alterar(img, np.random.uniform(0.85, 1.15), np.random.uniform(0.9, 1.1), np.random.uniform(0.92, 1.08))


def con_jitter(img):
    return alterar(img, *JITTER_EVAL)


def ajuste(pred, ref):
    p = pred.detach().flatten()
    q = ref.flatten()
    pm, qm = p.mean(), q.mean()
    a = ((p - pm) * (q - qm)).sum() / ((p - pm) ** 2).sum().clamp(min=1e-8)
    return a, qm - a * pm


def desacuerdo(pred, ref):
    """AbsRel entre dos mapas de disparidad tras alinearlos (menor = más de acuerdo)."""
    a, b = ajuste(pred, ref)
    alin = a * pred + b
    return ((alin - ref).abs().mean() / ref.abs().mean().clamp(min=1e-3)).item()


def perdida(pred, ref):
    a, b = ajuste(pred, ref)
    alin = a * pred + b
    return (alin - ref).abs().mean() / ref.abs().mean().clamp(min=1e-3)


def cargar_nyu():
    pares = []
    for f in sorted(NYU.glob("*.h5")):
        with h5py.File(f, "r") as h:
            rgb = np.transpose(h["rgb"][:], (1, 2, 0)).astype(np.uint8)
            prof = h["depth"][:].astype(np.float32)
        if np.isfinite(prof).all() and prof.max() > 0:
            pares.append((Image.fromarray(rgb), prof))
    return pares


@torch.no_grad()
def absrel_nyu(modelo, proc, pares):
    modelos_tot = []
    for img, prof in pares:
        d = F.interpolate(
            torch.from_numpy(prof)[None, None], size=(TAM, TAM), mode="bilinear", align_corners=False
        ).squeeze()
        mask = d > MIN_VALIDO
        gt_disp = 1.0 / torch.clamp(d, min=MIN_VALIDO)
        pred = predecir(modelo, proc, img)
        a, b = ajuste(pred[mask], gt_disp[mask])
        prof_pred = 1.0 / torch.clamp(a * pred + b, min=1e-3)
        gt = 1.0 / gt_disp
        modelos_tot.append(((prof_pred[mask] - gt[mask]).abs() / gt[mask]).mean().item())
    return round(float(np.mean(modelos_tot)), 4)


def main():
    torch.manual_seed(SEMILLA)
    np.random.seed(SEMILLA)

    nombres = sorted(FRAMES.glob("*.jpg"))
    imgs = [Image.open(f).convert("RGB") for f in nombres]
    print(f"fotogramas: {len(imgs)}", flush=True)
    # Validación por tiempo: uno de cada cinco, para que no haya casi-duplicados en train.
    idx_val = set(range(0, len(imgs), 5))
    train = [i for i in range(len(imgs)) if i not in idx_val]
    val = sorted(idx_val)
    print(f"train {len(train)} · val {len(val)}", flush=True)

    proc = AutoImageProcessor.from_pretrained(BASE)
    profesor = AutoModelForDepthEstimation.from_pretrained(BASE).eval()
    alumno = AutoModelForDepthEstimation.from_pretrained(BASE)
    for p in profesor.parameters():
        p.requires_grad = False
    for p in alumno.backbone.parameters():
        p.requires_grad = False
    entrenables = [p for p in alumno.parameters() if p.requires_grad]
    print(f"parámetros entrenables: {sum(p.numel() for p in entrenables) / 1e6:.2f} M", flush=True)

    print("generando pseudo-etiquetas del profesor…", flush=True)
    t0 = time.time()
    objetivos = {i: predecir(profesor, proc, imgs[i]) for i in range(len(imgs))}
    print(f"  {len(objetivos)} mapas en {time.time() - t0:.0f}s", flush=True)

    nyu = cargar_nyu()
    antes_val = float(np.mean([desacuerdo(predecir(alumno, proc, imgs[i]), objetivos[i]) for i in val]))
    antes_jit = float(
        np.mean([desacuerdo(predecir(alumno, proc, con_jitter(imgs[i])), objetivos[i]) for i in val])
    )
    antes_nyu = absrel_nyu(alumno, proc, nyu)
    print(
        f"ANTES   acuerdo limpio {antes_val:.4f} · con jitter {antes_jit:.4f} · AbsRel NYUv2 {antes_nyu}",
        flush=True,
    )

    opt = torch.optim.AdamW(entrenables, lr=LR, weight_decay=1e-4)
    alumno.train()
    perdidas = []
    for ep in range(EPOCAS):
        orden = np.random.permutation(train).tolist()
        acum = 0.0
        for i in orden:
            pred = predecir_grad(alumno, proc, augmentar(imgs[i]))
            l = perdida(pred, objetivos[i])
            l.backward()
            opt.step()
            opt.zero_grad()
            acum += l.item()
        perdidas.append(round(acum / max(1, len(orden)), 4))
        print(f"época {ep + 1}/{EPOCAS}  pérdida {perdidas[-1]:.4f}  ({time.time() - t0:.0f}s)", flush=True)

    alumno.eval()
    despues_val = float(np.mean([desacuerdo(predecir(alumno, proc, imgs[i]), objetivos[i]) for i in val]))
    despues_jit = float(
        np.mean([desacuerdo(predecir(alumno, proc, con_jitter(imgs[i])), objetivos[i]) for i in val])
    )
    despues_nyu = absrel_nyu(alumno, proc, nyu)
    print(
        f"DESPUÉS acuerdo limpio {despues_val:.4f} · con jitter {despues_jit:.4f} · AbsRel NYUv2 {despues_nyu}",
        flush=True,
    )

    SALIDA.mkdir(parents=True, exist_ok=True)
    alumno.save_pretrained(SALIDA)
    proc.save_pretrained(SALIDA)
    resumen = {
        "fuente": "20261114_170101.mp4 (86 fotogramas a 1 fps, 384x384)",
        "metodo": "destilación del modelo base con aumentos fotométricos (sin verdad de referencia)",
        "modelo_base": BASE,
        "epochs": EPOCAS,
        "lr": LR,
        "seed": SEMILLA,
        "frames_train": len(train),
        "frames_val": len(val),
        "perdidas": perdidas,
        "acuerdo_limpio_antes": round(antes_val, 4),
        "acuerdo_limpio_despues": round(despues_val, 4),
        "acuerdo_jitter_antes": round(antes_jit, 4),
        "acuerdo_jitter_despues": round(despues_jit, 4),
        "absrel_nyuv2_antes": antes_nyu,
        "absrel_nyuv2_despues": despues_nyu,
        "segundos": round(time.time() - t0, 1),
        "advertencia": "sin profundidad real del vídeo, el techo de precisión es el profesor; "
        "lo medido es acuerdo con el profesor y olvido en NYUv2.",
    }
    (SALIDA / "dav2-video.json").write_text(json.dumps(resumen, indent=2, ensure_ascii=False))
    print(f"guardado en {SALIDA}", flush=True)


if __name__ == "__main__":
    main()
