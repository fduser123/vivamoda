"""
M6 · Cross-encoder de reranking (solo texto) — entrenamiento.

Entrena un cross-encoder (BAAI/bge-reranker-base) sobre pares
consulta–producto etiquetados con relevancia graduada (0 / 0.5 / 1).

Protocolo anti-contaminación:
  - Los SKU del gold set NUNCA entran en el entrenamiento.
  - Las consultas de entrenamiento se generan desde product_ai_attrs
    (tipo de prenda, color, ocasión); no se copian consultas del gold set.
  - La evaluación final se hace solo sobre el split de validación propio.

Guarda en models/:
  - reranker-finetuned/        (checkpoint)
  - reranker-dataset.json      (pares usados, con SKU y etiqueta)
  - reranker.json              (protocolo y métricas)
"""
import json
import os
import random
from datetime import datetime, timezone
from pathlib import Path

import psycopg

AQUI = Path(__file__).resolve().parent
MODELOS = AQUI / "models"
GOLD = AQUI / "eval" / "gold_set.json"
BASE = os.environ.get("RERANKER_BASE", "BAAI/bge-reranker-base")
SEED = int(os.environ.get("RERANKER_SEED", "7"))
EPOCAS = int(os.environ.get("RERANKER_EPOCHS", "3"))
BATCH = int(os.environ.get("RERANKER_BATCH", "16"))
LR = float(os.environ.get("RERANKER_LR", "2e-5"))
NEG_POR_POS = 3


def _dsn():
    env_file = AQUI.parent / ".env"
    for linea in env_file.read_text(encoding="utf-8").splitlines():
        if linea.startswith("DATABASE_URL="):
            return linea.split("=", 1)[1].strip().strip('"')
    return os.environ.get("DATABASE_URL")


def cargar_productos():
    """Productos activos con atributos IA, sin los SKU del gold set."""
    gold = json.loads(GOLD.read_text(encoding="utf-8"))
    skus_gold = {s for c in gold["consultas"] for s in c["esperados"]}
    with psycopg.connect(_dsn()) as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT p.sku, p.name, a.garment_type, a.color_main, a.occasion
               FROM products p JOIN product_ai_attrs a ON a.product_id = p.id
               WHERE p.is_active"""
        )
        filas = cur.fetchall()
    productos = []
    for sku, nombre, tipo, color, ocasiones in filas:
        if sku in skus_gold or not tipo or not color:
            continue
        productos.append({
            "sku": sku,
            "texto": f"{nombre}. {tipo} color {color}. Ocasión: {', '.join(ocasiones or [])}.",
            "tipo": tipo.strip().lower(),
            "color": color.strip().lower(),
            "ocasiones": {o.strip().lower() for o in (ocasiones or [])},
        })
    return productos, skus_gold


def relevancia(consulta, p):
    """Etiqueta graduada: 1.0 tipo+color, 0.5 solo tipo, 0 resto."""
    if consulta["tipo"] == p["tipo"] and consulta["color"] == p["color"]:
        return 1.0
    if consulta["tipo"] == p["tipo"]:
        return 0.5
    return 0.0


def construir_pares(productos, rng):
    """Consulta sintética por producto y negativos muestreados."""
    pares = []
    for p in productos:
        ocasion = rng.choice(sorted(p["ocasiones"])) if p["ocasiones"] else "diario"
        consulta = {
            "texto": f"busco {p['tipo']} color {p['color']} para {ocasion}",
            "tipo": p["tipo"],
            "color": p["color"],
        }
        pares.append({"consulta": consulta["texto"], "producto": p["texto"],
                      "sku": p["sku"], "label": 1.0})
        candidatos = [q for q in productos if q["sku"] != p["sku"]]
        for q in rng.sample(candidatos, min(NEG_POR_POS, len(candidatos))):
            pares.append({"consulta": consulta["texto"], "producto": q["texto"],
                          "sku": q["sku"], "label": relevancia(consulta, q)})
    return pares


def partir(pares, rng):
    """Split por consulta (no por par) para evitar fugas entre train y val."""
    consultas = sorted({p["consulta"] for p in pares})
    rng.shuffle(consultas)
    corte = int(len(consultas) * 0.8)
    train_q = set(consultas[:corte])
    train = [p for p in pares if p["consulta"] in train_q]
    val = [p for p in pares if p["consulta"] not in train_q]
    return train, val


def ndcg_medio(modelo, pares):
    """nDCG@10 medio por consulta sobre el split de validación."""
    import math
    grupos = {}
    for p in pares:
        grupos.setdefault(p["consulta"], []).append(p)
    total = 0.0
    for grupo in grupos.values():
        scores = modelo.predict([(g["consulta"], g["producto"]) for g in grupo])
        orden = sorted(zip(scores, grupo), key=lambda t: -t[0])[:10]
        dcg = sum((2 ** g["label"] - 1) / math.log2(i + 2)
                  for i, (_, g) in enumerate(orden))
        ideal = sorted((g["label"] for g in grupo), reverse=True)[:10]
        idcg = sum((2 ** l - 1) / math.log2(i + 2) for i, l in enumerate(ideal))
        total += dcg / idcg if idcg else 0.0
    return total / len(grupos) if grupos else 0.0


def main():
    import torch
    from sentence_transformers import CrossEncoder
    from sentence_transformers.cross_encoder import CrossEncoderTrainer  # noqa: F401
    from torch.utils.data import DataLoader
    from sentence_transformers import InputExample

    torch.manual_seed(SEED)
    rng = random.Random(SEED)
    productos, skus_gold = cargar_productos()
    pares = construir_pares(productos, rng)
    train, val = partir(pares, rng)
    print(f"[reranker] productos={len(productos)} excluidos_gold={len(skus_gold)} "
          f"pares={len(pares)} train={len(train)} val={len(val)}")

    modelo = CrossEncoder(BASE, num_labels=1, device="cpu")
    antes = ndcg_medio(modelo, val)

    ejemplos = [InputExample(texts=[p["consulta"], p["producto"]], label=p["label"])
                for p in train]
    cargador = DataLoader(ejemplos, shuffle=True, batch_size=BATCH)
    modelo.fit(train_dataloader=cargador, epochs=EPOCAS,
               optimizer_params={"lr": LR}, show_progress_bar=False)
    despues = ndcg_medio(modelo, val)

    MODELOS.mkdir(parents=True, exist_ok=True)
    destino = MODELOS / "reranker-finetuned"
    modelo.save(str(destino))
    (MODELOS / "reranker-dataset.json").write_text(
        json.dumps({"train": train, "val": val}, ensure_ascii=False, indent=1),
        encoding="utf-8")
    resumen = {
        "modelo_base": BASE,
        "fecha": datetime.now(timezone.utc).isoformat(),
        "semilla": SEED, "epocas": EPOCAS, "batch": BATCH, "lr": LR,
        "protocolo": "pares sintéticos desde product_ai_attrs; SKU del gold set excluidos; split por consulta 80/20",
        "productos": len(productos), "skus_gold_excluidos": len(skus_gold),
        "pares_train": len(train), "pares_val": len(val),
        "nDCG@10_val_antes": round(antes, 4), "nDCG@10_val_despues": round(despues, 4),
        "dataset": "models/reranker-dataset.json", "checkpoint": "models/reranker-finetuned/",
    }
    (MODELOS / "reranker.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=2),
                                           encoding="utf-8")
    print(json.dumps(resumen, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
