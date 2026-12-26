from fastapi import APIRouter, Request, Response, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
import hashlib
import io
import json
import zipfile
import base64
import contextlib
import os
import secrets
import sqlite3
import tempfile
import threading
import time
import warnings
from pathlib import Path

try:  # Pillow es opcional: sin él no hay miniaturas y se sirve la original.
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

from backend.app.security import imagenes as _imagenes
from backend.app.runtime import descargas as _descargas
from backend.app.runtime import entradas as _entradas
from backend.app.storage import schema_cache
from backend.app.storage.event_store import append_event
from backend.app.runtime.minigames import _as_str, _as_float

router = APIRouter()

#: Tope de píxeles que se decodifican. Pillow, por defecto, acepta hasta ~179
#: Mpx: un PNG de 3 MB de un solo color puede declarar 170 Mpx y pedir 0,5-1 GB de
#: memoria al abrirlo, en el mismo proceso que atiende a todos los jugadores
#: (caza de fallos S10). Se fija UNA vez, al importar. Una foto de móvil de 48 Mpx
#: ya no pasa, y para una foto de campo sobra.
#: 24/11 (pruebas de ataque, H2): de 40 a 16 Mpx. Ocho PNG de 5 KB que declaraban 39,7 Mpx, subidos a la vez,
#: llevaron el proceso de 29 MB a 962 MB. 7/12: la original sube a resolución completa del móvil (12 Mpx típicos); la app
#: nunca manda más de 15,5 Mpx (`MAX_PIXELES_FOTO` en calidadDeFoto.ts), y aquí el tope se queda en 16 Mpx.
MAX_PIXELES_DE_FOTO = 16_000_000
if Image is not None:
    Image.MAX_IMAGE_PIXELS = MAX_PIXELES_DE_FOTO

#: 24/11 (H2): decodificar/recodificar una foto son ~3 bytes por píxel en memoria; como mucho dos a la vez en todo el
#: proceso. Quien no consigue turno en `ESPERA_DE_TURNO_S` recibe 503 y la cola del móvil reintenta.
# ponytail: un semáforo global por proceso; con varios procesos (workers) el tope es 2 por cada uno.
TURNOS_DE_DECODIFICAR = threading.BoundedSemaphore(2)
ESPERA_DE_TURNO_S = 30
#: Una foto se reduce UNA vez aunque la pidan todos los móviles a la vez (repartidas en 16 candados por nombre).
_CANDADOS_DE_FOTO = [threading.Lock() for _ in range(16)]


@contextlib.contextmanager
def _turno_de_decodificar():
    if not TURNOS_DE_DECODIFICAR.acquire(timeout=ESPERA_DE_TURNO_S):
        raise HTTPException(status_code=503, detail="busy processing photos, retry")
    try:
        yield
    finally:
        TURNOS_DE_DECODIFICAR.release()


def _pixeles_de_mas(imagen):
    """True si la imagen (abierta: sólo cabecera leída) declara más de `MAX_PIXELES_DE_FOTO`."""
    ancho, alto = imagen.size
    return ancho * alto > MAX_PIXELES_DE_FOTO

FIELD_PROOF_ALLOWED_MEDIA_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}
#: 7/12: de 3 a 12 MB. La original ya no se reescala a 2048 px / 0,85 (1-2 MB): una foto de 12 Mpx a JPEG 0,92 pesa
#: 3-8 MB. Vale también para la subida ligera por si el móvil no pudo hacerla y manda la entera por esa vía.
FIELD_PROOF_MAX_IMAGE_BYTES = 12_000_000
#: 26/10: la foto en dos pasos. Primero sube la LIGERA (binaria, ~1280 px: poco que mandar con mala cobertura) y, con
#: buena red, la ORIGINAL de máxima calidad, que sustituye a la ligera en el mismo sitio (una sola foto en disco).
#: La original no puede ser más pequeña que la ligera ni de otra forma: así una subida equivocada no la machaca.
FIELD_PROOF_ASPECTO_TOLERANCIA = 0.03
#: El cuerpo JSON lleva la foto en base64 (+33 %) y unos pocos campos más.
FIELD_PROOF_MAX_BODY_BYTES = int(FIELD_PROOF_MAX_IMAGE_BYTES * 1.4) + 64_000
#: Fotos activas que puede tener un mismo jugador. Una ruta entera son ~17 en
#: total; pasar de esto es un cliente roto o un abuso, no una partida.
FIELD_PROOF_MAX_PER_PLAYER = int(os.getenv("SAGA_MAX_PHOTOS_PER_PLAYER", "100") or "100")

#: Miniatura del mapa y de las listas. 15/11: de 720 px (~190 KB) a 200: la chincheta del mapa mide 56 px (168 con un
#: móvil de 3x) y la rejilla del panel unos 100-150; la foto entera se ve en el visor, no en la miniatura.
LADO_MINIATURA_PX = 200
CALIDAD_MINIATURA = 80
CARPETA_DE_MINIATURAS = "thumbs"
#: «Modo ahorro» (calidad ligera): la foto a ~800 px, unos 60-90 KB. Es lo que se baja en la pantalla de carga y lo que se
#: ve en el visor sin buena red; la original (resolución completa, 3-8 MB) se baja después, sola y en trozos reanudables
#: (offline/descargaReanudable.ts).
LADO_PREVIA_PX = 800
CALIDAD_PREVIA = 74
CARPETA_DE_PREVIAS = "previews"


def miniatura_de(base_dir, image_filename):
    """Dónde vive la miniatura de una foto: `proofs/thumbs/<nombre>.jpg`."""
    return Path(base_dir) / CARPETA_DE_MINIATURAS / (Path(_as_str(image_filename)).name + ".jpg")


def previa_de(base_dir, image_filename):
    """Dónde vive la versión ligera (800 px): `proofs/previews/<nombre>.jpg`."""
    return Path(base_dir) / CARPETA_DE_PREVIAS / (Path(_as_str(image_filename)).name + ".jpg")


def borrar_miniatura(base_dir, image_filename):
    """Borra la miniatura y la previa de una foto si existen. Devuelve True si borró algo."""
    borrado = False
    for ruta in (miniatura_de(base_dir, image_filename), previa_de(base_dir, image_filename)):
        try:
            if ruta.is_file():
                ruta.unlink()
                borrado = True
        except OSError:
            pass
    return borrado


def asegurar_miniatura(origen, destino, lado=LADO_MINIATURA_PX, calidad=CALIDAD_MINIATURA):
    """`generar_miniatura` sólo si aún no está; quien llega mientras otro la hace, espera y usa la misma."""
    destino = Path(destino)
    if destino.exists():
        return True
    with _CANDADOS_DE_FOTO[hash(str(destino)) % len(_CANDADOS_DE_FOTO)]:
        return destino.exists() or generar_miniatura(origen, destino, lado, calidad)


def generar_miniatura(origen, destino, lado=LADO_MINIATURA_PX, calidad=CALIDAD_MINIATURA):
    """Escribe la miniatura JPEG (`lado` px, por defecto `LADO_MINIATURA_PX`) de `origen` en `destino`. True si pudo."""
    if Image is None:
        return False
    try:
        from PIL import ImageOps

        destino = Path(destino)
        destino.parent.mkdir(parents=True, exist_ok=True)
        temporal = destino.with_name(destino.name + ".tmp")
        with _turno_de_decodificar(), Image.open(origen) as imagen:
            if _pixeles_de_mas(imagen):
                return False
            imagen = ImageOps.exif_transpose(imagen)
            imagen = imagen.convert("RGB")
            imagen.thumbnail((lado, lado), Image.LANCZOS)
            # 24/11 (H6): Pillow vuelve a escribir lo que quede en `info` (el comentario COM del JPEG); fuera todo.
            imagen.info = {}
            imagen.save(temporal, "JPEG", quality=calidad, optimize=True)
        os.replace(temporal, destino)
        return True
    except Exception:
        return False


def jpeg_sin_metadatos(datos):
    """True si es un JPEG que no lleva EXIF, XMP, ICC, comentarios ni ningún otro segmento de metadatos (sólo JFIF).

    Lo que sale de un canvas del navegador (la app) es así. Recodificarlo otra vez en el servidor (JPEG 95) era una
    segunda generación con pérdida y 1-2 s de CPU de Pi por foto de 12 Mpx; sin metadatos no hay nada que quitar.
    """
    # Sin el marcador de final (EOI) es una foto cortada: se recodifica, y Pillow la rechaza si no se puede leer.
    if len(datos) < 4 or datos[:2] != b"\xff\xd8" or datos.rstrip(b"\x00")[-2:] != b"\xff\xd9":
        return False
    i = 2
    n = len(datos)
    while i + 4 <= n:
        if datos[i] != 0xFF:
            return False
        marca = datos[i + 1]
        if marca == 0xFF:  # relleno
            i += 1
            continue
        if marca == 0xDA:  # empieza la imagen: ya no hay más cabeceras
            return True
        if marca == 0xFE or 0xE1 <= marca <= 0xEF:  # COM y APP1..APP15 (EXIF, XMP, ICC, Adobe...)
            return False
        i += 2 + int.from_bytes(datos[i + 2:i + 4], "big")
    return False


def quitar_metadatos(datos, media_type):
    """Devuelve la imagen recodificada SIN metadatos (EXIF/GPS, XMP, comentarios, perfil ICC).

    15/11: el servidor guardaba y servía los bytes tal cual; un cliente que no fuera la app (que ya los limpia)
    dejaba el EXIF con GPS a la vista de todo el equipo. La orientación EXIF se aplica a los píxeles ANTES de
    quitarla. Sin Pillow no se puede recodificar y se devuelven los bytes tal cual (como ya pasaba sin miniatura).
    Una imagen que Pillow no decodifica se rechaza: guardarla entera sería guardar sus metadatos.
    """
    if Image is None:
        return datos
    from PIL import ImageOps

    formato = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}.get(media_type)
    if formato is None:
        return datos
    # Ya limpio: se guarda tal cual, sin una segunda pasada con pérdida. Los píxeles se siguen comprobando antes.
    if formato == "JPEG" and jpeg_sin_metadatos(datos):
        _comprobar_pixeles(datos)
        return datos
    try:
        with _turno_de_decodificar(), Image.open(io.BytesIO(datos)) as imagen:
            # Antes de decodificar: `Image.open` sólo ha leído la cabecera.
            if _pixeles_de_mas(imagen):
                raise HTTPException(status_code=400, detail="image has too many pixels")
            imagen = ImageOps.exif_transpose(imagen)
            tiene_alfa = imagen.mode in ("RGBA", "LA") or "transparency" in imagen.info
            imagen = imagen.convert("RGBA" if tiene_alfa and formato != "JPEG" else "RGB")
            # 24/11 (H6): `save` reescribe lo que quede en `info` (el comentario COM del JPEG, un ICC…). Los segmentos
            # APPn que Pillow no conoce no se escriben nunca.
            imagen.info = {}
            salida = io.BytesIO()
            if formato == "JPEG":
                imagen.save(salida, "JPEG", quality=95, optimize=True)
            elif formato == "WEBP":
                imagen.save(salida, "WEBP", quality=95)
            else:
                imagen.save(salida, "PNG", optimize=True)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="invalid image")
    return salida.getvalue()


def miniatura_es_antigua(miniatura, original):
    """True si la miniatura es de las antiguas (360/720 px), mayores que la actual.

    Sólo se leen las cabeceras. Así las fotos hechas antes se
    reducen solas la primera vez que se piden, sin script de migración.
    """
    if Image is None:
        return False
    try:
        with Image.open(miniatura) as m:
            return max(m.size) > LADO_MINIATURA_PX
    except Exception:
        return False


def resolve_field_proofs_dir():
    from main import DATA_DIR
    base = Path(DATA_DIR) / "proofs"
    base.mkdir(parents=True, exist_ok=True)
    return base


def resolve_runtime_sqlite_path():
    explicit = str(os.getenv("SAGA_SQLITE_DB") or "").strip()
    if explicit:
        return explicit
    from main import DATA_DIR
    return os.path.join(DATA_DIR, "saga.sqlite3")


def connect_runtime_sqlite():
    path = resolve_runtime_sqlite_path()
    parent = os.path.dirname(path) or "."
    os.makedirs(parent, exist_ok=True)

    conn = sqlite3.connect(path, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


_ESQUEMA_FOTOS = "field_proofs"


def _asegurar_indice_unico_de_client_id(conn):
    """Una foto por (jugador, client_id): la subida repetida no puede duplicar.

    `find_existing_proof` ya lo miraba ANTES de insertar, pero dos subidas de la
    misma foto a la vez (la cola de fondo y el reintento a mano) pasaban las dos
    la comprobación y entraban las dos. El índice único lo cierra en la base.

    Migración segura en bases viejas: si ya hay repetidas, la más antigua se
    queda con el `client_id` y a las demás se les vacía (no se borra ninguna
    foto). Un `client_id` vacío -móviles viejos- queda fuera del índice.
    """
    conn.execute(
        """
        UPDATE field_proofs
        SET client_id = ''
        WHERE client_id <> ''
          AND rowid NOT IN (
              SELECT MIN(rowid) FROM field_proofs
              WHERE client_id <> ''
              GROUP BY user, client_id
          )
        """
    )
    conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_field_proofs_user_client_id
        ON field_proofs(user, client_id)
        WHERE client_id <> ''
        """
    )


def find_proof_by_client_id(user, client_id):
    """La foto de este jugador con ese client_id, en el estado que esté."""
    if not client_id:
        return None
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        fila = conn.execute(
            "SELECT * FROM field_proofs WHERE user = ? AND client_id = ? LIMIT 1",
            (user, client_id),
        ).fetchone()
    finally:
        conn.close()
    return row_to_field_proof(fila) if fila else None


def init_field_proof_schema():
    # Una vez por fichero y proceso (ver storage/schema_cache.py): cada consulta de
    # fotos empezaba abriendo una conexión y haciendo DDL con commit.
    ruta = resolve_runtime_sqlite_path()
    if schema_cache.esta_listo(_ESQUEMA_FOTOS, ruta):
        return

    conn = connect_runtime_sqlite()
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS field_proofs (
                id TEXT PRIMARY KEY,
                user TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                stage_id TEXT NOT NULL DEFAULT '',
                stage_title TEXT NOT NULL DEFAULT '',
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                image_filename TEXT NOT NULL,
                media_type TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                visibility TEXT NOT NULL DEFAULT 'team',
                status TEXT NOT NULL DEFAULT 'active',
                content_sha256 TEXT NOT NULL DEFAULT '',
                client_id TEXT NOT NULL DEFAULT ''
            )
            """
        )
        # Bases anteriores a la subida idempotente: ganan las dos columnas.
        columnas = {fila[1] for fila in conn.execute("PRAGMA table_info(field_proofs)").fetchall()}
        if "content_sha256" not in columnas:
            conn.execute("ALTER TABLE field_proofs ADD COLUMN content_sha256 TEXT NOT NULL DEFAULT ''")
        if "client_id" not in columnas:
            conn.execute("ALTER TABLE field_proofs ADD COLUMN client_id TEXT NOT NULL DEFAULT ''")
        # 1 = lo guardado es la mejor versión que hay (todas las anteriores a la subida en dos pasos, y las que
        # subió un móvil viejo); 0 = es la ligera y falta que llegue la original.
        if "es_original" not in columnas:
            conn.execute("ALTER TABLE field_proofs ADD COLUMN es_original INTEGER NOT NULL DEFAULT 1")
        # Fotos borradas antes de la 5.49: la fila guardaba aún dónde se hizo y
        # su nota. Se limpian una vez (después ya no queda ninguna así).
        conn.execute(
            "UPDATE field_proofs SET lat = 0, lon = 0, note = '' "
            "WHERE status = 'deleted' AND (lat != 0 OR lon != 0 OR note != '')"
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_field_proofs_created
            ON field_proofs(created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_field_proofs_stage
            ON field_proofs(stage_id, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_field_proofs_user_hash
            ON field_proofs(user, content_sha256)
            """
        )
        _asegurar_indice_unico_de_client_id(conn)
        conn.commit()
    finally:
        conn.close()

    schema_cache.marcar_listo(_ESQUEMA_FOTOS, ruta)


def field_proof_image_url(proof_id, huella=""):
    """La URL de la foto. Lleva `?v=` con la huella del contenido: cuando la original sustituye a la ligera la URL
    cambia y ni el móvil ni el service worker (que la guardan sin revisarla) siguen enseñando la ligera."""
    base = f"/api/field-proofs/{proof_id}/image"
    huella = _as_str(huella).strip()[:10]
    return f"{base}?v={huella}" if huella else base


def field_proof_thumb_url(proof_id):
    return f"/api/field-proofs/{proof_id}/thumb"


def row_to_field_proof(row):
    return {
        "id": row["id"],
        "user": row["user"],
        "display_name": row["display_name"],
        "stage_id": row["stage_id"],
        "stage_title": row["stage_title"],
        "lat": row["lat"],
        "lon": row["lon"],
        "note": row["note"],
        "media_type": row["media_type"],
        "created_at": row["created_at"],
        "visibility": row["visibility"],
        "status": row["status"],
        "image_url": field_proof_image_url(row["id"], row["content_sha256"]),
        "thumbnail_url": field_proof_thumb_url(row["id"]),
        "preview_url": f"/api/field-proofs/{row['id']}/preview",
        # False = lo que se ve es la ligera y la original aún no ha llegado.
        "es_original": bool(row["es_original"]),
    }


def list_field_proof_records(limit=180, offset=0):
    """Las fotos del equipo, de la más nueva a la más vieja; `offset` para pasar página (24/10: el álbum del panel
    no veía más allá de las 400 más recientes)."""
    init_field_proof_schema()
    try:
        limit = max(1, min(400, int(limit or 180)))
    except (TypeError, ValueError):
        limit = 180
    try:
        offset = max(0, int(offset or 0))
    except (TypeError, ValueError):
        offset = 0

    conn = connect_runtime_sqlite()
    try:
        rows = conn.execute(
            """
            SELECT *
            FROM field_proofs
            WHERE status = 'active' AND visibility = 'team'
            ORDER BY created_at DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            (limit, offset),
        ).fetchall()
    finally:
        conn.close()

    return [row_to_field_proof(row) for row in rows]


def count_field_proof_records():
    """Cuántas fotos lista `list_field_proof_records` en total (las mismas condiciones), para paginar."""
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        fila = conn.execute(
            "SELECT COUNT(*) FROM field_proofs WHERE status = 'active' AND visibility = 'team'"
        ).fetchone()
    finally:
        conn.close()
    return int(fila[0] or 0)


def get_field_proof_record(proof_id):
    init_field_proof_schema()

    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            """
            SELECT *
            FROM field_proofs
            WHERE id = ? AND status = 'active'
            """,
            (proof_id,),
        ).fetchone()
    finally:
        conn.close()

    return row_to_field_proof(row) if row else None


def insert_field_proof_record(record):
    init_field_proof_schema()

    conn = connect_runtime_sqlite()
    try:
        conn.execute(
            """
            INSERT INTO field_proofs (
                id,
                user,
                display_name,
                stage_id,
                stage_title,
                lat,
                lon,
                note,
                image_filename,
                media_type,
                created_at,
                visibility,
                status,
                content_sha256,
                client_id,
                es_original
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["user"],
                record["display_name"],
                record.get("stage_id", ""),
                record.get("stage_title", ""),
                record["lat"],
                record["lon"],
                record.get("note", ""),
                record["image_filename"],
                record["media_type"],
                record["created_at"],
                record.get("visibility", "team"),
                record.get("status", "active"),
                record.get("content_sha256", ""),
                record.get("client_id", ""),
                1 if record.get("es_original", True) else 0,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return get_field_proof_record(record["id"])


def find_existing_proof(user, client_id, content_sha256):
    """La foto ACTIVA de este jugador que ya cubre esta subida, si la hay.

    Una subida que se reintenta (la respuesta se perdió, el móvil vuelve a
    mandar) llegaba dos veces y dejaba dos fotos iguales en el mapa. Se reconoce
    por el `client_id` que manda el móvil o, sin él, por el contenido exacto de la
    imagen (sha256) del mismo jugador y el mismo nodo (caza de fallos S10).
    """
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        if client_id:
            # En cualquier estado: si el jugador ya la borró, una subida
            # repetida de la misma foto no la resucita (y el índice único no
            # dejaría insertarla otra vez).
            fila = conn.execute(
                "SELECT * FROM field_proofs WHERE user = ? AND client_id = ? LIMIT 1",
                (user, client_id),
            ).fetchone()
            if fila:
                return row_to_field_proof(fila)
        if content_sha256:
            fila = conn.execute(
                "SELECT * FROM field_proofs WHERE user = ? AND content_sha256 = ? AND status = 'active' LIMIT 1",
                (user, content_sha256),
            ).fetchone()
            if fila:
                return row_to_field_proof(fila)
    finally:
        conn.close()
    return None


def count_active_proofs(user):
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        fila = conn.execute(
            "SELECT COUNT(*) AS n FROM field_proofs WHERE user = ? AND status = 'active'",
            (user,),
        ).fetchone()
    finally:
        conn.close()
    return int(fila["n"] or 0)


def decode_field_proof_image(data_url):
    raw = _as_str(data_url).strip()
    if not raw.startswith("data:") or "," not in raw:
        raise HTTPException(status_code=400, detail="image_data_url must be a data URL")

    header, encoded = raw.split(",", 1)
    header_lower = header.lower()
    media_type = header_lower[5:].split(";")[0].strip()

    if ";base64" not in header_lower:
        raise HTTPException(status_code=400, detail="image must be base64 encoded")
    if media_type not in FIELD_PROOF_ALLOWED_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail="unsupported image type")

    try:
        payload = base64.b64decode(encoded, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="invalid base64 image")

    return validar_imagen(payload)


def validar_imagen(payload):
    """(tipo real, bytes) de una imagen ya decodificada, o un 400. Vale para el base64 y para el cuerpo binario."""
    if not payload:
        raise HTTPException(status_code=400, detail="empty image")
    if len(payload) > FIELD_PROOF_MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="image too large")

    # Manda el contenido, no la cabecera: un SVG o un HTML con la cabecera
    # `image/jpeg` se guardaba y se servía después desde el mismo origen que la
    # app. Firma (magic bytes) + Pillow; el tipo con el que se guarda y se sirve
    # es el REAL (ver security/imagenes.py).
    real = _imagenes.tipo_real(payload)
    if real is None or real not in FIELD_PROOF_ALLOWED_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail="not a real image")

    return real, payload


@router.get("/api/field-proofs")
def get_field_proofs(request: Request, user: str = "", limit: int = 180, offset: int = 0):
    from main import exigir_ser_del_grupo, resolve_known_player_profile

    # Esto estaba abierto a internet: devolvía las fotos de la ruta con el
    # nombre de quien las hizo y sus coordenadas exactas, sin pedir nada.
    exigir_ser_del_grupo(request)

    user_text = _as_str(user).strip()

    if user_text and not resolve_known_player_profile(user_text):
        raise HTTPException(status_code=403, detail="unknown player")

    # `total` y `offset` son nuevos (24/10) y sólo se añaden: sin parámetros la lista es la misma de siempre.
    return {
        "status": "ok",
        "proofs": list_field_proof_records(limit=limit, offset=offset),
        "total": count_field_proof_records(),
        "offset": max(0, int(offset or 0)),
    }


@router.get("/api/field-proofs/download")
def download_field_proofs(request: Request, user: str = ""):
    from main import exigir_ser_del_grupo, resolve_known_player_profile

    # Un zip con TODAS las fotos de la ruta, que se servía a cualquiera.
    exigir_ser_del_grupo(request)

    user_text = _as_str(user).strip()

    if user_text and not resolve_known_player_profile(user_text):
        raise HTTPException(status_code=403, detail="unknown player")

    init_field_proof_schema()

    conn = connect_runtime_sqlite()
    try:
        rows = conn.execute(
            """
            SELECT *
            FROM field_proofs
            WHERE status = 'active' AND visibility = 'team'
            ORDER BY created_at ASC, id ASC
            """
        ).fetchall()
    finally:
        conn.close()

    base_dir = resolve_field_proofs_dir().resolve()
    manifest = []

    # El zip va a un fichero temporal, no a memoria: con las fotos de toda la
    # ruta eran decenas de megas en el mismo proceso que atiende a los
    # jugadores (en un servidor pequeño). Se borra al terminar de enviarlo.
    temporal = tempfile.NamedTemporaryFile(prefix="saga-fotos-", suffix=".zip", delete=False)
    temporal.close()
    ruta_zip = temporal.name

    try:
        _escribir_zip_de_fotos(ruta_zip, rows, base_dir, manifest)
    except Exception:
        _borrar_sin_error(ruta_zip)
        raise

    if not manifest:
        _borrar_sin_error(ruta_zip)
        raise HTTPException(status_code=404, detail="no field photos")

    stamp = time.strftime("%Y%m%d-%H%M%S", time.gmtime())

    return FileResponse(
        ruta_zip,
        media_type="application/zip",
        filename=f"saga-field-photos-{stamp}.zip",
        headers={"Cache-Control": "no-store"},
        background=BackgroundTask(_borrar_sin_error, ruta_zip),
    )


def _escribir_zip_de_fotos(ruta_zip, rows, base_dir, manifest):
    with zipfile.ZipFile(ruta_zip, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for row in rows:
            proof_id = _as_str(row["id"]).strip()
            filename = _as_str(row["image_filename"]).strip()
            media_type = _as_str(row["media_type"] or "image/jpeg").strip() or "image/jpeg"
            created_at = int(row["created_at"] or 0)
            target = (base_dir / filename).resolve()

            if not target.is_relative_to(base_dir):
                continue
            if not target.exists() or not target.is_file():
                continue

            suffix = target.suffix or ".jpg"
            arcname = f"photos/{created_at}_{proof_id}{suffix}"
            archive.write(target, arcname)

            manifest.append({
                "id": proof_id,
                "file": arcname,
                "user": row["user"],
                "display_name": row["display_name"],
                "stage_id": row["stage_id"],
                "stage_title": row["stage_title"],
                "lat": row["lat"],
                "lon": row["lon"],
                "note": row["note"],
                "media_type": media_type,
                "created_at": created_at,
                # False = en el servidor sólo está la versión ligera (1280 px): la original aún no ha subido.
                "es_original": bool(row["es_original"]),
            })

        archive.writestr(
            "manifest.json",
            json.dumps(
                {
                    "status": "ok",
                    "generated_at": int(time.time()),
                    "count": len(manifest),
                    "photos": manifest,
                },
                ensure_ascii=False,
                indent=2,
            ),
        )


@router.get("/api/field-proofs/{proof_id}/thumb")
def get_field_proof_thumb(request: Request, proof_id: str):
    """
    Miniatura para el mapa: 200 px de lado mayor, JPEG.

    El mapa pedía la foto ENTERA para pintar una chincheta de 40 px. Con
    diecisiete fotos de móvil son decenas de megas que compiten con las
    teselas: en el monte "las fotos no aparecen". Se hace una vez, se guarda
    junto a la original y pesa unos 8-15 KB. Misma puerta que la foto entera.
    Sin Pillow (o con una foto que no se pueda leer), se sirve la original.
    """
    from main import exigir_ser_del_grupo

    exigir_ser_del_grupo(request)

    safe_id = _as_str(proof_id).strip()
    if not safe_id:
        raise HTTPException(status_code=404, detail="proof not found")

    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            """
            SELECT image_filename, media_type
            FROM field_proofs
            WHERE id = ? AND status = 'active'
            """,
            (safe_id,),
        ).fetchone()
    finally:
        conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="proof not found")

    filename = _as_str(row["image_filename"]).strip()
    media_type = _as_str(row["media_type"] or "image/jpeg").strip() or "image/jpeg"
    base_dir = resolve_field_proofs_dir().resolve()
    target = (base_dir / filename).resolve()
    if not target.is_relative_to(base_dir):
        raise HTTPException(status_code=400, detail="invalid proof path")
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="proof image not found")

    cabeceras = {"Cache-Control": "private, max-age=604800"}
    miniatura = miniatura_de(base_dir, target.name)
    # Normalmente ya la hizo la subida. Si no (fotos antiguas), se hace aquí, y
    # esta ruta es `def`: FastAPI la ejecuta en un hilo, no en el bucle.
    if miniatura.exists() and miniatura_es_antigua(miniatura, target):
        generar_miniatura(target, miniatura)
    if not asegurar_miniatura(target, miniatura):
        return FileResponse(target, media_type=media_type, headers=cabeceras)
    return FileResponse(miniatura, media_type="image/jpeg", headers=cabeceras)


@router.get("/api/field-proofs/{proof_id}/preview")
def get_field_proof_preview(request: Request, proof_id: str):
    """La foto en «modo ahorro»: 800 px, JPEG, unos 60-90 KB (la original pesa 1-2 MB). Misma puerta que la foto entera.
    Se hace la primera vez que se pide y se guarda junto a la original. Sin Pillow se sirve la original."""
    from main import exigir_ser_del_grupo

    exigir_ser_del_grupo(request)
    safe_id = _as_str(proof_id).strip()
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            "SELECT image_filename, media_type FROM field_proofs WHERE id = ? AND status = 'active'", (safe_id,)
        ).fetchone()
    finally:
        conn.close()
    if not safe_id or not row:
        raise HTTPException(status_code=404, detail="proof not found")
    media_type = _as_str(row["media_type"] or "image/jpeg").strip() or "image/jpeg"
    base_dir = resolve_field_proofs_dir().resolve()
    target = (base_dir / _as_str(row["image_filename"]).strip()).resolve()
    if not target.is_relative_to(base_dir):
        raise HTTPException(status_code=400, detail="invalid proof path")
    if not target.is_file():
        raise HTTPException(status_code=404, detail="proof image not found")
    cabeceras = {"Cache-Control": "private, max-age=604800"}
    previa = previa_de(base_dir, target.name)
    if not asegurar_miniatura(target, previa, LADO_PREVIA_PX, CALIDAD_PREVIA):
        return FileResponse(target, media_type=media_type, headers=cabeceras)
    # Una foto ya pequeña (ligera de 1280 o menos) no gana nada con recodificarla a más peso: se sirve la menor.
    if previa.exists() and previa.stat().st_size >= target.stat().st_size:
        return FileResponse(target, media_type=media_type, headers=cabeceras)
    return FileResponse(previa, media_type="image/jpeg", headers=cabeceras)


def etag_de_foto(content_sha256, tamano):
    """ETag FUERTE de una foto: huella del contenido subido + tamaño en disco. Igual en 200, 206 y 304, y no depende de la
    fecha del fichero (copiarlo o restaurarlo no lo cambia). Cuando la original sustituye a la ligera cambian las dos cosas."""
    return '"%s-%x"' % (_as_str(content_sha256).strip()[:24] or "0", int(tamano))


@router.api_route("/api/field-proofs/{proof_id}/image", methods=["GET", "HEAD"])
def get_field_proof_image(request: Request, proof_id: str):
    """La foto entera. 7/12: admite `Range` (206, `Accept-Ranges: bytes`) con un ETag estable, para que el móvil la baje en
    trozos y, si la conexión se corta, retome por donde iba en vez de empezar de nuevo (offline/descargaReanudable.ts).
    `If-Range: <etag>` con otra versión da la foto entera (200) y no un trozo de otra."""
    from main import exigir_ser_del_grupo

    # La foto en sí. Se descargaba entera desde su URL sin pedir nada, así que
    # con la lista de arriba en la mano cualquiera se las llevaba todas.
    exigir_ser_del_grupo(request)

    safe_id = _as_str(proof_id).strip()
    if not safe_id:
        raise HTTPException(status_code=404, detail="proof not found")

    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            """
            SELECT image_filename, media_type, content_sha256
            FROM field_proofs
            WHERE id = ? AND status = 'active'
            """,
            (safe_id,),
        ).fetchone()
    finally:
        conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="proof not found")

    filename = _as_str(row["image_filename"]).strip()
    media_type = _as_str(row["media_type"] or "image/jpeg").strip() or "image/jpeg"

    base_dir = resolve_field_proofs_dir().resolve()
    target = (base_dir / filename).resolve()

    if not target.is_relative_to(base_dir):
        raise HTTPException(status_code=400, detail="invalid proof path")
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="proof image not found")

    etag = etag_de_foto(row["content_sha256"], target.stat().st_size)
    # `private`: es una foto de una persona, no un icono. Con `public`,
    # Cloudflare la guardaba en su borde y podía servirla sin volver a
    # preguntar aquí, que es justo saltarse la puerta que acabamos de poner.
    # El service worker del móvil la sigue cacheando igual.
    cabeceras = {"Cache-Control": "private, max-age=86400", "ETag": etag, "Accept-Ranges": "bytes"}
    if _etag_coincide(request.headers.get("if-none-match"), etag) and not request.headers.get("range"):
        return Response(status_code=304, headers=cabeceras)
    # `If-Range` con otra versión: se ignora el `Range` y sale la foto entera (Starlette sólo mira la fecha del fichero).
    si_rango = (request.headers.get("if-range") or "").strip()
    if si_rango and si_rango != etag and "range" in request.headers:
        request.scope["headers"] = [(k, v) for k, v in request.scope["headers"] if k != b"range"]

    return FileResponse(target, media_type=media_type, headers=cabeceras)


def _etag_coincide(si_ninguna, etag):
    for valor in (si_ninguna or "").split(","):
        valor = valor.strip()
        if valor.startswith("W/"):
            valor = valor[2:]
        if valor == "*" or valor == etag:
            return True
    return False


def borrar_prueba(safe_id):
    """Borra una prueba de verdad: la foto, su miniatura, dónde se hizo y qué decía.

    La fila se conserva (con 0/0: las columnas no admiten NULL) para que una subida repetida de la misma foto no la
    resucite (auditoría F7). La usan el jugador que la hizo, el panel (auditoría 15/10, fase 3) y la caducidad.
    Devuelve False si no había prueba activa con ese id.
    """
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            # 24/12: también la que perdió su fichero (`missing`): sin esto el borrado daba 404 y, al llegar su original, la
            # foto que el jugador había borrado volvía a la vista del grupo.
            "SELECT image_filename FROM field_proofs WHERE id = ? AND status IN ('active', 'missing')",
            (safe_id,),
        ).fetchone()
        if not row:
            return False
        conn.execute(
            "UPDATE field_proofs SET status = 'deleted', lat = 0, lon = 0, note = '' WHERE id = ?", (safe_id,)
        )
        conn.commit()
        filename = _as_str(row["image_filename"]).strip()
    finally:
        conn.close()

    if filename:
        base_dir = resolve_field_proofs_dir().resolve()
        target = (base_dir / filename).resolve()
        if target.is_relative_to(base_dir) and target.exists() and target.is_file():
            try:
                target.unlink()
            except OSError:
                pass
        # Y su miniatura: borrar la foto dejaba en `proofs/thumbs/` una copia reducida (caza de fallos S3).
        borrar_miniatura(base_dir, filename)
    return True


def ultima_creacion():
    """`created_at` (segundos) de la prueba más reciente, o None si no hay ninguna."""
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        fila = conn.execute("SELECT MAX(created_at) AS m FROM field_proofs").fetchone()
    finally:
        conn.close()
    return float(fila["m"]) if fila and fila["m"] else None


def barrer_fotos_perdidas():
    """Marca `missing` las pruebas `active` cuyo fichero no existe o pesa 0 (lo que deja un corte de luz).

    13/11 (auditoría de integridad): la fila (SQLite) y el fichero se escriben por separado; tras un corte puede
    quedar una fila «hay foto» sin foto, y nadie lo notaba hasta pedirla. Sólo cambia el estado (no borra nada ni
    toca coordenadas). Si NO hay ni un fichero en la carpeta de pruebas y hay filas, se supone que la carpeta no está
    montada (una restauración a medias): no se marca nada y se avisa. Devuelve {revisadas, perdidas, ids}.
    """
    init_field_proof_schema()
    base = resolve_field_proofs_dir()
    conn = connect_runtime_sqlite()
    try:
        filas = conn.execute("SELECT id, image_filename FROM field_proofs WHERE status = 'active'").fetchall()
        perdidas = []
        for fila in filas:
            ruta = base / fila["image_filename"]
            try:
                if not ruta.is_file() or ruta.stat().st_size == 0:
                    perdidas.append(fila["id"])
            except OSError:
                perdidas.append(fila["id"])
        if filas and len(perdidas) == len(filas) and len(filas) > 5:
            print("[WARN] ninguna foto de campo tiene fichero: ¿carpeta de pruebas sin montar? No se marca nada", flush=True)
            return {"revisadas": len(filas), "perdidas": 0, "ids": [], "carpeta_vacia": True}
        for proof_id in perdidas:
            conn.execute("UPDATE field_proofs SET status = 'missing' WHERE id = ? AND status = 'active'", (proof_id,))
        conn.commit()
    finally:
        conn.close()
    if perdidas:
        print(f"[WARN] fotos de campo sin fichero (marcadas missing): {len(perdidas)}", flush=True)
    return {"revisadas": len(filas), "perdidas": len(perdidas), "ids": perdidas[:50]}


def caducar_pruebas(dias, ahora=None):
    """Borra las pruebas con más de `dias` días (fase 3: no guardar fotos ni coordenadas para siempre). 0 = nunca."""
    if not dias or dias <= 0:
        return 0
    limite = int((ahora or time.time()) - dias * 86400)
    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        ids = [r["id"] for r in conn.execute(
            "SELECT id FROM field_proofs WHERE status IN ('active', 'missing') AND created_at < ?", (limite,)
        ).fetchall()]
    finally:
        conn.close()
    return sum(1 for i in ids if borrar_prueba(i))


@router.delete("/api/field-proofs/{proof_id}")
def delete_field_proof(proof_id: str, request: Request, user: str = ""):
    from main import resolve_known_player_profile, require_player_session
    safe_id = _as_str(proof_id).strip()
    user_text = _as_str(user).strip()

    if not safe_id:
        raise HTTPException(status_code=404, detail="proof not found")
    if not user_text:
        raise HTTPException(status_code=400, detail="user required")

    # El `user` del body ya no basta: la sesión firmada tiene que ser la de ese
    # mismo jugador, si no cualquiera con un nombre y un proof_id borra fotos
    # ajenas.
    require_player_session(request, user_text)

    profile = resolve_known_player_profile(user_text)
    if not profile:
        raise HTTPException(status_code=403, detail="unknown player")

    profile_id = _as_str(profile.get("id") or user_text).strip()

    init_field_proof_schema()
    conn = connect_runtime_sqlite()
    try:
        row = conn.execute(
            """
            SELECT id, user, image_filename
            FROM field_proofs
            WHERE (id = ? OR (client_id = ? AND user = ?)) AND status IN ('active', 'missing')
            """,
            # 24/12: vale también el id que le puso SU móvil: si la borró mientras subía y se perdió la respuesta, es el
            # único que conoce.
            (safe_id, safe_id, profile_id),
        ).fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="proof not found")

        if _as_str(row["user"]).strip() != profile_id:
            raise HTTPException(status_code=403, detail="only the creator can delete this photo")

    finally:
        conn.close()

    borrar_prueba(row["id"])

    return {
        "status": "ok",
        "id": safe_id,
    }


def _comprobar_pixeles(datos):
    """Rechaza una imagen que declare más píxeles de los permitidos.

    Sólo se lee la cabecera (`Image.open` no decodifica): así una «bomba de
    descompresión» -un PNG de 3 MB que declara 170 Mpx- se corta aquí y no al
    intentar la miniatura. Una imagen que Pillow no sabe leer no se rechaza
    (se guardaba tal cual y se sigue guardando; sólo se queda sin miniatura).
    """
    if Image is None:
        return
    try:
        with warnings.catch_warnings():
            # Entre 1x y 2x del tope Pillow sólo avisa; aquí se decide por tamaño.
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(datos)) as imagen:
                ancho, alto = imagen.size
    except Image.DecompressionBombError:
        raise HTTPException(status_code=400, detail="image has too many pixels")
    except Exception:
        return
    if ancho * alto > MAX_PIXELES_DE_FOTO:
        raise HTTPException(status_code=400, detail="image has too many pixels")


def _borrar_sin_error(ruta):
    try:
        Path(ruta).unlink()
    except OSError:
        pass


def _fsync_de(carpeta):
    try:
        fd = os.open(str(carpeta), os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    except OSError:
        pass  # Windows no deja abrir carpetas; en el servidor (Linux) sí


def _guardar_foto_y_miniatura(destino, datos, miniatura, media_type="image/jpeg"):
    """Escribe la foto (de forma atómica, sin metadatos) y su miniatura. Corre en un hilo."""
    datos = quitar_metadatos(datos, media_type)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".tmp")
    # 13/11: con fsync del fichero y de la carpeta; sin él, tras un corte quedaba un fichero de 0 bytes con su fila
    # diciendo «hay foto».
    with open(temporal, "wb") as f:
        f.write(datos)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temporal, destino)
    _fsync_de(destino.parent)
    if generar_miniatura(destino, miniatura):
        _fsync_de(Path(miniatura).parent)


def _lado_mayor_y_aspecto(datos):
    """(lado mayor, ancho/alto) leyendo sólo la cabecera, o None si Pillow no puede."""
    if Image is None:
        return None
    try:
        with Image.open(io.BytesIO(datos)) as imagen:
            ancho, alto = imagen.size
        return max(ancho, alto), ancho / alto
    except Exception:
        return None


def _poner_original(proof_id, user, media_type, datos):
    """Sustituye la ligera por la original. Corre en un hilo. Devuelve (foto, ya_estaba)."""
    huella = hashlib.sha256(datos).hexdigest()
    init_field_proof_schema()
    base_dir = resolve_field_proofs_dir()
    conn = connect_runtime_sqlite()
    try:
        fila = conn.execute("SELECT * FROM field_proofs WHERE id = ?", (proof_id,)).fetchone()
        if not fila or fila["user"] != user:
            raise HTTPException(status_code=404, detail="proof not found")
        # 24/12: `missing` es que se perdió el fichero, no que la borrasen: la original la recupera.
        if fila["status"] not in ("active", "missing"):
            raise HTTPException(status_code=410, detail="proof deleted")
        if fila["es_original"]:
            return row_to_field_proof(fila), True

        antigua = base_dir / fila["image_filename"]
        # Tiene que ser la MISMA foto en más grande: misma forma y no más pequeña que la ligera.
        nueva_medida = _lado_mayor_y_aspecto(datos)
        vieja_medida = _lado_mayor_y_aspecto(antigua.read_bytes()) if antigua.is_file() else None
        if nueva_medida and vieja_medida:
            lado_n, aspecto_n = nueva_medida
            lado_v, aspecto_v = vieja_medida
            if lado_n < lado_v or abs(aspecto_n - aspecto_v) > FIELD_PROOF_ASPECTO_TOLERANCIA * aspecto_v:
                raise HTTPException(status_code=400, detail="original does not match")

        nombre = Path(fila["image_filename"])
        nuevo_nombre = str(nombre.with_suffix("." + FIELD_PROOF_ALLOWED_MEDIA_TYPES[media_type])).replace("\\", "/")
        destino = base_dir / nuevo_nombre
        destino.parent.mkdir(parents=True, exist_ok=True)
        temporal = destino.with_name(destino.name + ".tmp")
        temporal.write_bytes(quitar_metadatos(datos, media_type))
        os.replace(temporal, destino)
        cambiada = conn.execute(
            "UPDATE field_proofs SET image_filename = ?, media_type = ?, content_sha256 = ?, es_original = 1, status = 'active' "
            "WHERE id = ? AND es_original = 0 AND status IN ('active', 'missing')",
            (nuevo_nombre, media_type, huella, proof_id),
        ).rowcount
        conn.commit()
        if cambiada and nuevo_nombre != fila["image_filename"]:
            # Otra extensión (la ligera era un JPEG y la original no): la miniatura sigue a su foto y la vieja se va.
            generar_miniatura(destino, miniatura_de(base_dir, nuevo_nombre))
            borrar_miniatura(base_dir, fila["image_filename"])
            _borrar_sin_error(antigua)
        actual = conn.execute("SELECT * FROM field_proofs WHERE id = ?", (proof_id,)).fetchone()
        return row_to_field_proof(actual), not cambiada
    finally:
        conn.close()


@router.post("/api/field-proofs/original")
async def subir_original_de_foto(request: Request, user: str = "", client_proof_id: str = ""):
    """La foto de máxima calidad, que llega DESPUÉS de la ligera y la sustituye (26/10).

    Binaria (`Content-Type: image/*`), con la sesión del jugador, sólo para una foto SUYA que ya subió su ligera.
    Idempotente: si la original ya estaba, contesta `already` y no toca nada, así que el móvil puede reintentar
    con tranquilidad cuando se corte la subida.
    """
    from main import resolve_known_player_profile, require_player_session

    usuario = _as_str(user).strip()
    if not usuario:
        raise HTTPException(status_code=400, detail="user required")
    require_player_session(request, usuario)
    perfil = resolve_known_player_profile(usuario)
    if not perfil:
        raise HTTPException(status_code=403, detail="unknown player")
    if not _es_cuerpo_binario(request):
        raise HTTPException(status_code=415, detail="image body required")

    crudo = await _entradas.leer_cuerpo_acotado(request, FIELD_PROOF_MAX_IMAGE_BYTES)

    def trabajo():
        dueno = perfil.get("id") or usuario
        client_id = _entradas.texto_seguro(client_proof_id, 120)
        existente = find_proof_by_client_id(dueno, client_id)
        if not existente:
            raise HTTPException(status_code=404, detail="proof not found")
        tipo, datos = validar_imagen(crudo)
        _comprobar_pixeles(datos)
        foto, ya_estaba = _poner_original(existente["id"], dueno, tipo, datos)
        return {"status": "ok", "proof": foto, "already": ya_estaba}

    return await run_in_threadpool(trabajo)


@router.post("/api/field-proofs")
async def create_field_proof(request: Request):
    # El tope se aplica ANTES de leer el cuerpo entero: `Content-Length` primero y,
    # si el cliente no lo declara, cortando la lectura al pasarse. Antes se leía
    # y se decodificaba todo para luego decir que era demasiado grande.
    if _es_cuerpo_binario(request):
        # 26/10: la foto va tal cual (sin base64: un 33 % menos) y los datos en la query. Es la subida de la LIGERA
        # del móvil nuevo; `calidad=ligera` deja la foto marcada «falta la original».
        crudo = await _entradas.leer_cuerpo_acotado(request, FIELD_PROOF_MAX_IMAGE_BYTES)
        data = dict(request.query_params)
        data["_binario"] = crudo
        data["_ligera"] = data.get("calidad") == "ligera"
    else:
        data = await _entradas.leer_cuerpo_json(request, max_bytes=FIELD_PROOF_MAX_BODY_BYTES)
    # 25/10 (auditoría): todo lo demás (base64 de ~600 KB, sha256, píxeles, SQLite, ficheros) en un hilo. Medido: con
    # el manejador en el bucle, las demás peticiones de todos los jugadores esperaban hasta 250 ms (1-1,5 s en el servidor).
    return await run_in_threadpool(_crear_foto_de_campo, request, data)


def _es_cuerpo_binario(request: Request):
    return (request.headers.get("content-type") or "").split(";")[0].strip().lower().startswith("image/")


def _crear_foto_de_campo(request: Request, data: dict):
    from main import (
        resolve_known_player_profile,
        get_live_position,
        sanitize_event_text,
        require_player_session,
        EVENT_LOG_DB,
    )

    user = _as_str(data.get("user")).strip()
    if not user:
        raise HTTPException(status_code=400, detail="user required")

    # Subir una foto exige la sesión firmada de ese jugador, no sólo saber su
    # nombre: si no, un extraño planta fotos a nombre de un menor y, omitiendo
    # lat/lon, sobre su posición GPS real.
    require_player_session(request, user)

    profile = resolve_known_player_profile(user)
    if not profile:
        raise HTTPException(status_code=403, detail="unknown player")

    lat = _as_float(data.get("lat"))
    lon = _as_float(data.get("lon"))

    if lat is None or lon is None:
        current = get_live_position(profile.get("id") or user)
        if isinstance(current, dict):
            lat = _as_float(current.get("lat"))
            lon = _as_float(current.get("lon"))

    if lat is None or lon is None:
        # Ni el móvil ni el servidor saben dónde está todavía. No es una foto
        # mala (un 400 la daría por perdida): 409 = «vuelve a intentarlo cuando
        # haya posición». La cola del móvil la reintenta con espera creciente.
        raise HTTPException(status_code=409, detail="position required")
    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        raise HTTPException(status_code=400, detail="invalid coordinates")

    if "_binario" in data:
        media_type, image_bytes = validar_imagen(data["_binario"])
    else:
        media_type, image_bytes = decode_field_proof_image(data.get("image_data_url"))
    _comprobar_pixeles(image_bytes)

    owner = profile.get("id") or user

    # Subida idempotente: si el móvil reintenta (se perdió la respuesta) NO se
    # duplica la foto; se devuelve la que ya estaba. Se reconoce por el
    # `client_id` que manda el móvil o, sin él, por el contenido exacto.
    huella = hashlib.sha256(image_bytes).hexdigest()
    client_id = _entradas.texto_seguro(data.get("client_id") or data.get("client_proof_id"), 120)
    ya_estaba = find_existing_proof(owner, client_id, huella)
    if ya_estaba:
        return {"status": "ok", "proof": ya_estaba, "duplicate": True}

    if count_active_proofs(owner) >= FIELD_PROOF_MAX_PER_PLAYER:
        raise HTTPException(status_code=429, detail="photo quota exceeded")

    proof_id = f"proof_{secrets.token_urlsafe(12).replace('-', '').replace('_', '')}"
    created_at = int(time.time())
    ext = FIELD_PROOF_ALLOWED_MEDIA_TYPES[media_type]
    month_path = time.strftime("%Y/%m", time.gmtime(created_at))
    image_filename = f"{month_path}/{proof_id}.{ext}"

    base_dir = resolve_field_proofs_dir()
    target = base_dir / image_filename
    # La foto y su miniatura se escriben en un hilo: decodificar y reducir una
    # imagen de móvil es CPU síncrona y no puede parar a los demás jugadores.
    _guardar_foto_y_miniatura(target, image_bytes, miniatura_de(base_dir, image_filename), media_type)

    record = {
        "id": proof_id,
        "user": owner,
        "display_name": profile.get("display_name") or user,
        "stage_id": sanitize_event_text(data.get("stage_id"), 120),
        "stage_title": sanitize_event_text(data.get("stage_title"), 160),
        "lat": lat,
        "lon": lon,
        "note": sanitize_event_text(data.get("note"), 220),
        "image_filename": image_filename,
        "media_type": media_type,
        "created_at": created_at,
        "visibility": "team",
        "status": "active",
        "content_sha256": huella,
        "client_id": client_id,
        "es_original": not data.get("_ligera"),
    }

    try:
        proof = insert_field_proof_record(record)
        from backend.app.storage.sqlite_store import asegurar_durabilidad

        asegurar_durabilidad(resolve_runtime_sqlite_path())
    except sqlite3.IntegrityError:
        # Otra subida de la MISMA foto (mismo client_id) ganó la carrera: se
        # devuelve la que entró y se borra el fichero que sobra. Si el jugador
        # la había borrado ya, no se resucita.
        _borrar_sin_error(target)
        _borrar_sin_error(miniatura_de(base_dir, image_filename))
        ganadora = find_proof_by_client_id(owner, client_id)
        if ganadora:
            return {"status": "ok", "proof": ganadora, "duplicate": True}
        raise

    append_event(
        EVENT_LOG_DB,
        {
            "type": "team_proof_created",
            "status": "synced",
            "source": "player",
            "user": record["user"],
            "team_id": record["user"],
            "node_id": record["stage_id"],
            "payload": {
                "proof_id": proof_id,
                "stage_title": record["stage_title"],
                "note": record["note"],
            },
        },
    )

    # Vestuario: la primera foto puede ganar algo (ver runtime/desbloqueos.py).
    import main as _main

    nuevos = _main.desbloqueos_tras_evento(record["user"], f"foto:{proof_id}")

    return {
        "status": "ok",
        "proof": proof,
        **({"desbloqueos": nuevos} if nuevos else {}),
    }
