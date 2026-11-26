#!/usr/bin/env bash
# Compila los cuadernos de aprendizaje a ../pdf/
# Uso: bash compilar.sh [nombre-sin-extension]
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SALIDA="$AQUI/../pdf"
mkdir -p "$SALIDA"

if ! command -v pdflatex >/dev/null 2>&1; then
  echo "Falta pdflatex. Instala TeX Live: sudo apt install texlive-latex-recommended texlive-lang-spanish texlive-latex-extra" >&2
  exit 1
fi

if [ "$#" -gt 0 ]; then
  DOCS=("$1")
else
  DOCS=(01-como-aprenden-los-modelos 02-datos-y-formatos 03-local-o-nube 04-kit-vivamoda)
fi

for doc in "${DOCS[@]}"; do
  echo "==> $doc"
  # Dos pasadas: la segunda resuelve el índice y las referencias.
  for pasada in 1 2; do
    pdflatex -interaction=nonstopmode -halt-on-error \
      -output-directory="$SALIDA" "$AQUI/$doc.tex" >"$SALIDA/$doc.log" 2>&1 || {
        echo "ERROR compilando $doc (pasada $pasada). Últimas líneas:" >&2
        tail -25 "$SALIDA/$doc.log" >&2
        exit 1
      }
  done
  # Limpieza de auxiliares, conservando el log
  rm -f "$SALIDA/$doc.aux" "$SALIDA/$doc.out" "$SALIDA/$doc.toc"
  rm -f "$SALIDA/$doc.log"
  echo "    $(du -h "$SALIDA/$doc.pdf" | cut -f1)  pdf/$doc.pdf"
done

echo "Listo. PDF en $SALIDA"
