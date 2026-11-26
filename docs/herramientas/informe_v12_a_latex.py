#!/usr/bin/env python3
"""
Recrea en LaTeX el informe v1.2 completo y lo refuerza con el balotario.

Qué añade respecto al Markdown original:
  · portada académica con los datos institucionales;
  · índice, índice de figuras y encabezados de página;
  · las 13 capturas del informe como figuras con pie;
  · un «Resumen gráfico» con las cuatro figuras del balotario;
  · un Anexo C.3 con la cobertura MEDIDA de las 100 preguntas (sustituye al
    nivel autoasignado del Anexo C.2) y la tabla completa de las 100 filas.

Uso:
  backend/tools/dataset-camisetas/.venv/bin/python docs/herramientas/informe_v12_a_latex.py
"""
import os
import re
import shutil
import subprocess
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
sys.path.insert(0, AQUI)
from informe_a_latex import en_linea, tabla  # noqa: E402

MD = os.path.join(RAIZ, "docs", "informes", "INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-completo.md")
BALOTARIO = os.path.join(RAIZ, "docs", "informes", "INFORME-BALOTARIO-100-PREGUNTAS-VIVAMODA.md")
FIG_ORIGEN = os.path.join(RAIZ, "docs", "informes", "latex", "figuras")
SAL = os.path.join(RAIZ, "docs", "informes", "latex-v12")
FIG = os.path.join(SAL, "figuras")
PDF = os.path.join(RAIZ, "docs", "informes", "INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-completo.pdf")

TIENE_LISTINGS = bool(subprocess.run(["kpsewhich", "listings.sty"], capture_output=True).stdout.strip())

VERDE, AMBAR, ROJO, GRIS, AZUL = "verde", "ambar", "rojo", "gris", "azul"
SIMBOLOS = {"✅": "Cumple", "🟡": "Parcial", "⛔": "Brecha", "➖": "No aplica"}
MODULOS = {
    1: "M1 Arquitectura", 2: "M2 Pipelines", 3: "M3 ML", 4: "M4 Deep learning",
    5: "M5 Bases de datos", 6: "M6 Avatares 3D", 7: "M7 Asistentes",
    8: "M8 MLOps", 9: "M9 Integración", 10: "M10 Casos",
}
# Solo símbolos que `en_linea` no sabe convertir, y solo a ASCII: si aquí se
# inyecta LaTeX, luego el conversor lo escapa y aparece literal en el PDF.
PRE = {"⚠": "!", "✓": "OK", "✗": "No", "↔": "<->",
       "Σ": "Sum", "σ": "sigma", "Δ": "Delta", "π": "pi", "µ": "u", "∞": "inf"}


def preparar_figuras():
    os.makedirs(FIG, exist_ok=True)
    for nombre in os.listdir(FIG_ORIGEN):
        if nombre.endswith(".pdf"):
            shutil.copy(os.path.join(FIG_ORIGEN, nombre), os.path.join(FIG, nombre))


def clave_balotario(texto):
    """[(n, título, estado)] de las 100 preguntas."""
    filas = []
    for bloque in re.split(r"\n(?=\*\*\d{1,3}\. )", texto):
        m = re.match(r"\*\*(\d{1,3})\. (.+?)\*\*", bloque)
        e = re.search(r"\*Estado:\* (\S+)", bloque)
        if m and e and e.group(1) in SIMBOLOS:
            filas.append((int(m.group(1)), re.sub(r"\s+", " ", m.group(2)).strip(), e.group(1)))
    return sorted(filas)


def limpiar_alt(alt):
    """El pie ya lo numera LaTeX: se quita el «Figura 2.1 ·» del texto alternativo."""
    return re.sub(r"^Figura\s+\d+(?:\.\d+)?\s*[·:\-–—]\s*", "", alt).strip()


def recortar(texto, limite=78):
    if len(texto) <= limite:
        return texto
    corte = texto[:limite].rsplit(" ", 1)[0]
    return corte + "…"


def seccion_resumen():
    return [
        "\\clearpage",
        "\\section*{Resumen gráfico del avance}",
        "\\addcontentsline{toc}{section}{Resumen gráfico del avance}",
        "Las cuatro figuras siguientes resumen el estado real del subsistema de IA medido contra el balotario "
        "de 100 preguntas. Sustituyen a la autoevaluación por módulos del Anexo C.2: aquí cada cifra sale de "
        "leer el código y contrastarlo con una pregunta concreta.",
        "\\begin{figure}[htbp]\\centering",
        "\\includegraphics[width=0.88\\textwidth]{figuras/estados.pdf}",
        "\\caption{Estado de las 100 preguntas aplicadas a VivaModa: 60 se cumplen, 26 de forma parcial, "
        "7 son brechas reales y 7 pertenecen a stacks que el proyecto no usa.}",
        "\\end{figure}",
        "\\begin{figure}[htbp]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/modulos.pdf}",
        "\\caption{Reparto por módulo. Arquitectura, pipelines, bases de datos y asistentes concentran el "
        "cumplimiento; avatares 3D y MLOps concentran las brechas.}",
        "\\end{figure}",
        "\\begin{figure}[htbp]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/cobertura-previa.pdf}",
        "\\caption{Lo que declaraba este informe: una fila por módulo y ningún nivel superior a 4, sin "
        "respuesta individual a las preguntas.}",
        "\\end{figure}",
        "\\begin{figure}[htbp]\\centering",
        "\\includegraphics[width=0.98\\textwidth]{figuras/dataset-perfil.pdf}",
        "\\caption{Embudo del vídeo a dataset y métricas del modelo de perfil de prenda entrenado: con 23 "
        "fotogramas útiles el R\\textsuperscript{2} es negativo, de modo que el modelo no se adoptó.}",
        "\\end{figure}",
    ]


def seccion_c3(preguntas):
    conteo = {m: {"✅": 0, "🟡": 0, "⛔": 0, "➖": 0} for m in range(1, 11)}
    for n, _, e in preguntas:
        conteo[(n - 1) // 10 + 1][e] += 1
    totales = {e: sum(c[e] for c in conteo.values()) for e in ("✅", "🟡", "⛔", "➖")}

    filas_mod = []
    for m in range(1, 11):
        c = conteo[m]
        filas_mod.append([MODULOS[m], str(c["✅"]), str(c["🟡"]), str(c["⛔"]), str(c["➖"]), str(10 - c["➖"])])
    filas_mod.append(["\\textbf{Total}", f"\\textbf{{{totales['✅']}}}", f"\\textbf{{{totales['🟡']}}}",
                      f"\\textbf{{{totales['⛔']}}}", f"\\textbf{{{totales['➖']}}}",
                      f"\\textbf{{{100 - totales['➖']}}}"])

    filas_q = []
    for n, titulo, e in preguntas:
        filas_q.append([str(n), MODULOS[(n - 1) // 10 + 1].split(" ", 1)[0],
                        en_linea(recortar(titulo)), SIMBOLOS[e]])

    return [
        "\\clearpage",
        "\\section*{ANEXO C.3 · Cobertura medida del balotario (100 preguntas)}",
        "\\addcontentsline{toc}{section}{ANEXO C.3 · Cobertura medida del balotario}",
        "El Anexo C.2 asignaba un nivel del 1 al 5 a cada módulo. Esta sección lo sustituye por una medición: "
        "cada una de las 100 preguntas se contrastó con un archivo del repositorio y se clasificó en cuatro "
        "estados. Cuando ambos anexos discrepen, \\textbf{prevalece C.3}.",
        "\\smallskip",
        "\\noindent\\textbf{Leyenda.} \\textcolor{verde}{\\textbf{Cumple}}: el proyecto lo hace y hay archivo que "
        "lo demuestra. \\textcolor{ambar}{\\textbf{Parcial}}: lo hace con matices o mediante un equivalente de "
        "otro stack. \\textcolor{rojo}{\\textbf{Brecha}}: no está implementado. \\textcolor{gris}{\\textbf{No "
        "aplica}}: el proyecto no usa ese stack y se da el equivalente real.",
        "\\medskip",
    ] + tabla(
        filas_mod,
        ["Módulo", "Cumple", "Parcial", "Brecha", "No aplica", "Respondidas"],
        titulo="Resumen por módulo",
        anchos=[0.30, 0.09, 0.09, 0.09, 0.10, 0.13],
    ) + [
        "\\smallskip",
        "\\noindent Las siete brechas son: preguntas 25 (clustering de clientes), 26 (PCA), 30 (t-SNE), "
        "47 (sharding), 56 (lip-sync), 58 (WebRTC) y 78 (A/B testing). Las siete preguntas marcadas como "
        "«no aplica» corresponden a Laravel, Django, DRF, FastAPI, Streamlit, BigQuery y mantenimiento "
        "industrial, y cada una lleva su equivalente en VivaModa.",
        "\\medskip",
    ] + tabla(
        filas_q,
        ["\\#", "Mód.", "Pregunta", "Estado"],
        titulo="Las 100 preguntas, una por una",
        anchos=[0.05, 0.05, 0.60, 0.20],
    )


CAJA = {
    "│": "|", "┃": "|", "║": "|", "─": "-", "━": "-", "═": "=",
    "┌": "+", "┐": "+", "└": "+", "┘": "+", "├": "+", "┤": "+",
    "┬": "+", "┴": "+", "┼": "+", "╔": "+", "╗": "+", "╚": "+",
    "╝": "+", "╠": "+", "╣": "+", "╦": "+", "╩": "+", "╬": "+",
    "▲": "^", "▼": "v", "◀": "<", "▶": ">", "▸": ">", "◂": "<",
    "•": "*", "→": "->", "←": "<-", "↑": "^", "↓": "v",
    "…": "...", "“": '"', "”": '"', "‘": "'", "’": "'",
}


def ascii_plano(linea):
    """Los bloques verbatim no admiten Unicode sin fuente especial: los
    diagramas de caja se degradan a ASCII, que conserva la alineación."""
    for a, b in CAJA.items():
        linea = linea.replace(a, b)
    return "".join(c if ord(c) < 128 else "?" for c in linea)


def convertir(texto, base_md):
    lineas = texto.split("\n")
    salida, i = [], 0
    titulo_visto = False
    landscape_abierto = False
    usadas = []

    while i < len(lineas):
        linea = lineas[i]
        d = linea.strip()

        # bloques de código
        if d.startswith("```"):
            i += 1
            cuerpo = []
            while i < len(lineas) and not lineas[i].strip().startswith("```"):
                cuerpo.append(lineas[i])
                i += 1
            i += 1
            # verbatim no parte líneas: con listings y breaklines el código
            # largo se ajusta al ancho en vez de salirse del margen
            env = "lstlisting" if TIENE_LISTINGS else "verbatim"
            salida += ([f"{{\\footnotesize", f"\\begin{{{env}}}"]
                       + [ascii_plano(l) for l in cuerpo]
                       + [f"\\end{{{env}}}", "\\par}"])
            continue

        # figuras
        m = re.match(r"^!\[(.*?)\]\((.+?)\)\s*$", d)
        if m:
            alt, ruta = m.group(1), m.group(2)
            # el Markdown las referencia como `capturas/x.png`, pero viven un
            # nivel arriba de docs/informes: se prueban las tres ubicaciones
            origen = os.path.join(base_md, ruta)
            if not os.path.exists(origen):
                origen = os.path.abspath(os.path.join(base_md, "..", ruta))
            if not os.path.exists(origen):
                origen = os.path.abspath(os.path.join(RAIZ, ruta))
            if os.path.exists(origen):
                nombre = os.path.basename(origen)
                destino = os.path.join(FIG, nombre)
                if not os.path.exists(destino):
                    shutil.copy(origen, destino)
                if nombre not in usadas:
                    usadas.append(nombre)
                salida += [
                    "\\begin{figure}[htbp]\\centering",
                    f"\\includegraphics[width=0.92\\textwidth]{{figuras/{nombre}}}",
                    f"\\caption{{{en_linea(limpiar_alt(alt))}}}",
                    "\\end{figure}",
                ]
            else:
                salida.append(f"\\noindent\\emph{{[Figura no disponible: {en_linea(alt)}]}}\\par")
            i += 1
            continue

        if not d:
            salida.append("")
            i += 1
            continue

        if d == "---":
            salida.append("\\bigskip")
            i += 1
            continue

        # tablas
        if d.startswith("|"):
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
            ancha = len(encabezado) >= 7
            if ancha and not landscape_abierto:
                salida.append("\\begin{landscape}")
                landscape_abierto = True
            salida += tabla(filas, encabezado, horizontal=ancha, envolver=False)
            if landscape_abierto:
                salida.append("\\end{landscape}")
                landscape_abierto = False
            continue

        # encabezados
        m = re.match(r"^(#{1,4}) (.+)$", d)
        if m:
            nivel = len(m.group(1))
            titulo = en_linea(m.group(2))
            if nivel == 1 and not titulo_visto:
                titulo_visto = True
                i += 1
                continue
            if nivel == 1 and m.group(2).startswith("CAPÍTULO I:"):
                salida += seccion_resumen()
            if nivel == 1 and m.group(2).startswith("ANEXO D"):
                salida += seccion_c3(PREGUNTAS)
            # si el título encabeza una tabla de 7+ columnas, la página apaisada
            # se abre antes del título: si no, el título queda solo y el resto
            # del folio en blanco
            j = i + 1
            while j < len(lineas) and (not lineas[j].strip()
                                       or lineas[j].strip().startswith("#")):
                j += 1
            if (j < len(lineas) and lineas[j].strip().startswith("|")
                    and lineas[j].count("|") >= 8 and not landscape_abierto):
                salida.append("\\begin{landscape}")
                landscape_abierto = True
            cmd = {1: "section", 2: "subsection", 3: "subsubsection", 4: "paragraph"}[nivel]
            salida.append(f"\\{cmd}*{{{titulo}}}")
            # el índice se queda en capítulos y secciones: 100 filas de anexo
            # no deben llenarlo de entradas de tercer nivel
            if nivel <= 2:
                salida.append(f"\\addcontentsline{{toc}}{{{cmd}}}{{{titulo}}}")
            i += 1
            continue

        # listas
        if d.startswith("- "):
            salida.append("\\begin{itemize}[leftmargin=1.5em,itemsep=1pt,topsep=2pt]")
            while i < len(lineas) and lineas[i].strip().startswith("- "):
                salida.append("\\item " + en_linea(lineas[i].strip()[2:]))
                i += 1
            salida.append("\\end{itemize}")
            continue

        m = re.match(r"^(\d+)\. (.+)$", d)
        if m:
            salida.append("\\begin{enumerate}[leftmargin=1.7em,itemsep=1pt,topsep=2pt]")
            while i < len(lineas) and re.match(r"^\d+\. ", lineas[i].strip()):
                salida.append("\\item " + en_linea(re.sub(r"^\d+\. ", "", lineas[i].strip())))
                i += 1
            salida.append("\\end{enumerate}")
            continue

        if d.startswith("> "):
            salida.append("\\begin{quote}" + en_linea(d[2:]) + "\\end{quote}")
            i += 1
            continue

        salida.append(en_linea(d))
        i += 1

    salida.append(f"% figuras incluidas: {len(usadas)}")
    return salida


PREAMBULO = r"""\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[spanish,es-noshorthands,es-tabla]{babel}
\usepackage{lmodern}
\usepackage[margin=2.4cm,top=2.6cm,bottom=2.6cm]{geometry}
\usepackage{microtype}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage{booktabs}
\usepackage{longtable}
\usepackage{lscape}
\usepackage{array}
\usepackage{colortbl}
\usepackage{enumitem}
\usepackage{titlesec}
\usepackage{fancyhdr}
\usepackage{textcomp}
\usepackage[hidelinks]{hyperref}
\setlength{\emergencystretch}{3em}
\definecolor{verde}{RGB}{46,125,50}
\definecolor{ambar}{RGB}{249,168,37}
\definecolor{rojo}{RGB}{198,40,40}
\definecolor{gris}{RGB}{117,117,117}
\definecolor{azul}{RGB}{21,101,192}
\titleformat{\section}{\normalfont\Large\bfseries\color{azul}}{}{0em}{}
\titleformat{\subsection}{\normalfont\large\bfseries}{}{0em}{}
\titleformat{\subsubsection}{\normalfont\normalsize\bfseries}{}{0em}{}
\titlespacing{\section}{0pt}{1.4\baselineskip}{0.6\baselineskip}
\titlespacing{\subsection}{0pt}{1.0\baselineskip}{0.4\baselineskip}
\pagestyle{fancy}
\fancyhf{}
\fancyhead[L]{\small VivaModa · Informe de revisión del subsistema de IA}
\fancyhead[R]{\small\thepage}
\renewcommand{\headrulewidth}{0.3pt}
\renewcommand{\figurename}{Figura}
\renewcommand{\tablename}{Tabla}
"""

if TIENE_LISTINGS:
    PREAMBULO = PREAMBULO.replace(
        "\\usepackage{textcomp}",
        "\\usepackage{textcomp}\n\\usepackage{listings}\n"
        "\\lstset{basicstyle=\\ttfamily\\footnotesize, breaklines=true, breakatwhitespace=false,"
        " columns=fullflexible, keepspaces=true, frame=none, aboveskip=4pt, belowskip=6pt}",
    )

PREAMBULO_ALT = PREAMBULO.replace("[spanish,es-noshorthands,es-tabla]", "[spanish]").replace(
    "\\setlength{\\emergencystretch}{3em}",
    "\\setlength{\\emergencystretch}{3em}\n\\shorthandoff{<>\"~.}")


def portada(meta):
    def campo(k, defecto=""):
        return en_linea(meta.get(k, defecto))

    return [
        "\\begin{titlepage}",
        "\\centering",
        "\\vspace*{1.2cm}",
        "{\\Large\\bfseries Universidad Nacional\\par}",
        "\\vspace{0.2cm}",
        "{\\large Facultad de Ingeniería de Sistemas\\par}",
        "\\vspace{2.0cm}",
        "{\\Huge\\bfseries\\color{azul} VivaModa\\par}",
        "\\vspace{0.5cm}",
        "{\\LARGE Informe de revisión y plan de evolución\\par}",
        "\\vspace{0.25cm}",
        "{\\large del subsistema de Inteligencia Artificial\\par}",
        "\\vspace{0.4cm}",
        "{\\large Arquitectura de 10 capas · Balotario de 100 preguntas\\par}",
        "\\vspace{2.2cm}",
        "\\begin{tabular}{@{}>{\\raggedright\\arraybackslash}p{0.30\\textwidth}"
        ">{\\raggedright\\arraybackslash}p{0.52\\textwidth}@{}}",
        "\\toprule",
        f"\\textbf{{Curso}} & Aplicaciones Web Inteligentes en IA \\\\",
        f"\\textbf{{Entregable}} & {campo('Entregable', 'Informe de revisión técnica + plan de proyecto')} \\\\",
        f"\\textbf{{Versión}} & {campo('Versión', '1.2')} \\\\",
        "\\textbf{Autor} & [completar: apellidos y nombres] \\\\",
        "\\textbf{Código} & [completar] \\\\",
        "\\textbf{Docente} & [completar] \\\\",
        f"\\textbf{{Sede}} & {campo('Sede', 'Lima')} \\\\",
        f"\\textbf{{Fecha}} & 12 de noviembre de 2026 \\\\",
        "\\bottomrule",
        "\\end{tabular}",
        "\\vfill",
        # el pie nombra el Markdown realmente convertido, no una ruta fija
        "{\\small Documento generado con LaTeX desde \\texttt{docs/informes/"
        + os.path.basename(MD) + "}\\par}",
        "\\end{titlepage}",
        "\\tableofcontents",
        "\\listoffigures",
        "\\clearpage",
    ]


def compilar(preambulo, cuerpo, meta):
    tex = os.path.join(SAL, "informe-v12.tex")
    open(tex, "w", encoding="utf-8").write("\n".join(
        [preambulo, "\\begin{document}"] + portada(meta) + cuerpo + ["\\end{document}"]
    ))
    log = ""
    for _ in range(2):
        p = subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", "informe-v12.tex"],
                           cwd=SAL, capture_output=True)
        log = (p.stdout + p.stderr).decode("utf-8", "replace")
        if p.returncode != 0:
            return False, log
    return True, log


def main():
    global PREGUNTAS
    os.makedirs(FIG, exist_ok=True)
    texto = open(MD, encoding="utf-8").read()
    PREGUNTAS = clave_balotario(open(BALOTARIO, encoding="utf-8").read())
    if len(PREGUNTAS) != 100:
        sys.exit(f"[v12] esperaba 100 preguntas del balotario y encontré {len(PREGUNTAS)}")

    for a, b in PRE.items():
        texto = texto.replace(a, b)

    # metadatos de la cabecera del Markdown
    meta = {}
    for fila in re.findall(r"^\| (.+?) \| (.+?) \|$", texto, re.M)[:8]:
        k, v = fila
        if k not in ("Campo", "---") and not set(k) <= set("-: "):
            meta.setdefault(k.strip(), v.strip())

    preparar_figuras()
    cuerpo = convertir(texto, os.path.dirname(MD))
    ok, log = compilar(PREAMBULO, cuerpo, meta)
    if not ok:
        print("[v12] reintento sin shorthands")
        ok, log = compilar(PREAMBULO_ALT, cuerpo, meta)
    if not ok:
        errores = [l for l in log.split("\n") if l.startswith("!")][:12]
        print("\n".join(errores))
        sys.exit("[v12] la compilación falló")

    paginas = re.search(r"Output written on informe-v12\.pdf \((\d+) pages", log)
    figs = len(re.findall(r"<\./figuras/[^>]+>", log))
    shutil.copy(os.path.join(SAL, "informe-v12.pdf"), PDF)
    print(f"[v12] páginas: {paginas.group(1) if paginas else '?'} · "
          f"{os.path.getsize(PDF) / 1024:.0f} KB · figuras incrustadas: {figs}")
    print(f"[v12] preguntas del balotario: {len(PREGUNTAS)}")
    print(f"[v12] PDF: {PDF}")
    return 0


PREGUNTAS = []

if __name__ == "__main__":
    sys.exit(main())
