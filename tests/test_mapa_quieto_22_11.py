# -*- coding: utf-8 -*-
"""22/11: con el mapa quieto en 3D, `latir` ponía el halo a 0,65 y `aplicarModo` (colgado de `styledata`) a 0,6; cada
`setPaintProperty` vuelve a disparar `styledata`: 42 escrituras y 6,3 repintados por segundo sin fin (CPU 42 % a x4)."""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
COMP = RAIZ / "frontend" / "src" / "player" / "components"


def test_el_halo_tiene_un_solo_dueno_en_3d():
    mapa = (COMP / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    modo = mapa[mapa.index("const volcarPendientes = () => {") : mapa.index("aplicarModoRef.current = volcarPendientes")]
    assert "if (capa === CAPA_NODOS_HALO && enTresD && JSON.stringify(actual) !== JSON.stringify(conEntradaDeNodos(0)) && !opacidadSaliendo(actual)) continue" in modo  # 10/12: el halo sigue con un solo dueño, ahora con el fundido de entrada
    # 25/11: con expresiones (los nodos dentro del halo, atenuados) se comparan por valor: sin repintar sin fin.
    assert "if (JSON.stringify(actual) !== JSON.stringify(nueva)) vivo.setPaintProperty(capa, 'icon-opacity', nueva)" in modo
    # 30/11: el halo (y el resto) ya no late por el estilo: el vigilante no lo toca y su opacidad de reposo es fija.
    vigilante = mapa[mapa.index("const vigilar = () => {") : mapa.index("const dejarDeVigilarCalidad = cadaMientrasVisible(vigilar")]  # 05/12: cada 3 s y solo visible
    assert "CAPA_NODOS_HALO" not in vigilante and "setPaintProperty" not in vigilante
    assert "const intensidad = " not in mapa and "INTENSIDAD_EN_REPOSO" not in mapa


def test_el_reposo_del_latido_es_la_opacidad_del_modo():
    """Si el valor de reposo de `latir` y el del modo difieren, vuelve la pelea en cuanto algo los enfrente."""
    capas = (COMP / "mapa" / "capas.ts").read_text(encoding="utf-8")
    assert "export const OPACIDAD_DEL_HALO = 0.2 + 0.6 * INTENSIDAD_EN_REPOSO" in capas
    assert capas.index("export const INTENSIDAD_EN_REPOSO =") < capas.index("export const OPACIDAD_DEL_HALO =")
    assert not re.search(r"OPACIDAD_DEL_HALO = [\d.]+\s*$", capas, re.M), "otra vez un número suelto"
