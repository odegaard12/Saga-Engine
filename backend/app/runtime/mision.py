"""Los nodos de la misión: leerlos, validarlos y prepararlos para el jugador.

Cuarta tajada de sacar cosas de `main.py`. Este grupo es el corazón del juego y
lo usan los routers en seis sitios distintos, así que quitarlo de en medio del
resto es de lo que más despeja.

Todo lo de aquí es de sólo lectura sobre los nodos: nada toca la partida de un
jugador. Dónde están guardados lo decide quien llama, pasando la ruta.
"""
import hashlib
import json
import math
import re
import unicodedata

from backend.app.runtime.core_engine import (
    normalize_stage,
    preserve_physical_stage_fields,
    sin_relleno,
    validate_stage,
    _as_str,
    _clean_code,
    MAX_MENSAJE_DE_OBJETO,
    MINIGAME_OK_CODE,
)
from backend.app.runtime.game_registry import GAMES, REGISTRY
from backend.app.runtime.minigames import (
    build_stage_minigame_runtime,
    project_cuenta_senales_for_player,
    project_interrogatorio_for_player,
    project_place_mosaic_for_player,
    project_word_trap_for_player,
    project_seeds_for_player,
    JUEGOS_DE_LOGICA,
    JUEGOS_DE_GRUPO as _JUEGOS_DE_GRUPO,
)
from backend.app.runtime.teselas import _puntos_de


#: Súbelo cuando cambie la FORMA de lo que `project_stage_for_player` manda al
#: móvil aunque los nodos no cambien. Ver `stages_revision`.
# 3 (5.49): el mosaico manda la respuesta de la pregunta final con hash.
# 4 (5.49): los códigos de respaldo van con hash en success.conditions.
# 5 (6/12): Código partido, Rumbo compartido y Cadena de códigos (y el tiempo fijo de los juegos de grupo).
# 6 (29/12): el texto del nodo viaja como historia y el trazado que sale de un mapa mudo ya no delata el sitio.
PROYECCION_VERSION = 6


def _llano(texto):
    return " ".join(_as_str(texto).split()).casefold()


#: Lo que pone la app sola al crear un nodo (hoy y en versiones anteriores): no lo ha escrito el organizador.
_TEXTOS_DE_SERIE = frozenset(map(_llano, (
    "",
    *(juego.get("content") for juego in GAMES),
    *REGISTRY["textos_de_serie"],
)))


def historia_del_nodo(intro_body, content):
    """Todo lo que el organizador escribió para leer al llegar, una sola vez.

    29/12: el panel tenía dos casillas, «Texto de la historia» (`intro_body`) y «Texto explicativo del nodo · Lo que
    lee el jugador al llegar» (`content`), y la app sólo abría la primera: lo escrito en la otra no lo leía nadie salvo
    en el laberinto y el mosaico. Los textos de serie de cada juego no cuentan: el juego ya explica sus reglas. El
    panel usa el mismo criterio (`textoAlLlegar`, frontend/src/shared/gameRegistry.ts).
    """
    partes = [t for t in (_as_str(intro_body).strip(), _as_str(content).strip()) if _llano(t) not in _TEXTOS_DE_SERIE]
    if len(partes) == 2 and partes[1] in partes[0]:
        partes.pop()
    return "\n\n".join(partes)


def mensaje_al_recoger(stage):
    """«Mensaje al recoger» de un nodo con objeto: lo que se lee en la mochila, o "" si nadie lo escribió."""
    if not isinstance(stage, dict) or kind_del_nodo(stage) != "coleccionable":
        return ""
    return sin_relleno(historia_del_nodo("", stage.get("content")))[:MAX_MENSAJE_DE_OBJETO]


def validate_stages(raw_stages):
    if not isinstance(raw_stages, list):
        return [{"index": None, "field": "stages", "detail": "stages payload must be a list"}]

    errores = []
    for indice, stage in enumerate(raw_stages):
        if not isinstance(stage, dict):
            errores.append({"index": indice, "field": "node", "detail": "each node must be an object"})
            continue
        errores.extend(validate_stage(stage, idx=indice))

    # El moldeado del tramo tiene que caer dentro del planeta.
    #
    # `route_via` son los puntos con los que se dobla el tramo hacia este nodo.
    # El cliente ya descarta lo que no sea un par de numeros finitos, asi que la
    # basura evidente no rompe nada: el moldeado simplemente no se aplica, en
    # silencio. Pero una coordenada FUERA DE RANGO si pasa ese filtro -999 es un
    # numero finito- y se dibuja: la linea verde que el jugador tiene que seguir
    # sale disparada fuera del mapa.
    #
    # No se comprueba que esten cerca de la ruta a proposito: mover un tramo
    # lejos puede ser legitimo mientras se disenia una mision nueva.
    for indice, stage in enumerate(raw_stages):
        if not isinstance(stage, dict):
            continue
        via = stage.get("route_via")
        if via is None:
            continue
        if not isinstance(via, list):
            errores.append({"index": indice, "field": "route_via", "detail": "route_via tiene que ser una lista de pares [lat, lon]"})
            continue
        for n_punto, punto in enumerate(via):
            if not isinstance(punto, (list, tuple)) or len(punto) < 2:
                errores.append({"index": indice, "field": "route_via", "detail": f"el punto {n_punto} no es un par [lat, lon]"})
                continue
            try:
                lat, lon = float(punto[0]), float(punto[1])
            except (TypeError, ValueError):
                errores.append({"index": indice, "field": "route_via", "detail": f"el punto {n_punto} no son numeros"})
                continue
            if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
                errores.append({"index": indice, "field": "route_via", "detail": f"el punto {n_punto} cae fuera del planeta: {lat}, {lon}"})

    # Dos nodos con el mismo id mezclan sus configuraciones al guardar: uno
    # acaba con el minijuego del otro. El editor del panel ya asigna max+1 al
    # crear, pero esto es la red por debajo, para que no dependa de que el
    # cliente siga portandose bien.
    vistos = {}
    for indice, stage in enumerate(raw_stages):
        if not isinstance(stage, dict):
            continue
        id_ = stage.get("id")
        if id_ is None:
            continue
        # 29/12: un archivo hecho a mano puede traer 3 y "3" (el mismo nodo para todo lo demás) o una lista, que no se puede ni comparar.
        if isinstance(id_, bool) or not isinstance(id_, (int, float, str)):
            errores.append({"index": indice, "field": "id", "detail": f"el id del nodo {indice + 1} tiene que ser un número o un texto"})
            continue
        id_ = str(id_).strip()
        if id_ in vistos:
            errores.append({
                "index": indice,
                "field": "id",
                "detail": f"id repetido: el nodo {indice + 1} usa el mismo id ({id_}) que el {vistos[id_] + 1}",
            })
        else:
            vistos[id_] = indice

    return errores


def stages_revision(runtime_stages):
    """Huella del contenido de la misión: cambia sólo si cambian los nodos.

    El móvil necesita los nodos ENTEROS para jugar sin cobertura: el minijuego,
    su configuración, la foto del mosaico y el código que acepta. Eso son 200 KB,
    y el jugador pedía la partida cada 30 segundos, al volver a la aplicación y
    al recuperar la red. En el monte, con una barra de cobertura, eso es la
    misma foto bajándose una y otra vez durante tres horas.

    Con esta huella el móvil pide lo pesado UNA vez y después sólo pregunta por
    su estado —nivel, tiempo, mochila—, que son 28 KB.
    """
    try:
        # La versión de la PROYECCIÓN entra en la huella: cuando cambia lo que
        # el servidor le manda al móvil de cada nodo (celdas de llegada de
        # «mapa mudo», rondas extra y explicación cifrada de «trampa de
        # palabras») sin que cambie ningún nodo, los móviles con el paquete
        # guardado deben bajarse el nuevo. Con la huella sólo de los nodos se
        # quedaban con el contenido viejo hasta que alguien tocase la misión.
        serializado = json.dumps(
            {"proyeccion": PROYECCION_VERSION, "nodos": runtime_stages},
            sort_keys=True,
            default=str,
            ensure_ascii=False,
        )
    except (TypeError, ValueError):
        # Antes que dar una huella falsa —que dejaría al jugador con nodos
        # viejos para siempre—, se declara "no sé": el móvil bajará todo.
        return ""

    return hashlib.sha1(serializado.encode("utf-8")).hexdigest()[:16]


# Lo bastante gordo para que viajar dos veces se note. Por debajo de esto no
# compensa la complicacion de mirarlo.
_DUPLICADO_GORDO = 2048


def _config_sen_duplicados(node):
    """La config del editor, sin lo gordo que ya viaja en la del minijuego.

    Medido contra produccion el 2026-08-20: el paquete del jugador son 203 KB, y
    160 de esos KB son UNA foto repetida —el mosaico del nodo final, en
    `config` y en `minigame.config`, byte a byte la misma—. Por eso el paquete
    comprime tan mal, un 32 %: dentro va base64 de un WebP, que ya esta
    comprimido y no se deja.

    Quitarla de aqui no cambia nada para el jugador: `configDelNodo.ts` mezcla
    las dos y la del minijuego PISA a la del editor, asi que la foto le llega
    igual. Su propio comentario dice que quitar uno de los dos "es trabajo del
    servidor"; esto es esa parte, hecha en pequenio.

    Se quita SOLO lo gordo y SOLO cuando es identico. `game_id` y todo lo que
    decide la identidad del nodo se lee de aqui en varios sitios y no se toca.
    """
    config = node["interaction"]["config"]
    if not isinstance(config, dict):
        return config

    delJuego = build_stage_minigame_runtime(node) or {}
    delJuego = delJuego.get("config") if isinstance(delJuego, dict) else None
    if not isinstance(delJuego, dict):
        return config

    return {
        clave: valor
        for clave, valor in config.items()
        if not (
            isinstance(valor, str)
            and len(valor) > _DUPLICADO_GORDO
            and delJuego.get(clave) == valor
        )
    }


def _extension_de(dato_uri):
    """La extension que le toca a una foto, sacada de su tipo."""
    tipo = dato_uri[5:].split(";")[0].strip().lower()
    return {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}.get(tipo, "bin")


def _minigame_con_url_de_foto(node, fotos_por_url=False):
    """El minijuego, con la foto tambien anunciada por su propia URL.

    Va JUNTO al `image_data_url`, no en su lugar. Un movil con la aplicacion
    vieja cacheada seguiria pidiendo la foto de dentro del JSON, y quitarsela
    de golpe le dejaria el mosaico en blanco sin cobertura, que es el fallo mas
    caro que ha tenido esto. Primero se anuncia; retirar la copia de dentro es
    otro paso, y sólo cuando el cliente sepa pedirla por la URL.

    Un campo que el cliente no conoce no le hace nada: lo ignora.
    """
    import main

    salida = build_stage_minigame_runtime(node)
    if not isinstance(salida, dict):
        return salida

    config = salida.get("config")
    if not isinstance(config, dict):
        return salida

    dato = config.get("image_data_url")
    if not isinstance(dato, str) or not dato.startswith("data:"):
        return salida

    huella = main.huella_de_imagen(dato)
    if not huella:
        return salida

    nueva = {
        **config,
        # /media/ y con extension, no /api/: Cloudflare trata /api/ como
        # dinamico y no lo cachea aunque se le pida cache de un anio.
        "image_url": f"/media/nodo/{node['id']}/{huella}.{_extension_de(dato)}",
    }

    # La copia de dentro SOLO se quita si el cliente ha dicho que sabe pedirla
    # por la URL. Un movil con la aplicacion vieja cacheada sigue esperandola
    # aqui, y quitarsela de golpe le dejaria el mosaico en blanco sin cobertura:
    # el fallo mas caro que ha tenido esto. Que lo pida el cliente y no lo
    # decida el servidor es lo que hace este cambio seguro de desplegar.
    if fotos_por_url:
        nueva.pop("image_data_url", None)

    salida["config"] = nueva
    return salida


def _config_del_nodo(node):
    """Config efectiva de `node`: interaction.config, o si no hay, node.config.

    Misma resolución que usa `kind_del_nodo` para leer `game_id` -factorizada
    para que `project_stage_for_player` mire exactamente lo mismo al decidir
    si hay que ocultar el punto real de un nodo "mapa mudo".
    """
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    config = interaccion.get("config") if isinstance(interaccion.get("config"), dict) else {}
    if not config and isinstance(node.get("config"), dict):
        config = node["config"]
    return config or {}


def fuzzy_search_circle(node_id, real_lat, real_lon, search_radius_m):
    """Círculo de búsqueda difuso para "mapa mudo": el centro NO es el punto real.

    El desplazamiento es "aleatorio pero determinista": se saca de un hash
    estable de `node_id` -no de `random.random()`-, así que el mismo nodo
    siempre difumina igual (no cambia entre peticiones ni al reiniciar el
    servidor), pero un jugador no puede predecirlo sin conocer el hash.

    El punto real SIEMPRE queda dentro del círculo devuelto, con margen: el
    desplazamiento se limita al 35-70% del radio de búsqueda, y ese radio
    tiene un suelo de 150 m aunque el admin configure algo menor o inválido.
    """
    radio = search_radius_m
    try:
        radio = float(radio)
    except (TypeError, ValueError):
        radio = 0.0
    if not (radio > 0):
        radio = 250.0
    radio = max(radio, 150.0)

    digest = hashlib.sha256(str(node_id or "").encode("utf-8", errors="replace")).digest()
    # Dos enteros de 4 bytes del hash -> dos fracciones estables en [0, 1).
    frac_angulo = int.from_bytes(digest[0:4], "big") / 2**32
    frac_distancia = int.from_bytes(digest[4:8], "big") / 2**32

    angulo_rad = frac_angulo * 2 * math.pi
    # 35%-70% del radio: ni pegado al centro ni fuera del círculo.
    offset_m = radio * (0.35 + 0.35 * frac_distancia)

    norte_m = offset_m * math.cos(angulo_rad)
    este_m = offset_m * math.sin(angulo_rad)

    lat_centro = real_lat + (norte_m / 111320.0)
    lon_centro = real_lon + (este_m / (111320.0 * max(0.2, math.cos(math.radians(real_lat)))))

    return {"lat": lat_centro, "lon": lon_centro, "radius_m": radio}


#: "Mapa mudo": el móvil NO conoce el punto real, sólo el círculo difuso. Para
#: saber SIN COBERTURA si ha llegado se le manda, en vez del punto, el conjunto
#: de celdas de una cuadrícula que cubren el radio real del nodo, cada una
#: como un hash salado. El móvil pasa su posición a celda, la hashea y mira si
#: está en el conjunto.
#:
#: Trade-off (elegido a propósito frente a "el móvil acepta la cercanía al
#: círculo difuso", que era lo que había y completaba el nodo a 250 m del
#: sitio): con la cuadrícula fija y el centro difuso público, alguien que
#: sepa programar puede probar las ~3 000 celdas del círculo y dar con las
#: buenas. Es el mismo nivel de defensa que `answer_hash`: no se lee el punto
#: a ojo ni en el paquete ni en el mapa, pero no aguanta a un atacante con
#: DevTools -el modo prueba, que existe siempre, es un salto mucho más
#: barato-. La barrera real es que el servidor revisa las muestras de GPS que
#: el móvil manda como evidencia (ver runtime/evidencia.py) y lo anota.
MAPA_MUDO_CELDA_M = 8.0
#: Suelo del radio real: con radios de 5 m el GPS de monte no llegaría nunca.
MAPA_MUDO_RADIO_MINIMO_M = 15.0
_METROS_POR_GRADO = 111320.0


def mapa_mudo_sal(node_id):
    return hashlib.sha256(f"{node_id}:mapa-mudo".encode("utf-8", errors="replace")).hexdigest()[:16]


def mapa_mudo_hash_celda(sal, i, j):
    return hashlib.sha256(f"{sal}:{int(i)}:{int(j)}".encode("utf-8")).hexdigest()[:16]


def mapa_mudo_verificador(node, centro_lat, centro_lon):
    """Lo que viaja al móvil para comprobar la llegada sin conocer el punto.

    `centro_*` es el centro DIFUSO que ya recibe el jugador: sirve de origen
    de la cuadrícula. Devuelve `{celda_m, sal, hashes}`.
    """
    ubicacion = node["location"]
    radio = max(float(ubicacion.get("radius_m") or 0), MAPA_MUDO_RADIO_MINIMO_M)
    celda = MAPA_MUDO_CELDA_M

    ry = (float(ubicacion["lat"]) - float(centro_lat)) * _METROS_POR_GRADO
    rx = (float(ubicacion["lon"]) - float(centro_lon)) * _METROS_POR_GRADO * max(0.2, math.cos(math.radians(float(centro_lat))))

    sal = mapa_mudo_sal(node["id"])
    hashes = set()
    for i in range(int(math.floor((rx - radio) / celda)), int(math.floor((rx + radio) / celda)) + 1):
        for j in range(int(math.floor((ry - radio) / celda)), int(math.floor((ry + radio) / celda)) + 1):
            # Distancia del punto real al cuadrado de la celda.
            cx = min(max(rx, i * celda), (i + 1) * celda)
            cy = min(max(ry, j * celda), (j + 1) * celda)
            if math.hypot(rx - cx, ry - cy) <= radio:
                hashes.add(mapa_mudo_hash_celda(sal, i, j))

    return {"celda_m": celda, "sal": sal, "hashes": sorted(hashes)}


def mapa_mudo_lleva_calor(config):
    """¿Lleva la pista frío/caliente? Si el organizador la activó, o por defecto si el nodo no trae ni texto ni foto
    de pista (5/11: si no, el juego era sólo un círculo)."""
    sin_pista = not str(config.get("clue_text") or "").strip() and not (
        config.get("image_data_url") or config.get("image_url")
    )
    return bool(config.get("hot_cold_hint")) or sin_pista


def mapa_mudo_calor(node, centro_lat, centro_lon, search_radius_m):
    """La pista frío/templado/caliente para calcularla EN EL MÓVIL con su GPS (sin red ni latido).

    Mismo truco que `mapa_mudo_verificador`: celdas saladas, no el punto. Las bandas son las de `hot_cold_band_es`
    (0,33 y 0,66 del radio de búsqueda); la distancia se mide del punto real a lo más cercano de la celda, así que
    la banda puede adelantarse media celda. Celda = radio/12 (≥ 8 m): ~200 hashes con el radio por defecto.
    """
    try:
        radio = float(search_radius_m)
    except (TypeError, ValueError):
        radio = 0.0
    if not (radio > 0):
        radio = 250.0
    celda = max(MAPA_MUDO_CELDA_M, radio / 12.0)
    ubicacion = node["location"]
    ry = (float(ubicacion["lat"]) - float(centro_lat)) * _METROS_POR_GRADO
    rx = (float(ubicacion["lon"]) - float(centro_lon)) * _METROS_POR_GRADO * max(0.2, math.cos(math.radians(float(centro_lat))))
    sal = mapa_mudo_sal(node["id"])
    caliente, templado = [], []
    alcance = radio * 0.66
    for i in range(int(math.floor((rx - alcance) / celda)), int(math.floor((rx + alcance) / celda)) + 1):
        for j in range(int(math.floor((ry - alcance) / celda)), int(math.floor((ry + alcance) / celda)) + 1):
            cx = min(max(rx, i * celda), (i + 1) * celda)
            cy = min(max(ry, j * celda), (j + 1) * celda)
            banda = hot_cold_band_es(math.hypot(rx - cx, ry - cy), radio)
            if banda == "caliente":
                caliente.append(mapa_mudo_hash_celda(sal, i, j))
            elif banda == "templado":
                templado.append(mapa_mudo_hash_celda(sal, i, j))
    return {"celda_m": celda, "caliente": sorted(caliente), "templado": sorted(templado)}


def hot_cold_band_es(distance_m, search_radius_m):
    """Pista de calor en 3 palabras: frío / templado / caliente. Nunca un número.

    Las bandas son relativas al radio de búsqueda del propio nodo -no a una
    distancia fija en metros-, así un círculo grande y uno pequeño se sienten
    igual de "jugables" para el jugador.
    """
    radio = search_radius_m
    try:
        radio = float(radio)
    except (TypeError, ValueError):
        radio = 0.0
    if not (radio > 0):
        radio = 250.0

    try:
        distancia = float(distance_m)
    except (TypeError, ValueError):
        return "frio"

    proporcion = distancia / radio
    if proporcion > 0.66:
        return "frio"
    if proporcion > 0.33:
        return "templado"
    return "caliente"


def kind_del_nodo(node):
    """
    checkpoint / mapa_mudo / qr / coleccionable / minijuego.

    Es lo que decide la FORMA del nodo en el mapa 3D (base redonda,
    cuadrada, hexagonal o triangular) y su icono. Va siempre en la
    proyección pública: no dice nada del contenido —ni qué minijuego es, ni
    su configuración, ni el código—, sólo de qué clase de sitio es.

    El coleccionable va antes que el QR a propósito: lo que le importa al
    jugador es que ahí hay algo que recoger, aunque se recoja escaneando.
    Sin esta rama los diez nodos de la ruta real salían como "minijuego" y
    todos tenían la misma forma en el mapa.
    """
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    tipo = str(interaccion.get("type") or node.get("type") or "").lower()
    config = _config_del_nodo(node)
    # El motor normaliza los tipos: "checkpoint" pasa a signal_hunt con
    # game_id simple_checkpoint, y "qr_collectible" a circuit_matrix con
    # game_id qr_collectible. Mirar sólo el tipo daba "minijuego" para todo
    # (medido en la ruta real: 10 de 10) y los nodos salían todos iguales.
    juego = str(config.get("game_id") or "").lower()
    en_el_mapa = bool(config.get("is_map_collectible")) or bool(node.get("is_map_collectible"))
    fisico = str(node.get("physical_node_kind") or node.get("physical_item_kind") or "").lower()
    # "mapa_mudo" es su propio kind, NO "checkpoint": el jugador tiene que
    # llegar por GPS igual que un checkpoint -por eso queda fuera de
    # "minijuego" y el antitrampas no le exige tiempo mínimo de partida
    # (ver anti_cheat.py, sólo mide "minijuego")-, pero el mapa necesita
    # distinguirlo para ocultar el marcador y dibujar el círculo difuso en
    # su lugar. `project_stage_for_player` lo revierte a "checkpoint" en
    # cuanto el jugador lo completa.
    if juego == "mapa_mudo":
        return "mapa_mudo"
    if tipo == "checkpoint" or juego == "simple_checkpoint":
        return "checkpoint"
    # Un QR que deja objeto EN EL MAPA es un coleccionable; el que sólo se
    # escanea es un QR. Es la distinción que hace el editor con esa casilla.
    if en_el_mapa:
        return "coleccionable"
    if "qr" in juego or "qr" in tipo:
        return "qr"
    # 4/12 (antitrampas): «Pegatina QR · pista» y «· extra» con su pegatina son nodos QR: se superan escaneándola (o con
    # el respaldo), no con el aviso «OK» de los minijuegos, que los completaba sin escanear (ver stage_accepts_code).
    if juego in ("clue_card", "bonus_cache") and stage_qr_payloads(node):
        return "qr"
    if "collectible" in fisico or "coleccionable" in fisico:
        return "coleccionable"
    return "minijuego"


def lleva_tiempo(node):
    """24/11: ¿tiene este nodo un reto con su propio tiempo (minijuego, QR, mapa mudo)? Un coleccionable o un punto de
    control sin juego no: «+1 nodo» del panel sólo deja apuntar el tiempo jugado en los que sí."""
    return isinstance(node, dict) and kind_del_nodo(node) in ("minijuego", "qr", "mapa_mudo")


#: Claves de la config de un nodo que llevan el código de respaldo en claro.
CLAVES_CON_CODIGO = (
    "answer",
    "rune",
    "code",
    "success_code",
    "fallback_code",
    "physical_fallback_code",
    "accepted_codes",
)


def hash_codigo_de_nodo(codigo, sal) -> str:
    """sha256(sal + ':' + código limpio). La MISMA función que el móvil
    (`sha256Hex` de utils/sha256.ts) para comprobar el código sin red.

    No es una defensa fuerte -un código corto se fuerza-, pero el código ya no
    se lee a ojo en el paquete de la misión ni en las herramientas del navegador.
    """
    texto = f"{sal or ''}:{_clean_code(codigo)}"
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def codigo_canonico(codigo) -> str:
    """Un código o respuesta escritos a mano, sin lo que el jugador no puede saber cómo va (auditoría 24/11).

    «Pórtico viejo», «portico-viejo» y «PORTICOVIEJO» son la misma respuesta: sin tildes (la Ñ queda N), sin espacios,
    guiones, puntos ni comillas, en mayúsculas. Con poca cobertura y sin el organizador cerca, una tilde dejaba al
    jugador delante del nodo sin poder seguir. La MISMA función que `codigoCanonico` del móvil (missionPack.ts).
    """
    texto = unicodedata.normalize("NFD", _clean_code(codigo))
    sin_tildes = "".join(letra for letra in texto if unicodedata.category(letra) != "Mn")
    return re.sub(r"[\s_.,;:'\"´`¡!¿?-]+", "", sin_tildes)


def sal_de_codigo(node_id) -> str:
    return f"{'' if node_id is None else node_id}:codigo"


def exito_para_el_jugador(node):
    """`success` del nodo sin los códigos en claro: `hash` + `salt` en su lugar.

    La condición interna de los minijuegos (`minigame_ok`) sigue tal cual: es la
    misma palabra para todos los nodos y el servidor no la acepta tecleada.
    """
    exito = node.get("success") if isinstance(node.get("success"), dict) else {}
    sal = sal_de_codigo(node.get("id"))
    condiciones = []
    for condicion in exito.get("conditions") or []:
        if not isinstance(condicion, dict):
            continue
        if condicion.get("kind") == "minigame_ok":
            condiciones.append(dict(condicion))
            continue
        valor = _clean_code(condicion.get("value"))
        if not valor:
            continue
        protegida = {"kind": condicion.get("kind"), "hash": hash_codigo_de_nodo(valor, sal), "salt": sal}
        # 24/11: y la forma canónica (sin tildes ni espacios), para aceptarla también sin red. Un móvil viejo la ignora.
        canonico = codigo_canonico(valor)
        if canonico and canonico != valor:
            protegida["hash_canonico"] = hash_codigo_de_nodo(canonico, sal)
        condiciones.append(protegida)
    return {**exito, "conditions": condiciones}


def _sin_codigos_en_claro(config):
    if not isinstance(config, dict):
        return config
    return {clave: valor for clave, valor in config.items() if clave not in CLAVES_CON_CODIGO}


def project_stage_for_player(raw_stage, include_runtime=False, fotos_por_url=False, completed=False, player_id=None):
    """Un nodo, tal y como lo recibe el móvil.

    ⚠️ `include_runtime` decide si va el contenido jugable —el minijuego, su
    configuración, el código que acepta— o sólo el título y las coordenadas.
    Sin él, un nodo no se puede jugar sin cobertura: no tiene ni juego que
    cargar ni código que aceptar. Cualquier sitio que guarde esto como paquete
    offline tiene que pedirlo con `include_runtime=True`.

    `completed` -si este jugador YA superó este nodo- decide si un nodo
    "mapa mudo" muestra su punto real o el círculo difuso. La comprobación de
    proximidad que de verdad completa el nodo (ver `game.py`/`anti_cheat.py`)
    lee siempre `node["location"]` -las coordenadas guardadas en el servidor-,
    nunca lo que este proyecta hacia el jugador, así que difuminar aquí no
    afecta a si el nodo se puede completar: sólo a qué ve el jugador ANTES de
    completarlo.

    `player_id` -quién pide el nodo- decide, SOLO para "cuenta_senales", qué
    UNA de las 2-5 preguntas que escribió el organizador le toca a este
    jugador (hash(player_id + node_id), estable entre recargas/offline) y
    sustituye la respuesta en claro por su hash salado: ver
    `project_cuenta_senales_for_player` en minigames.py. Sin `player_id` -p.ej.
    una llamada vieja o de test- se elige la pregunta 0 y NO se filtra la
    lista completa; por eso todo sitio que sirva el nodo a un jugador real
    tiene que pasar `player_id`.
    """
    node = raw_stage if isinstance(raw_stage, dict) and raw_stage.get("version") == 2 else normalize_stage(raw_stage)

    kind_real = kind_del_nodo(node)
    oculto = kind_real == "mapa_mudo" and not completed

    lat = node["location"]["lat"]
    lon = node["location"]["lon"]
    radius = node["location"]["radius_m"]

    if oculto:
        config_mm = _config_del_nodo(node)
        circulo = fuzzy_search_circle(node["id"], lat, lon, config_mm.get("search_radius_m"))
        lat, lon, radius = circulo["lat"], circulo["lon"], circulo["radius_m"]

    out = {
        "id": node["id"],
        "title": node["presentation"]["title"],
        "lat": lat,
        "lon": lon,
        "radius": radius,
        # Qué clase de nodo es, para dibujarlo: no revela contenido jugable.
        "kind": kind_del_nodo(node),
    }
    if kind_real == "mapa_mudo" and completed:
        # Ya jugado: se ve como un checkpoint normal, sin nada que ocultar.
        out["kind"] = "checkpoint"
    # 30/11: el cofre de la Cerradura de tres llaves se dibuja como cofre (2D y 3D). Sigue siendo «minijuego»: su reloj
    # arranca al teclear, como el «Comenzar» de los demás.
    if str(_config_del_nodo(node).get("game_id") or "").lower() == "cerradura_tres_llaves":
        out["juego_de_grupo"] = "cerradura"
    # 4/12: Semáforo de brazos y Contrabando (6/12: y Código partido, Rumbo compartido y Cadena de códigos): la misma
    # chapa de multijugador sobre el cubo de siempre.
    elif str(_config_del_nodo(node).get("game_id") or "").lower() in _JUEGOS_DE_GRUPO:
        out["juego_de_grupo"] = "grupo"

    if include_runtime:
        config_efectiva = _config_sen_duplicados(node)
        minigame_efectivo = _minigame_con_url_de_foto(node, fotos_por_url)

        # "Cuenta las señales": la config del editor y la del minijuego
        # traen las 2-5 preguntas CON su respuesta en claro (lo que escribió
        # el organizador). Nunca deben llegar así al móvil -ver
        # project_cuenta_senales_for_player en minigames.py-: se sustituyen
        # aquí, justo antes de salir hacia el jugador, por SOLO la pregunta
        # asignada a `player_id` y su respuesta ya hasheada.
        if str(_config_del_nodo(node).get("game_id") or "").lower() == "cuenta_senales":
            if isinstance(config_efectiva, dict):
                proyectada = project_cuenta_senales_for_player(config_efectiva, node["id"], player_id)
                config_efectiva = {**config_efectiva, **proyectada}
                config_efectiva.pop("questions", None)
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                proyectada_mg = project_cuenta_senales_for_player(minigame_efectivo["config"], node["id"], player_id)
                nuevo_mg_config = {**minigame_efectivo["config"], **proyectada_mg}
                nuevo_mg_config.pop("questions", None)
                minigame_efectivo = {**minigame_efectivo, "config": nuevo_mg_config}

        # "Trampa de palabras": el banco ENTERO de preguntas trampa (con su
        # índice correcto en claro) vive en la config del editor/minijuego,
        # igual que `questions` de cuenta_senales arriba. Se sustituye aquí,
        # justo antes de salir hacia el jugador, por SOLO las `n_rounds`
        # rondas que le tocan a `player_id`, cada una con su respuesta ya
        # hasheada (ver project_word_trap_for_player en minigames.py).
        if str(_config_del_nodo(node).get("game_id") or "").lower() == "trampa_palabras":
            if isinstance(config_efectiva, dict):
                proyectada_wt = project_word_trap_for_player(config_efectiva, node["id"], player_id)
                config_efectiva = {**config_efectiva, **proyectada_wt}
                config_efectiva.pop("questions", None)
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                proyectada_wt_mg = project_word_trap_for_player(
                    minigame_efectivo["config"], node["id"], player_id
                )
                nuevo_mg_config_wt = {**minigame_efectivo["config"], **proyectada_wt_mg}
                nuevo_mg_config_wt.pop("questions", None)
                minigame_efectivo = {**minigame_efectivo, "config": nuevo_mg_config_wt}

        # Mosaico: la respuesta de la pregunta final sale con hash, nunca en
        # claro (ver project_place_mosaic_for_player).
        if str(_config_del_nodo(node).get("game_id") or "").lower() == "place_mosaic":
            if isinstance(config_efectiva, dict):
                config_efectiva = {
                    **config_efectiva,
                    **project_place_mosaic_for_player(config_efectiva, node["id"]),
                }
                config_efectiva.pop("final_correct_index", None)
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                nuevo_mg_config_mo = {
                    **minigame_efectivo["config"],
                    **project_place_mosaic_for_player(minigame_efectivo["config"], node["id"]),
                }
                nuevo_mg_config_mo.pop("final_correct_index", None)
                minigame_efectivo = {**minigame_efectivo, "config": nuevo_mg_config_mo}

        # 28/11: Interrogatorio con casos del organizador: el culpable sale con hash, nunca en claro.
        if str(_config_del_nodo(node).get("game_id") or "").lower() == "interrogatorio":
            if isinstance(config_efectiva, dict):
                config_efectiva = {**config_efectiva, **project_interrogatorio_for_player(config_efectiva, node["id"])}
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                minigame_efectivo = {
                    **minigame_efectivo,
                    "config": {
                        **minigame_efectivo["config"],
                        **project_interrogatorio_for_player(minigame_efectivo["config"], node["id"]),
                    },
                }

        # 30/11: Cerradura de tres llaves: la cerradura de este jugador, los dueños de cada una y las semillas de SU
        # grupo (ver runtime/cerradura.py). Las de otros equipos no viajan.
        if str(_config_del_nodo(node).get("game_id") or "").lower() in _JUEGOS_DE_GRUPO:
            # 4/12: juegos de grupo ligeros: SU clave secreta y lo que le toca (ver runtime/grupo.py). Nada de los demás.
            from backend.app.runtime import grupo as _grupo

            if isinstance(config_efectiva, dict):
                config_efectiva = {**config_efectiva, **_grupo.proyectar(config_efectiva, node["id"], player_id, node)}
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                minigame_efectivo = {
                    **minigame_efectivo,
                    "config": {
                        **minigame_efectivo["config"],
                        **_grupo.proyectar(minigame_efectivo["config"], node["id"], player_id, node),
                    },
                }
        if str(_config_del_nodo(node).get("game_id") or "").lower() == "cerradura_tres_llaves":
            from backend.app.runtime import cerradura as _cerradura

            if isinstance(config_efectiva, dict):
                config_efectiva = {**config_efectiva, **_cerradura.proyectar(config_efectiva, node["id"], player_id)}
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                minigame_efectivo = {
                    **minigame_efectivo,
                    "config": {
                        **minigame_efectivo["config"],
                        **_cerradura.proyectar(minigame_efectivo["config"], node["id"], player_id),
                    },
                }

        # Simón y laberinto fijo: la semilla de serie era la misma para todo el
        # mundo (uno apuntaba el patrón y lo pasaba). Se cambia aquí, al salir
        # hacia el jugador, por una de ese nodo y ese jugador, salvo que el
        # organizador haya fijado una (ver project_seeds_for_player).
        if str(_config_del_nodo(node).get("game_id") or "").lower() in ("sequence_code", "tilt_maze", *JUEGOS_DE_LOGICA):
            if isinstance(config_efectiva, dict):
                config_efectiva = {
                    **config_efectiva,
                    **project_seeds_for_player({**_config_del_nodo(node), **config_efectiva}, node["id"], player_id),
                }
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                minigame_efectivo = {
                    **minigame_efectivo,
                    "config": {
                        **minigame_efectivo["config"],
                        **project_seeds_for_player(minigame_efectivo["config"], node["id"], player_id),
                    },
                }

        # "Mapa mudo" aún sin completar: el móvil no tiene el punto real, así
        # que se le da con qué comprobar la llegada (ver mapa_mudo_verificador).
        if oculto:
            verificador = mapa_mudo_verificador(node, lat, lon)
            if mapa_mudo_lleva_calor(_config_del_nodo(node)):
                verificador = {
                    **verificador,
                    "calor": mapa_mudo_calor(node, lat, lon, _config_del_nodo(node).get("search_radius_m")),
                }
            if isinstance(config_efectiva, dict):
                config_efectiva = {**config_efectiva, "arrival": verificador}
            if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
                minigame_efectivo = {
                    **minigame_efectivo,
                    "config": {**minigame_efectivo["config"], "arrival": verificador},
                }

        # Los códigos de finalización (respaldo/emergencia, runa) no salen en
        # claro: en `success.conditions` va su hash salado y de la config se
        # quitan las copias. El móvil compara el hash de lo que se teclea (ver
        # `stageAcceptsLocalCode` en offline/missionPack.ts).
        config_efectiva = _sin_codigos_en_claro(config_efectiva)
        if isinstance(minigame_efectivo, dict) and isinstance(minigame_efectivo.get("config"), dict):
            minigame_efectivo = {**minigame_efectivo, "config": _sin_codigos_en_claro(minigame_efectivo["config"])}

        out.update({
            "content": node["presentation"]["content"],
            "type": node["interaction"]["type"],
            "config": config_efectiva,
            "minigame": minigame_efectivo,
            "entry": node["entry"],
            "success": exito_para_el_jugador(node),
            "requirements": node.get("requirements", {"items": []}),
            "messages": node["messages"],
        })
        # El objeto de regalo del minijuego: el móvil lo mete en la mochila al
        # superarlo (también sin cobertura) y enseña su mensaje.
        if isinstance(node.get("reward"), dict):
            out["reward"] = dict(node["reward"])

    proyectado = preserve_physical_stage_fields(node, out)

    if include_runtime:
        escrito = _llano(out["content"]) not in _TEXTOS_DE_SERIE
        if kind_real == "coleccionable":
            # Aquí `content` es el «Mensaje al recoger»: sale al meter el objeto en la mochila, no antes.
            proyectado["content"] = sin_relleno(out["content"]) if escrito else ""
        else:
            historia = historia_del_nodo(proyectado.get("intro_body"), out["content"])
            if historia:
                proyectado["intro_body"] = historia
            if escrito:
                proyectado["content"] = ""

    if oculto:
        # `route_via`/`route_track` son el trazado que dobla la línea guía
        # HACIA el nodo -es decir, hacia el punto real-. `preserve_physical_stage_fields`
        # los copia siempre desde el nodo crudo; en un nodo "mapa mudo" activo
        # eso apuntaría al sitio exacto que se está ocultando, así que se
        # quitan de la proyección (el del SIGUIENTE nodo, que SALE de aquí, lo
        # recorta `recortar_tras_mapa_mudo`).
        proyectado.pop("route_via", None)
        proyectado.pop("route_track", None)

    # Auditoría 15/10/2026 (fase 1): el código impreso en la pegatina («SAGA_01»…) ya no sale en claro. Va su hash
    # salado, como los códigos de respaldo: el móvil compara el hash de lo que escanea SIN red, y el servidor lo
    # vuelve a comprobar (con la cercanía) al sincronizar. El panel de admin sigue viéndolo por su propia ruta.
    codigos_qr = stage_qr_payloads(raw_stage) or stage_qr_payloads(node)
    proyectado.pop("qr_payload", None)
    # La etiqueta y el texto de la tarjeta son para IMPRIMIRLA (llevan el código): el móvil no los usa.
    if isinstance(proyectado.get("physical_qr"), dict):
        proyectado["physical_qr"] = {
            k: v for k, v in proyectado["physical_qr"].items() if k not in ("payload", "label", "card_text")
        }
    # El nombre del objeto se queda, salvo que sea el propio código (el móvil cae entonces al título del nodo).
    sin_guiones = {re.sub(r"[\s_-]+", "", c) for c in codigos_qr}
    etiqueta = _clean_code(proyectado.get("physical_item_label"))
    if etiqueta and (etiqueta in codigos_qr or re.sub(r"[\s_-]+", "", etiqueta) in sin_guiones):
        proyectado.pop("physical_item_label", None)
    if isinstance(proyectado.get("config"), dict) and "qr_payload" in proyectado["config"]:
        proyectado["config"] = {k: v for k, v in proyectado["config"].items() if k != "qr_payload"}
    if codigos_qr:
        sal = sal_de_codigo(node["id"])
        # También sin espacios, guiones ni guiones bajos: el escáner perdonaba «saga bbbbbb» por «SAGA_BBBBBB».
        variantes = set(codigos_qr) | {re.sub(r"[\s_-]+", "", codigo) for codigo in codigos_qr}
        proyectado["qr_hashes"] = sorted({hash_codigo_de_nodo(codigo, sal) for codigo in variantes if codigo})

    return proyectado


def recortar_tras_mapa_mudo(proyectados):
    """El trazado que SALE de un mapa mudo sin encontrar empieza en el sitio secreto: se quita lo que cae en su círculo.

    Se cambia en la misma lista, ya proyectada y en el orden de la ruta. Lo usan el paquete del jugador y los dos sitios
    que calculan sus lotes de mapa: los tres tienen que ver los mismos puntos.
    """
    from backend.app.runtime.anti_cheat import haversine_m  # aquí: anti_cheat importa este módulo

    for antes, nodo in zip(proyectados, proyectados[1:]):
        if antes.get("kind") != "mapa_mudo":
            continue
        for clave in ("route_track", "route_via"):
            if clave not in nodo:
                continue
            puntos = [[lat, lon] for lat, lon in _puntos_de(nodo[clave])]
            dentro = [
                i for i, (lat, lon) in enumerate(puntos)
                if haversine_m(antes["lat"], antes["lon"], lat, lon) <= antes["radius"]
            ]
            nodo[clave] = puntos[dentro[-1] + 1:] if dentro else puntos
    return proyectados


def stage_accepts_code(raw_stage, code, manual=False):
    """¿Este código supera el nodo?

    `manual` marca que viene de una casilla escrita a mano —el código de
    respaldo—, no de un minijuego ganado. Importa porque el motor añade a todos
    los nodos una condición interna con la que los minijuegos avisan de que se
    han superado. Esa palabra la acepta CUALQUIER nodo: escrita en la casilla de
    respaldo saltaba el que fuera, sin los dos minutos de penalización y sin
    jugar. Desde una casilla de texto ya no vale.
    """
    node = raw_stage if isinstance(raw_stage, dict) and raw_stage.get("version") == 2 else normalize_stage(raw_stage)
    enviado = _clean_code(code)

    if not enviado:
        return False

    # 25/10 (auditoría): un nodo QR se supera escaneando su pegatina (o con su código de respaldo), nunca con el aviso
    # de los minijuegos: `{"code": "OK"}` desde la consola saltaba la pegatina. Checkpoint, coleccionable y minijuego
    # sí lo mandan de verdad (el móvil completa así llegar, recoger y ganar).
    sin_aviso = manual or kind_del_nodo(raw_stage if isinstance(raw_stage, dict) else node) == "qr"
    for condicion in node["success"]["conditions"]:
        if sin_aviso and condicion.get("kind") == "minigame_ok":
            continue
        esperado = _clean_code(condicion.get("value"))
        if esperado and enviado == esperado:
            return True
        # 24/11: una respuesta o un código de respaldo con otra tilde u otros espacios es la misma (ver la función).
        canonico = codigo_canonico(esperado)
        if canonico and codigo_canonico(enviado) == canonico:
            return True

    # El código impreso en la pegatina ES el código del nodo. Sin esto, escanear
    # el QR correcto guardaba el objeto pero no completaba el nodo, y teclear
    # "SAGA_01" como respaldo tampoco valía.
    # 19/10 (revisión): con las mismas variantes que lleva el móvil (`qr_hashes`: sin espacios, guiones ni guiones
    # bajos). Antes aquí se comparaba exacto: sin cobertura el móvil daba por bueno «SAGA01» para «SAGA_01» y al subir se
    # rechazaba para siempre.
    def _plano(c):
        return re.sub(r"[\s_-]+", "", c)

    for esperado in stage_qr_payloads(raw_stage):
        if esperado and (enviado == esperado or _plano(enviado) == _plano(esperado)):
            return True

    return False


def es_aviso_de_minijuego(raw_stage, code):
    """¿`code` supera el nodo SÓLO por ser el aviso interno de los minijuegos («OK»)?

    Es decir: vale como aviso y no valdría tecleado (ni es la pegatina ni el código de respaldo).
    """
    return stage_accepts_code(raw_stage, code) and not stage_accepts_code(raw_stage, code, manual=True)


def es_codigo_de_respaldo(raw_stage, code):
    """¿`code` supera el nodo sólo por ser su código de respaldo (no el aviso de un juego ni la pegatina QR)?

    25/10 (auditoría): la penalización del respaldo dependía de que el móvil mandase `manual: true`; con
    `manual: false` el mismo código salía gratis. Lo decide el servidor: si lo que llega es el respaldo, se cobra.
    """
    enviado = _clean_code(code)
    if not enviado or enviado == _clean_code(MINIGAME_OK_CODE):
        return False
    plano = re.sub(r"[\s_-]+", "", enviado)
    if any(q and (enviado == q or plano == re.sub(r"[\s_-]+", "", q)) for q in stage_qr_payloads(raw_stage)):
        return False
    return stage_accepts_code(raw_stage, code, manual=True)


def stage_qr_payloads(raw_stage):
    """Códigos impresos en las pegatinas QR de un nodo.

    Se miran tres sitios porque el editor los ha ido guardando en sitios
    distintos según la versión, y los nodos viejos siguen ahí.
    """
    if not isinstance(raw_stage, dict):
        return []

    valores = [raw_stage.get("qr_payload")]

    config = raw_stage.get("config")
    if isinstance(config, dict):
        valores.append(config.get("qr_payload"))

    fisico = raw_stage.get("physical_qr")
    if isinstance(fisico, dict):
        valores.append(fisico.get("payload"))

    return [_clean_code(valor) for valor in valores if valor]
