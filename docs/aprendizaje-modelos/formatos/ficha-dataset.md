# Ficha de dataset — plantilla

Copia este archivo, renómbralo (`ficha-<nombre>.md`) y rellena cada campo. Un
dataset sin ficha no es reproducible: dentro de seis meses nadie sabrá de dónde
salieron las respuestas ni por qué el modelo dice lo que dice.

## 1. Identidad

| Campo | Valor |
|---|---|
| Nombre | |
| Versión | v1.0.0 |
| Fecha | AAAA-MM-DD |
| Responsable | |
| Ruta del archivo | |
| Filas | |
| Tamaño en disco | |
| SHA-256 | |

## 2. Origen

- Fuente primaria (base de datos, documento, web, conversaciones reales):
- Consulta o script que lo genera:
- ¿Contiene redacción sintética? (sí/no, y qué parte es sintética):
- ¿Contiene datos personales? Si sí: base legal, campos, y cómo se anonimizó:

## 3. Tarea y formato

- Tarea: (chat / instrucción / preferencias / clasificación / embeddings)
- Formato: (JSONL `messages`, JSONL alpaca, CSV...)
- Campos:
- Idioma: español
- Longitud: mínimo / media / máximo en caracteres

## 4. Calidad

- Duplicados exactos:
- Duplicados por pregunta (idéntica pregunta, distinta respuesta):
- Filas descartadas y por qué:
- Revisión humana: (cuántas filas, por quién, criterio)

## 5. Split

| Conjunto | Filas | % | SHA-256 |
|---|---|---|---|
| train | | | |
| val | | | |
| test (opcional) | | | |

- Método de split: determinista por hash del mensaje del usuario, estratificado
  por tipo.
- Fuga train/val: 0 filas con la misma pregunta en ambos lados.

## 6. Licencia y uso permitido

- Licencia del dataset:
- Licencia del modelo base:
- Restricciones de uso comercial:

## 7. Límites conocidos

- Qué **no** cubre el dataset:
- Sesgos detectados (clases desbalanceadas, categorías ausentes):
- Riesgo de alucinación residual:

## 8. Cómo se regenera

```bash
# comandos exactos, en orden
```

## 9. Verificación

Comandos que cualquiera puede ejecutar para comprobar las cifras de esta ficha:

```bash
sha256sum <archivo>
wc -l <archivo>
```
