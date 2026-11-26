"""Fine-tune de Depth Anything V2 Small sobre NYUv2 (muestra de 60 pares).

Se congela el encoder DINOv2 y se entrenan solo `neck` y `head`.

Protocolo: DA V2 entrega profundidad relativa en forma de disparidad (mayor =
más cerca). Se alinea con la verdad de referencia por una transformación afín
en disparidad, ajustada por mínimos cuadrados, y se mide AbsRel sobre la
profundidad resultante. Los píxeles sin medida de NYUv2 (profundidad 0) se
excluyen: si entran, se leen como 10 cm y arruinan el ajuste.

Muestra: 60 fotogramas HDF5 extraidos de un trozo del tar de
`sayakpaul/nyu_depth_v2`. Es un experimento de mecánica de entrenamiento, en
interiores: no aporta precisión al dominio de moda.
"""
import json
import time
from pathlib import Path

import h5py
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

RAIZ = Path(__file__).resolve().parent
DATOS = RAIZ / "datos" / "depth" / "nuy"
SALIDA = RAIZ / "models" / "depth-dav2-finetuned"
MODELO = "depth-anything/Depth-Anything-V2-Small-hf"

EPOCAS = 8
LR = 5e-5
LOTE = 2
SEMILLA = 7
TAM = 392
MIN_VALIDO = 0.1


def cargar_muestra():
    pares = []
    for f in sorted(DATOS.glob("*.h5")):
        with h5py.File(f, "r") as h:
            rgb = np.transpose(h["rgb"][:], (1, 2, 0)).astype(np.uint8)
            prof = h["depth"][:].astype(np.float32)
        if not np.isfinite(prof).all() or prof.max() <= 0:
            continue
        pares.append((Image.fromarray(rgb), prof))
    return pares


def predecir(model, proc, img):
    ent = proc(images=img, return_tensors="pt")
    out = model(**ent).predicted_depth.unsqueeze(1)
    return F.interpolate(out, size=(TAM, TAM), mode="bicubic", align_corners=False).squeeze(1).squeeze(0)


def gt_disp(prof):
    d = F.interpolate(
        torch.from_numpy(prof)[None, None], size=(TAM, TAM), mode="bilinear", align_corners=False
    ).squeeze()
    mask = d > MIN_VALIDO
    return 1.0 / torch.clamp(d, min=MIN_VALIDO), mask


def ajuste(pred, disp, mask):
    """a, b por mínimos cuadrados para disp ~ a*pred + b, solo en píxeles válidos."""
    p = pred.detach()[mask]
    q = disp[mask]
    pm, qm = p.mean(), q.mean()
    a = ((p - pm) * (q - qm)).sum() / ((p - pm) ** 2).sum().clamp(min=1e-8)
    return a, qm - a * pm


def perdida(pred, disp, mask):
    a, b = ajuste(pred, disp, mask)
    alin = (a * pred + b)[mask]
    return (alin - disp[mask]).abs().mean() / disp[mask].mean().clamp(min=1e-3)


@torch.no_grad()
def evaluar(model, proc, pares):
    model.eval()
    absrel, rmse, d1 = [], [], []
    for img, prof in pares:
        pred = predecir(model, proc, img)
        disp, mask = gt_disp(prof)
        a, b = ajuste(pred, disp, mask)
        prof_pred = 1.0 / torch.clamp(a * pred + b, min=1e-3)
        gt = 1.0 / disp
        p, g = prof_pred[mask], gt[mask]
        absrel.append(((p - g).abs() / g).mean().item())
        rmse.append(torch.sqrt(((p - g) ** 2).mean()).item())
        d1.append((torch.maximum(g / p, p / g) < 1.25).float().mean().item())
    return {
        "absrel": round(float(np.mean(absrel)), 4),
        "rmse": round(float(np.mean(rmse)), 4),
        "delta1": round(float(np.mean(d1)), 4),
    }


def main():
    torch.manual_seed(SEMILLA)
    pares = cargar_muestra()
    print(f"pares cargados: {len(pares)}", flush=True)
    corte = int(len(pares) * 0.8)
    train, val = pares[:corte], pares[corte:]
    print(f"train {len(train)} · val {len(val)}", flush=True)

    proc = AutoImageProcessor.from_pretrained(MODELO)
    model = AutoModelForDepthEstimation.from_pretrained(MODELO)

    for p in model.backbone.parameters():
        p.requires_grad = False
    entrenables = [p for p in model.parameters() if p.requires_grad]
    n = sum(p.numel() for p in entrenables)
    print(f"parámetros entrenables (neck + head): {n / 1e6:.2f} M", flush=True)

    antes = evaluar(model, proc, val)
    print(f"ANTES   {antes}", flush=True)

    opt = torch.optim.AdamW(entrenables, lr=LR, weight_decay=1e-4)
    model.train()
    t0 = time.time()
    perdidas = []
    for ep in range(EPOCAS):
        orden = torch.randperm(len(train)).tolist()
        acum, pasos = 0.0, 0
        for i in range(0, len(train), LOTE):
            idx = orden[i:i + LOTE]
            if len(idx) < LOTE:
                continue
            for j in idx:
                img, prof = train[j]
                pred = predecir(model, proc, img)
                disp, mask = gt_disp(prof)
                l = perdida(pred, disp, mask) / LOTE
                l.backward()
                acum += l.item()
            opt.step()
            opt.zero_grad()
            pasos += 1
        perdidas.append(round(acum / max(1, pasos), 4))
        print(f"época {ep + 1}/{EPOCAS}  pérdida {perdidas[-1]:.4f}  ({time.time() - t0:.0f}s)", flush=True)

    despues = evaluar(model, proc, val)
    print(f"DESPUÉS {despues}", flush=True)

    SALIDA.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(SALIDA)
    proc.save_pretrained(SALIDA)
    resumen = {
        "modelo_base": MODELO,
        "dataset": "sayakpaul/nyu_depth_v2 (muestra de 60 fotogramas, interiores)",
        "epochs": EPOCAS,
        "lr": LR,
        "batch": LOTE,
        "resolucion": TAM,
        "seed": SEMILLA,
        "params_entrenables_m": round(n / 1e6, 2),
        "antes": antes,
        "despues": despues,
        "perdidas": perdidas,
        "segundos": round(time.time() - t0, 1),
    }
    (SALIDA / "dav2-finetune.json").write_text(json.dumps(resumen, indent=2, ensure_ascii=False))
    print(f"guardado en {SALIDA}", flush=True)


if __name__ == "__main__":
    main()
