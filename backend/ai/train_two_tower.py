#!/usr/bin/env python3
"""
PASO 5 — RECOMENDADOR DE DOS TORRES (deep learning, CPU).

Qué ataca
---------
El informe de evolución marca la misma brecha en la capa 9: el ranking de
productos se resuelve con SQL (review_count, rating) y memoria de reglas, no
con un modelo entrenado. Aquí se entrena el M2 del plan: dos torres con
PyTorch que aprenden a proyectar el historial de interacción y el producto en
un mismo espacio de 128 dimensiones.

Por qué dos torres y no un cross-encoder
----------------------------------------
Con ~334 productos y eventos escasos, un cross-encoder tendría más parámetros
que pares de entrenamiento. Las torres separadas permiten precalcular los
vectores de ítem una vez y resolver el ranking en el backend con un producto
escalar, sin GPU ni proceso Python por petición.

Arquitectura
------------
  torre de ítem   : FashionCLIP (congelado, 512d) → Linear 256 → ReLU → Linear 128 → L2
  torre de usuario: media ponderada de los ítems del historial (128d) → Linear 128
                    → ReLU → Linear 128 → L2
  pérdida         : InfoNCE con negativos del propio lote (temperatura 0,07)
  pesos de señal  : view 1,0 · click 1,5 · add_to_cart 2,5 · purchase 3,0

Protocolo de evaluación
-----------------------
  · Split TEMPORAL por usuario (cliente o sesión anónima): el 20 % de sus
    eventos más recientes va a test y el resto a train. Así el test siempre
    ocurre después del entrenamiento, como en producción.
  · Para cada evento de test, el historial son los últimos 20 eventos de
    train de ese usuario; se ocultan los ítems ya vistos y se predice el
    siguiente. Es exactamente lo que hace `GET /api/ai/recommendations`.
  · Líneas base sobre los mismos casos: popularidad de train y coseno sobre
    FashionCLIP sin entrenar.
  · Los eventos son SINTÉTICOS con preferencia latente (source='synthetic'):
    que el modelo recupere esa estructura valida el pipeline, no la calidad
    del ranking con clientes reales.

Artefactos
----------
  models/two_tower.pt         pesos completos (checkpoint de PyTorch)
  models/two_tower_items.json 334 × 128 vectores de ítem + orden de SKU
  models/two_tower_user.json  pesos de la torre de usuario para el backend JS
  models/two_tower.json       métricas, protocolo y fecha
  model_runs                  una fila con phase='5', kind='two_tower'

Uso
---
  cd backend
  npm run ai:sim-eventos -- --users=29 --sessions=12 --force
  npm run ai:twotower
"""
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import psycopg
import torch
import torch.nn as nn
import torch.nn.functional as F

DSN = os.environ.get(
    "DATABASE_URL", "postgresql://vivamoda:vivamoda_dev@localhost:5432/vivamoda")
AQUI = Path(__file__).resolve().parent
MODELOS = AQUI / "models"
MODELOS.mkdir(parents=True, exist_ok=True)

SEED = int(os.environ.get("TWOTOWER_SEED", "42"))
EPOCAS = int(os.environ.get("TWOTOWER_EPOCHS", "60"))
LOTE = int(os.environ.get("TWOTOWER_BATCH", "128"))
LR = float(os.environ.get("TWOTOWER_LR", "5e-4"))
DIM = int(os.environ.get("TWOTOWER_DIM", "128"))
DROPOUT = 0.25
PESO_L2 = 1e-2
OCULTO = 256
TEMPERATURA = 0.07
MAX_HISTORIAL = 20
FRACCION_TEST = 0.2
K = 10

# Señal implícita: un carrito vale más que un clic y un clic más que una vista.
PESOS = {
    "view": 1.0,
    "click": 1.5, "clicked": 1.5,
    "add_to_cart": 2.5, "added_to_cart": 2.5,
    "purchase": 3.0, "purchased": 3.0,
}


# ---------------------------------------------------------------------------
# Datos
# ---------------------------------------------------------------------------
def cargar_catalogo():
    """Productos vendibles con embedding visual, en orden estable de SKU."""
    with psycopg.connect(DSN) as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT p.sku, e.image_vec::text
              FROM products p
              JOIN product_embeddings e ON e.product_id = p.id
             WHERE p.is_active AND p.visibility = 'store'
               AND e.image_vec IS NOT NULL
             ORDER BY p.sku
        """)
        skus, vectores = [], []
        for sku, vec in cur.fetchall():
            if not vec:
                continue
            v = np.asarray(json.loads(vec), dtype=np.float32)
            if v.shape[0] != 512:
                continue
            skus.append(sku)
            vectores.append(v)
    return skus, np.stack(vectores)


def cargar_eventos(skus):
    """Eventos agrupados por usuario (cliente con cuenta o sesión anónima)."""
    indice = {s: i for i, s in enumerate(skus)}
    with psycopg.connect(DSN) as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT session_key, user_id, sku, event, created_at
              FROM ai_events
             WHERE sku IS NOT NULL
             ORDER BY COALESCE(user_id::text, session_key), created_at, id
        """)
        usuarios = {}
        descartados = 0
        for session_key, user_id, sku, evento, creado in cur.fetchall():
            if sku not in indice:
                descartados += 1
                continue
            clave = f"u{user_id}" if user_id else f"s{session_key}"
            usuarios.setdefault(clave, []).append({
                "item": indice[sku],
                "peso": PESOS.get(str(evento).lower(), 1.0),
                "evento": str(evento).lower(),
                "ts": creado.timestamp(),
            })
    usuarios = {k: v for k, v in usuarios.items() if len(v) >= 3}
    return usuarios, descartados


def partir_temporal(usuarios, frac_val=0.1):
    """70 % train / 10 % validación / 20 % test por usuario, en orden temporal.

    La validación elige la época (parada temprana) y el test se toca una sola
    vez al final: si se seleccionara con test, la métrica publicada estaría
    sesgada a favor del modelo.
    """
    train, val, test = {}, {}, {}
    for clave, eventos in usuarios.items():
        n = len(eventos)
        n_test = max(1, int(round(n * FRACCION_TEST)))
        n_val = max(1, int(round(n * frac_val)))
        corte = n - n_test - n_val
        if corte < 2:
            continue
        train[clave] = eventos[:corte]
        val[clave] = eventos[corte:corte + n_val]
        test[clave] = eventos[corte + n_val:]
    return train, val, test


def pares_de_entrenamiento(train):
    """(historial, positivo) por cada evento que tiene algo antes."""
    pares = []
    for eventos in train.values():
        for i in range(1, len(eventos)):
            previos = eventos[max(0, i - MAX_HISTORIAL):i]
            pares.append((previos, eventos[i]["item"]))
    return pares


def casos_de(historial_por_usuario, futuro):
    """Últimos eventos del historial → cada evento posterior del usuario."""
    casos = []
    for clave, eventos in futuro.items():
        historial = historial_por_usuario.get(clave, [])[-MAX_HISTORIAL:]
        if not historial:
            continue
        vistos = {e["item"] for e in historial}
        for e in eventos:
            if e["item"] in vistos:
                continue        # repetir lo ya visto no se puede rankear
            casos.append((historial, e["item"], vistos))
    return casos


# ---------------------------------------------------------------------------
# Modelo
# ---------------------------------------------------------------------------
class TorreItem(nn.Module):
    """Proyecta el embedding visual congelado al espacio de ranking."""

    def __init__(self, d_in=512, d_oculto=OCULTO, d_salida=DIM):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_in, d_oculto),
            nn.ReLU(),
            nn.Dropout(DROPOUT),
            nn.Linear(d_oculto, d_salida),
        )

    def forward(self, x):
        return F.normalize(self.net(x), dim=-1)


class TorreUsuario(nn.Module):
    """Proyecta la media ponderada de los ítems del historial."""

    def __init__(self, d=DIM):
        super().__init__()
        self.net = nn.Sequential(nn.Linear(d, d), nn.ReLU(), nn.Linear(d, d))

    def forward(self, x):
        return F.normalize(self.net(x), dim=-1)


def vector_usuario(vectores_item, historial_idx, pesos):
    """Media ponderada + normalización, en lote."""
    v = vectores_item[historial_idx]
    w = pesos.unsqueeze(-1)
    suma = (v * w).sum(dim=1)
    total = w.sum(dim=1).clamp(min=1e-6)
    return F.normalize(suma / total, dim=-1)


def tensores(casos):
    idx = torch.zeros((len(casos), MAX_HISTORIAL), dtype=torch.long)
    pesos = torch.zeros((len(casos), MAX_HISTORIAL), dtype=torch.float32)
    objetivos = torch.tensor([c[1] for c in casos], dtype=torch.long)
    for f, (historial, _, _) in enumerate(casos):
        inicio = MAX_HISTORIAL - len(historial)
        idx[f, inicio:] = torch.tensor([e["item"] for e in historial])
        pesos[f, inicio:] = torch.tensor([e["peso"] for e in historial])
    return idx, pesos, objetivos


def rankear(usuario_vec, item_vecs, vistos):
    sims = (item_vecs @ usuario_vec).detach().cpu().numpy()
    if vistos:
        sims[list(vistos)] = -np.inf
    return np.argsort(-sims)


def metricas(ordenes, objetivos):
    if not objetivos:
        return {"n": 0, "recall_at_10": 0.0, "ndcg_at_10": 0.0}
    recalls, ndcgs = [], []
    for orden, objetivo in zip(ordenes, objetivos):
        top = orden[:K].tolist()
        if objetivo in top:
            pos = top.index(objetivo) + 1
            recalls.append(1.0)
            ndcgs.append(1.0 / np.log2(pos + 1))
        else:
            recalls.append(0.0)
            ndcgs.append(0.0)
    return {
        "n": len(objetivos),
        "recall_at_10": float(np.mean(recalls)),
        "ndcg_at_10": float(np.mean(ndcgs)),
    }


# ---------------------------------------------------------------------------
# Evaluación
# ---------------------------------------------------------------------------
def evaluar(torre_item, torre_usuario, casos, X, populares):
    if not casos:
        vacio = {"n": 0, "recall_at_10": 0.0, "ndcg_at_10": 0.0}
        return vacio, vacio, vacio

    idx, pesos, _ = tensores(casos)
    with torch.no_grad():
        item_vecs = torre_item(X)
        usuario = torre_usuario(vector_usuario(item_vecs, idx, pesos))

    orden_modelo, orden_pop, orden_base = [], [], []
    objetivos = []
    for f, (historial, objetivo, vistos) in enumerate(casos):
        orden_modelo.append(rankear(usuario[f], item_vecs, vistos))
        orden_pop.append(np.argsort(-populares))
        crudo = X[[e["item"] for e in historial]]
        crudo = crudo * torch.tensor([e["peso"] for e in historial]).unsqueeze(-1)
        crudo = F.normalize(crudo.sum(0), dim=-1)
        orden_base.append(rankear(crudo, X, vistos))
        objetivos.append(objetivo)

    return (
        metricas(orden_modelo, objetivos),
        metricas(orden_pop, objetivos),
        metricas(orden_base, objetivos),
    )


# ---------------------------------------------------------------------------
# Entrenamiento
# ---------------------------------------------------------------------------
def main():
    t0 = time.time()
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    generador = torch.Generator().manual_seed(SEED)

    skus, X_np = cargar_catalogo()
    X = torch.tensor(X_np, dtype=torch.float32)
    usuarios, descartados = cargar_eventos(skus)
    if len(skus) < 50 or len(usuarios) < 5:
        raise SystemExit(
            f"[2t] datos insuficientes: {len(skus)} productos, {len(usuarios)} usuarios. "
            "Ejecuta antes `npm run ai:sim-eventos -- --users=29 --sessions=12 --force`.")

    train, val, test = partir_temporal(usuarios)
    pares = pares_de_entrenamiento(train)
    casos_val = casos_de(train, val)
    historial_test = {k: train.get(k, []) + val.get(k, []) for k in set(train) | set(val)}
    casos_test = casos_de(historial_test, test)
    if len(pares) < 20 or len(casos_val) < 10 or len(casos_test) < 10:
        raise SystemExit(f"[2t] datos insuficientes: {len(pares)} pares, "
                         f"{len(casos_val)} val, {len(casos_test)} test")

    populares = np.zeros(len(skus), dtype=np.float32)
    for eventos in train.values():
        for e in eventos:
            populares[e["item"]] += e["peso"]

    print(f"[2t] {len(skus)} productos · {len(usuarios)} usuarios "
          f"· {len(pares)} pares · {len(casos_val)} val · {len(casos_test)} test "
          f"· {descartados} eventos con SKU fuera del catálogo")

    torre_item = TorreItem()
    torre_usuario = TorreUsuario()
    parametros = list(torre_item.parameters()) + list(torre_usuario.parameters())
    optimizador = torch.optim.AdamW(parametros, lr=LR, weight_decay=PESO_L2)

    historial_epocas = []
    mejor = {"ndcg": -1.0, "epoca": 0, "item": None, "usuario": None}
    paciencia = 0
    PACIENTE_MAX = 10
    for epoca in range(1, EPOCAS + 1):
        torre_item.train()
        torre_usuario.train()
        orden = torch.randperm(len(pares), generator=generador).tolist()
        perdida_total, lotes = 0.0, 0
        for i in range(0, len(orden), LOTE):
            lote = [pares[j] for j in orden[i:i + LOTE]]
            idx = torch.zeros((len(lote), MAX_HISTORIAL), dtype=torch.long)
            pesos = torch.zeros((len(lote), MAX_HISTORIAL), dtype=torch.float32)
            objetivos = torch.tensor([p for _, p in lote], dtype=torch.long)
            for f, (historial, _) in enumerate(lote):
                inicio = MAX_HISTORIAL - len(historial)
                idx[f, inicio:] = torch.tensor([e["item"] for e in historial])
                pesos[f, inicio:] = torch.tensor([e["peso"] for e in historial])

            item_vecs = torre_item(X)
            usuario = torre_usuario(vector_usuario(item_vecs, idx, pesos))
            logits = usuario @ item_vecs.T / TEMPERATURA
            perdida = F.cross_entropy(logits, objetivos)

            optimizador.zero_grad()
            perdida.backward()
            torch.nn.utils.clip_grad_norm_(parametros, 1.0)
            optimizador.step()

            perdida_total += float(perdida.detach())
            lotes += 1

        # Validación: elige la época. El test no se mira hasta el final.
        torre_item.eval()
        torre_usuario.eval()
        mv, pv, bv = evaluar(torre_item, torre_usuario, casos_val, X, populares)
        historial_epocas.append({
            "epoca": epoca,
            "perdida": round(perdida_total / max(1, lotes), 4),
            "val_recall_at_10": round(mv["recall_at_10"], 4),
            "val_ndcg_at_10": round(mv["ndcg_at_10"], 4),
        })
        if epoca == 1 or epoca % 10 == 0:
            print(f"[2t] época {epoca:>2}/{EPOCAS} · loss {perdida_total / max(1, lotes):.4f} "
                  f"· val Recall@10 {mv['recall_at_10']*100:.1f} % · nDCG@10 {mv['ndcg_at_10']:.3f} "
                  f"· coseno base {bv['ndcg_at_10']:.3f} · popularidad {pv['ndcg_at_10']:.3f}")

        if mv["ndcg_at_10"] > mejor["ndcg"] + 1e-4:
            mejor = {
                "ndcg": mv["ndcg_at_10"],
                "epoca": epoca,
                "item": {k: v.detach().clone() for k, v in torre_item.state_dict().items()},
                "usuario": {k: v.detach().clone() for k, v in torre_usuario.state_dict().items()},
            }
            paciencia = 0
        else:
            paciencia += 1
            if paciencia >= PACIENTE_MAX:
                print(f"[2t] parada temprana en época {epoca} (mejor {mejor['epoca']})")
                break

    if mejor["item"] is None:
        raise SystemExit("[2t] ninguna época mejoró la validación")
    torre_item.load_state_dict(mejor["item"])
    torre_usuario.load_state_dict(mejor["usuario"])
    torre_item.eval()
    torre_usuario.eval()
    mv, pv, bv = evaluar(torre_item, torre_usuario, casos_val, X, populares)
    m, p, b = evaluar(torre_item, torre_usuario, casos_test, X, populares)
    print(f"[2t] FINAL · test ({m['n']} casos) · Recall@10 {m['recall_at_10']*100:.1f} % "
          f"· nDCG@10 {m['ndcg_at_10']:.3f} "
          f"· popularidad {p['ndcg_at_10']:.3f} · coseno base {b['ndcg_at_10']:.3f}")
    print(f"[2t] mejor época {mejor['epoca']} (val nDCG@10 {mv['ndcg_at_10']:.3f}, "
          f"base {bv['ndcg_at_10']:.3f}, popularidad {pv['ndcg_at_10']:.3f})")

    # ------------------------------------------------------------------
    # Artefactos
    # ------------------------------------------------------------------
    with torch.no_grad():
        item_vecs = torre_item(X).numpy().round(5)

    torch.save({
        "torre_item": torre_item.state_dict(),
        "torre_usuario": torre_usuario.state_dict(),
        "config": {"dim": DIM, "oculto": OCULTO, "temperatura": TEMPERATURA,
                   "max_historial": MAX_HISTORIAL, "seed": SEED},
        "skus": skus,
    }, MODELOS / "two_tower.pt")

    (MODELOS / "two_tower_items.json").write_text(json.dumps({
        "dim": DIM,
        "skus": skus,
        "vectores": item_vecs.tolist(),
    }, ensure_ascii=False), encoding="utf-8")

    capas = []
    with torch.no_grad():
        for modulo in torre_usuario.net:
            if isinstance(modulo, nn.Linear):
                capas.append({
                    "w": modulo.weight.numpy().round(6).tolist(),
                    "b": modulo.bias.numpy().round(6).tolist(),
                })
    (MODELOS / "two_tower_user.json").write_text(json.dumps({
        "dim": DIM, "capas": capas, "normalizar_salida": True,
    }, ensure_ascii=False), encoding="utf-8")

    metadata = {
        "generado_en": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "modelo": "two_tower_fashionclip",
        "arquitectura": {
            "torre_item": f"512 → {OCULTO} (ReLU, dropout {DROPOUT}) → {DIM} → L2",
            "torre_usuario": f"{DIM} → {DIM} (ReLU) → {DIM} → L2",
            "perdida": "InfoNCE con negativos del lote",
            "temperatura": TEMPERATURA,
            "encoder_congelado": "FashionCLIP image_vec (512d)",
        },
        "datos": {
            "productos": len(skus),
            "usuarios": len(usuarios),
            "pares": len(pares),
            "casos_val": len(casos_val),
            "casos_test": len(casos_test),
            "eventos_fuera_catalogo": descartados,
            "origen_eventos": "synthetic",
        },
        "protocolo": {
            "split": "temporal por usuario: 70 % train / 10 % validación / 20 % test",
            "objetivo": "siguiente evento del usuario, ocultando lo ya visto",
            "seleccion_epoca": "parada temprana sobre validación; test evaluado una sola vez",
            "mejor_epoca": mejor["epoca"],
            "epocas_max": EPOCAS,
            "batch": LOTE,
            "lr": LR,
            "weight_decay": PESO_L2,
            "dropout": DROPOUT,
            "seed": SEED,
        },
        "metricas_validacion": {
            "modelo": mv,
            "popularidad": pv,
            "coseno_sin_entrenar": bv,
        },
        "metricas_test": {
            "modelo": m,
            "popularidad": p,
            "coseno_sin_entrenar": b,
            "mejora_ndcg_vs_popularidad": round(m["ndcg_at_10"] - p["ndcg_at_10"], 4),
            "mejora_ndcg_vs_coseno": round(m["ndcg_at_10"] - b["ndcg_at_10"], 4),
        },
        "historial": historial_epocas,
        "artefactos": {
            "checkpoint": "ai/models/two_tower.pt",
            "items": "ai/models/two_tower_items.json",
            "usuario": "ai/models/two_tower_user.json",
        },
        "servicio": {
            "endpoint": "GET /api/ai/recommendations",
            "modulo": "src/services/recommender.js",
            "respaldo": "popularidad del catálogo si faltan los artefactos",
        },
        "limitaciones": [
            "Los eventos son sintéticos con preferencia latente: mide el pipeline, no la calidad con clientes reales.",
            "El encoder visual (FashionCLIP) sigue congelado; aquí se entrena sólo la proyección.",
            "Sin exportación ONNX en esta máquina (falta el paquete onnx en ai/.venv).",
        ],
    }
    (MODELOS / "two_tower.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")

    run_id = "twotower-" + datetime.now().strftime("%Y%m%d-%H%M%S")
    try:
        with psycopg.connect(DSN) as conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO model_runs (id, phase, kind, params, metrics, artifacts, notes)
                VALUES (%s,'5','two_tower',%s,%s,%s,%s)
            """, (
                run_id,
                json.dumps(metadata["protocolo"]),
                json.dumps(metadata["metricas_test"]),
                json.dumps(metadata["artefactos"]),
                "Eventos sintéticos: valida el pipeline de ranking, no la calidad en producción",
            ))
            conn.commit()
    except Exception as err:  # la tabla puede no existir en una base parcial
        print(f"[2t] aviso: no se registró en model_runs ({err})")

    print(f"[2t] artefactos en {MODELOS} · run_id {run_id} · {(time.time()-t0)/60:.1f} min")


if __name__ == "__main__":
    main()
