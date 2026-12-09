// Banco de lectura de QR con una CÁMARA SIMULADA (auditoría 09/12/2026).
//
// Dibuja la pegatina REAL (la misma tarjeta que se imprime: versión ≥2, nivel H, 4 módulos de silencio, 45 mm) vista
// por una cámara de móvil (1280×720, 65° de campo, cuadrado central de 720 px, que es lo que manda `capturarCuadro`),
// con perspectiva, desenfoque, movimiento, ruido, poca luz, sombra a medias, reflejo y suciedad; y cuenta cuántas se
// leen con la rotación del bucle de la cámara (una estrategia por fotograma, 12 fotogramas ≈ 1,5 s) y con la foto
// (todas las estrategias sobre un fotograma). Es el camino del iPhone (jsQR); en Chrome/Android manda además el
// BarcodeDetector nativo, que aquí no existe.
//
// Uso: node tests/js/banco_lectura_qr.mjs [--pruebas 12] [--nucleo ruta/qrNucleo.ts] [--solo texto] [--res 720|1080] [--parte 0/2] [--json]
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const FRONT = join(RAIZ, 'frontend')
const requerir = createRequire(join(FRONT, 'package.json'))
const ts = requerir('typescript')
const jsQR = requerir('jsqr')
const React = requerir('react')
const { renderToStaticMarkup } = requerir('react-dom/server')
const { QRCodeSVG } = requerir('qrcode.react')

const arg = (nombre, defecto) => {
  const i = process.argv.indexOf(`--${nombre}`)
  return i >= 0 ? process.argv[i + 1] : defecto
}
const PRUEBAS = Number(arg('pruebas', 12))
let FOTOGRAMAS = Number(arg('fotogramas', 0)) // 0 = una vuelta entera de la rotación del bucle
const SIN_FOTO = process.argv.includes('--sin-foto')
const SOLO = arg('solo', '')
const [PARTE, PARTES] = arg('parte', '0/1').split('/').map(Number)
const JSON_SALIDA = process.argv.includes('--json')

const temporal = mkdtempSync(join(tmpdir(), 'saga-banco-qr-'))
async function cargar(ruta, nombre) {
  const js = ts.transpileModule(readFileSync(ruta, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const destino = join(temporal, nombre + '.mjs')
  writeFileSync(destino, js)
  return import(pathToFileURL(destino).href)
}
const nucleo = await cargar(arg('nucleo', join(FRONT, 'src/player/offline/qrNucleo.ts')), 'nucleo')

// --- La pegatina tal como se imprime -----------------------------------------------------------------------------
const tarjeta = readFileSync(join(FRONT, 'src/shared/qrCard.tsx'), 'utf8')
const constante = (n) => Number(new RegExp(`const ${n} = ([0-9]+)`).exec(tarjeta)[1])
const LADO_MM = Number(arg('mm', constante('LADO_IMPRESO_MM')))
const AJUSTES = {
  level: 'H',
  marginSize: constante('ZONA_DE_SILENCIO'),
  minVersion: constante('VERSION_MINIMA'),
  bgColor: '#ffffff',
  fgColor: '#000000',
}

function matriz(payload) {
  const svg = renderToStaticMarkup(React.createElement(QRCodeSVG, { value: payload, ...AJUSTES }))
  const lado = Number(/viewBox="0 0 (\d+) (\d+)"/.exec(svg)[1])
  const d = (/<path[^>]*fill="#000000"[^>]*d="([^"]+)"/.exec(svg) || /<path[^>]*d="([^"]+)"[^>]*fill="#000000"/.exec(svg))[1]
  const m = new Uint8Array(lado * lado)
  for (const c of d.matchAll(/M(\d+)[ ,](\d+)\s*h(\d+)v(\d+)/g)) {
    const [x0, y0, w, h] = c.slice(1, 5).map(Number)
    for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) m[y * lado + x] = 1
  }
  return { m, lado }
}

// --- Azar con semilla --------------------------------------------------------------------------------------------
function creaAzar(semilla) {
  let s = semilla >>> 0 || 1
  const u = () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
  const g = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u())
  return { u, g, entre: (a, b) => a + (b - a) * u() }
}

// --- La cámara -----------------------------------------------------------------------------------------------------
// `--res 720` = vídeo 1280×720 (lo que pide la app hoy); `--res 1080` = 1920×1080. El cuadrado central es lo que se manda leer.
const LADO = Number(arg('res', 720))
const K = LADO / 720
const F = (640 * K) / Math.tan((65 / 2) * Math.PI / 180) // píxeles de focal (65° de campo horizontal)

const rad = (g) => (g * Math.PI) / 180
function rotacion(roll, yaw, pitch) {
  const [cr, sr, cy, sy, cp, sp] = [Math.cos(roll), Math.sin(roll), Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const Rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]]
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]
  const Rz = [[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]]
  const mul = (A, B) => A.map((f) => [0, 1, 2].map((j) => f[0] * B[0][j] + f[1] * B[1][j] + f[2] * B[2][j]))
  return mul(Rz, mul(Ry, Rx))
}

/**
 * Escena: reflectancia 0-1 por píxel (antes de luz, desenfoque y ruido).
 * `p`: { d (mm), yaw, pitch, roll (grados), cx, cy (px del centro de la pegatina en el cuadrado), oclusion }
 */
function escena(qr, p) {
  const R = rotacion(rad(p.roll || 0), rad(p.yaw || 0), rad(p.pitch || 0))
  const ex = [R[0][0], R[1][0], R[2][0]]
  const ey = [R[0][1], R[1][1], R[2][1]]
  const n = [R[0][2], R[1][2], R[2][2]]
  const cx = p.cx ?? LADO / 2
  const cy = p.cy ?? LADO / 2
  const p0 = [((cx - LADO / 2) / F) * p.d, ((cy - LADO / 2) / F) * p.d, p.d]
  const nP0 = n[0] * p0[0] + n[1] * p0[1] + n[2] * p0[2]
  const mm = LADO_MM / qr.lado
  const mitad = qr.lado / 2
  const img = new Float32Array(LADO * LADO)
  const SS = 2
  const oc = p.oclusion // { x0, y0, x1, y1 } en módulos
  for (let v = 0; v < LADO; v += 1) {
    for (let u = 0; u < LADO; u += 1) {
      let suma = 0
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const dx = (u + (sx + 0.5) / SS - LADO / 2) / F
          const dy = (v + (sy + 0.5) / SS - LADO / 2) / F
          const den = n[0] * dx + n[1] * dy + n[2]
          let r = 0.42 // el fondo: piedra, madera
          if (Math.abs(den) > 1e-6) {
            const t = nP0 / den
            if (t > 0) {
              const Px = t * dx - p0[0], Py = t * dy - p0[1], Pz = t - p0[2]
              const a = (ex[0] * Px + ex[1] * Py + ex[2] * Pz) / mm
              const b = (ey[0] * Px + ey[1] * Py + ey[2] * Pz) / mm
              const ix = Math.floor(a + mitad), iy = Math.floor(b + mitad)
              if (ix >= 0 && iy >= 0 && ix < qr.lado && iy < qr.lado) {
                r = qr.m[iy * qr.lado + ix] ? 0.05 : 0.9
                if (oc && ix >= oc.x0 && ix < oc.x1 && iy >= oc.y0 && iy < oc.y1) r = 0.42 + 0.2 * Math.sin(ix * 7 + iy * 3)
              } else if (Math.abs(a) < mitad + 3.2 && Math.abs(b) < mitad + 3.2) r = 0.9 // el papel de la tarjeta
            }
          }
          suma += r
        }
      }
      img[v * LADO + u] = suma / (SS * SS)
    }
  }
  return img
}

function gaussiano(img, sigma) {
  if (sigma < 0.3) return img
  const r = Math.ceil(sigma * 3)
  const k = new Float32Array(2 * r + 1)
  let s = 0
  for (let i = -r; i <= r; i += 1) s += (k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)))
  for (let i = 0; i < k.length; i += 1) k[i] /= s
  const tmp = new Float32Array(img.length)
  const out = new Float32Array(img.length)
  for (let y = 0; y < LADO; y += 1)
    for (let x = 0; x < LADO; x += 1) {
      let a = 0
      for (let i = -r; i <= r; i += 1) a += img[y * LADO + Math.min(LADO - 1, Math.max(0, x + i))] * k[i + r]
      tmp[y * LADO + x] = a
    }
  for (let y = 0; y < LADO; y += 1)
    for (let x = 0; x < LADO; x += 1) {
      let a = 0
      for (let i = -r; i <= r; i += 1) a += tmp[Math.min(LADO - 1, Math.max(0, y + i)) * LADO + x] * k[i + r]
      out[y * LADO + x] = a
    }
  return out
}

function movimiento(img, largo, angulo) {
  if (largo < 1.5) return img
  const out = new Float32Array(img.length)
  const dx = Math.cos(rad(angulo)), dy = Math.sin(rad(angulo))
  const pasos = Math.max(2, Math.round(largo))
  for (let y = 0; y < LADO; y += 1)
    for (let x = 0; x < LADO; x += 1) {
      let a = 0
      for (let i = 0; i < pasos; i += 1) {
        const t = i / (pasos - 1) - 0.5
        const xx = Math.min(LADO - 1, Math.max(0, Math.round(x + dx * largo * t)))
        const yy = Math.min(LADO - 1, Math.max(0, Math.round(y + dy * largo * t)))
        a += img[yy * LADO + xx]
      }
      out[y * LADO + x] = a / pasos
    }
  return out
}

/** Luz, reflejo, sombra, exposición, contraste y ruido: lo que cambia de un fotograma a otro es sólo el ruido. */
function revelar(img, p, azar) {
  const px = new Uint8Array(img.length)
  const luz = p.luz ?? 1
  const sombra = p.sombra // { angulo, pos, fuerza }
  const reflejo = p.reflejo // { x, y, radio, fuerza }
  const contraste = p.contraste ?? 1
  const sigma = p.ruido ?? 2
  const cs = sombra ? Math.cos(rad(sombra.angulo)) : 0
  const sn = sombra ? Math.sin(rad(sombra.angulo)) : 0
  for (let y = 0; y < LADO; y += 1) {
    for (let x = 0; x < LADO; x += 1) {
      let v = img[y * LADO + x] * luz
      if (sombra) {
        const d = ((x - LADO / 2) * cs + (y - LADO / 2) * sn) / (LADO / 2) - sombra.pos
        v *= 1 - sombra.fuerza / (1 + Math.exp(-d * 12))
      }
      if (reflejo) {
        const d2 = ((x - reflejo.x) ** 2 + (y - reflejo.y) ** 2) / (2 * reflejo.radio ** 2)
        v += reflejo.fuerza * Math.exp(-d2)
      }
      let g = 255 * Math.min(1, Math.max(0, v))
      g = (g - 128) * contraste + 128
      g += azar.g() * sigma
      px[y * LADO + x] = g < 0 ? 0 : g > 255 ? 255 : g
    }
  }
  return { px, ancho: LADO, alto: LADO }
}

// --- Lector, tal como lo corre la app ------------------------------------------------------------------------------
const LISTA = nucleo.ROTACION_DEL_BUCLE
if (!FOTOGRAMAS) FOTOGRAMAS = LISTA.length
function leeBucle(base, p, payload, azar, turno0) {
  for (let f = 0; f < FOTOGRAMAS; f += 1) {
    const fotograma = revelar(base, p, azar)
    const r = nucleo.leerConEstrategias(fotograma, [LISTA[(turno0 + f) % LISTA.length]], jsQR)
    if (r) return r.texto === payload ? { ok: true, f: f + 1 } : { ok: false, falso: true }
  }
  return { ok: false }
}
function leeFoto(base, p, payload, azar) {
  const r = nucleo.leerConEstrategias(revelar(base, p, azar), nucleo.ESTRATEGIAS, jsQR)
  return r ? (r.texto === payload ? { ok: true } : { ok: false, falso: true }) : { ok: false }
}

// --- Escenarios ---------------------------------------------------------------------------------------------------
// Cada uno devuelve los parámetros de UNA prueba (con azar). `d` en mm; el sol de febrero y la lluvia mandan.
const rango = (az, a, b) => az.entre(a, b)
const signo = (az) => (az.u() < 0.5 ? -1 : 1)
const ESCENARIOS = {
  'limpio a 15 cm': (az) => ({ d: 150, roll: rango(az, 0, 90) }),
  'limpio a 25 cm': (az) => ({ d: 250, roll: rango(az, 0, 90) }),
  'limpio a 35 cm': (az) => ({ d: 350, roll: rango(az, 0, 90) }),
  'limpio a 45 cm': (az) => ({ d: 450, roll: rango(az, 0, 90) }),
  'limpio a 80 cm': (az) => ({ d: 800, roll: rango(az, 0, 90) }),
  'limpio a 100 cm': (az) => ({ d: 1000, roll: rango(az, 0, 90) }),
  'limpio a 60 cm': (az) => ({ d: 600, roll: rango(az, 0, 90) }),
  'inclinada 30° (25 cm)': (az) => ({ d: 250, yaw: signo(az) * 30, pitch: rango(az, -10, 10), roll: rango(az, 0, 90) }),
  'inclinada 50° (25 cm)': (az) => ({ d: 250, yaw: signo(az) * 50, pitch: rango(az, -10, 10), roll: rango(az, 0, 90) }),
  'inclinada 60° (20 cm)': (az) => ({ d: 200, yaw: signo(az) * 60, pitch: rango(az, -10, 10), roll: rango(az, 0, 90) }),
  'desenfocada σ2 (30 cm)': (az) => ({ d: 300, desenfoque: 2, roll: rango(az, 0, 90) }),
  'desenfocada σ2,5 (30 cm)': (az) => ({ d: 300, desenfoque: 2.5, roll: rango(az, 0, 90) }),
  'desenfocada σ3 (30 cm)': (az) => ({ d: 300, desenfoque: 3, roll: rango(az, 0, 90) }),
  'movida 8 px (30 cm)': (az) => ({ d: 300, mov: 8, movAng: rango(az, 0, 180), roll: rango(az, 0, 90) }),
  'movida 14 px (30 cm)': (az) => ({ d: 300, mov: 14, movAng: rango(az, 0, 180), roll: rango(az, 0, 90) }),
  'ruido σ20 (30 cm)': (az) => ({ d: 300, ruido: 20, roll: rango(az, 0, 90) }),
  'poca luz y ruido σ22 (25 cm)': (az) => ({ d: 250, luz: 0.3, contraste: 0.8, ruido: 22, roll: rango(az, 0, 90) }),
  'contraste bajo (niebla, 25 cm)': (az) => ({ d: 250, luz: 0.9, contraste: 0.22, ruido: 6, roll: rango(az, 0, 90) }),
  'reflejo de plástico (25 cm)': (az) => ({
    d: 250, roll: rango(az, 0, 90),
    reflejo: { x: rango(az, 250, 470), y: rango(az, 250, 470), radio: rango(az, 60, 100), fuerza: rango(az, 0.3, 0.6) },
  }),
  'sol y sombra a medias (25 cm)': (az) => ({
    d: 250, roll: rango(az, 0, 90), luz: 1.2,
    sombra: { angulo: rango(az, 0, 360), pos: rango(az, -0.2, 0.2), fuerza: rango(az, 0.7, 0.88) },
  }),
  'suciedad 15 % (25 cm)': (az) => {
    // Una mancha en la banda central de datos: sin tapar un patrón de posición (ahí no lee NADIE, ni con nivel H).
    const x0 = Math.floor(rango(az, 4, 19))
    const y0 = Math.floor(rango(az, 13, 15))
    return { d: 250, roll: rango(az, 0, 90), oclusion: { x0, y0, x1: x0 + 11, y1: y0 + 7 } }
  },
  'en una esquina del encuadre (30 cm)': (az) => ({ d: 300, cx: rango(az, 130, 200), cy: rango(az, 130, 200), roll: rango(az, 0, 90) }),
  'normal de campo a 30 cm': (az) => ({ d: 300, luz: 0.7, ruido: 10, desenfoque: 1, mov: 3, movAng: rango(az, 0, 180), yaw: signo(az) * 15, roll: rango(az, 0, 90) }),
  'normal de campo a 40 cm': (az) => ({ d: 400, luz: 0.7, ruido: 10, desenfoque: 1, mov: 3, movAng: rango(az, 0, 180), yaw: signo(az) * 15, roll: rango(az, 0, 90) }),
  'normal de campo a 50 cm': (az) => ({ d: 500, luz: 0.7, ruido: 10, desenfoque: 1, mov: 3, movAng: rango(az, 0, 180), yaw: signo(az) * 15, roll: rango(az, 0, 90) }),
  'normal de campo a 70 cm': (az) => ({ d: 700, luz: 0.7, ruido: 10, desenfoque: 1, mov: 3, movAng: rango(az, 0, 180), yaw: signo(az) * 15, roll: rango(az, 0, 90) }),
  'jugador cansado: 40 cm, movida 5, inclinada 25°': (az) => ({
    d: 400, mov: 5, movAng: rango(az, 0, 180), yaw: signo(az) * 25, roll: rango(az, 0, 90), ruido: 10, desenfoque: 1,
  }),
  'campo difícil: sombra + ruido + 35 cm + inclinada 35°': (az) => ({
    d: 350, yaw: signo(az) * 35, pitch: rango(az, -10, 10), roll: rango(az, 0, 90), luz: 0.55, ruido: 18, desenfoque: 1,
    mov: 4, movAng: rango(az, 0, 180),
    sombra: { angulo: rango(az, 0, 360), pos: rango(az, -0.2, 0.2), fuerza: 0.6 },
  }),
  'lluvia: reflejo + gotas (ruido) + 30 cm': (az) => ({
    d: 300, roll: rango(az, 0, 90), luz: 0.8, ruido: 14, desenfoque: 1.2,
    reflejo: { x: rango(az, 250, 470), y: rango(az, 250, 470), radio: rango(az, 70, 120), fuerza: rango(az, 0.25, 0.5) },
  }),
}

// --- Correr -------------------------------------------------------------------------------------------------------
const ALFA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const resultados = []
const t0 = Date.now()
let totalBucle = 0
let totalFoto = 0
let total = 0
let falsos = 0
for (const [nombre, hacer] of Object.entries(ESCENARIOS).filter((_, i) => i % PARTES === PARTE)) {
  if (SOLO && !nombre.includes(SOLO)) continue
  let okB = 0
  let okF = 0
  let framesSuma = 0
  for (let i = 0; i < PRUEBAS; i += 1) {
    const az = creaAzar(1000 + i * 7919 + nombre.length * 31)
    let payload = 'SAGA'
    for (let k = 0; k < 6; k += 1) payload += ALFA[Math.floor(az.u() * 32)]
    const qr = matriz(payload)
    const p = hacer(az)
    // Los escenarios se escriben en píxeles de 720: se pasan a la resolución pedida (el desenfoque es físico).
    for (const clave of ['cx', 'cy', 'desenfoque', 'mov']) if (p[clave] !== undefined) p[clave] *= K
    if (p.reflejo) p.reflejo = { ...p.reflejo, x: p.reflejo.x * K, y: p.reflejo.y * K, radio: p.reflejo.radio * K }
    let base = escena(qr, p)
    base = gaussiano(base, Math.sqrt((0.55 * K) ** 2 + (p.desenfoque || 0) ** 2))
    base = movimiento(base, p.mov || 0, p.movAng || 0)
    const b = leeBucle(base, p, payload, az, Math.floor(az.u() * LISTA.length))
    const f = SIN_FOTO ? { ok: false } : leeFoto(base, p, payload, az)
    if (b.ok) { okB += 1; framesSuma += b.f }
    if (f.ok) okF += 1
    if (b.falso || f.falso) falsos += 1
  }
  resultados.push({ nombre, bucle: okB / PRUEBAS, foto: okF / PRUEBAS, fotogramas: okB ? framesSuma / okB : null })
  totalBucle += okB
  totalFoto += okF
  total += PRUEBAS
  if (!JSON_SALIDA) {
    process.stdout.write(
      `${nombre.padEnd(56)} bucle ${String(Math.round((okB / PRUEBAS) * 100)).padStart(3)} %   foto ${String(Math.round((okF / PRUEBAS) * 100)).padStart(3)} %\n`
    )
  }
}
rmSync(temporal, { recursive: true, force: true })
const resumen = {
  bucle: totalBucle / total,
  foto: totalFoto / total,
  lecturasFalsas: falsos,
  segundos: (Date.now() - t0) / 1000,
  resultados,
}
if (JSON_SALIDA) process.stdout.write(JSON.stringify(resumen))
else
  process.stdout.write(
    `\nTOTAL  bucle ${(resumen.bucle * 100).toFixed(1)} %   foto ${(resumen.foto * 100).toFixed(1)} %   lecturas falsas ${falsos}   (${resumen.segundos.toFixed(0)} s)\n`
  )
