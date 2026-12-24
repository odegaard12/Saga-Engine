"""Cuándo puede EMPEZAR a jugarse la misión.

Un valor opcional en la configuración -`mission_launch_at`, ISO 8601- que
deja a la gente descargar la misión offline y conceder permisos con días de
antelación (eso no toca nada de aquí: sigue funcionando siempre), pero no
completar nodos hasta que llegue esa fecha.

Se mira en DOS caminos de avance -`/api/advance`, el de con cobertura, y
`node_completed` en la cola offline, el de sin ella- y los dos tienen que
estar de acuerdo en la misma respuesta: por eso vive aquí y no duplicado en
cada uno.

Se compara contra la hora del SERVIDOR, no la del móvil: el reloj de un
teléfono se cambia en dos toques, y ese es justo el hueco que esto tiene que
cerrar. `/api/config` manda su propia hora (`server_time_ms`) para que el
cliente pueda pintar la cuenta atrás sin fiarse del reloj del aparato.
"""
from datetime import datetime, timedelta, timezone

#: Lo más que se cree que esperó «Dar la salida» en la cola del panel, y hasta cuándo una salida pasada es «la de hoy».
ESPERA_MAXIMA = timedelta(hours=12)


def _leer(value):
    """La fecha tal como está escrita (con zona o sin ella), o None."""
    text = str(value or "").strip()
    if not text:
        return None

    # datetime.fromisoformat no entiende el "Z" de UTC hasta Python 3.11;
    # admitirlo a mano cubre lo que manda un <input type="datetime-local">
    # y lo que devuelve JSON.stringify(new Date()) por igual.
    normalizado = text[:-1] + "+00:00" if text.endswith("Z") else text

    try:
        return datetime.fromisoformat(normalizado)
    except ValueError:
        return None


def parse_launch_at(value):
    """La fecha de la config, como datetime con zona -o None si no hay o no vale."""
    momento = _leer(value)
    if momento is not None and momento.tzinfo is None:
        # Sin zona: es lo que mandaba el <input type="datetime-local"> del
        # panel, en la hora LOCAL de quien lo escribió. Se asumía "la del
        # servidor", y el servidor es un contenedor en UTC: una salida a las
        # 09:00 se leía aquí como 09:00 UTC (11:00 en Galicia en verano)
        # mientras el móvil la leía como 09:00 local. La cortina se
        # levantaba y /api/advance seguía diciendo que no durante dos horas.
        # La misión es en España: ésa es la zona, dicha con todas las letras.
        momento = momento.replace(tzinfo=_zona_de_la_mision())
    return momento


def con_zona(value):
    """El mismo texto; si no dice su zona, con la de la misión.

    24/12: sin ella cada móvil la leía en la SUYA: cogiendo una antena de otro país, la cortina se abría a otra hora.
    """
    momento = _leer(value)
    if momento is not None and momento.tzinfo is None:
        return parse_launch_at(value).isoformat()
    return str(value or "")


def hora_de_la_salida(anterior, ahora, hace_ms=0):
    """Cuándo se dio la salida de verdad, aunque la orden llegue tarde (24/12).

    Sin cobertura, «Dar la salida» espera en la cola del panel. Con la hora a la que LLEGA, todo lo jugado desde que se
    dijo «ya» quedaba antes de la salida: tiempos mal y todos sospechosos. `hace_ms` es lo que lleva esperando: una
    duración, da igual qué hora tenga ese móvil. Y una salida que ya pasó hoy no se retrasa, por lo mismo.
    """
    dada = ahora - min(timedelta(milliseconds=min(max(hace_ms, 0), 10**9)), ESPERA_MAXIMA)
    previa = parse_launch_at(anterior)
    return previa if previa is not None and ahora - ESPERA_MAXIMA <= previa <= dada else dada


def _zona_de_la_mision():
    try:
        from zoneinfo import ZoneInfo

        return ZoneInfo("Europe/Madrid")
    except Exception:  # sin base de zonas en el sistema: la hora del proceso
        return datetime.now().astimezone().tzinfo


def mission_is_locked(launch_at_raw, now=None):
    """¿Toca esperar todavía para completar nodos?"""
    momento = parse_launch_at(launch_at_raw)
    if momento is None:
        return False

    ahora = now or datetime.now(timezone.utc)
    return ahora < momento
