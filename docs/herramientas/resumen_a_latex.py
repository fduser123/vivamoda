#!/usr/bin/env python3
"""
Genera el PDF del resumen del informe v1.2 reutilizando el conversor del
informe completo (portada, índice, tablas y figuras con el mismo estilo).

Uso:
  backend/tools/dataset-camisetas/.venv/bin/python docs/herramientas/resumen_a_latex.py
"""
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
sys.path.insert(0, AQUI)

import informe_v12_a_latex as v12  # noqa: E402

v12.MD = os.path.join(RAIZ, "docs", "informes",
                      "INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-resumen.md")
v12.SAL = os.path.join(RAIZ, "docs", "informes", "latex-resumen")
v12.FIG = os.path.join(v12.SAL, "figuras")
v12.PDF = os.path.join(RAIZ, "docs", "informes",
                       "INFORME-PRACTICA-CALIFICADA-II-VIVAMODA-v1.2-resumen.pdf")

if __name__ == "__main__":
    sys.exit(v12.main())
