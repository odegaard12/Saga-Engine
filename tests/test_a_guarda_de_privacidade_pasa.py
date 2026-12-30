# -*- coding: utf-8 -*-
"""La guarda de privacidad del repositorio tiene que pasar, no sólo existir.

El repositorio es público. La guarda lo dice en su propia cabecera: *el motor es
público; la ruta, los nombres de quien juega y los códigos de los nodos, no*.

Llevaba días saltando con 41 avisos en 15 ficheros: nombres reales de jugadores
en cuatro ficheros de prueba y en un script, y el topónimo del monte en
comentarios, en el CHANGELOG y —lo peor— en el texto de portada que ve
cualquiera que abra la aplicación.

Nadie se enteraba porque la lista de palabras vive en
`.saga-privacidad-local.txt`, que está fuera de git: en CI la comprobación se
salta entera y siempre pasa. O sea que la guarda sólo dice algo si alguien la
ejecuta a mano en una máquina que tenga la lista.

Esta prueba la ejecuta siempre. Donde no haya lista local no puede comprobar
las palabras —y lo dice— pero el resto del guardián (ficheros de estado,
claves, coordenadas capturadas) sí corre en todas partes.
"""
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
GUARDA = RAIZ / "scripts" / "check_repo_privacy.py"
LISTA = RAIZ / ".saga-privacidad-local.txt"


def test_a_guarda_pasa():
    salida = subprocess.run(
        [sys.executable, str(GUARDA)],
        cwd=RAIZ,
        capture_output=True,
        text=True,
    )

    assert salida.returncode == 0, (
        "la guarda de privacidad encuentra cosas que no deberían estar en un "
        f"repositorio publico:\n{salida.stdout}\n{salida.stderr}"
    )


def test_a_lista_tamen_chega_por_variable_de_entorno_e_a_palabra_non_se_imprime(tmp_path):
    """23/11 (M5): en CI no hay fichero local; un secreto de Actions pasa la lista por `SAGA_PRIVACIDAD_PALABRAS`."""
    import os

    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    (tmp_path / "notas.md").write_text("Quedamos en Vilainventada.\nY en Outrolugar tambien.\n", encoding="utf-8")
    git("add", "notas.md")

    def guarda(palabras):
        entorno = {**os.environ, "SAGA_PRIVACIDAD_PALABRAS": palabras}
        return subprocess.run([sys.executable, str(GUARDA)], cwd=tmp_path, capture_output=True, text=True, env=entorno)

    assert guarda("").returncode == 0, "sin el secreto, como hasta ahora"
    con_lista = guarda("vilainventada, xx\n# comentario\nOutrolugar")
    assert con_lista.returncode == 1
    assert "notas.md:1: palabra de la lista privada local" in con_lista.stdout
    assert "notas.md:2: palabra de la lista privada local" in con_lista.stdout
    assert "ilainventada" not in con_lista.stdout.lower() and "outrolugar" not in con_lista.stdout.lower()
    flujo = (RAIZ / ".github" / "workflows" / "privacy-audit-guard.yml").read_text(encoding="utf-8")
    assert "SAGA_PRIVACIDAD_PALABRAS: ${{ secrets.SAGA_PRIVACIDAD_PALABRAS }}" in flujo


def test_la_guarda_corre_en_cada_subida_y_antes_de_subir():
    """23/12: corría sólo en los PR y casi todo entra en main sin PR; lo de una partida real llegó así."""
    flujo = (RAIZ / ".github" / "workflows" / "privacy-audit-guard.yml").read_text(encoding="utf-8")
    assert "  push:\n    branches: [main]\n" in flujo and "\n  pull_request:\n" in flujo
    assert "check_repo_privacy.py" in (RAIZ / "scripts" / "check_audit_guards.py").read_text(encoding="utf-8")
    assert "exec \"$PY\" scripts/check_repo_privacy.py" in (RAIZ / ".githooks" / "pre-push").read_text(encoding="utf-8")


def test_la_guarda_caza_la_fecha_la_zona_y_las_fotos_de_una_partida(tmp_path):
    """Las muestras se arman por trozos: escritas enteras, este mismo fichero haría saltar la guarda."""
    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    lon = "-8" + ".61"
    malos = {
        "hito.md": "La próxima ruta es el 3 de " + "marzo",
        "fecha.py": "# así saldría en la partida de " + "abril",
        "par.py": "BASE = (42.31, " + lon + ")",
        "clave.ts": "const p = { lat: BASE, lon: " + lon + " }",
        "constante.cjs": "const LON = " + lon,
        "tesela.py": "URL = '/map-tiles/16/311" + "88/24244.png'",
    }
    buenos = {
        "ejemplo.py": "BASE = (42.31, -3.61); URL = '/map-tiles/16/32096/24704.png'",
        "otra.py": "CASA = (37.2, -1.9)  # y un margen de " + lon + " px",
        "nota.md": "La ruta se parte en tramos. Publicado en " + "abril" + " de 2026.",
    }
    for nombre, texto in {**malos, **buenos}.items():
        (tmp_path / nombre).write_text(texto + "\n", encoding="utf-8")
    (tmp_path / "torre.jpg").write_bytes(b"\xff\xd8\xff\xe0")
    git("add", ".")
    salida = subprocess.run([sys.executable, str(GUARDA)], cwd=tmp_path, capture_output=True, text=True).stdout
    for nombre in malos:
        assert f"- {nombre}:1: contenido de una mision concreta" in salida, (nombre, salida)
    for nombre in buenos:
        assert f"- {nombre}:" not in salida, (nombre, salida)
    assert "- torre.jpg: foto sin mirar" in salida


def test_un_archivo_de_mision_no_entra(tmp_path):
    """29/12: los archivos de «Importar misión» llevan las soluciones; con otro nombre, tampoco."""
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True, capture_output=True)
    formato = '{"format": "saga-mision", "config": {}, "stages": []}\n'
    malos = {"mision.json": "{}\n", "otra.json": formato, "copia.json": formato.replace("mision", "backup"), "track.gpx": "<gpx/>\n"}
    for nombre, texto in {**malos, "panel.md": formato}.items():
        (tmp_path / nombre).write_text(texto, encoding="utf-8")
    subprocess.run(["git", "add", "."], cwd=tmp_path, check=True, capture_output=True)
    salida = subprocess.run([sys.executable, str(GUARDA)], cwd=tmp_path, capture_output=True, text=True).stdout
    for nombre in malos:
        assert f"- {nombre}:" in salida, (nombre, salida)
    assert "panel.md" not in salida, "la documentación sí puede nombrar el formato"


def test_a_lista_de_palabras_non_entra_no_repositorio():
    """Meterla aquí sería filtrarlas igual, sólo que en un fichero con nombre."""
    seguimiento = subprocess.run(
        ["git", "ls-files", "--error-unmatch", LISTA.name],
        cwd=RAIZ,
        capture_output=True,
        text=True,
    )

    assert seguimiento.returncode != 0, (
        f"{LISTA.name} está bajo control de versiones: eso filtra la lista entera"
    )


def test_o_texto_do_motor_non_describe_unha_mision_concreta():
    """La portada decía cuántos nodos hay y cómo se llama el monte.

    Eso es de la misión —viene de `config.story_text`—, no del motor. Un motor
    que se descarga de un repositorio público no puede llevar dentro la ruta de
    nadie.
    """
    entrada = (RAIZ / "frontend" / "src" / "login" / "LoginApp.tsx").read_text(
        encoding="utf-8"
    )

    inicio = entrada.index("function loginText")
    bloque = entrada[inicio : entrada.index("\n}", inicio)]

    for pista in ("Dez puntos", "Diez puntos", "Ten points"):
        assert pista not in bloque, (
            f"la portada del motor sigue contando una misión concreta: {pista!r}"
        )


def test_la_guarda_caza_la_infraestructura_de_un_despliegue(tmp_path):
    """Direcciones de las maquinas, IP flotante, su demonio, el ordenador de alguien, rutas de Windows y el toponimo (salvo en LICENSE).

    Las muestras se arman por trozos: escritas enteras, este mismo fichero haria saltar la guarda.
    """
    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    malos = {
        "ip.md": "el servidor en 10.0.0." + "104",
        "corta.md": "entra la ." + "201 y responde",
        "flotante.md": "la " + "V" + "IP salta",
        "demonio.conf": "Kee" + "palived manda",
        "pc.md": "en el " + "PC" + " de Ana",
        "ruta.py": "RUTA = 'C:" + "\\" + "Users" + "\\" + "ana'",
        "lugar.txt": "una ruta por " + "Cat" + "oira",
    }
    buenos = {
        "medidas.md": "tarda 0.103 s, va por la 5.101.2 y mide 1.105rem; vip_count",
        "LICENSE": "Copyright (c) 2026 Alguien de " + "Cat" + "oira",
    }
    for nombre, texto in {**malos, **buenos}.items():
        (tmp_path / nombre).write_text(texto + "\n", encoding="utf-8")
    git("add", ".")

    salida = subprocess.run([sys.executable, str(GUARDA)], cwd=tmp_path, capture_output=True, text=True)

    assert salida.returncode == 1
    for nombre in malos:
        assert f"- {nombre}:1: infraestructura del despliegue" in salida.stdout, (nombre, salida.stdout)
    for nombre in buenos:
        assert f"- {nombre}:" not in salida.stdout, (nombre, salida.stdout)
