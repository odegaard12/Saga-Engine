# -*- coding: utf-8 -*-
"""7/12: calidad máxima de captura, cámara nativa en iPhone, miniatura de las pendientes y foto de perfil nítida."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
NODE = shutil.which("node")


def _leer(*partes):
    return (SRC.joinpath(*partes)).read_text(encoding="utf-8")


def test_la_captura_usa_takephoto_donde_hay_y_la_camara_nativa_donde_no():
    cam = _leer("player", "components", "FieldCameraCapture.tsx")
    # Chrome en Android: foto de verdad (ImageCapture); lo demás: fotograma del vídeo + botón a la cámara del móvil.
    assert "takePhoto()" in cam and "const hayTakePhoto" in cam
    assert 'type="file"' in cam and 'accept="image/*"' in cam and 'capture="environment"' in cam
    assert "!hayTakePhoto && facingMode === 'environment'" in cam
    # El visor en directo se suelta mientras la cámara nativa está abierta y vuelve si se cancela.
    assert "&& !nativa" in cam and "addEventListener('cancel'" in cam
    # Todo pasa por el mismo canvas: JPEG 0,92, orientación aplicada y sin EXIF.
    assert "fotoDeArchivo" in cam and "codificarFoto(imagen, imagen.naturalWidth, imagen.naturalHeight)" in cam
    texto = _leer("player", "components", "textosDePantallas.ts")
    assert texto.count("altaCalidad:") == 2, "castellano y gallego"


def test_la_camara_nativa_no_cuenta_como_salida_del_anti_trampas():
    if not NODE:
        pytest.skip("sin node")
    codigo = r"""
const { crearCargador } = require('./tests/js/cargarTs.cjs')
const g = crearCargador({ Date }) ('src/player/utils/permissionPromptGuard.ts')
const antes = g.fueDentroDeUnaPeticionDePermisoPropia()
g.avisarCapturaNativa()
const durante = g.fueDentroDeUnaPeticionDePermisoPropia()
g.terminarCapturaNativa()
const justoDespues = g.fueDentroDeUnaPeticionDePermisoPropia() // margen corto de vuelta
console.log(JSON.stringify({ antes, durante, justoDespues }))
"""
    p = subprocess.run([NODE, "-e", codigo], capture_output=True, text=True, encoding="utf-8", cwd=str(RAIZ), timeout=60)
    assert p.returncode == 0, p.stderr[-1500:]
    assert json.loads(p.stdout) == {"antes": False, "durante": True, "justoDespues": True}


def test_la_original_cabe_en_el_servidor_y_en_la_cola():
    cal = _leer("player", "utils", "calidadDeFoto.ts")
    assert "LADO_FOTO_PX = 4608" in cal and "CALIDAD_FOTO = 0.92" in cal and "MAX_PIXELES_FOTO = 15_500_000" in cal
    # La ligera: 1280 px y sube primero; 10/12 la calidad pasa de 0,7 a 0,76 (+14 % de peso, ver calidadDeFoto.ts).
    assert "LADO_LIGERA_PX = 1280" in cal and "CALIDAD_LIGERA = 0.76" in cal
    # Las calidades de reserva no bajan de 0,78 antes de empezar a encoger la foto.
    reserva = re.search(r"CALIDADES_DE_RESERVA = \[([^\]]+)\]", cal).group(1)
    assert min(float(x) for x in reserva.split(",")) >= 0.78


def test_una_foto_pendiente_se_pinta_con_su_miniatura_no_con_la_entera():
    local = _leer("player", "offline", "localFirst.ts")
    assert "miniatura_data_url" in local and "miniaturaDeFoto(photo.image_data_url)" in local
    hook = _leer("player", "hooks", "useFotosDeCampo.ts")
    assert "thumbnail_url: f.miniatura_data_url || undefined" in hook
    dos = _leer("player", "offline", "fotoEnDosPasos.ts")
    assert "LADO_MINIATURA_PENDIENTE_PX = 200" in dos


def test_la_foto_de_perfil_se_guarda_a_384_px_y_se_dibuja_con_calidad_alta():
    panel = _leer("admin", "lib", "avatarDeArchivo.ts")  # 7/12: el recorte vive en un módulo propio (fichas y campo lo comparten)
    assert "AVATAR_CANVAS_SIZE = 384" in panel and "toDataURL('image/jpeg', 0.9)" in panel
    assert "imageSmoothingQuality = 'high'" in panel
    retrato = _leer("player", "avatares", "retratoDeMapa.ts")
    assert "imageSmoothingQuality = 'high'" in retrato


def test_el_visor_pone_la_miniatura_de_fondo_para_no_saltar():
    visor = _leer("player", "components", "FieldPhotoViewer.tsx")
    assert "center / contain no-repeat url(" in visor


def test_la_foto_completa_pide_la_mayor_resolucion_del_sensor_y_el_toque_enfoca():
    # 10/12: takePhoto sin ajustes daba una foto bastante menor que la del sensor; y el visor no enfocaba al tocar.
    cam = _leer("player", "components", "FieldCameraCapture.tsx")
    assert "getPhotoCapabilities" in cam and "ajustesDeFotoCompleta(" in cam and "captura.takePhoto()" in cam
    assert "pointsOfInterest" in cam and "'single-shot'" in cam and "puntoDeEnfoque(" in cam
    assert "saga-cam__enfoque" in _leer("player", "components", "FieldCameraCapture.css")
    if not NODE:
        pytest.skip("sin node")
    codigo = r"""
const { crearCargador } = require('./tests/js/cargarTs.cjs')
const c = crearCargador({ Math }) ('src/player/utils/calidadDeFoto.ts')
console.log(JSON.stringify({
  grande: c.ajustesDeFotoCompleta({ imageWidth: { max: 8000 }, imageHeight: { max: 6000 } }),
  normal: c.ajustesDeFotoCompleta({ imageWidth: { max: 4032 }, imageHeight: { max: 3024 } }),
  sin: c.ajustesDeFotoCompleta({}),
  nulo: c.ajustesDeFotoCompleta(null),
  centro: c.puntoDeEnfoque(200, 400, 400, 800, 1920, 1080),
  esquina: c.puntoDeEnfoque(0, 0, 400, 800, 1920, 1080),
}))
"""
    p = subprocess.run([NODE, "-e", codigo], capture_output=True, text=True, encoding="utf-8", cwd=str(RAIZ), timeout=60)
    assert p.returncode == 0, p.stderr[-1500:]
    r = json.loads(p.stdout)
    assert r["grande"]["imageWidth"] * r["grande"]["imageHeight"] <= 15_500_000 and r["grande"]["imageWidth"] <= 4608
    assert r["normal"] == {"imageWidth": 4032, "imageHeight": 3024}  # una foto de 12 Mpx pasa entera
    assert r["sin"] is None and r["nulo"] is None
    # visor 400x800 con un vídeo 16:9 a `cover`: el centro es el centro, y la esquina del visor no es la del fotograma
    assert r["centro"] == {"x": 0.5, "y": 0.5}
    assert r["esquina"]["x"] > 0.3 and r["esquina"]["y"] == 0


def test_al_disparar_se_congela_el_fotograma_y_la_nativa_no_devuelve_el_visor_en_vivo():
    # 11/12: tras disparar se veia otra vez el visor y solo despues la foto (la buena tarda y apaga la camara en vivo; en
    # iPhone el aviso de «cancelada» de la camara nativa saltaba mientras se preparaba la foto de 12 Mpx).
    cam = _leer("player", "components", "FieldCameraCapture.tsx")
    assert "setCongelado(fotogramaRapido(video))" in cam and "onLoad={() => setCongelado('')}" in cam
    assert cam.index("setCongelado(fotogramaRapido(video))") < cam.index("await tomarFotoCompleta()")
    assert "if (!hayFoto) setCongelado('')" in cam
    assert "if (nativaConFotoRef.current) return" in cam and "nativaConFotoRef.current = true" in cam
