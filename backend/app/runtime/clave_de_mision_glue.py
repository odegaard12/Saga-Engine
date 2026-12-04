"""Clave de la misión (cookie y bloqueo por intentos): el estado vive en `main`.

Sacado de `main.py` sin cambiar comportamiento. Todo lo que estas funciones usan
de `main` se pide como `main.NOMBRE` en el momento de la llamada (igual que hacen
los routers), de modo que lo que un test o el arranque cambie en `main` --rutas de
fichero, funciones sustituidas-- sigue mandando. `main` re-exporta estos nombres.
"""
from fastapi import Request, Response
from backend.app.security.peticiones import es_https as _es_https
import hashlib
import hmac
import re
import secrets
import time


def load_mission_auth():
    import main
    data = main.load_document(main.MISSION_AUTH_DB, "mission_auth", {})
    return data if isinstance(data, dict) else {}


def save_mission_auth(data):
    import main
    main.save_document(main.MISSION_AUTH_DB, "mission_auth", data if isinstance(data, dict) else {})


def mission_gate_enabled():
    import main
    auth = main.load_mission_auth()
    return bool(auth.get("password_hash") and auth.get("salt"))


def huella_de_clave_de_mision():
    """04/12: 12 cifras que cambian cuando cambia la clave ('' sin clave). Para que el panel sepa si el enlace de
    invitación que recuerda sigue valiendo. Sale del hash con su sal (sha256 encima): no deja adivinar la clave."""
    import main
    auth = main.load_mission_auth()
    if not (auth.get("password_hash") and auth.get("salt")):
        return ""
    return hashlib.sha256(f"{auth['salt']}:{auth['password_hash']}".encode()).hexdigest()[:12]


def set_mission_password(password):
    """Cambia la clave de misión. Cadena vacía = quita la puerta."""
    import main
    value = str(password or "").strip()
    if not value:
        main.save_mission_auth({})
        return False
    hashed = main.admin_auth_security.hash_password(value)
    main.save_mission_auth(
        {
            "salt": hashed["salt"],
            "password_hash": hashed["password_hash"],
            "iterations": hashed["iterations"],
            # 04/12: la misma clave sin mayúsculas ni espacios, para aceptarla tecleada en MAYÚSCULAS o por grupos.
            "hash_normalizado": _pbkdf2(clave_normalizada(value), hashed["salt"], hashed["iterations"]),
            # Clave nueva: no existe ninguna cookie del formato viejo para ella.
            "formato_viejo_hasta": 0,
        }
    )
    return True


def ensure_mission_auth():
    """Semilla desde el entorno la primera vez; después manda el panel.

    Con `SAGA_CLAVE_TEMPORAL` (auditoría 15/10) manda el entorno en cada arranque: si la guardada no es esa, se
    cambia (y caen las sesiones viejas, que van atadas al hash).
    """
    import main
    temporal = getattr(main, "CLAVE_TEMPORAL", "")
    if temporal:
        if not (main.mission_gate_enabled() and main.check_mission_password(temporal)):
            main.set_mission_password(temporal)
            print("[INFO] Mission password set from SAGA_CLAVE_TEMPORAL.")
    elif main.MISSION_PASS and not main.mission_gate_enabled():
        main.set_mission_password(main.MISSION_PASS)
        print("[INFO] Mission password initialized from MISSION_PASS.")
    # 11/11: una clave puesta ANTES de que la cookie llevase fecha tiene cookies del formato viejo en los móviles.
    # Siguen valiendo un plazo (lo que duraban en el navegador) para no echar a nadie a mitad de partida; cada
    # petición las cambia por una con fecha, y pasado el plazo la vieja ya no entra.
    auth = main.load_mission_auth()
    if auth.get("password_hash") and "formato_viejo_hasta" not in auth:
        auth["formato_viejo_hasta"] = int(time.time()) + main.MISSION_COOKIE_TTL_SECONDS
        main.save_mission_auth(auth)


def _firma_de_mision(texto):
    import main
    auth = main.load_mission_auth()
    rotacion = str(auth.get("password_hash") or "sin-clave")
    return hmac.new(
        main.get_session_signing_secret().encode("utf-8"),
        ("mission-ok:" + rotacion + texto).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _mission_cookie_value(emitida=None):
    """Marcador firmado: `<emitida>.<firma>`. No lleva la contraseña; va atado al hash de la clave actual (cambiarla
    en el panel invalida las cookies antiguas) y a la hora en que se emitió.

    11/11 (auditoría): antes era un valor fijo, igual para todos, y las «24 h» eran sólo el `max_age` del
    navegador: quien copiase el valor una vez entraba para siempre. Ahora la fecha va firmada dentro y el servidor
    rechaza la cookie pasado el plazo (`mission_cookie_valida`); cada petición válida la renueva, como antes.
    """
    emitida = int(time.time() if emitida is None else emitida)
    return "%d.%s" % (emitida, _firma_de_mision(":%d" % emitida))


def _iguales(a, b):
    # En bytes: con un `str` fuera del ASCII `compare_digest` lanza TypeError.
    return hmac.compare_digest(a.encode("utf-8", "replace"), b.encode("utf-8"))


def mission_cookie_valida(raw, now=None) -> bool:
    """La cookie es nuestra, de la clave actual y no ha pasado su plazo."""
    import main
    raw = str(raw or "")
    if not raw:
        return False
    now = time.time() if now is None else now
    emitida, punto, firma = raw.partition(".")
    if not punto:
        # Formato viejo (sin fecha): sólo durante el plazo de gracia que abre `ensure_mission_auth`.
        hasta = main.load_mission_auth().get("formato_viejo_hasta") or 0
        return now < hasta and _iguales(raw, _firma_de_mision(""))
    if not (emitida.isascii() and emitida.isdigit() and len(emitida) <= 12):
        return False
    edad = now - int(emitida)
    # 5 min de margen por si los dos servidores no van a la misma hora.
    if not (-300 <= edad <= main.MISSION_COOKIE_TTL_SECONDS):
        return False
    return _iguales(firma, _firma_de_mision(":%d" % int(emitida)))


def mission_unlocked(request: Request) -> bool:
    import main
    if not main.mission_gate_enabled():
        return True
    return mission_cookie_valida(request.cookies.get(main.MISSION_COOKIE))


def require_mission_unlocked(request: Request):
    import main
    if not main.mission_unlocked(request):
        raise main.HTTPException(status_code=403, detail="mission locked")


def clave_normalizada(texto) -> str:
    """04/12 (decisión del organizador): la clave de misión no distingue mayúsculas ni espacios."""
    return "".join(str(texto or "").split()).casefold()


def _pbkdf2(texto, salt, iteraciones) -> str:
    return hashlib.pbkdf2_hmac("sha256", str(texto).encode("utf-8"), str(salt).encode("utf-8"), int(iteraciones or 200000)).hex()


def check_mission_password(password) -> bool:
    """La clave tal cual o, normalizada (`clave_normalizada`), contra `hash_normalizado`. Una clave guardada antes de
    que existiera ese hash se acepta tal cual o con sus letras todas en mayúsculas o en minúsculas, y al acertar se le
    añade el hash normalizado (ya se conoce la clave). Siempre UN intento: el móvil no prueba variantes."""
    import main
    auth = main.load_mission_auth()
    salt = auth.get("salt")
    expected = auth.get("password_hash")
    if not salt or not expected:
        return True  # puerta desactivada
    # Sin espacios de los lados: `set_mission_password` guarda la clave ya recortada
    # y un móvil que añade un espacio al autocompletar no debe dejar a nadie fuera.
    candidate = str(password or "").strip()
    if not candidate:
        return False
    vueltas = auth.get("iterations") or 200000
    if hmac.compare_digest(_pbkdf2(candidate, salt, vueltas), str(expected)):
        if not auth.get("hash_normalizado"):
            main.save_mission_auth({**auth, "hash_normalizado": _pbkdf2(clave_normalizada(candidate), salt, vueltas)})
        return True
    normalizado = auth.get("hash_normalizado")
    if normalizado:
        return hmac.compare_digest(_pbkdf2(clave_normalizada(candidate), salt, vueltas), str(normalizado))
    for variante in {candidate.upper(), candidate.lower()} - {candidate}:
        if hmac.compare_digest(_pbkdf2(variante, salt, vueltas), str(expected)):
            main.save_mission_auth({**auth, "hash_normalizado": _pbkdf2(clave_normalizada(variante), salt, vueltas)})
            return True
    return False


def set_mission_cookie(response: Response, request: Request, valor=None):
    """`valor`: la cookie ya calculada (el middleware la saca en un hilo, sin
    volver a leer la clave desde el bucle de eventos)."""
    import main
    response.set_cookie(
        main.MISSION_COOKIE,
        valor or main._mission_cookie_value(),
        max_age=main.MISSION_COOKIE_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=_es_https(request),
        path="/",
    )


def clear_mission_cookie(response: Response, request: Request):
    import main
    response.delete_cookie(
        main.MISSION_COOKIE,
        path="/",
        secure=_es_https(request),
        httponly=True,
        samesite="lax",
    )


def mission_unlock_lock_remaining_seconds(ip, now=None):
    import main
    return main.admin_auth_security.get_admin_lock_remaining_seconds(
        main.MISSION_UNLOCK_ATTEMPTS,
        ip,
        window_seconds=main.MISSION_UNLOCK_WINDOW_SECONDS,
        now=now,
    )


def register_mission_unlock_failure(ip, now=None):
    import main
    return main.admin_auth_security.register_admin_login_failure(
        main.MISSION_UNLOCK_ATTEMPTS,
        ip,
        max_attempts=main.MISSION_UNLOCK_MAX_ATTEMPTS,
        window_seconds=main.MISSION_UNLOCK_WINDOW_SECONDS,
        lock_seconds=main.MISSION_UNLOCK_LOCK_SECONDS,
        now=now,
    )


def clear_mission_unlock_state(ip):
    import main
    return main.admin_auth_security.clear_admin_login_state(main.MISSION_UNLOCK_ATTEMPTS, ip)


# ---------------------------------------------------------------------------
# Intentos por dispositivo y techo por IP (revisión 22/10)
# ---------------------------------------------------------------------------

#: Lo que puede ser una marca nuestra (`secrets.token_urlsafe(18)` da 24); lo demás se trata como «sin marca».
_MARCA_VALIDA = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def marca_de_dispositivo(request: Request) -> tuple[str, bool]:
    """La marca aleatoria de este dispositivo, y si es nueva (no la traía o no era válida)."""
    import main
    actual = str(request.cookies.get(main.MISSION_DEVICE_COOKIE) or "")
    if _MARCA_VALIDA.match(actual):
        return actual, False
    return secrets.token_urlsafe(18), True


def poner_marca_de_dispositivo(response: Response, request: Request, marca: str):
    import main
    response.set_cookie(
        main.MISSION_DEVICE_COOKIE,
        marca,
        max_age=main.MISSION_DEVICE_COOKIE_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=_es_https(request),
        path="/",
    )


def clave_de_intentos_del_dispositivo(ip, marca) -> str:
    # Con la IP delante: un dispositivo sin marca cuenta por IP + marca nueva, y la clave nunca choca con la de
    # la IP (`ip:` delante, ver `_clave_de_ip`).
    return "%s|%s" % (ip, marca)


def _clave_de_ip(ip) -> str:
    return "ip:%s" % ip


def mission_unlock_ip_remaining_seconds(ip, now=None):
    """Segundos hasta que esta IP pueda volver a probar; 0 si está por debajo del techo.

    Ventana deslizante sin escalado: con 60 fallos en 10 min se espera a que caduque el más viejo de ellos.
    """
    import main
    now = now or time.time()
    estado = main.admin_auth_security.get_admin_login_state(
        main.MISSION_UNLOCK_ATTEMPTS,
        _clave_de_ip(ip),
        window_seconds=main.MISSION_UNLOCK_WINDOW_SECONDS,
        now=now,
    )
    intentos = estado["attempts"]
    techo = main.MISSION_UNLOCK_IP_MAX_ATTEMPTS
    if techo <= 0 or len(intentos) < techo:
        return 0
    return max(1, int(intentos[-techo] + main.MISSION_UNLOCK_WINDOW_SECONDS - now) + 1)


def register_mission_unlock_ip_failure(ip, now=None):
    import main
    now = now or time.time()
    estado = main.admin_auth_security.get_admin_login_state(
        main.MISSION_UNLOCK_ATTEMPTS,
        _clave_de_ip(ip),
        window_seconds=main.MISSION_UNLOCK_WINDOW_SECONDS,
        now=now,
    )
    estado["attempts"].append(now)
    return estado
