#!/usr/bin/env python3
"""
Convierte el informe del balotario (Markdown) a PDF con LaTeX y añade figuras.

Qué hace:
  1. Lee `docs/informes/INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA.md`.
  2. Cuenta el estado de cada una de las 100 preguntas (✅ 🟡 ⛔ ➖) y el módulo
     al que pertenece, leyendo el propio texto: las cifras de las figuras salen
     del informe, no están escritas a mano.
  3. Genera cuatro figuras en PDF con matplotlib:
       - estados de las 100 preguntas
       - estado por módulo (barras apiladas)
       - nivel autoasignado por módulo en el informe v1.2 (Anexo C.2)
       - embudo del dataset del vídeo y métricas del modelo de perfil
  4. Traduce el Markdown a LaTeX (títulos, tablas largas, listas, negritas,
     código y enlaces) y compila con pdflatex dos veces (índice).

Uso (desde cualquier carpeta):
  backend/tools/dataset-camisetas/.venv/bin/python docs/herramientas/informe_a_latex.py
"""
import os
import re
import subprocess
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
MD = os.path.join(RAIZ, "docs", "informes", "INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA.md")
SAL = os.path.join(RAIZ, "docs", "informes", "latex")
FIG = os.path.join(SAL, "figuras")

VERDE, AMBAR, ROJO, GRIS, AZUL = "#2E7D32", "#F9A825", "#C62828", "#757575", "#1565C0"
AVISOS = set()
SIMBOLOS = {"✅": "Cumple", "🟡": "Parcial", "⛔": "Brecha", "➖": "No aplica"}
MODULOS = {
    1: "M1 Arquitectura", 2: "M2 Pipelines",
    3: "M3 ML", 4: "M4 Deep learning",
    5: "M5 Bases de datos", 6: "M6 Avatares 3D",
    7: "M7 Asistentes", 8: "M8 MLOps",
    9: "M9 Integración", 10: "M10 Casos",
}
NIVEL_V12 = [4, 4, 3, 2, 4, 2, 4, 2, 4, 3]  # Anexo C.2 del informe v1.2


# ─────────────────────────── lectura del informe ───────────────────────────
def leer_informe():
    texto = open(MD, encoding="utf-8").read()
    estado = {}
    for bloque in re.split(r"\n(?=\*\*\d{1,3}\. )", texto):
        m = re.match(r"\*\*(\d{1,3})\.", bloque)
        e = re.search(r"\*Estado:\* (\S+)", bloque)
        if m and e and e.group(1) in SIMBOLOS:
            estado[int(m.group(1))] = e.group(1)
    return texto, estado


def modulo_de(n):
    return (n - 1) // 10 + 1


# ──────────────────────────────── figuras ────────────────────────────────
def preparar_estilo():
    plt.rcParams.update({
        "font.size": 10,
        "font.family": "DejaVu Sans",
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.titlesize": 11,
        "axes.titleweight": "bold",
        "figure.autolayout": False,
    })


def fig_estados(estado):
    orden = [("✅", VERDE), ("🟡", AMBAR), ("⛔", ROJO), ("➖", GRIS)]
    nombres = [SIMBOLOS[s] for s, _ in orden]
    valores = [sum(1 for v in estado.values() if v == s) for s, _ in orden]
    colores = [c for _, c in orden]

    fig, ax = plt.subplots(figsize=(6.4, 3.0))
    barras = ax.barh(nombres[::-1], valores[::-1], color=colores[::-1], height=0.62)
    for b, v in zip(barras, valores[::-1]):
        ax.text(v + 1.0, b.get_y() + b.get_height() / 2,
                f"{v}  ({v}%)", va="center", fontsize=9.5, fontweight="bold", color="#37474F")
    ax.set_xlim(0, 72)
    ax.set_xlabel("Número de preguntas")
    ax.set_title("Estado de las 100 preguntas del balotario aplicadas a VivaModa")
    ax.grid(axis="x", color="#E0E0E0", linewidth=0.7)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(os.path.join(FIG, "estados.pdf"))
    plt.close(fig)
    return valores


def fig_modulos(estado):
    orden = [("✅", "Cumple", VERDE), ("🟡", "Parcial", AMBAR),
             ("⛔", "Brecha", ROJO), ("➖", "No aplica", GRIS)]
    etiquetas, series = [], {n: [] for _, n, _ in orden}
    for m in range(1, 11):
        etiquetas.append(MODULOS[m])
        for s, nombre, _ in orden:
            series[nombre].append(sum(1 for q, v in estado.items()
                                       if modulo_de(q) == m and v == s))

    fig, ax = plt.subplots(figsize=(7.6, 4.6))
    izq = [0] * 10
    for s, nombre, color in orden:
        vals = series[nombre]
        ax.barh(etiquetas, vals, left=izq, color=color, height=0.62, label=nombre)
        for i, v in enumerate(vals):
            if v:
                ax.text(izq[i] + v / 2, i, str(v), ha="center", va="center",
                        fontsize=8.5, color="white", fontweight="bold")
        izq = [a + b for a, b in zip(izq, vals)]
    ax.set_xlim(0, 10.8)
    ax.set_xlabel("Preguntas por módulo (10 por módulo)")
    ax.set_title("Estado por módulo: dónde el proyecto cumple y dónde no")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.16), frameon=False, ncol=4, fontsize=9)
    ax.grid(axis="x", color="#E0E0E0", linewidth=0.7)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(os.path.join(FIG, "modulos.pdf"), bbox_inches="tight")
    plt.close(fig)


def fig_cobertura_previa():
    etiquetas = [MODULOS[m].split(" ", 1)[1] for m in range(1, 11)]
    colores = [VERDE if v >= 4 else AMBAR if v == 3 else ROJO for v in NIVEL_V12]

    fig, ax = plt.subplots(figsize=(7.0, 3.9))
    barras = ax.barh(etiquetas[::-1], NIVEL_V12[::-1], color=colores[::-1], height=0.62)
    for b, v in zip(barras, NIVEL_V12[::-1]):
        ax.text(v + 0.08, b.get_y() + b.get_height() / 2, str(v), va="center",
                fontsize=9, fontweight="bold", color="#37474F")
    ax.set_xlim(0, 5.4)
    ax.set_xlabel("Nivel autoasignado (1-5)")
    ax.set_title("Nivel autoasignado por módulo en el informe v1.2 (Anexo C.2)", fontsize=10)
    ax.set_xticks([0, 1, 2, 3, 4, 5])
    ax.grid(axis="x", color="#E0E0E0", linewidth=0.7)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(os.path.join(FIG, "cobertura-previa.pdf"), bbox_inches="tight")
    plt.close(fig)


def fig_dataset():
    etapas = ["Leídos", "Candidatos\n(4 fps)", "Guardados", "Con pose", "Con máscara"]
    valores = [3028, 379, 79, 57, 23]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(7.8, 3.4), gridspec_kw={"width_ratios": [1.4, 1]})

    barras = ax1.bar(etapas, valores, color=["#90A4AE", "#78909C", AZUL, "#1E88E5", VERDE], width=0.62)
    for b, v in zip(barras, valores):
        ax1.text(b.get_x() + b.get_width() / 2, v + 60, f"{v:,}".replace(",", "."),
                 ha="center", fontsize=9, fontweight="bold", color="#37474F")
    ax1.set_ylim(0, 3450)
    ax1.set_ylabel("Fotogramas")
    ax1.set_title("Vídeo → dataset de entrenamiento", fontsize=10)
    plt.setp(ax1.get_xticklabels(), fontsize=7.8)
    ax1.grid(axis="y", color="#E0E0E0", linewidth=0.7)
    ax1.set_axisbelow(True)

    metr = ["MAE\nmodelo", "MAE\nbase", "R²\ntest"]
    vals = [0.52, 0.60, -0.04]
    cols = [AZUL, GRIS, ROJO]
    barras2 = ax2.bar(metr, vals, color=cols, width=0.55)
    for b, v in zip(barras2, vals):
        ax2.text(b.get_x() + b.get_width() / 2, v + (0.03 if v >= 0 else -0.09),
                 f"{v:.2f}", ha="center", fontsize=9, fontweight="bold", color="#37474F")
    ax2.axhline(0, color="#B0BEC5", linewidth=0.9)
    ax2.set_ylim(-0.25, 0.78)
    ax2.set_title("Modelo de perfil de prenda: no útil", fontsize=10)
    ax2.grid(axis="y", color="#E0E0E0", linewidth=0.7)
    ax2.set_axisbelow(True)

    fig.suptitle("Mediciones del pipeline de dataset y del modelo entrenado (11-11-2026)",
                 fontsize=10.5, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(os.path.join(FIG, "dataset-perfil.pdf"), bbox_inches="tight")
    plt.close(fig)


# ─────────────────────────── Markdown → LaTeX ───────────────────────────
ESPECIALES = [("\\", r"\textbackslash{}"), ("&", r"\&"), ("%", r"\%"), ("$", r"\$"),
              ("#", r"\#"), ("_", r"\_"), ("{", r"\{"), ("}", r"\}"),
              ("~", r"\textasciitilde{}"), ("^", r"\textasciicircum{}")]
UNICODE = [("→", r"$\rightarrow$"), ("≥", r"$\geq$"), ("≤", r"$\leq$"), ("×", r"$\times$"),
           ("≈", r"$\approx$"), ("σ", r"$\sigma$"), ("Δ", r"$\Delta$"), ("·", r"\textperiodcentered{}"),
           ("—", "---"), ("–", "--"), ("«", r"\guillemotleft{}"), ("»", r"\guillemotright{}"),
           ("√", r"$\sqrt{}$"),           ("²", r"\textsuperscript{2}"), ("³", r"\textsuperscript{3}"),
           ("−", "$-$"), ("±", r"$\pm$"), ("°", r"\textdegree{}"), ("µ", r"$\mu$"),
           ("…", r"\ldots{}"), ("\u2022", r"\textbullet{}"), ("\u00b7", r"\textperiodcentered{}"),
           ("✅", r"\textcolor{verde}{\textbf{Cumple}}"),
           ("🟡", r"\textcolor{ambar}{\textbf{Parcial}}"),
           ("⛔", r"\textcolor{rojo}{\textbf{Brecha}}"),
           ("➖", r"\textcolor{gris}{\textbf{No aplica}}")]


def escapar(texto):
    for a, b in ESPECIALES:
        texto = texto.replace(a, b)
    return texto


def en_linea(texto, en_tabla=False):
    """Escapa y aplica el marcado en línea."""
    # el código va aparte: se escapa y se le dan puntos de corte
    trozos = []

    def guardar(m):
        trozos.append(m.group(1))
        return f"\x00{len(trozos) - 1}\x00"

    texto = re.sub(r"`([^`]+)`", guardar, texto)
    texto = escapar(texto)
    texto = re.sub(r"\*\*(.+?)\*\*", r"\\textbf{\1}", texto)
    texto = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"\\emph{\1}", texto)
    texto = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\\href{\2}{\1}", texto)
    for a, b in UNICODE:
        texto = texto.replace(a, b)
    # Red de seguridad: cualquier símbolo que no se haya mapeado se sustituye
    # para que pdflatex no aborte con «Unicode character … not set up».
    limpio = []
    for ch in texto:
        if ord(ch) > 0x00FF and ch not in "\u2013\u2014\u00ab\u00bb":
            AVISOS.add(ch)
            limpio.append("?")
        else:
            limpio.append(ch)
    texto = "".join(limpio)
    for i, codigo in enumerate(trozos):
        # dentro de \texttt no hay fuente griega ni flechas: se degradan a ASCII
        for a, b in (("Σ", "Sum"), ("σ", "sigma"), ("Δ", "Delta"), ("π", "pi"),
                     ("→", "->"), ("←", "<-"), ("≥", ">="), ("≤", "<="), ("≠", "!="),
                     ("≈", "~"), ("−", "-"), ("…", "..."), ("∞", "inf")):
            codigo = codigo.replace(a, b)
        codigo = "".join(ch if ord(ch) < 128 else "?" for ch in codigo)
        # una ruta larga sin espacios no puede partirse: se autoriza el corte
        # tras la puntuación propia del código (/, (), ., =, _, …)
        piezas = []
        for j, ch in enumerate(codigo):
            if j and ch.isupper() and codigo[j - 1].islower():
                piezas.append("\\allowbreak ")  # speechSynthesis -> speech|Synthesis
            piezas.append(escapar(ch) + ("\\allowbreak " if ch in "/(),.:;=-_|" else ""))
        c = "".join(piezas)
        texto = texto.replace(f"\x00{i}\x00", f"\\texttt{{{c}}}")
    return texto


def tabla(filas, encabezado, titulo=None, anchos=None, horizontal=False,
          envolver=True):
    n = max(len(encabezado), max((len(f) for f in filas), default=0))
    if anchos and len(anchos) == n:
        cols = "".join(f">{{\\raggedright\\arraybackslash}}p{{{w}\\textwidth}}" for w in anchos)
    else:
        # p{} no cuenta el espacio entre columnas (2\tabcolsep = 12pt): sin
        # descontarlo la fila se sale del margen en tablas de muchas columnas
        hueco = (8 if horizontal else 12) * (n - 1)
        cols = "".join(
            f">{{\\raggedright\\arraybackslash}}p{{\\dimexpr(\\textwidth-{hueco}pt)/{n}\\relax}}"
            for _ in range(n))
    out = ["\\begingroup\\scriptsize\\sloppy" if horizontal
           else "\\begingroup\\footnotesize\\sloppy"]
    if horizontal:
        # las tablas de 7+ columnas no caben en vertical sin mutilar el texto
        out.append("\\setlength{\\tabcolsep}{4pt}")
        if envolver:
            out.append("\\begin{landscape}")
    if titulo:
        out.append(f"\\textbf{{{titulo}}}\\par\\smallskip")
    out += ["\\begin{longtable}{@{}" + cols + "@{}}", "\\toprule",
            " & ".join(f"\\textbf{{{c}}}" for c in encabezado) + " \\\\", "\\midrule", "\\endhead"]
    for f in filas:
        f = list(f) + [""] * (n - len(f))
        out.append(" & ".join(x if x.strip() else "--" for x in f) + " \\\\")
    out += ["\\bottomrule", "\\end{longtable}"]
    if horizontal and envolver:
        out.append("\\end{landscape}")
    out.append("\\endgroup\\par\\medskip")
    return out


LEYENDA = [
    "\\begin{longtable}{@{}p{0.06\\textwidth}p{0.30\\textwidth}p{0.58\\textwidth}@{}}",
    "\\toprule",
    "\\textbf{Marca} & \\textbf{Estado} & \\textbf{Significado} \\\\",
    "\\midrule",
    "\\endhead",
    "\\textcolor{" + VERDE + "}{\\rule[0.2ex]{1.2ex}{1.2ex}} & \\textbf{Cumple} & El proyecto lo hace y hay archivo que lo demuestra. \\\\",
    "\\textcolor{" + AMBAR + "}{\\rule[0.2ex]{1.2ex}{1.2ex}} & \\textbf{Parcial} & Lo hace con matices, o el equivalente de otro stack, o falta una parte. \\\\",
    "\\textcolor{" + ROJO + "}{\\rule[0.2ex]{1.2ex}{1.2ex}} & \\textbf{Brecha} & No est\u00e1 implementado. \\\\",
    "\\textcolor{" + GRIS + "}{\\rule[0.2ex]{1.2ex}{1.2ex}} & \\textbf{No aplica} & El proyecto no usa ese stack; se da el equivalente real. \\\\",
    "\\bottomrule",
    "\\end{longtable}",
]


def bloques_figuras(valores):
    cumple, parcial, brecha, noaplica = valores
    return [
        "\\section*{Resumen gráfico}",
        "\\addcontentsline{toc}{section}{Resumen gráfico}",
        "Las cuatro figuras siguientes se generan a partir del propio informe: el estado de cada una de las 100 "
        "preguntas, su reparto por módulo, la cobertura que declaraba el informe anterior y las mediciones del "
        "pipeline de dataset de esta semana.",
        "\\begin{figure}[ht]\\centering",
        "\\includegraphics[width=0.86\\textwidth]{figuras/estados.pdf}",
        f"\\caption{{Estado de las 100 preguntas: {cumple} se cumplen, {parcial} parciales, "
        f"{brecha} son brechas reales y {noaplica} pertenecen a stacks que el proyecto no usa.}}",
        "\\end{figure}",
        "\\begin{figure}[ht]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/modulos.pdf}",
        "\\caption{Reparto por módulo del balotario. Los módulos de arquitectura, pipelines, bases de datos y "
        "asistentes son los más sólidos; avatares 3D y MLOps concentran las brechas.}",
        "\\end{figure}",
        "\\begin{figure}[ht]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/cobertura-previa.pdf}",
        "\\caption{Lo que declaraba el informe v1.2: una fila por módulo y ningún nivel superior a 4, "
        "sin respuesta individual a las 100 preguntas.}",
        "\\end{figure}",
        "\\begin{figure}[ht]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/dataset-perfil.pdf}",
        "\\caption{Embudo del vídeo a dataset y métricas del modelo de perfil de prenda entrenado: "
        "con 23 fotogramas útiles el R\\textsuperscript{2} es negativo, así que el modelo no se adoptó.}",
        "\\end{figure}",
        "\\clearpage",
    ]


def convertir(texto, figuras=None, saltar_titulo=True):
    lineas = texto.split("\n")
    salida, i = [], 0
    metadatos, figuras_puestas = {}, False
    titulo_hecho = False  # el primer H1 es el título: ya está en la portada

    while i < len(lineas):
        linea = lineas[i]
        desnuda = linea.strip()

        # metadatos: primera tabla de dos columnas → portada
        if desnuda.startswith("| Campo |"):
            while i < len(lineas) and lineas[i].strip().startswith("|"):
                celdas = [c.strip() for c in lineas[i].strip().strip("|").split("|")]
                if len(celdas) == 2 and celdas[0] not in ("Campo",) and not set(celdas[0]) <= set("-: "):
                    metadatos[celdas[0]] = celdas[1]
                i += 1
            continue

        if not desnuda:
            salida.append("")
            i += 1
            continue

        if desnuda == "---":
            i += 1
            continue

        if desnuda.startswith("|"):
            encabezado, filas = [], []
            primera = True
            while i < len(lineas) and lineas[i].strip().startswith("|"):
                celdas = [c.strip() for c in lineas[i].strip().strip("|").split("|")]
                if primera:
                    encabezado = [en_linea(c) for c in celdas]
                    primera = False
                elif not all(set(c) <= set("-: ") for c in celdas):
                    filas.append([en_linea(c) for c in celdas])
                i += 1
            salida += tabla(filas, encabezado)
            continue

        if desnuda.startswith("*Leyenda de estado:*"):
            salida += LEYENDA
            i += 1
            continue

        if figuras is not None and desnuda.startswith("# MÓDULO 1") and not figuras_puestas:
            salida += bloques_figuras(figuras)
            figuras_puestas = True
            salida.append("\\clearpage")
            # el propio título del módulo 1 abre el bloque de respuestas
            salida.append(f"\\section{{{en_linea(desnuda[2:].strip())}}}")
            i += 1
            continue

        m = re.match(r"^# (.+)$", desnuda)
        if m:
            if saltar_titulo and not titulo_hecho:
                titulo_hecho = True
            else:
                salida.append(f"\\section{{{en_linea(m.group(1))}}}")
            i += 1
            continue
        m = re.match(r"^## (.+)$", desnuda)
        if m:
            salida.append(f"\\section{{{en_linea(m.group(1))}}}")
            i += 1
            continue
        m = re.match(r"^### (.+)$", desnuda)
        if m:
            salida.append(f"\\subsection*{{{en_linea(m.group(1))}}}")
            i += 1
            continue

        m = re.match(r"^\*\*([AB])(\d{1,2})\. (.+?)\*\*$", desnuda)
        if m:
            salida.append("\\medskip\\noindent\\textbf{\\textcolor{azul}{" + m.group(1) + m.group(2)
                          + ". " + en_linea(m.group(3)) + "}}\\par\\nopagebreak")
            i += 1
            continue

        m = re.match(r"^\*\*(\d{1,3})\. (.+?)\*\*$", desnuda)
        if m:
            # aquí va el NOMBRE del color, no el hex: "#1565C0" no es un color
            salida.append("\\medskip\\noindent\\textbf{\\textcolor{azul}{"
                          + m.group(1) + ". " + en_linea(m.group(2)) + "}}\\par\\nopagebreak")
            i += 1
            continue

        if desnuda.startswith("- "):
            salida.append("\\begin{itemize}[leftmargin=1.4em,itemsep=1pt,topsep=2pt]")
            while i < len(lineas) and lineas[i].strip().startswith("- "):
                salida.append("\\item " + en_linea(lineas[i].strip()[2:]))
                i += 1
            salida.append("\\end{itemize}")
            continue

        m = re.match(r"^(\d+)\. (.+)$", desnuda)
        if m:
            salida.append("\\begin{enumerate}[leftmargin=1.6em,itemsep=1pt,topsep=2pt]")
            while i < len(lineas) and re.match(r"^\d+\. ", lineas[i].strip()):
                salida.append("\\item " + en_linea(re.sub(r"^\d+\. ", "", lineas[i].strip())))
                i += 1
            salida.append("\\end{enumerate}")
            continue

        if desnuda.startswith("> "):
            salida.append("\\begin{quote}" + en_linea(desnuda[2:]) + "\\end{quote}")
            i += 1
            continue

        salida.append(en_linea(desnuda))
        i += 1

    return salida, metadatos


PREAMBULHO = r"""\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[spanish,es-noshorthands,es-tabla]{babel}
\usepackage{lmodern}
\usepackage[margin=2.2cm,top=2.4cm,bottom=2.4cm]{geometry}
\usepackage{microtype}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage{booktabs}
\usepackage{longtable}
\usepackage{array}
\usepackage{colortbl}
\usepackage{enumitem}
\usepackage{titlesec}
\usepackage{fancyhdr}
\usepackage{textcomp}
\usepackage[hidelinks]{hyperref}
\setlength{\emergencystretch}{3em}
% Modelo RGB y no HTML: xcolor guarda los colores HTML como texto con «#» y,
% al usarlos dentro de una definición (titlesec), el «#» se duplica y falla.
\definecolor{verde}{RGB}{46,125,50}
\definecolor{ambar}{RGB}{249,168,37}
\definecolor{rojo}{RGB}{198,40,40}
\definecolor{gris}{RGB}{117,117,117}
\definecolor{azul}{RGB}{21,101,192}
\titleformat{\section}{\normalfont\Large\bfseries\color{azul}}{\thesection}{0.6em}{}
\titleformat{\subsection}{\normalfont\large\bfseries}{\thesubsection}{0.6em}{}
\titlespacing{\section}{0pt}{1.1\baselineskip}{0.5\baselineskip}
\pagestyle{fancy}
\fancyhf{}
\fancyhead[L]{\small VivaModa · Balotario de 100 preguntas}
\fancyhead[R]{\small\thepage}
\renewcommand{\headrulewidth}{0.3pt}
"""

PREAMBULHO_ALT = PREAMBULHO.replace(
    "[spanish,es-noshorthands,es-tabla]", "[spanish]"
).replace(
    "\\setlength{\\emergencystretch}{3em}",
    "\\setlength{\\emergencystretch}{3em}\n\\shorthandoff{<>\"~.}",
)


def documento(cuerpo, metadatos, preambulo,
              titulo="Respuesta al balotario de 100 preguntas",
              subtitulo="Aplicaciones web inteligentes en IA", pie=None):
    campos = "".join(
        f"\\textbf{{{en_linea(k)}}} & {en_linea(v)} \\\\\n" for k, v in metadatos.items()
    )
    return "\n".join([
        preambulo,
        "\\begin{document}",
        "\\begin{titlepage}\\centering",
        "\\vspace*{2.2cm}",
        "{\\Huge\\bfseries\\color{azul} VivaModa\\par}",
        "\\vspace{0.4cm}",
        f"{{\\LARGE {titulo}\\par}}",
        "\\vspace{0.3cm}",
        f"{{\\large {subtitulo}\\par}}",
        "\\vspace{1.6cm}",
        "\\begin{tabular}{@{}>{\\raggedright\\arraybackslash}p{0.32\\textwidth}"
        ">{\\raggedright\\arraybackslash}p{0.56\\textwidth}@{}}",
        "\\toprule", campos, "\\bottomrule",
        "\\end{tabular}",
        "\\vfill",
        f"{{\\small {pie or 'Generado desde la fuente Markdown del informe'}\\par}}",
        "\\end{titlepage}",
        "\\tableofcontents",
        "\\clearpage",
        *cuerpo,
        "\\end{document}",
    ])


def compilar(preambulo):
    tex = os.path.join(SAL, "informe.tex")
    cuerpo, metadatos = convertir(TEXTO, ESTADOS)
    open(tex, "w", encoding="utf-8").write(documento(cuerpo, metadatos, preambulo))
    log = ""
    for _ in range(2):
        # pdflatex escribe el log en latin-1: se captura en bytes y se decodifica
        # con reemplazo para que un acento no tumbe el script.
        p = subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error",
                            "informe.tex"], cwd=SAL, capture_output=True)
        log = (p.stdout + p.stderr).decode("utf-8", "replace")
        if p.returncode != 0:
            return False, log
    return True, log


def main():
    global TEXTO, ESTADOS
    os.makedirs(FIG, exist_ok=True)
    TEXTO, estado = leer_informe()
    if len(estado) != 100:
        sys.exit(f"esperaba 100 estados y encontré {len(estado)}")
    ESTADOS = fig_estados(estado), None
    ESTADOS = [sum(1 for v in estado.values() if v == s) for s in ("✅", "🟡", "⛔", "➖")]

    preparar_estilo()
    fig_modulos(estado)
    fig_cobertura_previa()
    fig_dataset()
    print(f"[pdf] figuras: {sorted(os.listdir(FIG))}")

    ok, log = compilar(PREAMBULHO)
    if not ok:
        print("[pdf] primer intento falló, reintento sin shorthands de babel")
        ok, log = compilar(PREAMBULHO_ALT)
    if not ok:
        errores = [l for l in log.split("\n") if l.startswith("!") or "Error" in l][:12]
        print("\n".join(errores))
        sys.exit("[pdf] la compilación falló")

    paginas = re.search(r"Output written on informe\.pdf \((\d+) pages", log)
    destino = os.path.join(RAIZ, "docs", "informes", "INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA.pdf")
    subprocess.run(["cp", os.path.join(SAL, "informe.pdf"), destino], check=True)
    tam = os.path.getsize(destino) / 1024
    print(f"[pdf] estados: {ESTADOS}")
    print(f"[pdf] páginas: {paginas.group(1) if paginas else '?'} · {tam:.0f} KB")
    print(f"[pdf] PDF: {destino}")
    print(f"[pdf] LaTeX y figuras: {SAL}")
    if AVISOS:
        print(f"[pdf] símbolos sustituidos por '?': {' '.join(sorted(AVISOS))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
