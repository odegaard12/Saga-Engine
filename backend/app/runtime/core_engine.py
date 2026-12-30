import math
import re
import time
from backend.app.runtime.game_registry import TYPE_ALIASES
from backend.app.runtime.minigames import (
    SUPPORTED_MINIGAME_TYPES,
    _as_str,
    _as_bool,
    _as_float,
    _as_radius,
    _clean_code,
    alias_de_juego,
    normalize_minigame_config,
    validate_minigame_config,
)

MINIGAME_OK_CODE = "OK"

SAGA_PHYSICAL_STAGE_FIELDS = (
    "physical_node_kind",
    "physical_item_kind",
    "physical_item_id",
    "physical_item_label",
    "qr_payload",
    "physical_qr",
    "is_map_collectible",
    "intro_title",
    "intro_body",
    "route_via",
    "route_track",
    "physical_item_quantity",
    "physical_icon",
    "icon",
)

def _positive_int(value, default=1):
    try:
        parsed = int(value)
        if parsed > 0:
            return parsed
    except (ValueError, TypeError, OverflowError):
        # OverflowError: int(float("inf")). Una cantidad absurda en una mochila
        # subida por el móvil tumbaba /api/advance con un 500.
        pass
    return default

def _normalize_item_requirement(raw):
    """Rellena las claves que quien consume el requisito da por hechas.

    Antes esta función devolvía tal cual el primer elemento de
    requirements.items. Un nodo cuyo requisito se escribiera sin "consume" —lo
    normal si lo genera una herramienta o se edita a mano— hacía que
    evaluate_stage_item_requirement reventara con KeyError: 'consume', y
    /api/advance respondía 500. El jugador no veía ningún error: el cliente
    caía a su copia local, daba el nodo por bueno y la partida avanzaba sólo en
    el móvil, mientras el servidor lo dejaba en el nodo anterior.
    """
    item_id = str(raw.get("item_id") or raw.get("required_item_id") or "").strip()
    if not item_id:
        return None

    return {
        "item_id": item_id,
        "quantity": _positive_int(raw.get("quantity") or raw.get("required_item_quantity"), 1),
        "consume": bool(raw.get("consume") or raw.get("required_item_consume") or False),
        "label": str(raw.get("label") or raw.get("required_item_label") or item_id).strip(),
    }

#: Radio máximo de un nodo con entrada por GPS (metros). El panel usa el mismo.
RADIO_MAXIMO_M = 1000


#: Tope de unidades de un premio: la cantidad la escribe el organizador a mano
#: y un dedo de más no puede meter 1 000 gemas en la mochila de nadie.
MAX_UNIDADES_DE_PREMIO = 99
#: El mensaje de un objeto. El mismo tope en el móvil (offline/inventory.ts) y en las casillas del panel.
MAX_MENSAJE_DE_OBJETO = 1000
#: Lo que ponía el panel solo al crear el objeto.
_RELLENO_DE_OBJETO = re.compile(r"Misión: Recoge .+ en esta ubicación real\.|¡Has recibido(?:: .+| un objeto)!")


def read_stage_reward(raw_stage):
    """El objeto de regalo que entrega un minijuego al superarlo, o None.

    El editor deja poner un premio a cualquier minijuego («¿Entrega algún
    objeto de regalo al superar el juego?»: `reward_item_id/_label/_quantity` y
    `reward_message` en la config), y la validación de la ruta lo cuenta como
    entregado. Pero nadie lo entregaba: el normalizador del minijuego lo tiraba
    y ni el móvil ni el servidor lo leían. Un nodo posterior que pidiera ese
    objeto dejaba la ruta imposible.

    Se lee del nodo CRUDO -config del editor, config del minijuego y nivel de
    nodo-, porque `normalize_minigame_config` no lo conserva. Un coleccionable
    no tiene premio aparte: lo que entrega ya es su `physical_item_id` (el
    editor le pone el mismo id en `reward_item_id`), y contarlo dos veces le
    daría dos unidades.
    """
    if not isinstance(raw_stage, dict):
        return None

    cfg = raw_stage.get("config") if isinstance(raw_stage.get("config"), dict) else {}
    minijuego = raw_stage.get("minigame") if isinstance(raw_stage.get("minigame"), dict) else {}
    cfg_mg = minijuego.get("config") if isinstance(minijuego.get("config"), dict) else {}
    # Normalizado previo: ya trae el bloque hecho.
    previo = raw_stage.get("reward") if isinstance(raw_stage.get("reward"), dict) else {}

    def leer(clave):
        for fuente in (cfg, cfg_mg, raw_stage):
            valor = fuente.get(clave)
            if valor not in (None, ""):
                return valor
        return None

    item_id = _as_str(leer("reward_item_id") or previo.get("item_id")).strip()[:120]
    if not item_id:
        return None

    # Coleccionable de mapa / QR: el objeto ya se entrega por su propio camino.
    fisico = _as_str(raw_stage.get("physical_item_id") or cfg.get("physical_item_id")).strip()
    game_id = _as_str(cfg.get("game_id") or cfg_mg.get("game_id")).strip().lower()
    clase = _as_str(raw_stage.get("physical_node_kind") or raw_stage.get("physical_item_kind")).strip().lower()
    if (
        _as_bool(raw_stage.get("is_map_collectible"))
        or _as_bool(cfg.get("is_map_collectible"))
        or game_id == "qr_collectible"
        or (fisico and fisico == item_id)
        or (clase == "collectible" and fisico)
    ):
        return None

    cantidad = _positive_int(leer("reward_item_quantity") or previo.get("quantity"), 1)
    return {
        "item_id": item_id,
        "label": _as_str(leer("reward_item_label") or previo.get("label") or item_id).strip()[:160],
        "quantity": min(MAX_UNIDADES_DE_PREMIO, cantidad),
        "message": sin_relleno(leer("reward_message") or previo.get("message"))[:MAX_MENSAJE_DE_OBJETO],
    }


def sin_relleno(texto):
    """El mensaje de un objeto, o "" si es el que ponía el panel solo al crearlo (no lo ha escrito el organizador)."""
    limpio = _as_str(texto).strip()
    return "" if _RELLENO_DE_OBJETO.fullmatch(limpio) else limpio


def reward_grant_id(node_id):
    """La clave de UNA entrega de premio: un nodo, una vez por jugador.

    Viaja en el evento del servidor y en el del móvil; la mochila cuenta una
    sola vez cada clave, así que da igual cuántas veces llegue.
    """
    return f"reward:{_as_str(node_id).strip()}"


def use_grant_id(node_id):
    """La clave del objeto que GASTA un nodo al superarlo: un nodo, una vez por jugador.

    Auditoría 23/10: el gasto se anotaba sin clave antes de guardar el nivel. Si
    una escritura de después fallaba y el móvil reintentaba, el objeto ya no
    estaba y el reintento daba `missing_required_item`. Con la clave, la mochila
    cuenta el gasto una sola vez y el reintento sabe que ya está pagado.
    """
    return f"use:{_as_str(node_id).strip()}"


def read_stage_item_requirement(raw_stage):
    req = raw_stage.get("requirements")
    if isinstance(req, dict):
        items = req.get("items")
        if isinstance(items, list) and items and isinstance(items[0], dict):
            normalized = _normalize_item_requirement(items[0])
            if normalized:
                return normalized

    config = raw_stage.get("config", {}) if isinstance(raw_stage.get("config"), dict) else {}
    req_item = raw_stage.get("required_item_id") or raw_stage.get("requiredItemId") or config.get("required_item_id")
    if req_item:
        return {
            "item_id": str(req_item).strip(),
            "quantity": _positive_int(raw_stage.get("required_item_quantity") or config.get("required_item_quantity"), 1),
            "consume": bool(raw_stage.get("consume_required_item", False) or config.get("required_item_consume", False)),
            "label": str(raw_stage.get("required_item_label") or config.get("required_item_label") or req_item).strip()
        }
    return None

def _build_success_conditions(raw):
    conditions = [{"kind": "minigame_ok", "value": MINIGAME_OK_CODE}]

    # Read fallback/manual code from all aliases the admin may use
    cfg = raw.get("config") if isinstance(raw.get("config"), dict) else {}
    accepted_code = None
    if isinstance(cfg.get("accepted_codes"), list) and cfg.get("accepted_codes"):
        accepted_code = cfg["accepted_codes"][0]

    manual_code = _clean_code(
        raw.get("answer")
        or raw.get("success_code")
        or raw.get("fallback_code")
        or raw.get("physical_fallback_code")
        or cfg.get("success_code")
        or cfg.get("fallback_code")
        or accepted_code
    )
    rune = _clean_code(raw.get("rune"))

    # El «Código de emergencia» del editor vive en `config.success_code`. Un nodo
    # viejo con `answer` a nivel de nodo lo tapaba: `answer` iba primero en la
    # cadena de arriba, así que el código que el organizador veía y cambiaba en
    # el editor no lo aceptaba nadie (caza de fallos A5). El móvil ya acepta los
    # dos (`stageAcceptsLocalCode` mira `config.success_code` además de las
    # condiciones); el servidor tiene que aceptar lo mismo, o el mismo código
    # valdría sin cobertura y no con ella.
    editor_code = _clean_code(cfg.get("success_code"))

    # 28/12: el aviso interno de «superado» no vale como código de respaldo. El panel lo ponía de serie en los
    # coleccionables de mapa y cualquiera los pasaba escribiéndolo, sin llegar.
    if manual_code and manual_code != MINIGAME_OK_CODE:
        conditions.append({"kind": "answer", "value": manual_code})
    if editor_code and editor_code not in (manual_code, MINIGAME_OK_CODE):
        conditions.append({"kind": "answer", "value": editor_code})
    if rune:
        conditions.append({"kind": "rune", "value": rune})

    return conditions

def preserve_physical_stage_fields(raw_stage, node):
    if not isinstance(raw_stage, dict) or not isinstance(node, dict):
        return node

    for key in SAGA_PHYSICAL_STAGE_FIELDS:
        if key in raw_stage:
            node[key] = raw_stage[key]

    return node

def normalize_stage(raw):
    raw = raw or {}

    cfg = raw.get("config")
    if not isinstance(cfg, dict):
        cfg = {}

    raw_entry = raw.get("entry")
    if not isinstance(raw_entry, dict):
        raw_entry = {}

    raw_messages = raw.get("messages")
    if not isinstance(raw_messages, dict):
        raw_messages = {}

    raw_debug = raw.get("debug")
    if not isinstance(raw_debug, dict):
        raw_debug = {}

    entry_mode = _as_str(
        raw_entry.get("mode") or raw.get("entry_mode") or "gps"
    ).strip().lower() or "gps"

    require_proximity = _as_bool(
        raw_entry.get("require_proximity", raw.get("require_proximity")),
        default=(entry_mode != "free")
    )

    raw_minigame = raw.get("minigame")
    if not isinstance(raw_minigame, dict):
        raw_minigame = {}

    raw_interaction_type = _as_str(
        raw_minigame.get("type") or raw.get("type")
    ).strip().lower()

    # Alias de tipos viejos -> familia técnica: declarativos, en el registro
    # (`type_aliases` de shared/game_registry.json). Si el nodo no trae game_id
    # se le fija el del alias. Es lo que antes eran tres ramas escritas a mano
    # (sequence_code/place_mosaic/tilt_maze/qr_collectible, checkpoint y
    # mapa_mudo, este último sólo para nodos viejos que guardasen "mapa_mudo"
    # como `type` a pelo: el editor moderno guarda signal_hunt + game_id).
    alias = TYPE_ALIASES.get(raw_interaction_type)
    if alias:
        if isinstance(cfg, dict) and not cfg.get("game_id"):
            cfg["game_id"] = alias["game_id"]
        raw_interaction_type = alias["type"]

    interaction_type_fallback_reason = ""
    if not raw_interaction_type:
        interaction_type = "signal_hunt"
        interaction_type_fallback_reason = "missing_minigame_type"
    elif raw_interaction_type not in SUPPORTED_MINIGAME_TYPES:
        interaction_type = "signal_hunt"
        interaction_type_fallback_reason = f"unsupported_minigame_type:{raw_interaction_type}"
    else:
        interaction_type = raw_interaction_type

    raw_minigame_config = raw_minigame.get("config")
    if not isinstance(raw_minigame_config, dict):
        raw_minigame_config = None

    # `cfg` (stage.config) es lo que el editor guiado edita de verdad -cada
    # `onPatch({ config: ... })` de AdminGameEditor.tsx escribe ahí-, pero
    # `stage.minigame.config` es una copia que se queda congelada desde que
    # se eligió el tipo de juego: ningún `onPatch` la vuelve a tocar. Antes
    # esta función prefería `raw_minigame_config` entero cuando existía, así
    # que un campo nuevo -`clue_text`/`search_radius_m`/`hot_cold_hint` de
    # "mapa mudo", pero también cualquier ajuste posterior de otro juego- se
    # guardaba en `cfg` y se veía en el editor, pero el jugador nunca lo
    # recibía: se perdía en cuanto esta función normalizaba con la copia
    # vieja. `cfg` gana campo a campo sobre `raw_minigame_config` -nunca al
    # revés-, así que sigue sirviendo de base para lo que `cfg` no traiga.
    merged_minigame_config = None
    if raw_minigame_config is not None or cfg:
        merged_minigame_config = dict(raw_minigame_config or {})
        merged_minigame_config.update(cfg)

    # 15/11: «Pulso de hierro» guardado se sirve como Simón (ver alias_de_juego); el dato guardado no se toca.
    interaction_type, merged_minigame_config = alias_de_juego(interaction_type, merged_minigame_config)
    interaction_config = normalize_minigame_config(
        interaction_type,
        merged_minigame_config
    )

    item_requirement = read_stage_item_requirement(raw)

    node = {
        "id": raw.get("id"),
        "version": 2,
        "enabled": _as_bool(raw.get("enabled", True), True),
        "presentation": {
            "title": _as_str(raw.get("title")).strip(),
            "content": _as_str(raw.get("content")).strip(),
        },
        "location": {
            "lat": _as_float(raw.get("lat")),
            "lon": _as_float(raw.get("lon")),
            "radius_m": _as_radius(raw.get("radius", 0), 0),
        },
        "entry": {
            "mode": entry_mode,
            "require_proximity": require_proximity,
            "allow_debug_bypass": _as_bool(
                raw_entry.get("allow_debug_bypass", raw.get("allow_debug_bypass")),
                True
            ),
            "allow_manual_fallback_without_gps": _as_bool(
                raw_entry.get(
                    "allow_manual_fallback_without_gps",
                    raw.get("allow_manual_fallback_without_gps")
                ),
                True
            ),
        },
        "interaction": {
            "type": interaction_type,
            "config": interaction_config,
        },
        "success": {
            "mode": "any_of",
            "conditions": _build_success_conditions(raw),
            "case_sensitive": False,
        },
        "requirements": {
            "items": [item_requirement] if item_requirement else [],
        },
        "messages": {
            "locked": _as_str(
                raw_messages.get("locked") or raw.get("locked_message")
            ).strip(),
            "gps_unavailable": _as_str(
                raw_messages.get("gps_unavailable") or raw.get("gps_unavailable_message")
            ).strip(),
            "hint": _as_str(
                raw_messages.get("hint") or raw.get("hint")
            ).strip(),
        },
        "debug": {
            "force_unlock": _as_bool(
                raw_debug.get("force_unlock", raw.get("force_unlock")),
                False
            ),
            "raw_interaction_type": raw_interaction_type,
            "interaction_type_fallback_reason": interaction_type_fallback_reason,
        },
    }

    premio = read_stage_reward(raw)
    if premio:
        node["reward"] = premio

    return preserve_physical_stage_fields(raw, node)

def stage_has_manual_fallback(node):
    for condition in node["success"]["conditions"]:
        if condition.get("kind") in {"answer", "rune"} and _clean_code(condition.get("value")):
            return True
    return False

def evaluate_entry(node, distance_m=None, gps_available=True, debug_enabled=False):
    entry = node.get("entry") or {}
    debug = node.get("debug") or {}
    location = node.get("location") or {}

    if not node.get("enabled", True):
        return {
            "can_enter": False,
            "can_submit_manual_code": False,
            "reason": "disabled",
        }

    if debug_enabled and (entry.get("allow_debug_bypass") or debug.get("force_unlock")):
        return {
            "can_enter": True,
            "can_submit_manual_code": True,
            "reason": "debug_bypass",
        }

    require_proximity = bool(entry.get("require_proximity", True))
    mode = _as_str(entry.get("mode") or "gps").strip().lower()

    if mode == "free" or not require_proximity:
        return {
            "can_enter": True,
            "can_submit_manual_code": True,
            "reason": "free_entry",
        }

    if not gps_available:
        # Always allow manual code entry when GPS fails if the node has a code configured.
        # The `allow_manual_fallback_without_gps` flag defaults to True (see normalize_stage),
        # so this now reliably shows the code input to players with no GPS.
        return {
            "can_enter": False,
            "can_submit_manual_code": stage_has_manual_fallback(node),
            "reason": "gps_unavailable",
        }

    if distance_m is None:
        return {
            "can_enter": False,
            "can_submit_manual_code": stage_has_manual_fallback(node),
            "reason": "distance_unknown",
        }

    radius = location.get("radius_m") or 0
    if distance_m <= radius:
        return {
            "can_enter": True,
            "can_submit_manual_code": True,
            "reason": "within_radius",
        }

    return {
        "can_enter": False,
        "can_submit_manual_code": stage_has_manual_fallback(node),
        "reason": "out_of_range",
    }

def validate_stage(raw_stage, idx=None):
    node = normalize_stage(raw_stage)
    errors = []

    def add(field, detail):
        errors.append({
            "index": idx,
            "field": field,
            "detail": detail,
        })

    title = node["presentation"]["title"]
    if not title:
        add("title", "title is required")

    raw_minigame_for_type = raw_stage.get("minigame") if isinstance(raw_stage, dict) else {}
    if not isinstance(raw_minigame_for_type, dict):
        raw_minigame_for_type = {}

    raw_type_for_validation = _as_str(
        raw_minigame_for_type.get("type") or raw_stage.get("type")
    ).strip().lower()

    if not raw_type_for_validation:
        add("type", "minigame type is required")
    elif raw_type_for_validation not in SUPPORTED_MINIGAME_TYPES:
        add("type", f"unsupported minigame type: {raw_type_for_validation}")

    raw_minigame = raw_stage.get("minigame") if isinstance(raw_stage, dict) else {}
    if not isinstance(raw_minigame, dict):
        raw_minigame = {}

    raw_config = raw_minigame.get("config") if isinstance(raw_minigame.get("config"), dict) else (
        raw_stage.get("config") if isinstance(raw_stage, dict) else {}
    )
    if raw_config is not None and not isinstance(raw_config, dict):
        add("config", "config must be an object")
        raw_config = {}

    for field, detail in validate_minigame_config(node["interaction"]["type"], raw_config):
        add(field, detail)

    entry_mode = node["entry"]["mode"]
    if entry_mode not in {"gps", "free", "qr"}:
        add("entry.mode", f"unsupported entry mode: {entry_mode}")

    location = node["location"]
    # 13/11 (auditoría): NaN/inf o fuera de rango pasaban todas las comprobaciones (NaN <= 0 y NaN > 1000 son falsos)
    # y el nodo no se abría nunca por GPS. Sólo al guardar: al cargar, `normalize_stage` no valida.
    for campo, valor, limite in (("lat", location["lat"], 90), ("lon", location["lon"], 180)):
        if valor is not None and not (math.isfinite(valor) and -limite <= valor <= limite):
            add(campo, f"{campo} must be a finite number between -{limite} and {limite}")
    if location["radius_m"] is not None and not math.isfinite(location["radius_m"]):
        add("radius", "radius must be a finite number")
    if node["entry"]["mode"] == "gps" and node["entry"]["require_proximity"]:
        if location["lat"] is None:
            add("lat", "lat is required for gps entry")
        if location["lon"] is None:
            add("lon", "lon is required for gps entry")
        if location["radius_m"] is None or location["radius_m"] <= 0:
            add("radius", "radius must be > 0 for gps entry")
        elif location["radius_m"] > RADIO_MAXIMO_M:
            # Un radio de 50 km (un cero de más en el panel) abría el nodo desde
            # casa: el servidor no ponía tope (auditoría GPS P2).
            add("radius", f"radius must be <= {RADIO_MAXIMO_M} m for gps entry")

    conditions = node["success"]["conditions"]
    if not isinstance(conditions, list) or not conditions:
        add("success.conditions", "at least one success condition is required")

    for i, condition in enumerate(conditions):
        kind = _as_str(condition.get("kind")).strip()
        value = _clean_code(condition.get("value"))

        if kind not in {"minigame_ok", "answer", "rune"}:
            add(f"success.conditions[{i}].kind", f"unsupported success condition kind: {kind}")
        if not value:
            add(f"success.conditions[{i}].value", "success condition value is required")

    return errors
