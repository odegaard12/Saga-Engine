# -*- coding: utf-8 -*-
"""24/11/2026 (el organizador: «los jugadores deben moverse por el mapa con fluidez y con sentido: si alguien se mueve 5 o 10 metros, no
se puede poner a correr; gasta lo mínimo, pero que no quede feo»).

Lo que se vio midiendo (banco con el motor Mixamo de verdad, scratchpad movimiento): un compañero que llevaba más de 95 s quieto
(o acababa de aparecer) no tenía ritmo de latido y usaba el de un GPS (1,3 s), así que cruzaba su banda muerta de 12-40 m a 3,2
m/s; un salto de 200 m se deslizaba un minuto a 3,2 m/s; y el clip salía de la velocidad que se ve (dividida por el tamaño del
muñeco): a z17,5 nadie corría nunca, y de muy cerca cualquier puesta al día era correr.

Reglas: sin ritmo visto, el de un latido (30 s); un tramo nunca más lento que 0,6 m/s; teleport (fundido) sólo si salta más de
150 m y a pie no se llega desde su fix anterior (o tras 95 s sin señal); el clip por la velocidad REAL: quieto < ~0,3-0,5 m/s
(histéresis de la ventana), andar, y correr sólo a >= 2,5 m/s sostenidos 6 s (deja de correr por debajo de 2); con «reducir
movimiento», nunca corre. Lógica en Node (tests/js/movimiento_24_11.cjs) y estáticos del camino.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "movimiento_24_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(rel):
    return (SRC / rel).read_text(encoding="utf-8-sig")


# ---------------------------------------------------------------- 1. lógica

def test_correr_solo_sostenido_y_sin_parpadeo(d):
    m = d["marcha"]
    assert m["andar"] == ["andar"], m
    # A 3 m/s corre a los 6 s; sigue a 2,2 (histéresis), anda a 1,9 y queda quieto a 0: tres cambios, ni uno más.
    assert m["primeraCorridaS"] == 6 and m["sigueCorriendoA22"] == "correr" and m["dejaDeCorrerA19"] == "andar", m
    assert m["quietoA0"] == "quieto" and m["cambiosCorrer"] == 3, m
    # Ponerse al día 10 m a 3,2 m/s es andar; bailar entre 2,4 y 2,6 no es correr; con «reducir movimiento», nunca.
    assert "correr" not in m["ponerseAlDia"] and m["baile"] == ["andar"] and m["reducido"] == ["andar"], m


def test_el_paso_nunca_mezcla_correr_andando(d):
    p = d["paso"]
    # 27/11 (noche): el paso más lento, 0,45 (antes 0,6), con la zancada mínima de 0,8.
    assert p["quieto"] == 0 and p["andarLento"] == 0.45, p
    # Andando, por debajo de donde el motor empieza a mezclar el correr (1,8); corriendo, el clip de correr (>= 3,2).
    assert p["andarDeCercaRapido"] == 1.7 and p["correrDeLejos"] == 3.2 and p["correrDeCerca"] == 4, p


def test_al_pararse_cada_uno_hace_algo_una_vez_y_nadie_despierta_el_mapa(d):
    """24/12: otear, mirar la hora o pensar. Con el mapa dormido, nada: no puede gastar batería por su cuenta."""
    r = d["ratos"]
    assert r["uno"], "una parada, un gesto"
    assert 1 <= r["mio"][0] and r["mio"][1] <= 4.5, "el mío, dentro de los 5 s que el mapa sigue despierto"
    assert 6 <= r["suyo"][0] and r["suyo"][1] <= 9.5, "a un compañero, sin confundir la espera entre dos posiciones con una parada"
    assert min(r["cuales"]) >= 5 and not r["repite"], "ni todos el mismo ni dos veces seguidas el mismo"
    assert r["pasoCorto"] == r["dormido"] == r["andando"] == 0
    assert 8 <= r["despiertoEn10Min"][0] and r["despiertoEn10Min"][1] <= 17
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    trozo = capa[capa.index("const rato ="):capa.index("e.acumulado += ctx.dt")]
    assert "reducido || calidad === 'baja'" in trozo and "!baratos.has(e.clave)" in trozo and "ocupados < 2" in trozo


def test_al_pararse_atiende_a_lo_que_tiene_al_lado(d):
    """28/12 (el dueño: «actividades, integración con otros elementos»): habla con su compañero, o mira el nodo o la foto."""
    a = d["atiende"]
    assert [a["norte"], a["este"], a["sur"], a["oeste"]] == [["nodo", 0], ["nodo", 90], ["foto", 180], ["foto", 270]]
    assert a["companeroAntes"] == ["companero", 0] and a["masCercano"] == ["cerca", 180]
    assert a["lejos"] is None and a["encima"] is None and a["nada"] is None
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    hace = capa[capa.index("function hacerAlgoSuyo("):capa.index("function hayGestoEnCurso(")]
    assert "if (x.jugador.esYo) return" in hace, "tu cuerpo dice hacia dónde apunta tu móvil: no se gira solo"
    assert "!x.andando" in hace, "a quien anda no se le para para hablar"
    # El mapa mudo no se delata: los nodos salen de los que se dibujan (`repartibles` ya no lo trae).
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "const repartibles = base.filter((n) => !n.mudo)" in mapa and "...postesRef.current.map((p) => ({ tipo: 'nodo'" in mapa


def test_charlan_por_turnos(d):
    """01/01: hablaba uno, el otro asentía y se acababa. 02/01 («se quedan quietos»): habla uno, le contestan, habla el otro, asiente el primero, remata y le asienten."""
    assert [x[:2] for x in d["charla"]] == [["a", "hablar"], ["b", "si"], ["b", "hablar"], ["a", "ge__head_nod_yes"], ["a", "ge__being_cocky"], ["b", "ge__head_nod_yes"]]
    cuando = [x[2] for x in d["charla"]]
    assert cuando[2] > 3700 and cuando[2] - cuando[1] > 2630, "nadie empieza sin que acabe el gesto de antes (3,7 s hablar y 2,63 s asentir)"
    assert cuando[4] - cuando[3] > 2630 and cuando[5] - cuando[2] > 3700, "ninguno de los dos pisa su propio gesto"
    assert cuando[5] + 2630 <= d["charlaMs"] < 13000, "se miran lo que dura la charla, y no más: con ella el mapa no descansa"
    assert [x[3] for x in d["charla"]] == [None, "a", "a", "b", "b", "a"], "quien se queda solo no sigue hablando"
    assert [x[:2] for x in d["gestoSuelto"]] == [["a", "hablar"], ["b", "si"]], "encogerse de hombros no abre conversación"
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    assert "entradas.get(e.dice.con)?.andando !== false" in capa


def test_quien_escucha_no_mira_fijo(d):
    for v in d["vista"]:
        assert 0.25 < v["max"] < 0.45 and v["paso"] < 0.05 and v["fija"] > 0.7, v
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    assert "vistaViva(ctx.ahora, desfaseDeReposo(e.clave))" in capa
    hacer = capa[capa.index("function hacerAlgoSuyo(") :]
    assert "if (!charla || !e.dibujado || !otro?.dibujado) return" in hacer and "x.mirarA" not in hacer[hacer.index("if (!charla ||") : hacer.index("function hayGestoEnCurso")], "los de al lado, sólo la cabeza"
    assert "sobra < GIRO_CON_PASOS ? 0 : sobra" in hacer, "sin pasos no se gira el cuerpo"
    assert "e.ratos.alPararse && !baratos.has(e.clave)) hayMovimiento = true" in capa, "el mapa no se duerme justo antes de que hagan algo"


def test_echa_a_andar_desde_medio_metro_por_segundo(d):
    v = d["ventana"]
    assert v["a06"] == 0.6 and v["a02"] == 0 and v["a13"] == 1.3, v


def test_un_companero_que_estaba_quieto_no_echa_a_correr(d):
    c = d["compa"]
    # 39 m tras 150 s quieto: antes 3,2 m/s en 12 s; ahora al ritmo de un latido (33 s, ~1,2 m/s).
    assert c["m39"]["vMax"] <= 1.3 and c["m39"]["llegaEnS"] >= 30 and c["m39"]["fundido"] == 1, c["m39"]
    # Con latido de 90 s, 30 m: a 0,6 m/s (anda despacio) en ~50 s, no 89 s patinando quieto.
    assert 0.55 <= c["lento"]["vMax"] <= 0.65 and 45 <= c["lento"]["llegaEnS"] <= 55, c["lento"]


def test_saltos_que_a_pie_no_se_hacen_se_funden(d):
    c = d["compa"]
    assert c["m200"]["fundido"] == 0 and c["m200"]["vMax"] == 0, c["m200"]       # 200 m en 30 s
    # 10 min sin señal y 300 m (24/11, tarde): a pie se hace, así que se pone al día deslizándose, sin fundido.
    assert c["offline"]["fundido"] == 1 and c["offline"]["vMax"] <= 5.5, c["offline"]
    # 180 m en 60 s (corriendo 3 m/s): se desliza, sin fundido y sin pasar de un trote.
    assert c["m180"]["fundido"] == 1 and 2.5 <= c["m180"]["vMax"] <= 3.2, c["m180"]


def test_andando_un_fix_suelto_que_retrocede_no_te_para(d):
    # Antes el primero que no avanzaba paraba el ancla: andando con ruido, tu muñeco iba a tirones (5 s clavado, 4 s a 3,2 m/s).
    assert d["anclas"] == {"unoAtras": 16, "dosAtras": 13.5}, d["anclas"]


# ---------------------------------------------------------------- 2. el camino

def test_el_cuerpo_elige_el_clip_con_la_velocidad_real():
    capa = leer("avatares3d/mixamo/capaAvatares.ts")
    # 24/11 (tarde): con la velocidad de VERDAD si su punto se mueve (tu filtro, o un compañero poniéndose al día).
    assert "const marcha = elegirMarcha(e.marcha, vm, ctx.ahora, reducido)" in capa
    # 27/11: el paso, con el tamaño al que se dibuja de verdad (`kVisto`); el clip sigue con la velocidad real.
    assert "const paso = pasoDeMarcha(marcha, vm, kVisto)" in capa and "av.setSpeed(vm, paso)" in capa
    assert "marcha: { marcha: 'quieto', rapidaDesde: Number.NaN }" in capa, "el estado vive en la entrada: nada por fotograma"


def test_los_companeros_deslizan_con_ritmo_de_latido():
    fuente = leer("posicion/fuentePosicion.ts")
    assert "ritmoInicialMs: 30000" in fuente and "velocidadMinima: 0.6" in fuente and "saltoM: 150" in fuente
    suave = leer("avatares/movimientoSuave.ts")
    assert "const imposible = tramo / Math.max(1e-3, pasaron / 1000) > VELOCIDAD_MAX_DESLIZ_MS" in suave
    assert "duracionDeTramo(this.metros, this.ritmoMs, this.maxMs, this.velocidadMinima)" in suave  # los del trozo de camino que anda


def test_el_muneco_va_por_el_camino_aunque_el_gps_falle(d):
    """02/01: con el error normal del GPS se dibuja sobre el trazado; quien se sale de verdad se despega poco a poco, sin salto."""
    c = d["alCamino"]
    assert c["dentro"] == [0, 0, 0] and c["lejos"] == pytest.approx([24, 30, 300], abs=0.05)
    assert c["mayorSalto"] <= 0.8 and c["nuncaAtras"], "medio metro más de GPS no puede mover el muñeco más de 0,8 m"
    assert c["sinCamino"] == pytest.approx(4, abs=0.02), "sin trazado, donde diga su GPS"
    a = d["ladoAndando"]
    assert a["sin"] > 3 and a["con"] < 0.1 and a["companeroSin"] > 3 and a["companeroCon"] < 0.1
    assert a["prueba"] > 1, "en modo prueba, donde se toca"


def test_un_companero_va_por_la_curva_y_no_la_corta(d):
    c = d["porLaCurva"]
    assert c["fuera"] < 0.1, "de punto a punto (uno cada 30 s) no se sale del camino"
    assert c["masRapido"] <= 1.35 and c["llega"] <= 12.1, "a paso de persona, sin acelerones en las esquinas; como mucho, la banda muerta por delante"
    assert sorted(r % 360 for r in c["rumbos"]) == [0, 90], "mira hacia donde va el trozo en el que está"
    assert c["trasSalto"] == [900, 900]
    assert c["horquilla"] is None, "a la otra pata de una horquilla se cruza en recta: no da toda la vuelta"
