#!/usr/bin/env python3
"""
Recolector de fotos de varones con camiseta para el probador AR.

Sólo usa fuentes con licencia explícita y API pública:
  · Wikimedia Commons  (API MediaWiki, exige User-Agent propio)
  · Openverse          (agregador de CC; el límite anónimo es bajo, así que
                        respeta 429 con Retry-After en vez de insistir)

No hace scraping de tiendas ni usa imágenes sin licencia. Cada archivo queda
con su autor, licencia y URL original en `manifiesto.jsonl` y `atribucion.csv`.

Salida:
  <salida>/imagenes/0001_<hash8>.jpg
  <salida>/manifiesto.jsonl      una línea JSON por imagen descargada
  <salida>/atribucion.csv        fichero, autor, licencia, url, fuente
  <salida>/estado.json           contadores para seguir el avance

Es reanudable: vuelve a ejecutarlo y salta lo que ya está en el manifiesto.

Uso:
  python3 recolectar.py --objetivo 1500
  python3 recolectar.py --objetivo 200 --solo commons
"""
import argparse
import csv
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

UA = "VivaModaDatasetBot/1.0 (trabajo academico; imagenes con licencia) python-urllib/3.12"
API_OPENVERSE = "https://api.openverse.org/v1/images/"
API_COMMONS = "https://commons.wikimedia.org/w/api.php"
API_PEXELS = "https://api.pexels.com/v1/search"

# Pexels exige clave (gratuita, 200 peticiones/hora y 80 fotos por página):
# con una sola consulta se traen 80 imágenes, así que 1500 caben en ~20 páginas.
CONSULTAS_PEXELS = [
    "man t-shirt",
    "male model t-shirt",
    "man white t-shirt",
    "man black t-shirt",
    "men fashion t-shirt",
    "man plain t-shirt",
    "man back t-shirt",
    "hombre camiseta",
]

CONSULTAS = [
    "man t-shirt",
    "men t-shirt",
    "male model t-shirt",
    "man wearing tshirt",
    "man white t-shirt",
    "man black t-shirt",
    "man plain t-shirt",
    "man street style t-shirt",
    "man back view t-shirt",
    "man side profile t-shirt",
    "hombre camiseta",
    "hombre camiseta blanca",
]

CATEGORIAS = [
    "Category:Men wearing T-shirts",
    "Category:T-shirts",
    "Category:Men wearing white T-shirts",
    "Category:Men wearing black T-shirts",
    "Category:Men wearing short-sleeved shirts",
]

LICENCIAS_OK = ("cc0", "pdm", "by", "by-sa")
MIN_ANCHO = 700
MIN_ALTO = 700
MAX_BYTES = 12 * 1024 * 1024
PAUSA = 1.6
# Openverse permite 20 peticiones por minuto en modo anónimo: una página cada
# 3,5 s deja margen para los reintentos sin comerse la ráfaga.
PAUSA_API = 5.0


def log(msg):
    print(msg, flush=True)


def pedir(url, intentos=4, cabeceras=None):
    """GET con User-Agent, reintentos y respeto a Retry-After (429/5xx)."""
    h = {"User-Agent": UA, "Accept": "*/*"}
    if cabeceras:
        h.update(cabeceras)
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=45) as r:
                datos = r.read()
                return datos, dict(r.headers)
        except urllib.error.HTTPError as e:
            ultimo = e
            if e.code == 429:
                espera = int(e.headers.get("Retry-After") or 90)
                # Wikimedia llega a pedir 600 s; esperar tanto deja el proceso
                # colgado sin descargar, así que se acota y se corta la fuente.
                if espera > 120:
                    log(f"    429 con Retry-After {espera}s; corto la fuente")
                    return None, {}
                log(f"    429 (límite); espero {espera}s")
                time.sleep(min(max(espera, 30), 120))
                continue
            if e.code in (500, 502, 503, 504):
                time.sleep(5 * (i + 1))
                continue
            if e.code in (401, 403, 404):
                return None, {}
            time.sleep(2 * (i + 1))
        except Exception as e:  # noqa: BLE001 - red inestable
            ultimo = e
            time.sleep(3 * (i + 1))
    if ultimo:
        log(f"    fallo: {type(ultimo).__name__}: {ultimo}")
    return None, {}


def get_json(url, cabeceras=None):
    datos, _ = pedir(url, cabeceras=cabeceras)
    if not datos:
        return None
    try:
        return json.loads(datos.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        return None


def vale_tamano(w, h):
    if not w or not h:
        return False
    if w < MIN_ANCHO or h < MIN_ALTO:
        return False
    return 0.45 <= (w / h) <= 1.9


def tipo_imagen(datos):
    if datos[:3] == b"\xff\xd8\xff":
        return "jpg"
    if datos[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if datos[:4] == b"RIFF" and datos[8:12] == b"WEBP":
        return "webp"
    return None


class Acumulador:
    def __init__(self, salida, objetivo):
        self.salida = salida
        self.dir_img = os.path.join(salida, "imagenes")
        self.objetivo = objetivo
        self.manifiesto = os.path.join(salida, "manifiesto.jsonl")
        self.csv_path = os.path.join(salida, "atribucion.csv")
        self.estado_path = os.path.join(salida, "estado.json")
        os.makedirs(self.dir_img, exist_ok=True)
        self.ids = set()
        self.hashes = set()
        self.total = 0
        self.por_fuente = {}
        if os.path.exists(self.manifiesto):
            with open(self.manifiesto, encoding="utf-8") as f:
                for linea in f:
                    try:
                        r = json.loads(linea)
                    except json.JSONDecodeError:
                        continue
                    self.ids.add(r.get("id"))
                    if r.get("hash"):
                        self.hashes.add(r["hash"])
                    self.total += 1
                    self.por_fuente[r.get("fuente", "?")] = self.por_fuente.get(r.get("fuente", "?"), 0) + 1
        nuevo_csv = not os.path.exists(self.csv_path)
        self.csv = open(self.csv_path, "a", newline="", encoding="utf-8")
        self.w = csv.writer(self.csv)
        if nuevo_csv:
            self.w.writerow(["fichero", "titulo", "autor", "licencia", "url", "fuente"])

    def completo(self):
        return self.total >= self.objetivo

    def ya(self, ident, hash_=None):
        return (ident and ident in self.ids) or (hash_ and hash_ in self.hashes)

    def añadir(self, datos, meta):
        tipo = tipo_imagen(datos)
        if not tipo or len(datos) < 15 * 1024:
            return False
        h = hashlib.sha256(datos).hexdigest()
        if h in self.hashes:
            return False
        n = self.total + 1
        nombre = f"{n:04d}_{h[:8]}.{tipo}"
        with open(os.path.join(self.dir_img, nombre), "wb") as f:
            f.write(datos)
        reg = {
            "n": n,
            "id": meta.get("id"),
            "fuente": meta.get("fuente"),
            "titulo": meta.get("titulo", "")[:160],
            "licencia": meta.get("licencia", ""),
            "autor": meta.get("autor", ""),
            "url": meta.get("url", ""),
            "pagina": meta.get("pagina", ""),
            "fichero": nombre,
            "ancho": meta.get("ancho"),
            "alto": meta.get("alto"),
            "bytes": len(datos),
            "hash": h,
        }
        with open(self.manifiesto, "a", encoding="utf-8") as f:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")
        self.w.writerow([nombre, reg["titulo"], reg["autor"], reg["licencia"], reg["url"], reg["fuente"]])
        self.csv.flush()
        self.ids.add(reg["id"])
        self.hashes.add(h)
        self.total += 1
        self.por_fuente[reg["fuente"]] = self.por_fuente.get(reg["fuente"], 0) + 1
        if self.total % 10 == 0:
            self.guardar_estado()
            log(f"  [{self.total}/{self.objetivo}] {self.por_fuente}")
        return True

    def guardar_estado(self):
        with open(self.estado_path, "w", encoding="utf-8") as f:
            json.dump({
                "total": self.total,
                "objetivo": self.objetivo,
                "por_fuente": self.por_fuente,
                "actualizado": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }, f, indent=2, ensure_ascii=False)

    def cerrar(self):
        self.guardar_estado()
        self.csv.close()


def openverse(acc):
    log("→ Openverse")
    for consulta in CONSULTAS:
        if acc.completo():
            return
        for pagina in range(1, 16):
            if acc.completo():
                return
            params = {
                "q": consulta,
                "license": ",".join(LICENCIAS_OK),
                "page_size": 20,
                "page": pagina,
            }
            url = API_OPENVERSE + "?" + urllib.parse.urlencode(params)
            d = get_json(url)
            if not d:
                break
            resultados = d.get("results") or []
            if not resultados:
                break
            log(f"  «{consulta}» p{pagina}: {len(resultados)}")
            for r in resultados:
                if acc.completo():
                    return
                if r.get("license") not in LICENCIAS_OK:
                    continue
                if not vale_tamano(r.get("width"), r.get("height")):
                    continue
                if acc.ya(r.get("id")):
                    continue
                candidato = r.get("url") or r.get("thumbnail")
                if not candidato:
                    continue
                datos, _ = pedir(candidato)
                if not datos or len(datos) > MAX_BYTES:
                    continue
                acc.añadir(datos, {
                    "id": r.get("id"),
                    "fuente": "openverse:" + str(r.get("source") or "?"),
                    "titulo": r.get("title") or "",
                    "licencia": f"{r.get('license')} {r.get('license_version') or ''}".strip(),
                    "autor": r.get("creator") or "",
                    "url": candidato,
                    "pagina": r.get("foreign_landing_url") or "",
                    "ancho": r.get("width"),
                    "alto": r.get("height"),
                })
                time.sleep(PAUSA)
            if pagina >= (d.get("page_count") or 1):
                break
            time.sleep(PAUSA_API)
        time.sleep(2)


def pexels(acc, clave):
    log("→ Pexels")
    if not clave:
        log("  sin clave: exporta PEXELS_KEY o pasa --pexels-key (gratis en pexels.com/api)")
        return
    cab = {"Authorization": clave}
    for consulta in CONSULTAS_PEXELS:
        if acc.completo():
            return
        for pagina in range(1, 41):
            if acc.completo():
                return
            params = {"query": consulta, "per_page": 80, "page": pagina, "orientation": "portrait"}
            d = get_json(API_PEXELS + "?" + urllib.parse.urlencode(params), cab)
            if not d:
                break
            fotos = d.get("photos") or []
            if not fotos:
                break
            log(f"  «{consulta}» p{pagina}: {len(fotos)}")
            for f in fotos:
                if acc.completo():
                    return
                if not vale_tamano(f.get("width"), f.get("height")):
                    continue
                ident = "pexels:" + str(f.get("id"))
                if acc.ya(ident):
                    continue
                src = f.get("src") or {}
                candidato = src.get("large2x") or src.get("original") or src.get("large")
                if not candidato:
                    continue
                datos, _ = pedir(candidato)
                if not datos or len(datos) > MAX_BYTES:
                    continue
                acc.añadir(datos, {
                    "id": ident,
                    "fuente": "pexels",
                    "titulo": (f.get("alt") or "")[:160],
                    "licencia": "Pexels License (uso libre)",
                    "autor": f.get("photographer") or "",
                    "url": f.get("url") or candidato,
                    "pagina": f.get("url") or "",
                    "ancho": f.get("width"),
                    "alto": f.get("height"),
                })
                time.sleep(PAUSA)
            time.sleep(PAUSA_API)


def commons(acc):
    log("→ Wikimedia Commons")
    for categoria in CATEGORIAS:
        if acc.completo():
            return
        continuar = None
        while True:
            if acc.completo():
                return
            params = {
                "action": "query",
                "generator": "categorymembers",
                "gcmtitle": categoria,
                "gcmtype": "file",
                "gcmlimit": 100,
                "prop": "imageinfo",
                "iiprop": "url|size|extmetadata|mime",
                "iiurlwidth": 1024,
                "format": "json",
            }
            if continuar:
                params["gcmcontinue"] = continuar
            d = get_json(API_COMMONS + "?" + urllib.parse.urlencode(params))
            time.sleep(1.2)
            if not d:
                break
            paginas = (d.get("query") or {}).get("pages") or {}
            log(f"  {categoria}: {len(paginas)}")
            for p in paginas.values():
                if acc.completo():
                    return
                ii = (p.get("imageinfo") or [{}])[0]
                if ii.get("mime") not in ("image/jpeg", "image/png"):
                    continue
                if not vale_tamano(ii.get("width"), ii.get("height")):
                    continue
                ext = ii.get("extmetadata") or {}
                licencia = (ext.get("LicenseShortName") or {}).get("value", "")
                if not licencia:
                    continue
                baja = licencia.lower()
                if "fair use" in baja or "non-free" in baja:
                    continue
                if not ("cc" in baja or "public domain" in baja or "dominio" in baja):
                    continue
                ident = "commons:" + str(p.get("pageid"))
                if acc.ya(ident):
                    continue
                candidato = ii.get("thumburl") or ii.get("url")
                if not candidato:
                    continue
                datos, _ = pedir(candidato)
                if not datos or len(datos) > MAX_BYTES:
                    continue
                acc.añadir(datos, {
                    "id": ident,
                    "fuente": "commons",
                    "titulo": (p.get("title") or "").replace("File:", ""),
                    "licencia": licencia,
                    "autor": (ext.get("Artist") or {}).get("value", "")[:120],
                    "url": candidato,
                    "pagina": ii.get("descriptionurl") or "",
                    "ancho": ii.get("width"),
                    "alto": ii.get("height"),
                })
                time.sleep(PAUSA)
            continuar = (d.get("continue") or {}).get("gcmcontinue")
            if not continuar:
                break


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--objetivo", type=int, default=1500)
    ap.add_argument("--salida", default="datasets/camisetas-varones")
    ap.add_argument("--solo", choices=["commons", "openverse", "pexels"], default=None)
    ap.add_argument("--pexels-key", default=None)
    args = ap.parse_args()

    acc = Acumulador(args.salida, args.objetivo)
    log(f"ya hay {acc.total} imágenes en {args.salida} (objetivo {args.objetivo})")
    try:
        if args.solo in (None, "openverse"):
            openverse(acc)
        if args.solo in (None, "pexels"):
            pexels(acc, args.pexels_key or os.environ.get("PEXELS_KEY", ""))
        if args.solo in (None, "commons"):
            commons(acc)
    except KeyboardInterrupt:
        log("interrumpido")
    finally:
        acc.cerrar()
    log(f"FIN · {acc.total} imágenes · {acc.por_fuente}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
