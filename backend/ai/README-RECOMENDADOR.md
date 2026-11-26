# Recomendador de dos torres (M2 del plan de deep learning)

Modelo de ranking entrenado con PyTorch sobre el catálogo real y los eventos de
interacción. Cubre la brecha que señalaban los informes: el orden de las
recomendaciones ya no lo decide `ORDER BY review_count` sino una red entrenada
en el proyecto.

## Resultado medido

Evaluación sobre 303 casos de test (eventos posteriores al corte de cada
usuario), ocultando lo ya visto y con el historial acotado a 20 eventos:

| Ranking | Recall@10 | nDCG@10 |
|---|---|---|
| **Dos torres (entrenado)** | **25,4 %** | **0,158** |
| Coseno sobre FashionCLIP sin entrenar | — | 0,089 |
| Popularidad de los eventos | — | 0,016 |

La validación (209 casos, separada de test) eligió la época 8 de 60; el test se
evaluó una sola vez después de restaurar ese checkpoint. nDCG@10 en validación:
0,198 frente a 0,148 del coseno y 0,023 de popularidad.

**Lectura honesta.** Los eventos son sintéticos (`source='synthetic'`), generados
con una preferencia latente por categoría. Que el modelo recupere esa estructura
demuestra que el pipeline —datos, pérdida, early stopping, artefactos y
servicio— funciona; **no** demuestra calidad con clientes reales. Cuando haya
eventos reales, se reentrena con `source='real'` y la comparación sigue siendo
la misma.

## Arquitectura

```
                       ┌──────────────────────────────┐
  ai_events (vista/    │  ai/train_two_tower.py       │
  clic/carrito) ──────▶│  PyTorch CPU · InfoNCE       │
                       │  early stopping por validación│
                       └───────────┬──────────────────┘
                                   │ artefactos
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
   two_tower_items.json   two_tower_user.json      two_tower.pt
   (334 × 128 vectores)   (2 capas densas)         (checkpoint)
              └────────────┬───────────┘
                           ▼
              src/services/recommender.js  (Node)
              media ponderada → torre de usuario → coseno
                           ▼
              GET /api/ai/recommendations
```

- **Torre de ítem:** FashionCLIP congelado (512d) → 256 (ReLU, dropout 0,25) →
  128 → L2.
- **Torre de usuario:** media ponderada de los ítems del historial (128d) → 128
  (ReLU) → 128 → L2.
- **Pérdida:** InfoNCE con negativos del propio lote, temperatura 0,07.
- **Señal:** vista 1,0 · clic 1,5 · carrito 2,5 · compra 3,0.
- **Sin GPU y sin Python por petición:** el backend hace 334 × 128 productos
  escalares y responde en milisegundos.

## Protocolo

1. **Split temporal por usuario** (cliente con cuenta o sesión anónima):
   70 % train · 10 % validación · 20 % test. El test siempre es futuro.
2. **Objetivo:** el siguiente evento del usuario dado su historial; se ocultan
   los ítems ya vistos, igual que en el servicio.
3. **Selección de época** por nDCG@10 en validación, paciencia 10.
4. **Líneas base** sobre los mismos casos: popularidad de train y coseno sobre
   el embedding visual sin entrenar.
5. **Registro:** cada corrida inserta una fila en `model_runs`
   (`phase='5'`, `kind='two_tower'`) con métricas, protocolo y artefactos.

## Cómo se ejecuta

```bash
cd backend

# 1) Eventos de entrenamiento (sintéticos y marcados como tales)
npm run ai:sim-eventos -- --users=29 --sessions=12 --anonimos=400 --force

# 2) Entrenamiento (~6 s en CPU) y artefactos
npm run ai:twotower

# 3) Servicio
PORT=3001 npm run start
curl 'http://localhost:3001/api/ai/recommendations?sessionKey=sim-anon-1&limit=5'
```

`--plano` reproduce el generador anterior (producto uniforme al azar). Sirve
para probar formas de datos, **no** para medir ranking: sin estructura latente
ningún modelo puede superar el azar.

Variables opcionales del entrenamiento: `TWOTOWER_EPOCHS`, `TWOTOWER_BATCH`,
`TWOTOWER_LR`, `TWOTOWER_SEED`, `TWOTOWER_DIM`.

## Endpoint

`GET /api/ai/recommendations?limit=8&sessionKey=…`

| Caso | Respuesta |
|---|---|
| Con historial y modelo | `model: "two_tower_fashionclip"`, `items[]` con `score` |
| Sin historial / sin artefactos | `model: "populares"`, catálogo por reseñas |
| Ítems vistos | se excluyen del ranking |
| Sin stock | se descartan y se completan con los siguientes candidatos |

La respuesta es `Cache-Control: private, no-store` porque es personalizada.

## Limitaciones declaradas

- **Eventos sintéticos con preferencia latente.** Válido para el pipeline, no
  para afirmar rendimiento en producción.
- **FashionCLIP sigue congelado.** Se entrena la proyección, no el codificador
  visual (eso sería el M1 con LoRA).
- **Sin ONNX.** `onnx` no está instalado en `ai/.venv`; el checkpoint se guarda
  en PyTorch y la inferencia usa los pesos exportados a JSON.
- **Sin cross-encoder (M3) ni TFT/DeepAR (M4).** Siguen en el plan; este paso
  cubre el modelo de ranking.
- Los eventos reales que existían antes de la simulación (6 clics) se conservan
  con `source='real'`; para volver al estado anterior:

```sql
DELETE FROM ai_events WHERE source = 'synthetic' AND session_key LIKE 'sim-%';
```
