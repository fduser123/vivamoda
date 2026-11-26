#!/usr/bin/env python3
"""
Genera el PDF de un examen de simulación con el mismo formato que el informe y
añade al final dos páginas imprimibles:

  · Hoja de respuestas: nombre y fecha, rejilla de 10 filas para marcar A/B/C/D
    y diez líneas para las respuestas de exhibición.
  · Clave y puntaje: tabla de respuestas y criterio de corrección, para recortar
    antes de aplicar el examen.

La clave se lee de la tabla del propio Markdown (`| A1 | **C** | … |`), así que
no hay que mantenerla duplicada en el script.

Uso:
  # examen A (por defecto)
  backend/tools/dataset-camisetas/.venv/bin/python docs/herramientas/examen_a_latex.py

  # otro examen
  … examen_a_latex.py --md docs/informes/EXAMEN-B.md --pdf docs/informes/EXAMEN-B.pdf \
      --dir docs/informes/latex-examen-b --titulo "Examen de simulación B" \
      --subtitulo "10 preguntas generales + 10 sobre el proyecto" --cabecera "Examen B"
"""
import argparse
import os
import re
import subprocess
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
sys.path.insert(0, AQUI)
from informe_a_latex import convertir, documento, PREAMBULHO  # noqa: E402

MD_A = os.path.join(RAIZ, "docs", "informes", "EXAMEN-SIMULACION-VIVAMODA.md")
PDF_A = os.path.join(RAIZ, "docs", "informes", "EXAMEN-SIMULACION-VIVAMODA.pdf")


def clave_desde_md(texto):
    """[(A1, 'C'), …] leído de la tabla de la clave comentada."""
    filas = re.findall(r"^\| A(\d+) \| \*\*([ABCD])\*\*", texto, re.M)
    return [(f"A{n}", r) for n, r in filas]


def hoja_respuestas():
    filas = "\n".join(
        f"{n} & $\\bigcirc$ & $\\bigcirc$ & $\\bigcirc$ & $\\bigcirc$ \\\\ \\hline"
        for n in range(1, 11)
    )
    lineas_b = "\n".join("\\item \\hrulefill" for _ in range(10))
    caja = "\\framebox[1.7cm]{\\rule{0pt}{1.0ex}}"
    return [
        "\\clearpage",
        "\\section*{Hoja de respuestas}",
        "\\addcontentsline{toc}{section}{Hoja de respuestas}",
        "\\noindent\\begin{tabular}{@{}p{0.52\\textwidth}p{0.40\\textwidth}@{}}",
        "Apellidos y nombres: \\hrulefill & Fecha: \\hrulefill \\\\",
        "\\end{tabular}",
        "\\vspace{0.8cm}",
        "\\noindent\\textbf{PARTE A · marcar una sola opción por pregunta}\\par\\smallskip",
        "\\noindent{\\footnotesize Una marca por fila; dos marcas anulan la pregunta. "
        "Las incorrectas no restan.}\\par\\medskip",
        "\\begin{center}\\renewcommand{\\arraystretch}{1.20}",
        "\\begin{tabular}{|c|c|c|c|c|}",
        "\\hline",
        "\\textbf{N.\\textsuperscript{o}} & \\textbf{A} & \\textbf{B} & \\textbf{C} & \\textbf{D} \\\\",
        "\\hline",
        filas,
        "\\end{tabular}",
        "\\end{center}",
        "\\vspace{0.5cm}",
        f"\\noindent Parte A: {caja} / 10 \\hfill Parte B (docente): {caja} / 30 "
        f"\\hfill Total: {caja} / 40\\par",
        "\\vspace{0.6cm}",
        "\\noindent\\textbf{PARTE B · una línea por respuesta: tesis, evidencia y límite}\\par\\medskip",
        "\\begin{enumerate}[leftmargin=1.9em,itemsep=0.5em,topsep=2pt]",
        lineas_b,
        "\\end{enumerate}",
    ]


def hoja_clave(clave):
    cabecera = " & ".join(f"\\textbf{{{n}}}" for n, _ in clave)
    respuestas = " & ".join(f"\\textbf{{{r}}}" for _, r in clave)
    return [
        "\\clearpage",
        "\\section*{Clave y puntaje · recortar antes de aplicar}",
        "\\addcontentsline{toc}{section}{Clave y puntaje}",
        "\\noindent\\textbf{Parte A · 1 punto por acierto}\\par\\medskip",
        "\\begin{center}\\renewcommand{\\arraystretch}{1.4}",
        "\\begin{tabular}{|" + "c|" * len(clave) + "}",
        "\\hline",
        cabecera + " \\\\",
        "\\hline",
        respuestas + " \\\\",
        "\\hline",
        "\\end{tabular}",
        "\\end{center}",
        "\\medskip",
        "\\noindent\\textbf{Parte B · 3 puntos por pregunta}\\par\\smallskip",
        "\\noindent 1 punto por la tesis correcta, 1 por la evidencia en un archivo del proyecto y "
        "1 por reconocer el límite o la decisión tomada. Una respuesta sin archivo citado no pasa de 1 punto.",
        "\\vspace{1.2cm}",
        "\\noindent\\begin{tabular}{@{}p{0.45\\textwidth}p{0.45\\textwidth}@{}}",
        "Docente: \\hrulefill & Fecha: \\hrulefill \\\\",
        "\\end{tabular}",
    ]


def compilar(cuerpo, metadatos, sal, cabecera, titulo, subtitulo, pie):
    os.makedirs(sal, exist_ok=True)
    tex = os.path.join(sal, "examen.tex")
    open(tex, "w", encoding="utf-8").write(documento(
        cuerpo, metadatos,
        PREAMBULHO.replace("Balotario de 100 preguntas", cabecera),
        titulo=titulo, subtitulo=subtitulo, pie=pie,
    ))
    log = ""
    for _ in range(2):
        p = subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", "examen.tex"],
                           cwd=sal, capture_output=True)
        log = (p.stdout + p.stderr).decode("utf-8", "replace")
        if p.returncode != 0:
            return False, log
    return True, log


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--md", default=MD_A)
    ap.add_argument("--pdf", default=PDF_A)
    ap.add_argument("--dir", default=os.path.join(RAIZ, "docs", "informes", "latex-examen"))
    ap.add_argument("--titulo", default="Examen de simulación")
    ap.add_argument("--subtitulo", default="10 preguntas para marcar + 10 para exhibir")
    ap.add_argument("--cabecera", default="Examen de simulación")
    args = ap.parse_args()

    texto = open(args.md, encoding="utf-8").read()
    clave = clave_desde_md(texto)
    if len(clave) != 10:
        sys.exit(f"[examen] esperaba 10 respuestas en la tabla y encontré {len(clave)}")

    # el subtítulo ya va en la portada
    texto = re.sub(r"^### .*\n", "", texto, count=1, flags=re.M)

    # La clave no puede quedar entre la parte A y la parte B de un examen
    # imprimible: se mueve al final, después de la hoja de respuestas.
    i_clave = texto.find("# Clave comentada")
    i_b = texto.find("# PARTE B")
    if -1 < i_clave < i_b:
        parte_a = texto[:i_clave]
        bloque_clave = texto[i_clave:i_b]
        resto = texto[i_b:]
        cuerpo, metadatos = convertir(parte_a + "\n\n---\n\n" + resto)
        cuerpo_clave, _ = convertir(bloque_clave, saltar_titulo=False)
    else:
        cuerpo, metadatos = convertir(texto)
        cuerpo_clave = []

    cuerpo += hoja_respuestas() + cuerpo_clave + hoja_clave(clave)

    ok, log = compilar(cuerpo, metadatos, args.dir, args.cabecera,
                       args.titulo, args.subtitulo,
                       f"Generado desde \\texttt{{{os.path.relpath(args.md, RAIZ)}}}")
    if not ok:
        errores = [l for l in log.split("\n") if l.startswith("!")][:10]
        print("\n".join(errores))
        sys.exit("[examen] la compilación falló")

    paginas = re.search(r"Output written on examen\.pdf \((\d+) pages", log)
    subprocess.run(["cp", os.path.join(args.dir, "examen.pdf"), args.pdf], check=True)
    print(f"[examen] páginas: {paginas.group(1) if paginas else '?'} · "
          f"{os.path.getsize(args.pdf) / 1024:.0f} KB")
    print(f"[examen] clave: {' '.join(f'{n}={r}' for n, r in clave)}")
    print(f"[examen] PDF: {args.pdf}")
    print(f"[examen] LaTeX: {args.dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
