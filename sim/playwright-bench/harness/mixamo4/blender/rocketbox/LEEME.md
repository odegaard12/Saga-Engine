# Personajes y movimientos de Microsoft Rocketbox

Fuente: <https://github.com/microsoft/Microsoft-Rocketbox> (Copyright (c) 2020 Microsoft, licencia MIT). Los ficheros
descargados y los GLB no van en git. `SAGA_ROCKETBOX` es la carpeta de trabajo: `descargas/rocketbox/<Cuerpo>/` y
`descargas/rocketbox_anim/<clip>/<clip>.max.fbx`; lo que sale va a `salida/`.

| Paso | Guion |
|---|---|
| 1. Texturas (color, relieve y la máscara de pelo y boca) | `python rb_tex.py Ch01=Male_Adult_05 …` (reparto en `elenco.txt`) |
| 2. Cuerpo al esqueleto del juego, gestos de cara, manos y pesos | `blender -b --factory-startup --python rocketbox.py -- Ch01=…` |
| 3. GLB del juego | `python empaqueta.py Ch01 …` |
| 4. Agarres | `../author.py` y después `python hold_ligero.py Ch01 …` |
| 5. Movimientos al esqueleto del juego | `blender -b --factory-startup --python anim_pasa.py -- m_wave_01 …` |
| 6. Elegir y recortar los trozos | `node clip_dump.mjs <anims.glb> lo__idle salida/anim/idle.json` y `python clips_elige.py` |
| 7. Meterlos en el fichero de movimientos | `node clips_mete.mjs <anims viejo> salida/anim/clips.json <anims nuevo>` (desde `frontend/`) |

El paso 6 rehace la espalda sobre la cadera del reposo del juego y centra la cabeza: sin eso, al saludar miraban al cielo.
Al cambiar andar o correr hay que volver a medir la zancada (`medirPaso` en la depuración) y ponerla en `ZANCADA_DE`.
