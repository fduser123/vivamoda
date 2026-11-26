#!/usr/bin/env python3
"""
Fine-tuning del codificador de TEXTO de FashionCLIP (CPU).

Problema que ataca: el informe detecta que no hay ningún modelo de deep
learning entrenado en el proyecto; FashionCLIP se usa congelado. Este script
entrena la torre de texto contra los vectores de imagen ya calculados,
manteniendo la torre visual congelada (el catálogo no cambia de espacio).

Protocolo para que el número sea creíble:
  - Los SKU del gold set NUNCA se usan para entrenar ni para elegir época.
  - La época se elige con una validación de productos apartados del train.
  - Al final se evalúa el gold set una sola vez, antes y después, sobre el
    mismo índice de imágenes.
  - El checkpoint se guarda siempre, pero el sidecar solo lo carga si se
    configura EMBED_TEXT_WEIGHTS: no se activa nada por sorpresa.

Uso:
  cd backend
  ai/.venv/bin/python ai/finetune_text.py
  npm run ai:finetune
"""
import json
import os
import random
import sys
import time
from pathlib import Path

import numpy as np
import psycopg
import torch
import torch.nn.functional as F

import open_clip

DSN = os.environ.get("DATABASE_URL", "postgresql://vivamoda:vivamoda_dev@localhost:5432/vivamoda")
MODEL_HUB = "hf-hub:Marqo/marqo-fashionCLIP"
AQUI = Path(__file__).resolve().parent
GOLD = AQUI / "eval" / "gold_set.json"
SALIDA = AQUI / "models" / "text-finetuned.pt"
METADATA = AQUI / "models" / "text-finetuned.json"

SEED = int(os.environ.get("FINETUNE_SEED", "7"))
EPOCAS = int(os.environ.get("FINETUNE_EPOCHS", "8"))
BATCH = int(os.environ.get("FINETUNE_BATCH", "64"))
LR = float(os.environ.get("FINETUNE_LR", "2e-5"))
VAL_FRACCION = 0.15
TOP_K = 10


def cargar_productos():
    with psycopg.connect(DSN) as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT p.sku, p.name, p.category, p.gender, p.price::float8,
                   a.garment_type, a.color_main, a.occasion, a.material, a.style_notes,
                   e.image_vec::text
              FROM products p
              JOIN product_embeddings e ON e.product_id = p.id
              LEFT JOIN product_ai_attrs a ON a.product_id = p.id
             WHERE p.is_active AND p.visibility = 'store'
               AND e.image_vec IS NOT NULL
             ORDER BY p.sku
        """)
        filas = []
        for r in cur.fetchall():
            sku, nombre, categoria, genero, precio, prenda, color, ocasion, material, estilo, vec = r
            if not vec:
                continue
            filas.append({
                "sku": sku,
                "name": nombre or "",
                "category": categoria or "",
                "gender": genero or "",
                "price": precio,
                "garment": prenda or "",
                "color": color or "",
                "occasion": list(ocasion or []),
                "material": material or "",
                "style": estilo or "",
                "vec": np.asarray(json.loads(vec), dtype=np.float32),
            })
        return filas


GENERO = {"damas": "mujer", "caballeros": "hombre", "ninos": "niño", "unisex": "unisex"}


def frase(p, plantilla):
    ocasion = " o ".join(p["occasion"][:2]) if p["occasion"] else ""
    valores = {
        "name": p["name"],
        "garment": p["garment"] or p["category"],
        "category": p["category"],
        "gender": GENERO.get(p["gender"], p["gender"]),
        "color": p["color"],
        "occasion": ocasion,
        "material": p["material"],
        "style": p["style"],
    }
    texto = plantilla.format(**valores).strip()
    # Descarta frases con huecos (doble espacio, coma suelta) y las demasiado
    # cortas para aportar señal.
    texto = " ".join(texto.replace(" ,", ",").split())
    return texto if len(texto) >= 12 else None


PLANTILLAS = [
    "{name}",
    "{garment} {color} para {occasion}",
    "prenda de {category} para {gender}",
    "{name} de estilo {style}",
    "look de {occasion} en color {color}",
    "{material} {garment} para {occasion}",
    "{category} {color} para {gender}",
    "{garment} para {occasion}",
]


def frases_de(p, rng, cuantas=4):
    vistas = set()
    salida = []
    for plantilla in PLANTILLAS:
        f = frase(p, plantilla)
        if f and f not in vistas:
            vistas.add(f)
            salida.append(f)
    rng.shuffle(salida)
    return salida[:cuantas]


def evaluar(model, tokenizer, consultas, galeria, skus, k=TOP_K):
    """Evalúa texto→imagen. consultas: [{texto, esperados:[sku]}]."""
    model.eval()
    with torch.no_grad():
        tokens = tokenizer([c["texto"] for c in consultas])
        texto = F.normalize(model.encode_text(tokens), dim=-1)
        sims = texto @ galeria.T
        orden = torch.argsort(sims, dim=-1, descending=True)

    recalls, rrs = [], []
    detalle = []
    for i, consulta in enumerate(consultas):
        ranking = [skus[j] for j in orden[i][:k].tolist()]
        rangos = [ranking.index(s) + 1 for s in consulta["esperados"] if s in ranking]
        recall = len(rangos) / len(consulta["esperados"]) if consulta["esperados"] else 0.0
        rr = 1.0 / min(rangos) if rangos else 0.0
        recalls.append(recall)
        rrs.append(rr)
        detalle.append({
            "id": consulta.get("id", consulta["texto"][:24]),
            "recall": round(recall, 4),
            "rr": round(rr, 4),
            "faltan": [s for s in consulta["esperados"] if s not in ranking],
        })
    return {
        "recall": float(np.mean(recalls)) if recalls else 0.0,
        "mrr": float(np.mean(rrs)) if rrs else 0.0,
        "detalle": detalle,
    }


def preparar_modelo():
    model, _, preprocess = open_clip.create_model_and_transforms(MODEL_HUB)
    tokenizer = open_clip.get_tokenizer(MODEL_HUB)
    model.eval()
    for p in model.parameters():
        p.requires_grad_(False)
    # La torre de texto de open_clip 3.x vive en transformer/token_embedding/
    # ln_final/text_projection, no en un submodelo `.text`.
    for modulo in (model.transformer, model.token_embedding, model.ln_final):
        for p in modulo.parameters():
            p.requires_grad_(True)
    # text_projection es un Parameter (matriz), no un módulo.
    model.text_projection.requires_grad_(True)
    model.logit_scale.requires_grad_(True)
    return model, tokenizer, preprocess


def main():
    if not GOLD.exists():
        sys.exit(f"[ft] falta {GOLD}")
    gold = json.loads(GOLD.read_text(encoding="utf-8"))
    consultas_gold = gold["consultas"]
    skus_gold = {s for c in consultas_gold for s in c["esperados"]}

    productos = cargar_productos()
    if len(productos) < 50:
        sys.exit(f"[ft] solo {len(productos)} productos con imagen; se necesitan más")

    # El gold set queda fuera del entrenamiento por completo.
    entrenables = [p for p in productos if p["sku"] not in skus_gold]
    print(f"[ft] {len(productos)} productos con imagen · {len(entrenables)} entrenables "
          f"· {len(productos) - len(entrenables)} del gold set apartados")

    rng = random.Random(SEED)
    rng.shuffle(entrenables)
    n_val = max(10, int(len(entrenables) * VAL_FRACCION))
    validacion = entrenables[:n_val]
    train = entrenables[n_val:]

    galeria = torch.tensor(np.stack([p["vec"] for p in productos]), dtype=torch.float32)
    galeria = F.normalize(galeria, dim=-1)
    skus = [p["sku"] for p in productos]
    idx_de_sku = {s: i for i, s in enumerate(skus)}

    model, tokenizer, _ = preparar_modelo()
    print("[ft] modelo base cargado; evaluando línea base sobre el gold set…")
    base = evaluar(model, tokenizer, consultas_gold, galeria, skus)
    print(f"[ft] base  Recall@{TOP_K} {base['recall']*100:.1f} % · MRR {base['mrr']:.3f}")

    # Validación: cada producto apartado debe recuperarse a sí mismo con una
    # frase generada de sus atributos. No toca el gold set.
    consultas_val = []
    for p in validacion:
        frases = frases_de(p, rng, cuantas=1)
        if frases:
            consultas_val.append({"texto": frases[0], "esperados": [p["sku"]]})
    print(f"[ft] validación: {len(consultas_val)} productos apartados")

    optimizador = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad], lr=LR, weight_decay=0.01,
    )
    mejor = {"recall": -1.0, "epoca": 0, "estado": None}
    historial = []

    t0 = time.time()
    for epoca in range(1, EPOCAS + 1):
        model.transformer.train()
        rng.shuffle(train)
        perdida_media = 0.0
        lotes = 0
        for i in range(0, len(train), BATCH):
            lote = train[i:i + BATCH]
            frases = []
            objetivos = []
            for p in lote:
                opciones = frases_de(p, rng, cuantas=1)
                if not opciones:
                    continue
                frases.append(opciones[0])
                objetivos.append(idx_de_sku[p["sku"]])
            if len(frases) < 2:
                continue

            tokens = tokenizer(frases)
            texto = model.encode_text(tokens)
            texto = F.normalize(texto, dim=-1)
            # Todos los productos son negativos: no hace falta muestrear.
            logits = texto @ galeria.T * model.logit_scale.exp()
            objetivo = torch.tensor(objetivos, dtype=torch.long)
            perdida = F.cross_entropy(logits, objetivo)

            optimizador.zero_grad()
            perdida.backward()
            torch.nn.utils.clip_grad_norm_(
                [p for p in model.parameters() if p.requires_grad], 1.0)
            optimizador.step()

            perdida_media += float(perdida.detach())
            lotes += 1

        val = evaluar(model, tokenizer, consultas_val, galeria, skus)
        historial.append({
            "epoca": epoca,
            "perdida": round(perdida_media / lotes, 4) if lotes else None,
            "val_recall": round(val["recall"], 4),
            "val_mrr": round(val["mrr"], 4),
        })
        print(f"[ft] época {epoca}/{EPOCAS} · loss {perdida_media / max(1, lotes):.4f} "
              f"· val Recall@{TOP_K} {val['recall']*100:.1f} % · MRR {val['mrr']:.3f}")

        if val["recall"] > mejor["recall"]:
            mejor = {
                "recall": val["recall"],
                "mrr": val["mrr"],
                "epoca": epoca,
                "estado": {k: v.detach().clone() for k, v in model.state_dict().items()
                           if not k.startswith("visual.")},
            }

    if mejor["estado"] is None:
        sys.exit("[ft] ninguna época mejoró la validación; no se guarda checkpoint")

    model.load_state_dict(mejor["estado"], strict=False)
    fin = evaluar(model, tokenizer, consultas_gold, galeria, skus)
    print(f"[ft] finetune Recall@{TOP_K} {fin['recall']*100:.1f} % · MRR {fin['mrr']:.3f}")
    print(f"[ft] tiempo de entrenamiento {time.time()-t0:.0f} s · mejor época {mejor['epoca']}")

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "model_hub": MODEL_HUB,
        "state_dict": mejor["estado"],
        "meta": {
            "sku_entrenados": [p["sku"] for p in train],
            "sku_gold_apartados": sorted(skus_gold),
            "epocas": EPOCAS,
            "batch": BATCH,
            "lr": LR,
            "seed": SEED,
        },
    }, SALIDA)

    mejora = fin["recall"] - base["recall"]
    mejora_mrr = fin["mrr"] - base["mrr"]
    # Un fine-tuning no tiene por qué subir el recall (cuántos relevantes
    # entran en el top-k); también vale ordenar mejor. Se adopta si no
    # empeora el recall y mejora el MRR de forma clara.
    adoptar = mejora >= -0.005 and mejora_mrr >= 0.02
    metadata = {
        "generado_en": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "modelo_base": MODEL_HUB,
        "checkpoint": str(SALIDA.relative_to(AQUI.parent.parent)),
        "protocolo": {
            "gold_set_fuera_de_train": True,
            "seleccion_por_validacion_de_productos": True,
            "torre_visual_congelada": True,
            "num_productos": len(productos),
            "num_train": len(train),
            "num_validacion": len(validacion),
            "sku_gold_apartados": len(skus_gold),
        },
        "base": {"recall_at_k": round(base["recall"], 4), "mrr": round(base["mrr"], 4)},
        "finetune": {"recall_at_k": round(fin["recall"], 4), "mrr": round(fin["mrr"], 4)},
        "mejora_recall": round(mejora, 4),
        "mejora_mrr": round(mejora_mrr, 4),
        "mejor_epoca": mejor["epoca"],
        "historial": historial,
        "detalle_gold": fin["detalle"],
        "adoptar": bool(adoptar),
        "activado_por_defecto": False,
        "criterio_adopcion": "MRR +0,02 sin perder recall en el protocolo texto→imagen; "
                            "antes de activarlo hay que repetir ai/evaluar_rag.mjs en el espacio mixto",
        "como_activar": "EMBED_TEXT_WEIGHTS=ai/models/text-finetuned.pt npm run ai:embed",
    }
    METADATA.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[ft] checkpoint: {SALIDA}")
    print(f"[ft] metadatos: {METADATA}")
    print(f"[ft] mejora Recall@{TOP_K}: {mejora*100:+.1f} puntos · MRR {mejora_mrr:+.3f} · "
          f"{'ADOPTAR' if metadata['adoptar'] else 'NO adoptar (no supera el umbral)'}")


if __name__ == "__main__":
    main()
