# -*- coding: utf-8 -*-
"""15/12/2026 (banco con los cuerpos reales y relieve de 120-480 m, z19 a 60°): 6 de 14 se quedaban en retrato grande con el motivo
«fuera_de_pantalla» al lado de los cuerpos: su sitio se proyectaba a cota 0 (aún sin cota del terreno) y caía fuera, y sin entrar no se
pedía su cota. Ahora se pide la cota ANTES de proyectar y, mientras no llega, se usa la del centro."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def test_la_cota_antes_de_saber_si_se_ve():
    c = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    i = c.index("const el = cotaDelRelieve(ctx.mapa, j.lon, j.lat, e, ctx.ahora, vista)")
    j = c.index("const cotaProvisional = ctx.conTerreno && e && !Number.isFinite(e.elevacion) ? ctx.mapa.queryTerrainElevation(centro) : null")
    assert i < j < c.index("const sitio = maplibregl.MercatorCoordinate.fromLngLat(", j)
