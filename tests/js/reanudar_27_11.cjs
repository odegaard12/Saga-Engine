// 27/11/2026: volver a la app (pantalla apagada, app en segundo plano, corte de cobertura) a nivel de lógica pura: la marcha
// del muñeco (lodAvatares.ts `elegirMarcha`), el deslizamiento al ponerse al día (movimientoSuave.ts `Deslizador`) y el aviso
// de «misión guardada de hace N días» para quien se preparó antes de la salida (revisiones.ts `evaluarLoGuardado`).
// Lo comprueba tests/test_reanudar_27_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const out = {}
try {
  const ent = crearEntorno()
  const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
  const M = ent.cargar('src/player/avatares/movimientoSuave.ts')
  const R = ent.cargar('src/player/offline/revisiones.ts')
  const base = { lat: 42.66, lon: -8.69 }
  const norte = (m) => ({ lat: base.lat + m / 111320, lon: base.lon })

  // 1. Iba rápido 3 s (sin llegar a correr), la app pasó 10 min en segundo plano y vuelve también rápido: no corre de golpe.
  {
    const s = { marcha: 'quieto', rapidaDesde: NaN }
    for (let t = 0; t <= 3000; t += 100) L.elegirMarcha(s, 2.7, t)
    const alVolver = L.elegirMarcha(s, 2.7, 600000)
    const dosSegundosDespues = (() => { let m; for (let t = 600100; t <= 602000; t += 100) m = L.elegirMarcha(s, 2.7, t); return m })()
    let sostenido
    for (let t = 602100; t <= 607000; t += 100) sostenido = L.elegirMarcha(s, 2.7, t)
    out.marchaAlVolver = { alVolver, dosSegundosDespues, sostenido }
  }
  // 2. Corriendo de verdad, se apaga la pantalla 5 min y al volver va andando: anda (no sigue corriendo).
  {
    const s = { marcha: 'quieto', rapidaDesde: NaN }
    for (let t = 0; t <= 8000; t += 100) L.elegirMarcha(s, 3, t)
    const corria = s.marcha
    out.corriendoYVuelve = { corria, alVolverAndando: L.elegirMarcha(s, 2.1, 308000), alVolverQuieto: L.elegirMarcha(s, 0, 308100) }
  }
  // 3. Tras 10 min sin señal llega un fix a 300 m: con la puesta al día (compañeros) se desliza sin pasar de andar deprisa;
  //    sin ella (uno mismo), se coloca de golpe (fundido) y queda quieto, no cruza el mapa corriendo.
  {
    const d = new M.Deslizador({ alcanceTrasPausa: true, ritmoInicialMs: 30000, velocidadMinima: 0.6 })
    d.poner(norte(0), 0, 8)
    d.poner(norte(300), 600000, 8)
    const clips = []
    for (let t = 600000; t < 600000 + d.duracionMs(); t += 1000) clips.push(d.velocidadDeClip(t) ?? 0)
    const s = { marcha: 'quieto', rapidaDesde: NaN }
    const marchas = clips.map((v, i) => L.elegirMarcha(s, v, 600000 + i * 1000))
    out.alcance = { maxClip: Math.max(...clips), corre: marchas.includes('correr'), saltoEn: d.saltoEn }
    const p = new M.Deslizador()
    p.poner(norte(0), 0, 8)
    p.poner(norte(300), 600000, 8)
    out.propio = { saltoEn: p.saltoEn, velocidadReal: p.velocidadReal, enMovimiento: p.enMovimiento(600500) }
    // 4. El mismo punto repetido tras el corte (el latido reenvía la última posición): no se pone a andar.
    const q = new M.Deslizador()
    q.poner(norte(0), 0, 8)
    q.poner(norte(0), 400000, 8)
    out.mismoPunto = { enMovimiento: q.enMovimiento(400500), velocidadReal: q.velocidadReal }
  }
  // 5. Preparado 5 días antes de la salida, el día de la salida sin cobertura: no es «la misión guardada es vieja».
  {
    const DIA = 86400000
    const inicio = Date.parse('2026-12-20T10:00:00Z')
    const pack = { payload: { stages: [] }, downloaded_at: new Date(inicio - 5 * DIA).toISOString() }
    const ev = (ahoraMs, inicioMs) => R.evaluarLoGuardado({ pack, ahoraMs, app: null, mapa: null, inicioMs }).paqueteViejo
    out.guardado = {
      elDiaPreparadoAntes: ev(inicio + 3600000, inicio),
      sinFechaDeSalida: ev(inicio + 3600000, undefined),
      cuatroDiasDespues: ev(inicio + 4 * DIA, inicio),
      fechaRota: ev(inicio + 3600000, NaN),
    }
  }
  // 6. «Listo para el día»: el aviso de abrir la app antes sólo si la salida cae más allá de la caducidad del acceso (30 días).
  {
    const C = ent.cargar('src/player/components/MissionLockScreen.tsx')
    out.abrirAntes = { a40dias: C.avisarDeAbrirAntes(40 * 86400000, 0), a20dias: C.avisarDeAbrirAntes(20 * 86400000, 0) }
  }
} catch (e) {
  out.__error = String((e && e.stack) || e)
}
process.stdout.write(JSON.stringify(out))
