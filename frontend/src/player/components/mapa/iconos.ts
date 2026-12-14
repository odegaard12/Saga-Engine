/**
 * Dibujos en canvas de los iconos del mapa: funciones puras, devuelven ImageData (sacado tal cual de MapSurfaceGL.tsx).
 */
import type * as maplibregl from 'maplibre-gl'
import { COLOR_TIPO, OSCURO_TIPO } from '../bolaRenderizada'
import { type TipoDeNodo } from '../nodosTresD'
import { anilloDeFicha, CHAPA_DE_HECHO, radioDeFicha, type EstadoDeFicha } from './fichaDeNodo'
import { DESPLAZAMIENTO_PIES_PX } from '../../avatares/retratoDeMapa'
import { RADIO_ENTRADA_PX, COLOR_NODO_ACTUAL } from './capas'
import { BRAZO_FOTO_PX, DIRECCIONES_FOTO, LADO_FOTO_PX, RADIO_PUNTA_PX, cajaDeFoto, leerIconoDeFoto } from './brazoDeFoto'
import { pintarChapitaDeGrupo } from './marcaDeGrupo'
import { pintarMarcaDeTipo } from './marcaDeTipo'

/**
 * Dibuja una chincheta con el número dentro, en un canvas.
 *
 * A doble resolución (`pixelRatio: 2` al registrarla) para que no salga
 * borrosa en un móvil. Forma: cabeza redonda con luz arriba y borde
 * oscuro, punta hacia abajo, y una sombra elíptica en el suelo que es lo
 * que la hace parecer CLAVADA y no pegada a la pantalla.
 */
export function dibujarChincheta(numero: string, color: string): ImageData | null {
  const ancho = 56
  const alto = 72
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * 2
  lienzo.height = alto * 2
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(2, 2)

  // Sombra en el suelo, bajo la punta.
  ctx.save()
  ctx.translate(ancho / 2, alto - 4)
  ctx.scale(1, 0.38)
  const sombra = ctx.createRadialGradient(0, 0, 2, 0, 0, 16)
  sombra.addColorStop(0, 'rgba(0,0,0,.55)')
  sombra.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sombra
  ctx.beginPath()
  ctx.arc(0, 0, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Cuerpo: círculo arriba + punta abajo, en un solo trazo.
  const cx = ancho / 2
  const cy = 24
  const r = 19
  ctx.beginPath()
  ctx.arc(cx, cy, r, Math.PI * 0.8, Math.PI * 0.2, false)
  ctx.lineTo(cx, alto - 6)
  ctx.closePath()
  const luz = ctx.createRadialGradient(cx - 6, cy - 7, 2, cx, cy, r + 6)
  luz.addColorStop(0, 'rgba(255,255,255,.55)')
  luz.addColorStop(0.35, color)
  luz.addColorStop(1, 'rgba(0,0,0,.45)')
  ctx.fillStyle = luz
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#0b1220'
  ctx.stroke()

  // Disco claro para que el número se lea sobre cualquier color.
  ctx.beginPath()
  ctx.arc(cx, cy, 12.5, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,.92)'
  ctx.fill()

  ctx.fillStyle = '#0b1220'
  ctx.font = `900 ${numero.length > 1 ? 14 : 16}px system-ui, -apple-system, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(numero, cx, cy + 0.5)

  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * La BOLA de un nodo, como imagen para un símbolo del mapa.
 *
 * Los nodos se dibujaban con three.js dentro del lienzo de MapLibre y en
 * el móvil salían serrados -sin antialiasing de contexto, y activarlo
 * rompía las fotos-, además de temblar al mover el mapa. Un símbolo lo
 * pinta el propio MapLibre, a tres veces la resolución de pantalla, en el
 * mismo fotograma y a la altura exacta del terreno: nítido a cualquier
 * zoom y sin nada que parpadee. El aspecto de bola (luz, sombra, brillo)
 * va horneado en la imagen; el número, la chapa del tipo y la peana con
 * la forma del tipo, también.
 */
export function dibujarBola(numero: string, estado: 'hecho' | 'actual' | 'pendiente' | 'oro', tipo: TipoDeNodo): ImageData | null {
  const escala = 3
  const ancho = 64
  const alto = 92
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * escala
  lienzo.height = alto * escala
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)

  // El color es el TIPO, como en 3D (poképaradas); el hecho, apagado.
  // 'oro': el hecho recién completado, dorado sólo mientras dura la celebración (ver ORO_MONEDA_MS).
  const color = estado === 'oro' ? '#fbbf24' : estado === 'hecho' ? '#94a3b8' : COLOR_TIPO[tipo] // no-tema: color horneado en la imagen del nodo
  const oscuro = estado === 'oro' ? '#b45309' : estado === 'hecho' ? '#475569' : OSCURO_TIPO[tipo] // no-tema: color horneado en la imagen del nodo
  const cx = ancho / 2
  const suelo = alto - 8
  const r = estado === 'actual' ? 21 : 18
  const cy = suelo - 34 - r

  // Suelo: sombra, aro de color y peana con la forma del tipo, aplastados
  // como los vería la cámara inclinada.
  ctx.save()
  ctx.translate(cx, suelo)
  ctx.scale(1, 0.4)
  const sombra = ctx.createRadialGradient(0, 0, 2, 0, 0, 20)
  sombra.addColorStop(0, 'rgba(0,0,0,.5)')
  sombra.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sombra
  ctx.beginPath()
  ctx.arc(0, 0, 20, 0, Math.PI * 2)
  ctx.fill()
  const aro = ctx.createRadialGradient(0, 0, 10, 0, 0, 19)
  aro.addColorStop(0, 'rgba(0,0,0,0)')
  aro.addColorStop(0.55, color + 'cc')
  aro.addColorStop(1, color + '00')
  ctx.fillStyle = aro
  ctx.beginPath()
  ctx.arc(0, 0, 19, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(15,23,42,.85)' // no-tema: peana horneada en la imagen, no un color de pantalla
  ctx.beginPath()
  if (tipo === 'qr') {
    ctx.rect(-8, -8, 16, 16)
  } else if (tipo === 'minijuego') {
    ctx.moveTo(0, -10)
    ctx.lineTo(10, 7)
    ctx.lineTo(-10, 7)
    ctx.closePath()
  } else if (tipo === 'coleccionable') {
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i
      const x = Math.cos(a) * 9.5
      const y = Math.sin(a) * 9.5
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
  } else {
    ctx.arc(0, 0, 9, 0, Math.PI * 2)
  }
  ctx.fill()
  ctx.restore()

  // Mástil: canto oscuro y alma clara.
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(11,18,32,.5)'
  ctx.lineWidth = 4.5
  ctx.beginPath()
  ctx.moveTo(cx, suelo - 2)
  ctx.lineTo(cx, cy + r - 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,.9)'
  ctx.lineWidth = 2.5
  ctx.stroke()

  // La bola: luz arriba a la izquierda, sombra abajo a la derecha.
  const luz = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05)
  luz.addColorStop(0, 'rgba(255,255,255,.95)')
  luz.addColorStop(0.28, color)
  luz.addColorStop(1, oscuro)
  ctx.fillStyle = luz
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(11,18,32,.55)'
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,.35)'
  ctx.beginPath()
  ctx.ellipse(cx - r * 0.3, cy - r * 0.45, r * 0.32, r * 0.2, -0.6, 0, Math.PI * 2)
  ctx.fill()

  // Disco claro con el número: se lee sobre cualquier color.
  const rd = r * 0.62
  ctx.beginPath()
  ctx.arc(cx, cy, rd, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,.95)'
  ctx.fill()
  ctx.fillStyle = '#0b1220'
  ctx.font = `900 ${numero.length > 1 ? rd * 1.15 : rd * 1.35}px system-ui, -apple-system, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(numero, cx, cy + 0.5)

  // Chapa del tipo, arriba a la derecha.
  const bx = cx + r * 0.72
  const by = cy - r * 0.72
  ctx.beginPath()
  ctx.arc(bx, by, 7.5, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = oscuro
  ctx.strokeStyle = oscuro
  ctx.lineWidth = 1.6
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (tipo === 'checkpoint') {
    ctx.moveTo(bx - 2.5, by - 4)
    ctx.lineTo(bx - 2.5, by + 4)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(bx - 2.5, by - 4)
    ctx.lineTo(bx + 3.5, by - 4)
    ctx.lineTo(bx + 2, by - 1.5)
    ctx.lineTo(bx + 3.5, by + 1)
    ctx.lineTo(bx - 2.5, by + 1)
    ctx.closePath()
    ctx.fill()
  } else if (tipo === 'qr') {
    ctx.rect(bx - 4, by - 4, 2.8, 2.8)
    ctx.rect(bx + 1.2, by - 4, 2.8, 2.8)
    ctx.rect(bx - 4, by + 1.2, 2.8, 2.8)
    ctx.rect(bx + 1.6, by + 1.6, 2, 2)
    ctx.fill()
  } else if (tipo === 'coleccionable') {
    ctx.moveTo(bx, by - 4.2)
    ctx.lineTo(bx + 4, by - 1)
    ctx.lineTo(bx, by + 4.2)
    ctx.lineTo(bx - 4, by - 1)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.moveTo(bx - 2.6, by - 3.6)
    ctx.lineTo(bx + 3.6, by)
    ctx.lineTo(bx - 2.6, by + 3.6)
    ctx.closePath()
    ctx.fill()
  }

  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

function discoLleno(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function conSombra(ctx: CanvasRenderingContext2D, si: boolean) {
  ctx.shadowColor = si ? 'rgba(0,0,0,.45)' : 'transparent' // no-tema: sombra horneada en la imagen del nodo
  ctx.shadowBlur = si ? 4 : 0
  ctx.shadowOffsetY = si ? 1.5 : 0
}

/**
 * 10/12 (el organizador: «el número no está centrado»): el texto con su TINTA centrada en (x, y), en los dos ejes. `textBaseline:
 * 'middle'` centra la caja de la fuente, no el dibujo de las cifras (quedaban altas y, el «1», corridas a un lado).
 */
export function escribirCentrado(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number) {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(texto)
  ctx.fillText(texto, x - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
}

function marcaDeHecho(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.strokeStyle = '#ffffff' // no-tema: horneado en la imagen del nodo
  ctx.lineWidth = s * 0.32
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x - s * 0.45, y + s * 0.02)
  ctx.lineTo(x - s * 0.12, y + s * 0.36)
  ctx.lineTo(x + s * 0.5, y - s * 0.34)
  ctx.stroke()
}

/**
 * 29/11 (el organizador eligió la C de tres propuestas, «estación»): en 2D el nodo es una parada sobre la línea, centrada en su
 * punto. El en juego, disco del color del tipo con borde blanco y el número en blanco; el siguiente y los pendientes,
 * disco blanco con anillo del color del tipo y el número oscuro (el siguiente, más grande y con el anillo más grueso);
 * los hechos (06/12), la misma estación apagada con su número y una chapa verde ✓ abajo a la derecha, como la moneda 3D (canto dorado mientras dura la celebración). El radio de entrada lo pinta aparte el mapa,
 * en metros (radiosDeEntrada.ts). Medidas en fichaDeNodo.ts. Lienzo de 80 px a escala 3, horneado una vez por nombre.
 */
/** `grupo`: juego de grupo (30/11): la estación de siempre con la chapita de siluetas arriba a la derecha (marcaDeGrupo.ts). */
export function dibujarMoneda(numero: string, estado: EstadoDeFicha, tipo: TipoDeNodo, grupo = false): ImageData | null {
  const escala = 3
  const lado = 80
  const lienzo = document.createElement('canvas')
  lienzo.width = lado * escala
  lienzo.height = lado * escala
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)
  const c = lado / 2
  const r = radioDeFicha(estado)
  const anillo = anilloDeFicha(estado)
  if (estado === 'hecho' || estado === 'oro') {
    // 06/12: la estación de los pendientes, apagada (como la moneda gris del 3D) y con su número; la chapa verde ✓ abajo a la
    // derecha dice que está hecho. 'oro': el canto dorado mientras dura la celebración.
    conSombra(ctx, true)
    discoLleno(ctx, c, c, r, estado === 'oro' ? '#f59e0b' : '#94a3b8') // no-tema: horneado en la imagen del nodo
    conSombra(ctx, false)
    discoLleno(ctx, c, c, r - anillo, estado === 'oro' ? '#fef3c7' : '#e2e8f0') // no-tema: horneado en la imagen del nodo
    ctx.fillStyle = '#475569' // no-tema: número horneado en la imagen del nodo
    // 07/12: el número un poco menor, lejos de la chapa ✓ (abajo a la derecha): siempre se lee.
    // 10/12 (el organizador: «el número no está centrado»): en el centro del disco, como en los demás; con el disco de 11 la chapa
    // ✓ (esquina) y la marca de tipo (esquina opuesta) quedan fuera de su caja.
    const alto = r * 0.86
    ctx.font = `900 ${numero.length > 1 ? alto * 0.86 : alto}px system-ui, -apple-system, "Segoe UI", sans-serif`
    escribirCentrado(ctx, numero, c, c)
    const { radio, borde, desfase } = CHAPA_DE_HECHO
    const cx = c + r * desfase
    const cy = c + r * desfase
    discoLleno(ctx, cx, cy, radio + borde, '#ffffff') // no-tema: horneado en la imagen del nodo
    discoLleno(ctx, cx, cy, radio, '#16a34a') // no-tema: chapa de hecho horneada
    marcaDeHecho(ctx, cx, cy, radio * 0.95)
    pintarMarcaDeTipo(ctx, c, r, tipo)
    if (grupo) pintarChapitaDeGrupo(ctx, c + r * 0.82, c - r * 0.82, 7, true)
    return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
  }
  const color = COLOR_TIPO[tipo] // no-tema: color horneado en la imagen del nodo
  const actual = estado === 'actual'
  conSombra(ctx, true)
  discoLleno(ctx, c, c, r, actual ? '#ffffff' : color) // no-tema: horneado en la imagen del nodo
  conSombra(ctx, false)
  discoLleno(ctx, c, c, r - anillo, actual ? color : '#ffffff') // no-tema: horneado en la imagen del nodo
  ctx.fillStyle = actual ? '#ffffff' : '#0b1220' // no-tema: número horneado en la imagen del nodo
  const alto = r * (actual ? 1.05 : 0.95)
  ctx.font = `900 ${numero.length > 1 ? alto * 0.86 : alto}px system-ui, -apple-system, "Segoe UI", sans-serif`
  escribirCentrado(ctx, numero, c, c)
  pintarMarcaDeTipo(ctx, c, r, tipo)
  if (grupo) pintarChapitaDeGrupo(ctx, c + r * 0.82, c - r * 0.82, actual ? 9.5 : 8, false)
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * 28/11 (organizador: «no un disco negro»): un grupo de nodos a vista de comarca es una pila de estaciones con los colores de
 * sus nodos (hasta 3, `capas` de abajo arriba como «estado.tipo») y el número en la de encima. Mismo lienzo y centro que
 * `dibujarMoneda`, así comparte capa y tamaño con las estaciones sueltas.
 * 07/12 (Óscar: «en 2D lejano los nodos se agrupan muy mal, aparecen feos»): seguía con las bolas con degradado de antes de la
 * «estación» (29/11) y no pegaba con las fichas de al lado. Ahora, la misma piel: debajo, estaciones (disco blanco con anillo
 * del color del tipo; gris si está hecho) asomando arriba a la derecha; encima, el disco del grupo, pizarra con borde blanco
 * y la cuenta en blanco, grande para que se lea.
 */
export function dibujarPilaDeMonedas(cuantos: number, capas: readonly { estado: string; tipo: TipoDeNodo }[]): ImageData | null {
  const escala = 3
  const lado = 80
  const lienzo = document.createElement('canvas')
  lienzo.width = lado * escala
  lienzo.height = lado * escala
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)
  const lista = capas.slice(0, 3)
  const rTapa = radioDeFicha('actual')
  const rDebajo = radioDeFicha('pendiente') + 1.5
  // Las de debajo, de la más lejana a la más cercana: cada una asoma un poco más arriba y a la derecha.
  const debajo = lista.slice(0, -1)
  debajo.forEach((capa, i) => {
    const paso = (debajo.length - i) * 5.5
    const x = lado / 2 + paso
    const y = lado / 2 - paso
    const hecho = capa.estado.startsWith('hecho')
    conSombra(ctx, true)
    discoLleno(ctx, x, y, rDebajo, hecho ? '#94a3b8' : COLOR_TIPO[capa.tipo]) // no-tema: horneado en la imagen del nodo
    conSombra(ctx, false)
    discoLleno(ctx, x, y, rDebajo - 2.4, hecho ? '#e2e8f0' : '#ffffff') // no-tema: horneado en la imagen del nodo
  })
  const c = lado / 2
  conSombra(ctx, true)
  discoLleno(ctx, c, c, rTapa, '#ffffff') // no-tema: borde blanco horneado en la imagen del nodo
  conSombra(ctx, false)
  discoLleno(ctx, c, c, rTapa - 2.2, '#1e293b') // no-tema: pizarra horneada en la imagen del nodo
  ctx.fillStyle = '#ffffff' // no-tema: cuenta horneada en la imagen del nodo
  const texto = String(Math.min(cuantos, 99))
  const alto = rTapa * (texto.length > 1 ? 0.95 : 1.15)
  ctx.font = `900 ${alto}px system-ui, -apple-system, "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(texto, c, c + alto * 0.04)
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/** Resplandor del nodo en juego, del mismo tamaño que la bola: late por `icon-opacity`. */
/**
 * El radio de entrada, visto desde arriba: velo muy suave dentro y un anillo
 * que brilla justo en el borde, del color del tipo. Nada de relleno oscuro
 * (el círculo de antes, "cutre" y "demasiado oscuro").
 */
export function dibujarEntrada(tipo: TipoDeNodo): ImageData | null {
  const escala = 2
  const lado = RADIO_ENTRADA_PX * 2 * escala
  const lienzo = document.createElement('canvas')
  lienzo.width = lado
  lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  const c = lado / 2
  const hex = COLOR_TIPO[tipo]
  const g = ctx.createRadialGradient(c, c, 0, c, c, c)
  g.addColorStop(0, hex + '0f')
  g.addColorStop(0.78, hex + '1a')
  g.addColorStop(0.9, hex + '59')
  g.addColorStop(0.965, hex + 'e6')
  g.addColorStop(1, hex + '00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, lado, lado)
  return ctx.getImageData(0, 0, lado, lado)
}

export function dibujarHalo(centroY = 92 - 8 - 34 - 21, ancho = 64, alto = 92): ImageData | null {
  const escala = 3
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * escala
  lienzo.height = alto * escala
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)
  const cx = ancho / 2
  const r = 21
  const cy = centroY
  const g = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.5)
  g.addColorStop(0, COLOR_NODO_ACTUAL + 'aa')
  g.addColorStop(1, COLOR_NODO_ACTUAL + '00')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2)
  ctx.fill()
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * Enmarca una miniatura como foto de campo: cuadrado con esquinas
 * redondeadas, marco blanco grueso y sombra en el suelo bajo la base.
 * Sin imagen (aún cargando, o fallida) deja el marco con un gris neutro:
 * el sitio se ve igual, la foto llega cuando llega.
 */
/**
 * El montón de fotos de un nodo: dos tarjetas detrás, la primera foto
 * delante y cuántas hay. Antes las de un nodo no se veían hasta el zoom 18 y
 * entonces salían en fila, pequeñas y encima del camino ("se ven mal").
 */
export function dibujarPila(imagen: HTMLImageElement | null, cuantas: number): ImageData | null {
  const lado = 64
  const lienzo = document.createElement('canvas')
  lienzo.width = lado * 2
  lienzo.height = lado * 2
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(2, 2)
  const tarjeta = (angulo: number, dx: number, dy: number) => {
    ctx.save()
    ctx.translate(30 + dx, 36 + dy)
    ctx.rotate((angulo * Math.PI) / 180)
    ctx.beginPath()
    ctx.roundRect(-21, -21, 42, 42, 7)
    ctx.fillStyle = '#e2e8f0'
    ctx.shadowColor = 'rgba(0,0,0,.4)'
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 2
    ctx.fill()
    ctx.restore()
  }
  if (cuantas > 2) tarjeta(-12, -4, 1)
  if (cuantas > 1) tarjeta(9, 4, 0)
  // La de delante, con la foto.
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(8, 14, 44, 44, 8)
  ctx.fillStyle = '#f8fafc'
  ctx.shadowColor = 'rgba(0,0,0,.45)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(11, 17, 38, 38, 6)
  ctx.clip()
  if (imagen) {
    const escala = Math.max(38 / imagen.width, 38 / imagen.height)
    const w = imagen.width * escala
    const h = imagen.height * escala
    ctx.drawImage(imagen, 11 + (38 - w) / 2, 17 + (38 - h) / 2, w, h)
  } else {
    ctx.fillStyle = '#94a3b8' // no-tema: color horneado en la imagen del montón
    ctx.fillRect(11, 17, 38, 38)
  }
  ctx.restore()
  // Cuántas.
  if (cuantas > 1) {
    ctx.beginPath()
    ctx.arc(50, 15, 11, 0, Math.PI * 2)
    ctx.fillStyle = '#0f172a' // no-tema: color horneado en la imagen del montón
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 12px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(cuantas > 99 ? '99+' : String(cuantas), 50, 15.5)
  }
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * 07/12: el marcador de grupo de fotos de campo de lejos (agruparFotos.ts): dos tarjetas de pizarra detrás, la miniatura
 * ya guardada delante y «×N» grande en una pastilla oscura. Se pinta con la piel del juego (pizarra, borde blanco).
 */
export function dibujarGrupoDeFotos(imagen: HTMLImageElement | null, cuantas: number): ImageData | null {
  const ancho = 84
  const alto = 72
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * 2
  lienzo.height = alto * 2
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(2, 2)
  const tarjeta = (angulo: number, dx: number) => {
    ctx.save()
    ctx.translate(36 + dx, 40)
    ctx.rotate((angulo * Math.PI) / 180)
    ctx.beginPath()
    ctx.roundRect(-23, -23, 46, 46, 8)
    ctx.fillStyle = '#334155' // no-tema: pizarra horneada en la imagen del grupo
    ctx.shadowColor = 'rgba(0,0,0,.45)' // no-tema: horneado en la imagen del grupo
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 2
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = '#f8fafc' // no-tema: horneado en la imagen del grupo
    ctx.stroke()
    ctx.restore()
  }
  tarjeta(-11, -5)
  tarjeta(9, 5)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(13, 17, 46, 46, 8)
  ctx.fillStyle = '#f8fafc' // no-tema: horneado en la imagen del grupo
  ctx.shadowColor = 'rgba(0,0,0,.5)' // no-tema: horneado en la imagen del grupo
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(16, 20, 40, 40, 6)
  ctx.clip()
  if (imagen) {
    const escala = Math.max(40 / imagen.width, 40 / imagen.height)
    const w = imagen.width * escala
    const h = imagen.height * escala
    ctx.drawImage(imagen, 16 + (40 - w) / 2, 20 + (40 - h) / 2, w, h)
  } else {
    ctx.fillStyle = '#94a3b8' // no-tema: hueco de foto sin cargar
    ctx.fillRect(16, 20, 40, 40)
  }
  ctx.restore()
  // «×N»: pastilla de pizarra con borde blanco, arriba a la derecha, con texto grande.
  const texto = `×${cuantas > 99 ? '99+' : cuantas}`
  ctx.font = '800 16px system-ui, sans-serif'
  const w = Math.max(34, ctx.measureText(texto).width + 14)
  ctx.beginPath()
  ctx.roundRect(ancho - w - 1, 1, w, 26, 13)
  ctx.fillStyle = '#0f172a' // no-tema: pizarra horneada en la imagen del grupo
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#ffffff' // no-tema: horneado en la imagen del grupo
  ctx.stroke()
  ctx.fillStyle = '#ffffff' // no-tema: horneado en la imagen del grupo
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(texto, ancho - w / 2 - 1, 14.5)
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * La foto de campo con su BRAZO hacia la dirección `d` (ver brazoDeFoto.ts): la punta en el origen (el centro del punto de la punta), un
 * tallo fino hasta la tarjeta y la tarjeta al otro extremo. El icono es la caja justa de las dos cosas; su desplazamiento
 * (`DESPLAZAMIENTO_BRAZO_FOTO`) deja la punta en la coordenada.
 */
export function dibujarFoto(imagen: HTMLImageElement | null, d = 0): ImageData | null {
  const caja = cajaDeFoto(d)
  const lienzo = document.createElement('canvas')
  lienzo.width = caja.ancho * 2
  lienzo.height = caja.alto * 2
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(2, 2)
  ctx.translate(-caja.x0, -caja.y0) // origen = la punta
  const [ux, uy] = DIRECCIONES_FOTO[d]
  const cx = ux * BRAZO_FOTO_PX
  const cy = uy * BRAZO_FOTO_PX
  const lado = LADO_FOTO_PX

  // Sombra en el suelo bajo la punta.
  ctx.save()
  ctx.scale(1, 0.4)
  const sombra = ctx.createRadialGradient(0, 0, 2, 0, 0, 12)
  sombra.addColorStop(0, 'rgba(0,0,0,.5)') // no-tema: sombra horneada en la imagen de la foto
  sombra.addColorStop(1, 'rgba(0,0,0,0)') // no-tema: sombra horneada en la imagen de la foto
  ctx.fillStyle = sombra
  ctx.beginPath()
  ctx.arc(0, 0, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // El tallo: un trazo claro con un filo oscuro debajo, para que se lea sobre satélite claro y oscuro.
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(cx, cy)
  ctx.strokeStyle = 'rgba(15,23,42,.55)' // no-tema: horneado en la imagen de la foto
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = '#f8fafc' // no-tema: horneado en la imagen de la foto, como su marco
  ctx.lineWidth = 2.5
  ctx.stroke()
  // La punta: un punto claro con borde oscuro, en la coordenada.
  ctx.beginPath()
  ctx.arc(0, 0, RADIO_PUNTA_PX, 0, Math.PI * 2)
  ctx.fillStyle = '#f8fafc' // no-tema: horneado en la imagen de la foto
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(15,23,42,.7)' // no-tema: horneado en la imagen de la foto
  ctx.stroke()

  const x = cx - lado / 2
  const y = cy - lado / 2
  const radio = 9
  const trazarMarco = (inset: number) => {
    const r = Math.max(2, radio - inset)
    ctx.beginPath()
    ctx.roundRect(x + inset, y + inset, lado - inset * 2, lado - inset * 2, r)
  }
  trazarMarco(0)
  ctx.fillStyle = '#f8fafc' // no-tema: horneado en la imagen de la foto, como su marco
  ctx.shadowColor = 'rgba(0,0,0,.45)' // no-tema: horneado en la imagen de la foto
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fill()
  ctx.shadowColor = 'transparent'

  trazarMarco(3)
  ctx.save()
  ctx.clip()
  if (imagen) {
    // Recorte centrado, como `object-fit: cover`.
    const escala = Math.max((lado - 6) / imagen.width, (lado - 6) / imagen.height)
    const w = imagen.width * escala
    const h = imagen.height * escala
    ctx.drawImage(imagen, x + 3 + (lado - 6 - w) / 2, y + 3 + (lado - 6 - h) / 2, w, h)
  } else {
    // Gris de foto sin cargar: es un hueco, no un color de la piel. (no-tema)
    ctx.fillStyle = '#94a3b8' // no-tema
    ctx.fillRect(x, y, lado, lado)
  }
  ctx.restore()

  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}

/**
 * Registra en el mapa el icono `foto-<id>@<d>`: ya mismo un marco vacío (MapLibre no vuelve a pedir la misma imagen: sin esto, si la miniatura
 * tardara, la foto no saldría nunca) o, si la miniatura ya se bajó (`cache`), la foto entera; al llegar, se sustituye. Devuelve si el icono queda listo.
 */
export function registrarIconoDeFoto(mapa: maplibregl.Map, nombre: string, url: string | undefined, cache: Map<string, HTMLImageElement>, vivo: () => boolean): boolean {
  if (mapa.hasImage(nombre)) return true
  const l = leerIconoDeFoto(nombre)
  if (!l) return false
  const cargada = cache.get(l.id)
  const primera = dibujarFoto(cargada ?? null, l.d)
  if (primera) mapa.addImage(nombre, primera, { pixelRatio: 2 })
  if (cargada || !url) return !!primera
  const imagen = new Image()
  imagen.crossOrigin = 'anonymous'
  imagen.onload = () => {
    cache.set(l.id, imagen)
    const lista = dibujarFoto(imagen, l.d)
    if (!lista || !vivo()) return
    if (mapa.hasImage(nombre)) mapa.updateImage(nombre, lista)
    else mapa.addImage(nombre, lista, { pixelRatio: 2 })
  }
  imagen.src = url
  return !!primera
}

/**
 * El icono de un grupo de compañeros: disco oscuro con el número dentro, en el
 * mismo lienzo (64 × 84) y con los pies en el mismo sitio que los muñecos, para
 * que compartan ancla y desplazamiento en la capa.
 */
export function dibujarGrupo(cuantos: number): ImageData | null {
  const escala = 3
  const lienzo = document.createElement('canvas')
  lienzo.width = 64 * escala
  lienzo.height = 84 * escala
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)
  const cx = 32
  // 11/11: centrado en su punto, como los retratos (que ya no llevan punta): alto - DESPLAZAMIENTO_PIES_PX.
  const cy = 84 - DESPLAZAMIENTO_PIES_PX
  ctx.beginPath()
  ctx.arc(cx, cy, 22, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0,0,0,.45)'
  ctx.shadowBlur = 5
  ctx.shadowOffsetY = 2
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.beginPath()
  ctx.arc(cx, cy, 19, 0, Math.PI * 2)
  ctx.fillStyle = '#1f302b'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 20px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(Math.min(cuantos, 99)), cx, cy + 1)
  return ctx.getImageData(0, 0, lienzo.width, lienzo.height)
}
