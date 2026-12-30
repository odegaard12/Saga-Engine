#!/usr/bin/env python3
"""Repository privacy guard for tracked files.

Blocks common accidental leaks:
- environment files
- local databases
- logs/backups/temp artifacts
- private keys
- common token formats
- runtime state files that should stay local
- infrastructure of a concrete deployment (machine addresses, floating IP,
  failover daemon, personal paths, place names)
"""

from __future__ import annotations

import codecs
import math
import os
import re
import subprocess
import sys
from pathlib import Path


FORBIDDEN_FILENAME_PATTERNS = [
    (re.compile(r"(^|/)\.env(\.|$)"), "environment file"),
    (re.compile(r"\.(sqlite|sqlite3|db|db3)$", re.IGNORECASE), "local database file"),
    (re.compile(r"\.(bak|backup|old|tmp|temp|log)$", re.IGNORECASE), "backup/temp/log file"),
    (re.compile(r"(^|/)(id_rsa|id_dsa|id_ecdsa|id_ed25519)$"), "private SSH key"),
    (re.compile(r"\.(pem|key|p12|pfx)$", re.IGNORECASE), "private key/certificate bundle"),
    (re.compile(r"(^|/)(backup|backups|dump|dumps)(/|$)", re.IGNORECASE), "backup/dump directory"),
    (re.compile(r"(^|/)(gamestate|positions|events|admin_auth)\.json$", re.IGNORECASE), "runtime state file"),
    (re.compile(r"(^|/)saga\.sqlite3$", re.IGNORECASE), "runtime SQLite database"),
    # 29/12: el trazado de una ruta y los archivos de «Importar misión» (llevan las soluciones).
    (re.compile(r"\.(gpx|kml|kmz)$|(^|/)mision\.(json|md)$", re.IGNORECASE), "mission file"),
]

# Contenido de una mision concreta que no debe salir del despliegue.
#
# El motor es publico; la ruta, los nombres de quien juega y los codigos de los
# nodos, no. Esto no se detectaba y se colo un fichero de test con nombres
# reales de jugadores y un comentario con el nombre de un mirador.
#
# Las coordenadas se detectan por su FORMA, no por su valor: cualquier par
# lat/lon con muchos decimales dentro de un rango habitado. Los ficheros de
# ejemplo usan 0.0 y 42.0001, que no dispara.
MISSION_CONTENT_PATTERNS = [
    # 6 decimales o mas: eso ya no lo escribe nadie a mano, sale de un GPS o de
    # un trazado capturado. Los fixtures de los tests usan 4 (42.2708) y no
    # disparan: un guardian que salta por todo acaba desactivado.
    (
        re.compile(r"-?[0-9]{1,3}\.\d{6,}\s*,\s*-?[0-9]{1,3}\.\d{6,}"),
        "coordenada capturada (lat, lon con 6+ decimales)",
    ),
    (
        # 23/11: tambien sin comillas y con `lng` o `=` (objetos de JS en los escenarios de `sim/`): se colo una
        # posicion de GPS de 15 decimales que la forma con comillas no veia.
        re.compile(r"""["']?\b(lat|lng|lon|latitude|longitude)["']?\s*[:=]\s*-?[0-9]{1,3}\.\d{6,}"""),
        "coordenada capturada (clave lat/lon con 6+ decimales)",
    ),
    (
        # 23/11: direcciones de una red local. Los tests usan 10.x o las de documentacion (192.0.2.x).
        re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b"),
        "direccion IP de una red local",
    ),
    (
        re.compile(r'"route_track"\s*:\s*\[\s*\['),
        "trazado de ruta capturado",
    ),
    (
        # 23/12: «la ruta de <mes>», «salida el 3 de <mes>»: la fecha de una partida va en el panel, nunca aqui.
        re.compile(
            r"\b(?:ruta|partida|salida|quedada|evento|hito)\b[^.\n]{0,40}?\b(?:de|en|del|d[eo])\s+"
            r"(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre"
            r"|xaneiro|febreiro|marzo|abril|maio|xu[nñ]o|xullo|agosto|setembro|outubro|novembro|decembro)\b",
            re.IGNORECASE,
        ),
        "fecha de una partida",
    ),
]

# 29/12: el archivo de una misión o su copia de respaldo, se llame como se llame. Sólo en .json: los docs nombran el formato.
ARCHIVO_DE_MISION = (re.compile(r'"format"\s*:\s*"saga-(?:mision|backup)"'), "archivo de mision con sus soluciones")

# 23/12: la comarca donde se juega. Los ejemplos van en longitud -3.x (misma latitud, mismas distancias).
ZONA = (41.6, 44, -9.5, -6.6)  # zona-de-ejemplo
_NUMERO = re.compile(r"(?<![\w.])-?\d{1,3}\.\d+(?![\w.])")
_TESELA = re.compile(r"(?<!\d)(1[0-9])[/,_ -]+(\d{3,7})[/,_ -]+(\d{3,7})(?!\d)")
_PISTA_ZONA = re.compile(r"-[6-9]\.\d|\d{3}[/,_ -]+\d{4,7}(?!\d)")  # filtro previo, barato: sin esto no hay nada que calcular
ZONA_EXENTAS = {"tests/test_integracions_do_ecosistema.py"}  # la rejilla publica del modelo del tiempo


def en_la_zona(line: str) -> bool:
    """Hay en la linea una longitud de la zona junto a una latitud o a la palabra «lon», o una tesela z/x/y de alli."""
    if not _PISTA_ZONA.search(line) or "zona-de-ejemplo" in line:
        return False
    sur, norte, oeste, este = ZONA
    numeros = [float(n) for n in _NUMERO.findall(line)]
    if any(oeste <= n <= este for n in numeros) and (
        any(sur <= n <= norte for n in numeros) or re.search(r"(?i)\b(?:lon|lng|longitude)\b", line)
    ):
        return True
    for z, x, y in _TESELA.findall(line):
        lados = 2 ** int(z)
        lon = int(x) / lados * 360 - 180
        lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * int(y) / lados))))
        if sur <= lat <= norte and oeste <= lon <= este:
            return True
    return False


# 23/12: una foto de verdad delata el sitio. Cada JPG nuevo se mira y se apunta aqui a mano (o va en `data/`).
FOTOS_MIRADAS = re.compile(r"^(?:docs/capturas/|sim/playwright-bench/harness/)|^frontend/public/login-fondo\.jpg$")
_ES_FOTO = re.compile(r"\.(?:jpg|jpeg|heic|heif|avif|tiff?|dng|mp4|mov)$", re.IGNORECASE)

# Infraestructura propia de un despliegue: no tiene sitio en el repositorio publico
# (ver docs/privacidad.md). Las palabras van en rot13 para que el propio guardian
# no las lleve escritas en claro y no salte por si mismo ni por su test.
def _r13(texto: str) -> str:
    return codecs.decode(texto, "rot13")


INFRA_CONTENT_PATTERNS = [
    (
        # Terminaciones 101-108 y 200-206 (maquinas y direcciones compartidas de un despliegue), en
        # contexto de IP: una direccion entera o la forma corta de las notas (un punto y la terminacion
        # sueltos). Medidas y versiones (segundos, rem, numeros de version) no cuentan.
        re.compile(
            r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.(?:10[1-8]|20[0-6])\b"
            r"|(?<![\w.,(\[])\.(?:10[1-8]|20[0-6])\b(?![\d.]*\s*[),\]*/+-])(?!\s*(?:px|rem|em|%|ms|s)\b)"
        ),
        "direccion de una maquina del despliegue",
    ),
    (re.compile(r"\b" + _r13("IVC") + r"\b"), "direccion IP flotante (" + _r13("IVC") + ")"),
    (re.compile(_r13("xrrcnyvirq"), re.IGNORECASE), _r13("xrrcnyvirq")),
    (re.compile(r"\bPC[ ]de\b"), "ordenador personal de alguien"),
    (re.compile(r"\b[Cc]:[\\/]+Users[\\/]"), "ruta personal de Windows"),
    (re.compile(_r13("pngbven"), re.IGNORECASE), "toponimo del despliegue"),
]
# Ficheros donde una regla de infraestructura no aplica (la licencia lleva el nombre y lugar del autor).
INFRA_EXEMPT = {"LICENSE": {"toponimo del despliegue"}}


# Palabras propias de la mision (nombres de jugadores, toponimos, codigos).
#
# NO se escriben aqui: meterlas en el repo seria filtrarlas igual. Se leen de un
# fichero local ignorado por git, una palabra por linea. Si no existe, esta
# comprobacion se salta y el resto del guardian sigue funcionando.
LOCAL_WORDLIST = Path(".saga-privacidad-local.txt")
# 23/11: y de esta variable de entorno, separadas por saltos de linea o comas. En CI el fichero local no existe y la
# comprobacion se saltaba entera: asi un secreto de GitHub Actions (`secrets.SAGA_PRIVACIDAD_PALABRAS`) la alimenta.
# Sin la variable (o vacia, como en un PR desde un fork) todo sigue como antes.
WORDLIST_ENV = "SAGA_PRIVACIDAD_PALABRAS"


def load_local_wordlist() -> list[re.Pattern[str]]:
    """Compila la lista local a expresiones de PALABRA COMPLETA.

    Buscar la palabra suelta dentro de la linea no vale: un nombre corto de tres letras
    puede caer dentro de palabras normales del codigo, y el guardian marcaba
    media base de codigo. Con limites de palabra sólo salta el nombre de verdad.
    """
    lineas = LOCAL_WORDLIST.read_text(encoding="utf-8").splitlines() if LOCAL_WORDLIST.exists() else []
    lineas += re.split(r"[\r\n,]+", os.environ.get(WORDLIST_ENV, ""))

    patrones = []
    vistas = set()
    for linea in lineas:
        limpia = linea.strip()
        if not limpia or limpia.startswith("#"):
            continue
        if len(limpia) < 3 or limpia.casefold() in vistas:
            continue
        vistas.add(limpia.casefold())
        patrones.append(re.compile(rf"(?<!\w){re.escape(limpia)}(?!\w)", re.IGNORECASE))
    return patrones


def _literal(patron: re.Pattern[str]) -> str:
    """Palabra en claro de un patron de `load_local_wordlist` (para el filtro previo)."""
    cuerpo = patron.pattern[len(r"(?<!\w)") : -len(r"(?!\w)")]
    return cuerpo.replace(chr(92), "").casefold()


_WORDLIST_CACHE: list[re.Pattern[str]] | None = None


def _wordlist_cached() -> list[re.Pattern[str]]:
    global _WORDLIST_CACHE
    if _WORDLIST_CACHE is None:
        _WORDLIST_CACHE = load_local_wordlist()
    return _WORDLIST_CACHE


SECRET_CONTENT_PATTERNS = [
    (re.compile(r"-----BEGIN (RSA |DSA |EC |OPENSSH )?PRIVATE KEY-----"), "private key material"),
    (re.compile(r"ghp_[A-Za-z0-9_]{20,}"), "GitHub personal access token"),
    (re.compile(r"github_pat_[A-Za-z0-9_]{20,}"), "GitHub fine-grained token"),
    (re.compile(r"sk-(proj-)?[A-Za-z0-9]{20,}"), "OpenAI-style secret key"),
    (re.compile(r"xox[baprs]-[A-Za-z0-9-]{20,}"), "Slack token"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "AWS access key id"),
    (re.compile(r"AIza[0-9A-Za-z\-_]{35}"), "Google API key"),
]

TEXT_EXTENSIONS = {
    ".py",
    ".js",
    ".cjs",
    ".mjs",
    ".jsx",
    ".ts",
    ".tsx",
    ".json",
    ".yml",
    ".yaml",
    ".toml",
    ".ini",
    ".cfg",
    ".conf",
    ".md",
    ".html",
    ".css",
    ".sh",
    ".ps1",
    ".txt",
    ".example",
    "",
}

SKIP_CONTENT_SCAN_FILENAMES = {
    "package-lock.json",
    "requirements.lock",
}


ALLOWED_TEMPLATE_FILES = {
    ".env.example",
}

SKIP_PATH_PARTS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    ".venv",
    "__pycache__",
}


def run_git(args: list[str]) -> str:
    result = subprocess.run(
        ["git", *args],
        check=True,
        text=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return result.stdout.decode("utf-8", errors="replace")


def tracked_files() -> list[Path]:
    raw = run_git(["ls-files", "-z"])
    # Un fichero borrado en el árbol de trabajo (pendiente de commit) sigue en el
    # índice, pero ya no es algo que se vaya a publicar: no hay nada que revisar.
    return [Path(item) for item in raw.split("\0") if item and Path(item).exists()]


def should_skip_path(path: Path) -> bool:
    parts = set(path.parts)
    return bool(parts & SKIP_PATH_PARTS)


def scan_filename(path: Path) -> list[str]:
    normalized = path.as_posix()
    if normalized in ALLOWED_TEMPLATE_FILES:
        return []

    findings = []
    for pattern, label in FORBIDDEN_FILENAME_PATTERNS:
        if pattern.search(normalized):
            findings.append(f"{normalized}: forbidden filename ({label})")
    if _ES_FOTO.search(normalized) and not FOTOS_MIRADAS.search(normalized):
        findings.append(f"{normalized}: foto sin mirar (si no delata un sitio, apuntala en FOTOS_MIRADAS)")
    return findings


def looks_text_scannable(path: Path) -> bool:
    if path.as_posix() in ALLOWED_TEMPLATE_FILES:
        return True
    if path.name in SKIP_CONTENT_SCAN_FILENAMES:
        return False
    return path.suffix.lower() in TEXT_EXTENSIONS


def scan_content(path: Path) -> list[str]:
    if not looks_text_scannable(path):
        return []

    try:
        raw = path.read_bytes()
    except OSError as exc:
        return [f"{path.as_posix()}: could not read file: {exc}"]

    if b"\0" in raw:
        return []

    text = raw.decode("utf-8", errors="replace")
    findings = []

    palabras = _wordlist_cached()

    # Filtro previo: si ningun patron casa en el texto entero, tampoco casara
    # linea a linea (cada coincidencia por linea es subcadena del texto). Solo
    # se recorre linea a linea lo que ya ha dado positivo, para localizarlo.
    # Las palabras de la lista se filtran antes con una busqueda de subcadena
    # (casefold: superconjunto de IGNORECASE), mucho mas barata que el regex.
    plegado = text.casefold()
    palabras = [p for p in palabras if _literal(p) in plegado]
    exentas = INFRA_EXEMPT.get(path.as_posix(), set())
    infra = [(p, label) for p, label in INFRA_CONTENT_PATTERNS if label not in exentas]
    reglas_de_mision = MISSION_CONTENT_PATTERNS + ([ARCHIVO_DE_MISION] if path.suffix.lower() == ".json" else [])
    # Sólo las reglas que casan en algún sitio del texto se miran línea a línea.
    secretos, mision, infra, palabras = (
        [r for r in reglas if (r[0] if isinstance(r, tuple) else r).search(text)]
        for reglas in (SECRET_CONTENT_PATTERNS, reglas_de_mision, infra, palabras)
    )
    mirar_zona = path.as_posix() not in ZONA_EXENTAS and bool(_PISTA_ZONA.search(text))
    if not (secretos or mision or infra or palabras or mirar_zona):
        return findings

    for line_no, line in enumerate(text.splitlines(), start=1):
        for pattern, label in secretos:
            if pattern.search(line):
                findings.append(f"{path.as_posix()}:{line_no}: possible secret ({label})")

        for pattern, label in mision:
            if pattern.search(line):
                findings.append(
                    f"{path.as_posix()}:{line_no}: contenido de una mision concreta ({label})"
                )

        if mirar_zona and en_la_zona(line):
            findings.append(f"{path.as_posix()}:{line_no}: contenido de una mision concreta (coordenada de la zona)")

        for pattern, label in infra:
            if pattern.search(line):
                findings.append(f"{path.as_posix()}:{line_no}: infraestructura del despliegue ({label})")

        for palabra in palabras:
            if palabra.search(line):
                # La palabra NO se imprime: aparecer en el log de una accion
                # publica la filtraria igual que tenerla en el codigo.
                findings.append(
                    f"{path.as_posix()}:{line_no}: palabra de la lista privada local"
                )
                break

    return findings


def main() -> int:
    findings: list[str] = []

    for path in tracked_files():
        if should_skip_path(path):
            continue
        findings.extend(scan_filename(path))
        findings.extend(scan_content(path))

    if not findings:
        print("Repository privacy guard passed.")
        return 0

    print("ERROR: repository privacy guard found potential leaks:")
    for finding in findings:
        print(f"- {finding}")

    print()
    print("Remove secrets/runtime data/backups from the repository before merging.")
    print("If this is a false positive, adjust the guard with a narrow allowlist and explain why in the PR.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
