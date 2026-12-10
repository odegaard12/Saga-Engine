# -*- coding: utf-8 -*-
"""Protege el lenguaje de diseño (docs/lenguaje-de-diseno.md) sin congelar el diseño.

- Emoji decorativos: la cuenta por fichero está congelada en `lenguaje_de_diseno_base.json`; puede bajar, no subir, y un
  fichero nuevo empieza en cero. Los glifos de texto que son marca funcional (✓ × ★ ⚑ …) no cuentan.
- Píldoras: `999px` escrito a mano tampoco puede subir (se usa `--theme-radius-pill`, que cambia con el tema).
- Una sola cruz de cierre para hojas y visores del jugador, y un solo estado vacío.
- Lo que el documento nombra existe de verdad en el CSS: si se renombra un token, el documento no se queda atrás.

Al limpiar una tanda, se regenera la base: `python tests/test_lenguaje_de_diseno.py --base`.
"""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
FRONT = RAIZ / "frontend" / "src"
BASE = Path(__file__).with_name("lenguaje_de_diseno_base.json")
DOC = RAIZ / "docs" / "lenguaje-de-diseno.md"

# Pictogramas (U+1F300-1FAFF) y los símbolos sueltos que se dibujan como emoji en los móviles.
EMOJI = re.compile("[\U0001F300-\U0001FAFF⚠⭐⏳⏱⌛✅❌⛔⚡✨✏⬇⚒⚙ℹ❓❗]")
PILDORA = re.compile(r"999px")


def _fuentes():
    for f in sorted(FRONT.rglob("*")):
        if f.suffix in (".ts", ".tsx", ".css") and ".generado" not in f.name:
            yield f


def _sin_comentarios(texto: str) -> str:
    texto = re.sub(r"/\*.*?\*/", "", texto, flags=re.DOTALL)
    return "\n".join(l for l in texto.splitlines() if not l.strip().startswith("//"))


def contar() -> dict:
    cuenta = {"emoji": {}, "pildora": {}}
    for f in _fuentes():
        texto = _sin_comentarios(f.read_text(encoding="utf-8", errors="replace"))
        rel = f.relative_to(FRONT).as_posix()
        n = len(EMOJI.findall(texto))
        if n:
            cuenta["emoji"][rel] = n
        if f.suffix in (".ts", ".tsx", ".css") and f.name != "mobile-themes.css":
            p = len(PILDORA.findall(texto))
            if p:
                cuenta["pildora"][rel] = p
    return cuenta


def _suben(clave: str) -> list:
    base = json.loads(BASE.read_text(encoding="utf-8"))[clave]
    return [f"{f}: {n} (base {base.get(f, 0)})" for f, n in contar()[clave].items() if n > base.get(f, 0)]


def test_no_se_anaden_emoji_decorativos():
    suben = _suben("emoji")
    assert not suben, "emoji nuevos; usa un icono de línea (PlayerIcons / IconosAdmin) o quítalo:\n  " + "\n  ".join(suben)


def test_no_se_escriben_pildoras_a_mano():
    suben = _suben("pildora")
    assert not suben, "usa var(--theme-radius-pill) en vez de 999px:\n  " + "\n  ".join(suben)


def test_las_hojas_comparten_la_cruz_de_cierre():
    estilos = (FRONT / "player" / "ui" / "estilos.ts").read_text(encoding="utf-8")
    assert "export const botonCerrarHoja" in estilos and "var(--saga-toque)" in estilos
    for nombre in ("PlayerHud", "RankingSheet", "StoryModal", "FieldPrepPanel", "QuickProofPanel", "FieldPhotoViewer"):
        fuente = (FRONT / "player" / "components" / f"{nombre}.tsx").read_text(encoding="utf-8")
        assert "botonCerrarHoja" in fuente, nombre


def test_los_estados_vacios_usan_la_pieza_comun():
    for nombre in ("InventoryPanel", "CraftingPanel", "RankingSheet"):
        fuente = (FRONT / "player" / "components" / f"{nombre}.tsx").read_text(encoding="utf-8")
        assert "saga-vacio-titulo" in fuente, nombre
    css = (FRONT / "saga-lenguaje.css").read_text(encoding="utf-8")
    for clase in (".saga-vacio", ".saga-vacio-titulo", ".saga-vacio-texto"):
        assert clase in css, clase


def test_el_documento_nombra_tokens_y_clases_que_existen():
    doc = DOC.read_text(encoding="utf-8")
    css = "\n".join(f.read_text(encoding="utf-8", errors="replace") for f in FRONT.rglob("*.css"))
    css += (FRONT / "player" / "ui" / "estilos.ts").read_text(encoding="utf-8")
    falta = []
    for token in sorted(set(re.findall(r"`(--(?:saga|s|theme|r7)-[a-z0-9-]+)`", doc))):
        if not re.search(re.escape(token) + r"\s*:", css):
            falta.append(token)
    for clase in sorted(set(re.findall(r"`\.(saga-[a-z0-9-]+)`", doc))):
        if "." + clase not in css:
            falta.append("." + clase)
    assert not falta, "el documento nombra cosas que ya no existen: " + ", ".join(falta)


if __name__ == "__main__":
    if "--base" in sys.argv:
        BASE.write_text(json.dumps(contar(), ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        print("base escrita:", {k: len(v) for k, v in contar().items()})
