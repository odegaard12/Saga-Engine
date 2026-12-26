"""Código de salida (04/12): abrir la misión en el móvil SIN red el día de la ruta.

El jugador se baja todo días antes (app, misión con sus nodos, mapa, personajes) y la cortina «Aún no toca» tapa el juego
hasta `mission_launch_at`. Si ese día el organizador da la salida antes de esa hora, o la cambia, y en el punto de
salida no hay cobertura, el móvil no se entera y la cortina sigue puesta. Con este código el organizador lo dice en voz
alta (6 cifras) y cada móvil lo comprueba sin red contra la huella que se bajó con la configuración.

Qué protege y qué no:
- NO es una frontera de seguridad: el móvil ya tiene los nodos (con sus coordenadas) desde la descarga previa, y 6 cifras
  con PBKDF2 se sacan por fuerza bruta con un ordenador. Es lo mismo que ya pasaba: la cortina es de juego limpio.
- Lo que sí manda es el servidor: sigue rechazando los nodos hasta que sea la hora o el organizador dé la salida en el
  panel; lo jugado sin red se queda en la cola del móvil y entra solo cuando el servidor ya está abierto.
- No viaja la posición de nadie: el código sólo levanta la cortina en el móvil.

Se crea una vez, la primera vez que hace falta (hay fecha de salida y no hay código), y no cambia al mover la fecha.
"""
import hashlib
import secrets
import threading

#: Vueltas de PBKDF2-SHA256: ~0,1-0,3 s en un móvil con WebCrypto (se comprueba una vez, al teclearlo).
VUELTAS = 150_000
_CANDADO = threading.Lock()


def huella(codigo: str, sal_hex: str, vueltas: int = VUELTAS) -> str:
    return hashlib.pbkdf2_hmac("sha256", str(codigo).encode("utf-8"), bytes.fromhex(sal_hex), vueltas).hex()


def asegurar(main) -> dict | None:
    """El código de esta misión (`{"codigo","sal","huella"}`), creándolo si hay fecha de salida y aún no existe."""
    cfg = main.load_config()
    if not str(cfg.get("mission_launch_at") or "").strip():
        return _de(cfg)
    if _de(cfg):
        return _de(cfg)
    # La huella tarda (0,25 s o más): se calcula ANTES de leer la configuración que se va a guardar. Entre leer y guardar,
    # lo que el panel guardase en ese rato se perdía sin aviso.
    codigo = "%06d" % secrets.randbelow(1_000_000)
    sal = secrets.token_hex(16)
    nuevo = {"codigo": codigo, "sal": sal, "huella": huella(codigo, sal), "vueltas": VUELTAS}
    with _CANDADO:
        cfg = main.load_config()
        if not _de(cfg):
            cfg["salida_codigo"] = nuevo
            main.save_config(cfg)
        return _de(cfg)


def _de(cfg) -> dict | None:
    d = cfg.get("salida_codigo") if isinstance(cfg, dict) else None
    if isinstance(d, dict) and d.get("codigo") and d.get("sal") and d.get("huella"):
        return d
    return None


def publica(cfg) -> dict | None:
    """Lo que va al móvil: la sal y la huella, nunca el código."""
    d = _de(cfg)
    return {"s": d["sal"], "h": d["huella"], "i": int(d.get("vueltas") or VUELTAS)} if d else None
