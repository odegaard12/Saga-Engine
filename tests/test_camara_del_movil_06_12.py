# -*- coding: utf-8 -*-
"""06/12 · La cámara del móvil (foto de campo y lector QR), auditada.

* Foto de campo: al «Repetir» el visor se quedaba negro (el <video> se desmontaba con la vista previa y el nuevo no
  tenía stream). La cámara seguía encendida con la foto ya hecha y con la app en segundo plano o la pantalla bloqueada.
  Si otra app la cortaba, no volvía. Cualquier fallo decía «revisa los permisos», también con la cámara ocupada.
* Las dos cámaras avisan al anti-trampas antes de pedir permiso (en iPhone se pide una vez por sesión: en el nodo).
* Lector QR: una cámara cortada por el sistema dejaba el bucle leyendo un fotograma congelado; tras 20 s sin leer
  analiza menos fotogramas; con poca luz sólo nombra la linterna si el móvil la tiene.
"""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
COMP = RAIZ / "frontend" / "src" / "player" / "components"


def leer(nombre):
    return (COMP / nombre).read_text(encoding="utf-8")


def test_la_foto_de_campo_no_deja_el_visor_negro_al_repetir():
    c = leer("FieldCameraCapture.tsx")
    assert "preview ? (\n            <img" not in c
    i_video = c.index("<video ref={videoRef}")
    assert c.index("{preview ? <img src={preview}") > i_video, "la vista previa va ENCIMA del vídeo, que no se desmonta"
    assert "position: 'absolute',\n  inset: 0," in c.split("const previewImage")[1][:120]


def test_la_foto_de_campo_suelta_la_camara_cuando_no_hace_falta():
    c = leer("FieldCameraCapture.tsx")
    assert "const encendida = open && !preview && visible" in c
    assert "}, [encendida, facingMode, intento])" in c
    assert "document.addEventListener('visibilitychange', alCambiar)" in c
    limpieza = c.split("void startCamera()", 1)[1].split("}, [encendida", 1)[0]
    assert "track.stop()" in limpieza and "video.srcObject = null" in limpieza, "en iOS el vídeo retiene la luz verde"
    assert "track.onended = null" in limpieza


def test_la_foto_de_campo_vuelve_si_se_corta_y_explica_cada_fallo():
    c = leer("FieldCameraCapture.tsx")
    assert "track.onended = () => {" in c and "setIntento((n) => n + 1)" in c
    assert "'OverconstrainedError'" in c, "sin el tamaño pedido, la cámara que haya"
    # 13/12: el motivo sale de `falloDeCamara` (utils/fallosDeCamara.ts, probado en tests/test_camara_de_campo_13_12.py).
    assert "setFallo(falloDeCamara(nombre))" in c
    assert "T.sinPermiso" in c and "T.ocupada" in c and "T.noSeAbre" in c
    assert "{T.reintentar}" in c or "boton={T.reintentar}" in c


def test_las_dos_camaras_avisan_al_antitrampas_antes_de_pedir_permiso():
    for nombre, pedir in (("FieldCameraCapture.tsx", "getUserMedia(restriccionesDeCamara"), ("QuickProofPanel.tsx", "stream = await pedir({")):
        c = leer(nombre)
        assert c.index("avisarPeticionDePermisoPropia()") < c.index(pedir), nombre
        assert "from '../utils/permissionPromptGuard'" in c, nombre


def test_el_lector_qr_se_reabre_si_el_sistema_corta_la_camara():
    q = leer("QuickProofPanel.tsx")
    cuerpo = q.split("track.onended = () => {", 1)[1][:400]
    assert "sesion !== sesionRef.current" in cuerpo
    assert "reabrirAlVolverRef.current = true" in cuerpo and "startQrScanRef.current()" in cuerpo


def test_el_lector_qr_ahorra_tras_20_s_sin_leer():
    q = leer("QuickProofPanel.tsx")
    assert "const INTERVALO_EN_ESPERA_MS = 200" in q and "const AHORRO_TRAS_MS = 20_000" in q
    assert "intervalo = Math.max(minimo, Math.min(600, pasada.ms * 1.5))" in q


def test_con_poca_luz_solo_se_nombra_la_linterna_si_la_hay():
    q = leer("QuickProofPanel.tsx")
    assert "linternaApagadaRef.current = torchSupported && !torchOn" in q
    assert "tx.masLuzLinterna" in q and q.count("textoDeConsejo(consejoRef.current") == 2
    t = (COMP / "textosDePantallas.ts").read_text(encoding="utf-8")
    assert t.count("masLuzLinterna:") == 2
    assert not re.search(r"masLuz: '[^']*linterna", t) and not re.search(r"masLuz: '[^']*lanterna", t)


def test_permiso_denegado_dice_como_arreglarlo_en_iphone_y_android():
    t = (COMP / "textosDePantallas.ts").read_text(encoding="utf-8")
    for clave in ("permisoDenegado:", "sinPermiso:"):
        trozos = t.split(clave)[1:]
        assert len(trozos) == 2, clave
        for trozo in trozos:
            texto = trozo[:400]
            assert "iPhone:" in texto and "Safari > Cámara" in texto and "Android:" in texto, clave
    for clave in ("ocupada:", "noSeAbre:"):
        assert t.count(f"      {clave}") == 2, clave
    assert "noSeAbre: 'No se pudo abrir la cámara.',\n      reintentar: 'Reintentar'," in t
    assert "noSeAbre: 'Non se puido abrir a cámara.',\n      reintentar: 'Volver tentar'," in t
