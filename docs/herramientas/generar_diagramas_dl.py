#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera los diagramas de deep learning del informe VivaModa.

Salida (docs/diagramas/):
  03-rfi-aprendizaje.png   · qué aprende y cómo se usa cada RFI
  04-ciclo-vida-modelos.png · ciclo datos → entrenamiento → evaluación → operación
  05-inferencia-por-rfi.png · matriz de inferencia, datos, fallback y estado

Se ejecuta con el venv de documentación:
  cd docs && .venv-doc/bin/python generar_diagramas_dl.py
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'diagramas')
os.makedirs(SALIDA, exist_ok=True)

ESC = 2
BLANCO = (255, 255, 255)
TINTA = (28, 27, 29)
GRIS = (92, 63, 69)
GRIS_CLARO = (150, 132, 140)
SUAVE = (246, 242, 245)
LINEA = (222, 210, 217)

BRAND = (182, 0, 85)
PURPLE = (75, 65, 225)
VERDE = (27, 122, 61)
AMBAR = (166, 92, 0)
ROJO = (176, 36, 48)
AZUL = (31, 111, 235)


def fuente(px, bold=False):
    rutas = [
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold
        else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf' if bold
        else '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    ]
    for r in rutas:
        if os.path.exists(r):
            return ImageFont.truetype(r, int(px * ESC))
    return ImageFont.load_default()


class Lienzo:
    def __init__(self, ancho, alto):
        self.ancho, self.alto = ancho, alto
        self.img = Image.new('RGB', (ancho * ESC, alto * ESC), BLANCO)
        self.d = ImageDraw.Draw(self.img)

    # ---------------------------------------------------------- primitivas
    def caja(self, x, y, w, h, relleno=BLANCO, borde=PURPLE, grosor=2,
             radio=12):
        self.d.rounded_rectangle(
            [x * ESC, y * ESC, (x + w) * ESC, (y + h) * ESC],
            radius=radio * ESC, fill=relleno, outline=borde,
            width=max(1, int(grosor * ESC)),
        )

    def texto(self, x, y, t, f, color=TINTA, anchor='la'):
        self.d.text((x * ESC, y * ESC), t, font=f, fill=color, anchor=anchor)

    def ancho_texto(self, t, f):
        return self.d.textlength(t, font=f) / ESC

    def envolver(self, texto, f, ancho):
        lineas = []
        for bloque in str(texto).split('\n'):
            if not bloque.strip():
                lineas.append('')
                continue
            actual = ''
            for palabra in bloque.split():
                prueba = (actual + ' ' + palabra).strip()
                if self.ancho_texto(prueba, f) <= ancho:
                    actual = prueba
                else:
                    if actual:
                        lineas.append(actual)
                    actual = palabra
            if actual:
                lineas.append(actual)
        return lineas

    def parrafo(self, x, y, ancho, texto, f, color=TINTA, lh=None):
        lh = lh or (f.size / ESC) * 1.32
        for linea in self.envolver(texto, f, ancho):
            if linea:
                self.texto(x, y, linea, f, color)
            y += lh
        return y

    def vineta(self, x, y, ancho, texto, f, color=TINTA, lh=None):
        lh = lh or (f.size / ESC) * 1.32
        lineas = self.envolver(texto, f, ancho - 14)
        self.texto(x, y, '•', f, BRAND)
        for linea in lineas:
            self.texto(x + 14, y, linea, f, color)
            y += lh
        return y

    def chip(self, x, y, texto, relleno, fg=BLANCO, f=None):
        f = f or fuente(9.2, True)
        w = self.ancho_texto(texto, f) + 17
        self.caja(x, y, w, 20, relleno=relleno, borde=relleno, grosor=1, radio=9)
        self.texto(x + 8.5, y + 4.5, texto, f, fg)
        return w

    def flecha(self, x1, y1, x2, y2, color=PURPLE, grosor=2, punta=9,
               dash=False):
        if dash:
            self._linea_discontinua(x1, y1, x2, y2, color, grosor)
        else:
            self.d.line([x1 * ESC, y1 * ESC, x2 * ESC, y2 * ESC],
                        fill=color, width=max(1, int(grosor * ESC)))
        ang = math.atan2(y2 - y1, x2 - x1)
        for lado in (1, -1):
            a = ang + lado * 2.55
            self.d.line(
                [x2 * ESC, y2 * ESC,
                 (x2 + punta * math.cos(a)) * ESC,
                 (y2 + punta * math.sin(a)) * ESC],
                fill=color, width=max(1, int(grosor * ESC)),
            )

    def _linea_discontinua(self, x1, y1, x2, y2, color, grosor):
        largo = math.hypot(x2 - x1, y2 - y1)
        if not largo:
            return
        dx, dy = (x2 - x1) / largo, (y2 - y1) / largo
        paso = 11
        pos = 0
        while pos < largo:
            fin = min(pos + 6, largo)
            self.d.line(
                [(x1 + dx * pos) * ESC, (y1 + dy * pos) * ESC,
                 (x1 + dx * fin) * ESC, (y1 + dy * fin) * ESC],
                fill=color, width=max(1, int(grosor * ESC)),
            )
            pos += paso

    def ruta(self, puntos, color=PURPLE, grosor=2, punta=9, dash=False):
        for i in range(len(puntos) - 1):
            x1, y1 = puntos[i]
            x2, y2 = puntos[i + 1]
            self.flecha(x1, y1, x2, y2, color, grosor, punta, dash)

    def diamante(self, cx, cy, w, h, relleno, borde, t, f, color=BLANCO):
        pts = [(cx * ESC, (cy - h / 2) * ESC), ((cx + w / 2) * ESC, cy * ESC),
               (cx * ESC, (cy + h / 2) * ESC), ((cx - w / 2) * ESC, cy * ESC)]
        self.d.polygon(pts, fill=relleno, outline=borde, width=int(2 * ESC))
        self.texto(cx, cy - 7, t, f, color, anchor='ma')

    def guardar(self, nombre):
        salida = os.path.join(SALIDA, nombre)
        self.img = self.img.resize((self.ancho, self.alto), Image.LANCZOS)
        self.img.save(salida, 'PNG', optimize=True)
        print('OK %-28s %6.0f KB · %dx%d' % (
            nombre, os.path.getsize(salida) / 1024, self.ancho, self.alto))

    def cabecera(self, titulo, subtitulo):
        self.texto(50, 26, titulo, fuente(25, True), BRAND)
        self.texto(50, 64, subtitulo, fuente(12.5), GRIS)


# =====================================================================
# DIAGRAMA 1 · RFI → aprendizaje → modelo → inferencia → métrica
# =====================================================================
def diagrama_rfi():
    W, H = 1900, 1340
    c = Lienzo(W, H)
    c.cabecera(
        'Cómo aprende y cómo se usa el Deep Learning en cada RFI',
        'VivaModa · estado real: qué se entrena, qué se usa congelado, qué viene de una API y qué falta',
    )

    # Leyenda
    x = 50
    for t, col in [('ENTRENADO', VERDE), ('PREENTRENADO', PURPLE),
                   ('API DE TERCEROS', AMBAR), ('PLANIFICADO', ROJO),
                   ('NO ES DL', GRIS)]:
        x += c.chip(x, 94, t, col) + 12
    c.texto(x + 4, 98, 'color = estado del componente principal de la fila',
            fuente(10), GRIS_CLARO)

    # Cabecera de columnas
    y0 = 132
    cols = [
        ('RFI / CAPACIDAD', 50, 250),
        ('DE QUÉ APRENDE (DATOS)', 310, 380),
        ('MODELO Y ESTADO', 700, 410),
        ('CÓMO SE USA EN INFERENCIA', 1120, 450),
        ('EVIDENCIA / MÉTRICA', 1580, 270),
    ]
    for titulo, x, w in cols:
        c.caja(x, y0, w, 38, relleno=(238, 234, 240), borde=LINEA,
               grosor=1, radio=7)
        c.texto(x + 12, y0 + 12, titulo, fuente(9.8, True), GRIS)

    filas = [
        dict(
            id='RFI-01', nombre='Asistente conversacional', sub='Aria · chat con memoria',
            acento=AMBAR,
            chips=[('API EXTERNA', AMBAR), ('FALLBACK LOCAL', VERDE)],
            aprende='No actualiza pesos. Aprende en contexto: prompt + ai_memory + perfil, pedidos y carrito. La memoria de hechos se extrae con reglas.',
            modelo='LLM API: Gemini 2.5 Flash / DeepSeek / OpenRouter. Motor local de reglas como respaldo.',
            uso='Chat y streaming SSE. El backend arma el contexto con SQL y llama al proveedor; si falla, responde el motor local.',
            metricas=[('100 %', 'grounding · 10 consultas'), ('2,3 s', 'medido local'), ('p95 < 3 s', 'objetivo')],
            brecha='tool calling formal, resumen de conversaciones largas y evaluación de fidelidad de las respuestas.',
        ),
        dict(
            id='RFI-02', nombre='Asesor de estilismo RAG', sub='ocasión · color · presupuesto',
            acento=PURPLE,
            chips=[('PREENTRENADO', PURPLE), ('ENTRENADO opt-in', VERDE)],
            aprende='FashionCLIP se preentrenó por contraste imagen-texto. La torre de texto se afinó con 254 productos y 44 de validación; 36 SKU del gold set quedaron fuera.',
            modelo='FashionCLIP ViT-B/32, 512 d (congelado) + checkpoint text-finetuned.pt (243 MB, no activo) + re-ranker por reglas.',
            uso='Texto → embedding → pgvector top-20 → re-ranker top-5 → LLM redacta solo con esos 5 productos.',
            metricas=[('90,76 %', 'Recall@10'), ('0,737', 'MRR'), ('200', 'consultas')],
            brecha='activar el checkpoint y medirlo en 200 consultas; cross-encoder, búsqueda híbrida y personalización por eventos.',
        ),
        dict(
            id='RFI-03', nombre='Búsqueda visual y outfit', sub='foto → prendas similares',
            acento=AZUL,
            chips=[('PREENTRENADO', PURPLE), ('SIN ENTRENAR', GRIS)],
            aprende='El codificador de imagen está congelado. Los atributos los describe un LLM de visión; la paleta, la armonía y la silueta son heurísticas.',
            modelo='FashionCLIP imagen 512 d + LLM de visión (OpenRouter) + heurísticas de color.',
            uso='Foto → embedding → similitud coseno top-K. La foto se vectoriza en memoria y se descarta; no se persiste.',
            metricas=[('95,5 %', 'top-3'), ('215 ms', 'p95'), ('0', 'fotos guardadas')],
            brecha='segmentación de la prenda (hoy analiza la imagen completa), aumento de consultas y modelo de visión propio.',
        ),
        dict(
            id='RFI-04', nombre='Previsión de demanda', sub='SKU · tienda · semana',
            acento=VERDE,
            chips=[('ENTRENADO (ML)', VERDE), ('NO ES DL', GRIS)],
            aprende='Aprendizaje supervisado sobre 26 features y 138.942 celdas sintéticas + 18 reales. Dos etapas: probabilidad de venta y magnitud.',
            modelo='XGBoost de dos etapas + Ridge multimodal para productos nuevos. TFT/DeepAR: planificado.',
            uso='Job offline → demand_forecasts → reconciliación MinT → inventory_recommendations → panel admin.',
            metricas=[('0,669', 'WRMSSE'), ('+6,82 %', 'WAPE'), ('100 %', 'cobertura')],
            brecha='datos reales (8-12 semanas o piloto en sombra), TFT probabilístico y política para demanda intermitente.',
        ),
        dict(
            id='RFI-05', nombre='Probador virtual', sub='foto + prenda → imagen',
            acento=BRAND,
            chips=[('API EXTERNA', AMBAR), ('SIN MÉTRICA', ROJO)],
            aprende='No entrena. FLUX.1-schnell es un modelo de difusión preentrenado; se condiciona con la foto y la prenda.',
            modelo='FLUX.1-schnell vía Cloudflare Workers AI + avatar 3D como respaldo.',
            uso='Foto + prenda → prompt → imagen generada. Si el proveedor falla, se muestra el maniquí 3D.',
            metricas=[('—', 'SSIM/LPIPS'), ('3D', 'fallback'), ('0', 'evaluación')],
            brecha='métrica de calidad (SSIM/LPIPS o juicio ciego), condicionamiento fino por prenda y cola para picos.',
        ),
    ]

    y = 180
    for i, f in enumerate(filas):
        alto = 210
        c.caja(50, y, 1800, alto, relleno=BLANCO, borde=LINEA, grosor=1, radio=12)
        c.caja(50, y, 8, alto, relleno=f['acento'], borde=f['acento'], grosor=1, radio=4)

        # Columna 1
        c.texto(72, y + 16, f['id'], fuente(17, True), f['acento'])
        c.texto(72, y + 44, f['nombre'], fuente(12.5, True), TINTA)
        c.texto(72, y + 64, f['sub'], fuente(10), GRIS)
        cy = y + 88
        for texto_chip, color in f['chips']:
            c.chip(72, cy, texto_chip, color)
            cy += 25

        # Columna 2
        c.parrafo(322, y + 16, 356, f['aprende'], fuente(11.2), TINTA, 15.0)

        # Columna 3
        c.parrafo(712, y + 16, 386, f['modelo'], fuente(11.2), TINTA, 15.0)

        # Columna 4
        c.parrafo(1132, y + 16, 426, f['uso'], fuente(11.2), TINTA, 15.0)

        # Columna 5 · métricas
        my = y + 18
        for valor, etiqueta in f['metricas']:
            c.texto(1592, my, valor, fuente(16.5, True), f['acento'])
            c.texto(1592, my + 23, etiqueta, fuente(9.5), GRIS)
            my += 44

        # Brecha
        c.d.line([72 * ESC, (y + 168) * ESC, 1828 * ESC, (y + 168) * ESC],
                 fill=LINEA, width=max(1, int(1 * ESC)))
        c.texto(72, y + 178, 'Brecha →', fuente(9.6, True), ROJO)
        c.parrafo(140, y + 178, 1660, f['brecha'], fuente(9.6), GRIS, 12.5)

        y += alto + 8

    c.texto(50, H - 34,
            'Lectura: el DL se usa en los cinco RFI, pero solo la torre de texto se entrenó en el proyecto y aún no está adoptada. '
            'XGBoost es ML clásico; TFT y two-tower son la brecha DL.',
            fuente(10.2), GRIS)
    c.guardar('03-rfi-aprendizaje.png')


# =====================================================================
# DIAGRAMA 2 · Ciclo de vida del aprendizaje
# =====================================================================
def diagrama_ciclo():
    W, H = 1900, 1000
    c = Lienzo(W, H)
    c.cabecera(
        'Ciclo de vida del aprendizaje: de los datos al modelo y de vuelta',
        'Qué se captura, qué se entrena, cómo se evalúa y qué falta para cerrar el ciclo',
    )

    def tarjeta(x, y, w, h, titulo, sub, items, chip_txt, chip_col, borde):
        c.caja(x, y, w, h, relleno=BLANCO, borde=borde, grosor=2, radio=12)
        c.texto(x + 18, y + 14, titulo, fuente(14, True), borde)
        if sub:
            c.texto(x + 18, y + 37, sub, fuente(10.2), GRIS)
        yy = y + 60
        for item in items:
            yy = c.vineta(x + 18, yy, w - 36, item, fuente(11.2), TINTA, 15.0)
            yy += 2
        c.chip(x + 18, y + h - 30, chip_txt, chip_col)

    # Fila superior: datos → preparación → entrenamiento
    tarjeta(
        60, 180, 520, 200, '1 · Captura y procedencia',
        'Qué datos existen y de dónde vienen',
        ['Pedidos POS/web, carrito, eventos y fotos.',
         'sales_history: 138.942 celdas sintéticas + 18 reales.',
         'Cada fila declara source e is_synthetic.',
         'Fotos de producto y del probador virtual.'],
        'REAL + SINTÉTICO', AMBAR, BRAND,
    )
    tarjeta(
        640, 180, 520, 200, '2 · Preparación y etiquetado',
        'Convertir datos crudos en features',
        ['26 features semanales; atributos de prenda por visión.',
         'Gold set de 200 consultas; 36 SKU fuera del train.',
         'product_ai_attrs · demand_features · feature_registry.',
         'Split train/validación sin fuga de SKU.'],
        'IMPLEMENTADO', VERDE, PURPLE,
    )
    tarjeta(
        1220, 180, 620, 200, '3 · Entrenamiento',
        'Ajustar o reutilizar un modelo',
        ['Torre de texto FashionCLIP: 254 train / 44 validación, 2 épocas.',
         'XGBoost two-stage: ocurrencia + magnitud.',
         'Two-tower y TFT: planificados (brecha DL).',
         'Checkpoint: text-finetuned.pt (243 MB).'],
        'ENTRENADO + PLANIFICADO', VERDE, VERDE,
    )

    # Fila media: evaluación ← registro ← despliegue
    tarjeta(
        1220, 470, 620, 200, '4 · Evaluación (gate)',
        '¿El modelo mejora una métrica?',
        ['RAG: Recall@10 90,76 % · MRR 0,737 en 200 consultas.',
         'Demanda: WRMSSE 0,669 · WAPE +6,82 % · cobertura 100 %.',
         'Aria: grounding 100 %; fidelidad de respuesta pendiente.',
         'Hoy el gate es manual: no bloquea el registro.'],
        'MANUAL', AMBAR, AMBAR,
    )
    tarjeta(
        640, 470, 520, 200, '5 · Registro y versión',
        'Guardar el artefacto y sus métricas',
        ['model_runs: métricas, parámetros y artefactos.',
         'text-finetuned.pt · two_stage_xgb.joblib · nuevos_multimodal.joblib.',
         'ONNX y MLflow: pendientes.',
         'Falta hash de datos y linaje completo.'],
        'MVP', VERDE, PURPLE,
    )
    tarjeta(
        60, 470, 520, 200, '6 · Despliegue e inferencia',
        'Servir el modelo sin romper la operación',
        ['Sidecar 8001 (FashionCLIP) + API Node + pgvector.',
         'Checkpoint opt-in con EMBED_TEXT_WEIGHTS.',
         'Fallback local si el proveedor cae.',
         'El cliente nunca ve claves ni rutas internas.'],
        'IMPLEMENTADO', VERDE, VERDE,
    )

    # Banda inferior: monitoreo
    c.caja(60, 720, 1780, 170, relleno=(250, 248, 252), borde=AZUL, grosor=2, radio=12)
    c.texto(82, 736, '7 · Monitoreo y reentrenamiento', fuente(15, True), AZUL)
    c.texto(82, 760, 'El ciclo se cierra con datos nuevos y señales de deriva',
            fuente(10.5), GRIS)
    columnas = [
        ('Telemetría', ['ai_usage: tokens, coste y latencia por llamada.', 'ai_usage permite atribuir el gasto a cada RFI.']),
        ('Deriva', ['drift_metrics: PSI por feature.', 'Calendario excluido: cambiar de estación no es deriva.']),
        ('Feedback', ['ai_events: vista → clic → carrito.', 'source distingue real de sintético.']),
        ('Reentrenamiento', ['Disparo por PSI > 0,25: PLANIFICADO.', 'Hoy se ejecuta a mano con npm run f4:* / ai:finetune.']),
    ]
    for i, (titulo, items) in enumerate(columnas):
        x = 82 + i * 438
        c.texto(x, 786, titulo, fuente(11, True), AZUL)
        yy = 807
        for item in items:
            yy = c.vineta(x, yy, 410, item, fuente(10.0), TINTA, 13.0)
            yy += 1
    c.chip(1640, 736, 'PARCIAL', AMBAR)

    # Flechas del ciclo
    c.flecha(580, 280, 640, 280, PURPLE, 2.4, 10)
    c.texto(584, 257, 'datos', fuente(9.4), GRIS)
    c.flecha(1160, 280, 1220, 280, PURPLE, 2.4, 10)
    c.texto(1164, 257, 'features', fuente(9.4), GRIS)

    c.flecha(1530, 380, 1530, 405, AMBAR, 2.4, 10)
    c.diamante(1530, 425, 112, 40, (255, 248, 225), AMBAR, '¿MEJORA?', fuente(8.8, True), TINTA)
    c.flecha(1530, 445, 1530, 470, VERDE, 2.4, 10)
    c.texto(1596, 414, 'si no mejora,\nno se adopta', fuente(9.2), ROJO)

    c.flecha(1220, 570, 1160, 570, VERDE, 2.4, 10)
    c.texto(1170, 547, 'métricas', fuente(9.4), GRIS)
    c.flecha(640, 570, 580, 570, PURPLE, 2.4, 10)
    c.texto(590, 547, 'artefacto', fuente(9.4), GRIS)

    c.flecha(320, 670, 320, 720, AZUL, 2.4, 10)
    c.texto(334, 682, 'API', fuente(9.4), GRIS)

    # Bucle de vuelta: monitoreo → captura
    c.ruta([(60, 805), (28, 805), (28, 280), (60, 280)], AZUL, 2.2, 9, dash=True)
    c.texto(36, 682, 'nuevos datos y feedback', fuente(9.2), AZUL)

    c.texto(50, H - 34,
            'Lectura: el ciclo existe, pero la captura real, el gate de evaluación y el reentrenamiento siguen siendo manuales. '
            'La infraestructura para automatizarlos (model_runs, cola y drift_metrics) ya está construida.',
            fuente(10.2), GRIS)
    c.guardar('04-ciclo-vida-modelos.png')


# =====================================================================
# DIAGRAMA 3 · Matriz de inferencia por RFI
# =====================================================================
def diagrama_inferencia():
    W, H = 1900, 1160
    c = Lienzo(W, H)
    c.cabecera(
        'Inferencia: qué modelo atiende cada RFI y qué pasa si falla',
        'Matriz de runtime: interfaz, ruta, modelo, datos, fallback, métrica y estado',
    )

    x0, ancho_total = 45, 1810
    ancho_etiqueta = 190
    ancho_col = (ancho_total - ancho_etiqueta) / 5
    y = 132
    alto_cab = 78

    rfi = [
        ('RFI-01', 'Asistente Aria', 'chat con memoria', BRAND),
        ('RFI-02', 'Asesor RAG', 'ocasión y estilo', PURPLE),
        ('RFI-03', 'Visión / foto', 'similitud visual', AZUL),
        ('RFI-04', 'Demanda', 'previsión e inventario', VERDE),
        ('RFI-05', 'Probador', 'foto + prenda', AMBAR),
    ]
    c.caja(x0, y, ancho_etiqueta, alto_cab, relleno=SUAVE, borde=LINEA, grosor=1, radio=10)
    c.texto(x0 + 16, y + 18, 'CAPA', fuente(11, True), GRIS)
    c.texto(x0 + 16, y + 42, 'RFI →', fuente(10), GRIS_CLARO)
    for i, (cod, nombre, sub, col) in enumerate(rfi):
        x = x0 + ancho_etiqueta + i * ancho_col
        c.caja(x + 5, y, ancho_col - 10, alto_cab, relleno=col, borde=col, grosor=1, radio=10)
        c.texto(x + 18, y + 14, cod, fuente(9.6, True), (255, 255, 255))
        c.texto(x + 18, y + 32, nombre, fuente(13.2, True), BLANCO)
        c.texto(x + 18, y + 53, sub, fuente(9.8), (255, 238, 246))

    filas = [
        ('INTERFAZ', 76, [
            'Chat flotante y hub\ncliente · público',
            'Asesor de estilo\ncliente',
            'Subir foto / outfit\ncliente',
            'Panel de almacén\nadmin',
            'Probador virtual\ncliente',
        ]),
        ('RUTA', 86, [
            'POST /api/ai/chat\n+ SSE · público',
            'POST /api/ai/style-chat\npúblico',
            'POST /api/ai/visual-search\nPOST /api/ai/analyze-outfit',
            'GET /api/demand/*\nadmin (JWT)',
            'POST /api/ai/tryon\ncliente',
        ]),
        ('MODELO', 108, [
            'LLM API\nGemini · DeepSeek · OpenRouter\nAPI externa + fallback',
            'FashionCLIP 512 d\n+ pgvector + re-ranker\ncongelado + checkpoint opt-in',
            'FashionCLIP imagen\n+ LLM de visión\ncongelado',
            'XGBoost 2 etapas\n+ MinT + (s,S)\nsupervisado (no DL)',
            'FLUX.1-schnell\n+ avatar 3D\nAPI externa',
        ]),
        ('DATOS', 96, [
            'ai_memory · orders\ncart · ai_events',
            'product_embeddings\ntext_vec / fused_vec',
            'product_embeddings\nimage_vec · product_ai_attrs',
            'sales_history\ndemand_forecasts',
            'products · fotos\n(no se persisten)',
        ]),
        ('FALLBACK', 76, [
            'Motor local de reglas\nimplementado',
            'Sin fallback: 503\npendiente',
            'Heurística de color\nparcial (outfit)',
            'Sin fallback de serving\npendiente',
            'Maniquí 3D\nimplementado',
        ]),
        ('MÉTRICA', 86, [
            'Grounding 100 %\np95 < 3 s · 2,3 s',
            'Recall@10 90,76 %\nMRR 0,737',
            'Top-3 95,5 %\n215 ms p95',
            'WRMSSE 0,669\nWAPE +6,82 %',
            'Sin SSIM/LPIPS\npendiente',
        ]),
        ('ESTADO', 86, [
            'Implementado\nbrecha: tool calling',
            'Implementado\nbrecha: checkpoint inactivo',
            'Implementado\nbrecha: segmentación',
            'Parcial: sintético\nbrecha: datos reales',
            'Implementado sin métrica\nbrecha: SSIM/LPIPS',
        ]),
    ]

    y += alto_cab + 10
    colores_fila = [GRIS, GRIS, PURPLE, GRIS, AMBAR, GRIS, VERDE]
    for f_i, (etiqueta, alto, celdas) in enumerate(filas):
        c.caja(x0, y, ancho_etiqueta, alto, relleno=(250, 248, 251), borde=LINEA, grosor=1, radio=9)
        c.texto(x0 + 16, y + 16, etiqueta, fuente(10.2, True), colores_fila[f_i])
        for i, celda in enumerate(celdas):
            x = x0 + ancho_etiqueta + i * ancho_col
            col = rfi[i][3]
            c.caja(x + 5, y, ancho_col - 10, alto, relleno=BLANCO, borde=LINEA, grosor=1, radio=9)
            yy = y + 16
            for j, linea in enumerate(celda.split('\n')):
                if etiqueta == 'MODELO':
                    if j == 0:
                        f, color, salto = fuente(11.2, True), col, 18
                    elif j == 1:
                        f, color, salto = fuente(9.8), GRIS, 16
                    else:
                        if 'API externa' in linea:
                            color = AMBAR
                        elif 'congelado' in linea:
                            color = PURPLE
                        elif 'supervisado' in linea:
                            color = GRIS
                        else:
                            color = VERDE
                        f, salto = fuente(9.2, True), 15
                elif etiqueta == 'ESTADO':
                    if j == 0:
                        malo = ('Parcial' in linea or 'sin métrica' in linea)
                        f, color, salto = fuente(10.6, True), (AMBAR if malo else VERDE), 18
                    else:
                        f, color, salto = fuente(9.2), GRIS, 15
                elif etiqueta == 'FALLBACK':
                    if j == 0:
                        f, color, salto = fuente(10.2), TINTA, 16
                    else:
                        if linea == 'implementado':
                            color = VERDE
                        elif 'pendiente' in linea:
                            color = ROJO
                        else:
                            color = AMBAR
                        f, salto = fuente(9.2, True), 15
                elif etiqueta == 'MÉTRICA':
                    if j == 0:
                        f, color, salto = fuente(10.4, True), TINTA, 17
                    else:
                        f, color, salto = fuente(9.2), (AMBAR if 'pendiente' in linea else GRIS), 15
                else:
                    f, color, salto = fuente(10.2), TINTA, 16
                c.texto(x + 16, yy, linea, f, color)
                yy += salto
        y += alto + 8

    # Banda de lectura: usa el espacio inferior para explicar cómo interpretar
    c.caja(50, 910, 1800, 140, relleno=(250, 248, 252), borde=LINEA, grosor=1, radio=12)
    c.texto(72, 928, 'Cómo leer esta matriz', fuente(14, True), BRAND)
    notas = [
        ('Estado', 'Verde = implementado · ámbar = parcial · rojo = pendiente.'),
        ('Dos preguntas', 'FALLBACK mide disponibilidad; ESTADO mide la brecha para la rúbrica.'),
        ('Seguridad', 'El cliente nunca recibe claves; el backend aplica la degradación.'),
    ]
    for i, (titulo, texto) in enumerate(notas):
        x = 72 + i * 590
        c.texto(x, 962, titulo, fuente(10.6, True), GRIS)
        c.parrafo(x, 982, 550, texto, fuente(9.8), TINTA, 13.0)

    c.texto(50, H - 32,
            'Lectura: el backend elige el modelo y aplica la degradación; el cliente nunca ve claves. '
            'La fila ESTADO señala la brecha que impide defender cada RFI como completo.',
            fuente(10.2), GRIS)
    c.guardar('05-inferencia-por-rfi.png')


# =====================================================================
# DIAGRAMA 4 · Pipeline RAG: preparación del índice y recuperación
# =====================================================================
def diagrama_rag():
    W, H = 1900, 1320
    c = Lienzo(W, H)
    c.cabecera(
        'Pipeline RAG: preparación del índice y recuperación en consulta',
        'Lo que se calcula offline sobre el catálogo y lo que se ejecuta online en cada pregunta',
    )

    # Leyenda
    x = 50
    for t, col in [('OFFLINE · PREPARACIÓN', PURPLE), ('ONLINE · CONSULTA', VERDE),
                   ('DATOS / ARTEFACTO', GRIS), ('SIN FALLBACK', ROJO)]:
        x += c.chip(x, 96, t, col) + 12
    c.texto(x + 4, 100, 'el índice se construye una vez y se consume en cada consulta',
            fuente(10), GRIS_CLARO)

    def cabecera_columna(x, w, titulo, sub, color):
        c.caja(x, 140, w, 52, relleno=color, borde=color, grosor=1, radio=10)
        c.texto(x + 18, 150, titulo, fuente(12.5, True), BLANCO)
        c.texto(x + 18, 171, sub, fuente(9.5), (255, 238, 246))

    cabecera_columna(50, 850, 'PREPARACIÓN · offline',
                     'Se ejecuta cuando cambia el catálogo o el modelo', PURPLE)
    cabecera_columna(1000, 850, 'RECUPERACIÓN · online',
                     'Se ejecuta en cada consulta del cliente', VERDE)

    def tarjeta(x, y, w, h, num, titulo, sub, items, color, tag=None):
        c.caja(x, y, w, h, relleno=BLANCO, borde=color, grosor=2, radio=11)
        c.d.ellipse([(x + 16) * ESC, (y + 16) * ESC,
                     (x + 44) * ESC, (y + 44) * ESC], fill=color)
        c.texto(x + 30, y + 22, str(num), fuente(11, True), BLANCO, anchor='ma')
        c.texto(x + 54, y + 14, titulo, fuente(13, True), color)
        if sub:
            c.texto(x + 54, y + 35, sub, fuente(9.3), GRIS)
        if tag:
            tw = c.ancho_texto(tag, fuente(8.6, True)) + 14
            c.caja(x + w - tw - 14, y + 14, tw, 18, relleno=(246, 242, 245),
                   borde=LINEA, grosor=1, radio=8)
            c.texto(x + w - tw - 7, y + 17, tag, fuente(8.6, True), GRIS)
        yy = y + 57
        for item in items:
            yy = c.vineta(x + 54, yy, w - 74, item, fuente(10.2), TINTA, 13.6)
            yy += 1

    # ---------------------------- columna offline
    offline = [
        ('Catálogo e imágenes', 'Fuente de verdad relacional',
         ['354 productos activos; 353 con imagen vectorizable.',
          'products · product_images · description.',
          'El catálogo cambia poco: sirve para indexar en lote.'], '354 / 353'),
        ('Atributos por visión', 'extract_attrs.py · DeepSeek vision',
         ['Mira la foto y escribe product_ai_attrs.',
          'Tipo, color, material, ocasión, temporada y confianza.',
          'Reanudable: salta lo ya extraído.'], 'VISION'),
        ('Texto enriquecido', 'texto_enriquecido() · 260 caracteres',
         ['Orden: tipo > color > nombre > material > ocasión.',
          'Recorta a 260 caracteres: CLIP solo acepta 77 tokens.',
          'Si recorta, pierde la nota, no el tipo ni el color.'], '77 TOKENS'),
        ('Embeddings FashionCLIP', 'sidecar Python · :8001 · CPU',
         ['image_vec de la foto; text_vec del texto enriquecido.',
          'fused_vec = media normalizada de ambos; 512 dimensiones.',
          'Los tres se guardan por separado para poder medirlos.'], '512 D'),
        ('Índice pgvector', 'product_embeddings',
         ['PostgreSQL + pgvector; índices HNSW por cada espacio.',
          'Cobertura 353/353 productos del catálogo visible.',
          'Reindexar: npm run ai:embeddings -- --force.'], 'HNSW'),
        ('Evaluación offline', 'gold set de 200 consultas',
         ['36 SKU apartados del entrenamiento y de la validación.',
          'eval-rag-200.json: Recall@10 90,76 % · MRR 0,737.',
          'El índice se versiona junto al modelo Marqo-fashionCLIP.'], '200 Q'),
    ]

    y = 205
    for i, (titulo, sub, items, tag) in enumerate(offline, 1):
        tarjeta(50, y, 850, 150, i, titulo, sub, items, PURPLE, tag)
        if i < len(offline):
            c.flecha(475, y + 150, 475, y + 162, PURPLE, 2.2, 8)
        y += 162

    # ---------------------------- columna online
    online = [
        ('Entrada y moderación', 'POST /api/ai/style-chat',
         ['Zod valida el cuerpo; moderación revisa la intención.',
          'Mensaje de hasta 800 caracteres; ruta pública.',
          'Si la entrada es inválida: 400 antes de tocar el modelo.'], 'HTTP'),
        ('Planner híbrido', 'heurística primero; LLM si no hay señales',
         ['Extrae ocasión, color, prenda, género y precio máximo.',
          'Si no hay ninguna señal, pide el JSON al LLM.',
          'Salida: plan de filtros + plan_source.'], 'PLAN'),
        ('Embedding de la consulta', 'en paralelo con el planner',
         ['Texto de la consulta (≤400 caracteres) → sidecar.',
          'Vector de 512 dimensiones, normalizado L2.',
          'Si el sidecar no responde: 503 fase embeddings.'], '512 D'),
        ('Retrieval vectorial', 'pgvector · similitud coseno',
         ['Espacio mixto: fused_vec; top-20 candidatos.',
          'Filtros SQL: género, categoría, prenda, color, ocasión, precio y stock.',
          'Solo productos activos y visibles en la vitrina.'], 'TOP-20'),
        ('Relajación de filtros', 'solo si el retrieval devuelve 0',
         ['Quita en orden: ocasión → color → prenda → categoría → precio.',
          'Guarda filters_relaxed para que la respuesta sea transparente.',
          'Evita el “no tengo nada” por un filtro demasiado fino.'], 'CONDICIONAL'),
        ('Re-ranker determinista', 'sin cross-encoder (pesa ~2 GB)',
         ['Score: 0,62 similitud + 0,16 ocasión + 0,12 color + 0,10 prenda.',
          'Suma 0,02 por stock y 0,02 por rating ≥ 4; top-5 final.',
          'Penaliza complementos en preguntas de outfit.'], 'TOP-5'),
        ('Generador anclado', 'LLM con solo los 5 productos',
         ['El prompt prohíbe recomendar fuera del contexto.',
          'Máximo 130 palabras; precios en USD; idioma del usuario.',
          'Si no hay proveedor: 503 fase generacion.'], 'LLM'),
        ('Grounding y salida', 'verificarCitados()',
         ['Detecta negritas y tolera abreviaturas del nombre.',
          'Salida: reply, products, plan, grounding, latency_ms y fases.',
          'Grounding 100 % en 10 consultas; fidelidad pendiente.'], '100 %'),
    ]

    y = 205
    for i, (titulo, sub, items, tag) in enumerate(online, 1):
        tarjeta(1000, y, 850, 112, i, titulo, sub, items, VERDE, tag)
        if i < len(online):
            c.flecha(1425, y + 112, 1425, y + 122, VERDE, 1.8, 7)
        y += 122

    # Puente índice → retrieval
    c.ruta([(900, 930), (940, 930), (940, 627), (1000, 627)], PURPLE, 2.4, 9)
    c.texto(946, 608, 'top-20', fuente(9.4, True), PURPLE)

    # Divisor offline / online
    for yy in range(150, 1170, 14):
        c.d.line([953 * ESC, yy * ESC, 953 * ESC, min(yy + 6, 1170) * ESC],
                 fill=LINEA, width=max(1, int(1 * ESC)))

    # Nota de degradación
    c.caja(50, 1190, 1800, 86, relleno=(255, 248, 225), borde=AMBAR,
           grosor=1, radio=11)
    c.texto(72, 1204, 'Degradación y reconstrucción', fuente(11, True), AMBAR)
    c.chip(1692, 1202, 'SIN FALLBACK', ROJO)
    c.parrafo(72, 1227, 1750,
              'Si el sidecar no responde → 503 en la fase embeddings. Si el LLM falla → 503 en la fase generacion. '
              'El RAG no tiene fallback local (Aria sí). El índice se reconstruye con npm run ai:embeddings -- --force '
              'cuando cambia el catálogo o el modelo.',
              fuente(10.2), TINTA, 14.0)

    c.texto(50, H - 30,
            'Preparación: 1,2 min para 353 imágenes en CPU. Recuperación: objetivo p95 < 3 s; el desglose de fases viaja en la respuesta.',
            fuente(10.0), GRIS)
    c.guardar('06-rag-pipeline.png')


if __name__ == '__main__':
    diagrama_rfi()
    diagrama_ciclo()
    diagrama_inferencia()
    diagrama_rag()
