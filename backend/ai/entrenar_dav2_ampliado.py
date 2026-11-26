"""Fine-tune de Depth Anything V2 Small con el NYUv2 ampliado.

Reutiliza la receta de `entrenar_dav2.py` (misma pérdida afín en disparidad,
mismo congelado del backbone) pero con tres cambios deliberados:

  · resolución 192 px, la que usa la lente en el navegador: entrenar a 392 y
    servir a 192 deja la red en un régimen distinto del que se evalúa;
  · carga perezosa desde `.h5`, porque los 7.939 pares no caben en 15 GB de RAM;
  · split contiguo por nombre: los fotogramas de NYUv2 vienen de secuencias de
    vídeo, así que barajar perdería fotogramas casi idénticos en validación.
"""
import argparse
import json
import time
from pathlib import Path

import h5py
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

import entrenar_dav2 as base

RAIZ = Path(__file__).resolve().parent
DATOS = RAIZ / "datos" / "depth" / "nyu-ampliado"
REFERENCIA = RAIZ / "datos" / "depth" / "nuy"
SALIDA = RAIZ / "models" / "depth-dav2-ampliado"
MODELO = "depth-anything/Depth-Anything-V2-Small-hf"


def predecir(model, proc, img, tam):
    """A diferencia de `base.predecir`, redimensiona en el procesador.

    El original deja que el procesador use su tamaño por defecto (518 px) y
    luego interpola la salida al tamaño pedido: se paga el coste de 518 y solo
    se disfraza el resultado. Aquí la red ve 192 px de verdad.
    """
    ent = proc(images=img, size={"height": tam, "width": tam}, return_tensors="pt")
    out = model(**ent).predicted_depth.unsqueeze(1)
    return F.interpolate(out, size=(tam, tam), mode="bicubic", align_corners=False).squeeze(1).squeeze(0)


@torch.no_grad()
def evaluar(model, proc, pares, tam):
    model.eval()
    absrel, rmse, d1 = [], [], []
    for img, prof in pares:
        pred = predecir(model, proc, img, tam)
        disp, mask = base.gt_disp(prof)
        a, b = base.ajuste(pred, disp, mask)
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


def leer(ruta):
    with h5py.File(ruta, "r") as h:
        rgb = np.transpose(h["rgb"][:], (1, 2, 0))
        prof = h["depth"][:]
    return Image.fromarray(rgb), prof


def pares_de(rutas):
    return [leer(r) for r in rutas]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epocas", type=int, default=3)
    ap.add_argument("--train", type=int, default=2000)
    ap.add_argument("--val", type=int, default=200)
    ap.add_argument("--lr", type=float, default=5e-5)
    ap.add_argument("--tam", type=int, default=192)
    ap.add_argument("--salida", default=str(SALIDA))
    args = ap.parse_args()

    base.TAM = args.tam
    torch.manual_seed(base.SEMILLA)
    np.random.seed(base.SEMILLA)

    train_todos = sorted(DATOS.glob("train_*.h5"))
    val_todos = sorted(DATOS.glob("validation_*.h5"))
    print(f"disponibles: {len(train_todos)} train · {len(val_todos)} validation", flush=True)

    # Reparto uniforme por todo el split. Los archivos están ordenados por
    # secuencia de vídeo: tomar los primeros N deja pocas escenas repetidas y el
    # modelo acaba memorizándolas (la primera prueba dio pérdida 0,068 en train
    # con AbsRel 0,26 en validación, frente a 0,106 del modelo base).
    paso_train = max(1, len(train_todos) // args.train)
    train_rutas = train_todos[::paso_train][: args.train]
    paso_val = max(1, len(val_todos) // args.val)
    val_rutas = val_todos[::paso_val][: args.val]
    val = pares_de(val_rutas)
    ref = pares_de(sorted(REFERENCIA.glob("*.h5")))
    print(f"usados: {len(train_rutas)} train · {len(val)} val ampliado · {len(ref)} val original", flush=True)

    proc = base.AutoImageProcessor.from_pretrained(MODELO)
    model = base.AutoModelForDepthEstimation.from_pretrained(MODELO)
    for p in model.backbone.parameters():
        p.requires_grad = False
    entrenables = [p for p in model.parameters() if p.requires_grad]
    n = sum(p.numel() for p in entrenables)
    print(f"parámetros entrenables: {n / 1e6:.2f} M · {args.tam} px · lr {args.lr}", flush=True)

    antes = evaluar(model, proc, val, args.tam)
    antes_ref = evaluar(model, proc, ref, args.tam)
    print(f"ANTES    ampliado {antes} · original {antes_ref}", flush=True)

    opt = torch.optim.AdamW(entrenables, lr=args.lr, weight_decay=1e-4)
    model.train()
    t0 = time.time()
    perdidas = []
    for ep in range(args.epocas):
        orden = np.random.permutation(len(train_rutas)).tolist()
        acum, pasos = 0.0, 0
        for k, j in enumerate(orden):
            img, prof = leer(train_rutas[j])
            pred = predecir(model, proc, img, args.tam)
            disp, mask = base.gt_disp(prof)
            l = base.perdida(pred, disp, mask)
            l.backward()
            opt.step()
            opt.zero_grad()
            acum += l.item()
            pasos += 1
            if pasos % 100 == 0:
                seg = time.time() - t0
                total = args.epocas * len(train_rutas)
                hechos = ep * len(train_rutas) + pasos
                print(
                    f"  {pasos}/{len(train_rutas)} · pérdida {acum / pasos:.4f} · "
                    f"{seg / hechos:.2f}s/muestra · quedan {int((total - hechos) * seg / hechos)}s",
                    flush=True,
                )
        perdidas.append(round(acum / max(1, pasos), 4))
        print(f"época {ep + 1}/{args.epocas}  pérdida {perdidas[-1]:.4f}  ({time.time() - t0:.0f}s)", flush=True)

    model.eval()
    despues = evaluar(model, proc, val, args.tam)
    despues_ref = evaluar(model, proc, ref, args.tam)
    print(f"DESPUÉS  ampliado {despues} · original {despues_ref}", flush=True)

    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(salida)
    proc.save_pretrained(salida)
    resumen = {
        "dataset": "vikhyatk/nyu_depth_v2 (ampliado)",
        "pares_disponibles": {"train": len(train_todos), "validation": len(val_todos)},
        "pares_usados": {"train": len(train_rutas), "val_ampliado": len(val), "val_original": len(ref)},
        "modelo_base": MODELO,
        "resolucion": args.tam,
        "epochs": args.epocas,
        "lr": args.lr,
        "seed": base.SEMILLA,
        "params_entrenables_m": round(n / 1e6, 2),
        "antes": antes,
        "despues": despues,
        "antes_original": antes_ref,
        "despues_original": despues_ref,
        "nota_val_original": "los 60 pares de datos/depth/nuy son subconjunto del split de "
        "entrenamiento de este mismo dataset: sus métricas miden memorización, no generalización",
        "muestreo": "paso uniforme sobre train y validation para cubrir escenas distintas",
        "perdidas": perdidas,
        "segundos": round(time.time() - t0, 1),
    }
    (salida / "dav2-ampliado.json").write_text(json.dumps(resumen, indent=2, ensure_ascii=False))
    print(f"guardado en {salida}", flush=True)


if __name__ == "__main__":
    main()
