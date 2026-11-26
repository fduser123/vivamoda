"""Prueba rápida de los modelos de solo texto entrenados.

1. Torre de texto FashionCLIP ajustada (models/text-finetuned.pt).
2. Cross-encoder de re-ranking (models/reranker-finetuned/).
"""
import json
import sys
from pathlib import Path

import numpy as np
import open_clip
import torch
from sentence_transformers import CrossEncoder

RAIZ = Path(__file__).parent
MODELS = RAIZ / "models"
MODEL_HUB = "hf-hub:Marqo/marqo-fashionCLIP"

CONSULTAS = [
    "vestido de fiesta negro",
    "blusa blanca casual",
    "pantalón jean azul",
    "chaqueta de cuero",
]


def cargar_torre_texto():
    model, _, _ = open_clip.create_model_and_transforms(MODEL_HUB)
    tokenizer = open_clip.get_tokenizer(MODEL_HUB)
    ckpt = torch.load(MODELS / "text-finetuned.pt", map_location="cpu", weights_only=False)
    estado = ckpt.get("state_dict", ckpt)
    faltan, sobran = model.load_state_dict(estado, strict=False)
    print(f"[texto] pesos cargados; faltan={len(faltan)} sobran={len(sobran)}")
    model.eval()
    return model, tokenizer


def probar_torre_texto(model, tokenizer):
    print("\n=== Torre de texto FashionCLIP ajustada ===")
    with torch.no_grad():
        vec = model.encode_text(tokenizer(CONSULTAS))
        vec = vec / vec.norm(dim=-1, keepdim=True)
    print(f"dimension embedding: {vec.shape[1]}")
    sim = (vec @ vec.T).numpy()
    for i, q in enumerate(CONSULTAS):
        pares = sorted(
            [(sim[i, j], CONSULTAS[j]) for j in range(len(CONSULTAS)) if j != i],
            reverse=True,
        )
        print(f"'{q}' -> mas parecidas: " + "; ".join(f"'{t}' ({s:.2f})" for s, t in pares[:2]))


def probar_reranker():
    print("\n=== Cross-encoder de re-ranking ===")
    ce = CrossEncoder(str(MODELS / "reranker-finetuned"))
    documentos = [
        "Vestido de fiesta largo color negro con brillos",
        "Blusa blanca de algodon manga larga casual",
        "Pantalon jean azul corte recto",
        "Chaqueta de cuero negra estilo motociclista",
        "Zapatillas deportivas blancas para correr",
    ]
    for q in CONSULTAS:
        puntajes = ce.predict([(q, d) for d in documentos])
        orden = np.argsort(-puntajes)
        print(f"\nConsulta: '{q}'")
        for k in orden[:3]:
            print(f"  {puntajes[k]:+.2f}  {documentos[k]}")


if __name__ == "__main__":
    modelo, tok = cargar_torre_texto()
    probar_torre_texto(modelo, tok)
    probar_reranker()
    sys.stdout.flush()
