# -*- coding: utf-8 -*-
"""30/11 (organizador): un juego de grupo es el nodo de siempre con la marca de multijugador.

En 3D, el cubo con el icono de su tipo y su peana, con una chapa de siluetas en la esquina del cubo; en 2D, la estación
con la misma chapita en lugar del cofrecito; en el panel, el pin lleva 👥. El cofre sólo se ve dentro de la hoja.
Las imágenes se siguen horneando una vez por nombre (`-grupo` al final), como las demás: nada se anima por fotograma.
"""
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "frontend" / "src"


def leer(*partes):
    return (SRC.joinpath(*partes)).read_text(encoding="utf-8")


def test_en_3d_el_juego_de_grupo_es_el_cubo_con_su_chapa():
    bola = leer("player", "components", "bolaRenderizada.ts")
    assert "construirCofre" not in bola and "cofre" not in bola.split("*/", 1)[1].lower()
    # El cubo va siempre; la chapa, además, sólo con grupo.
    assert "  base.add(cubo)\n" in bola.replace("\r\n", "\n")
    assert "if (grupo) base.add(chapaDeGrupo(estado === 'hecho'))" in bola
    assert "pintarSiluetas(g, 128, 134, 92)" in bola
    assert "${grupo && parte === 'base' ? '-grupo' : ''}" in bola


def test_en_2d_la_estacion_lleva_la_chapita_de_grupo():
    iconos = leer("player", "components", "mapa", "iconos.ts")
    assert "cofrecito" not in iconos
    assert "if (grupo) pintarChapitaDeGrupo(" in iconos
    marca = leer("player", "components", "mapa", "marcaDeGrupo.ts")
    assert "export function pintarChapitaDeGrupo" in marca and "export function pintarSiluetas" in marca


def test_los_nombres_de_las_imagenes_llevan_grupo_y_se_hornean_una_vez():
    mapa = leer("player", "components", "MapSurfaceGL.tsx")
    assert "juego_de_grupo ? '-grupo' : ''" in mapa
    assert mapa.count("(checkpoint|qr|minijuego|coleccionable)(-grupo)?$/") == 2
    assert "-cofre" not in mapa
    # El nodo de grupo sigue siendo un minijuego: mismo tipo, mismo color, mismos radios y estados.
    assert "icono3d: `nodo3d-${indice + 1}-${estado(indice)}-${tipoDelNodo(nodo)}${grupoDe(nodo)}`," in mapa
    assert "iconoEntrada: `entrada-${tipoDelNodo(nodo)}`," in mapa


def test_el_panel_marca_los_juegos_de_grupo():
    admin = leer("admin", "AdminMissionMap.tsx")
    assert 'admin-node-pin__grupo" title="Juego de grupo">👥' in admin
    assert "esJuegoDeGrupo(gameId)" in admin
    registro = leer("shared", "gameRegistry.ts")
    assert "juego.category === 'team' && !juego.retired_for" in registro


def test_el_servidor_marca_el_nodo_de_grupo_sin_cambiar_su_tipo():
    import json

    raiz = SRC.parents[1]
    juegos = {g["id"]: g for g in json.loads((raiz / "shared" / "game_registry.json").read_text(encoding="utf-8"))["games"]}
    assert juegos["cerradura_tres_llaves"]["category"] == "team" and juegos["cerradura_tres_llaves"]["node_kind"] == "minijuego"
    mision = (raiz / "backend" / "app" / "runtime" / "mision.py").read_text(encoding="utf-8")
    assert 'out["juego_de_grupo"] = "cerradura"' in mision
