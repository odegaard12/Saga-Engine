// 2/12: recortarTransparente (mapa/recorteDeImagenes.ts): quita lo que es alfa 0 sin mover el ancla. Salida: JSON.
const { crearCargador } = require('./cargarTs.cjs')
const { recortarTransparente } = crearCargador({}) ('src/player/components/mapa/recorteDeImagenes.ts')
function imagen(w, h, cajas) {
  const data = new Uint8Array(w * h * 4)
  for (const [x0, y0, x1, y1, v] of cajas) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data.set([v, 10, 20, 255], (y * w + x) * 4)
  return { width: w, height: h, data }
}
// Lo que cae sobre el ancla: posición (en px de la imagen) de cada píxel opaco respecto al ancla.
function relativos(im, ancla) {
  const r = []
  const ax = im.width / 2, ay = ancla === 'centro' ? im.height / 2 : im.height
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) { const o = (y * im.width + x) * 4; if (im.data[o + 3]) r.push([x + 0.5 - ax, y + 0.5 - ay, im.data[o]].join(',')) }
  return r.sort()
}
const igual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
const casos = {}
for (const [nombre, w, h, cajas, ancla] of [
  ['poste', 216, 360, [[50, 101, 165, 347, 7], [100, 130, 120, 150, 9]], 'abajo'],
  ['monedaDe3D', 216, 360, [[51, 23, 174, 165, 5]], 'abajo'],
  ['moneda2D', 240, 240, [[76, 77, 163, 165, 3]], 'centro'],
  ['suelo impar', 327, 327, [[86, 86, 240, 240, 4]], 'centro'],
  ['asimetrico', 100, 100, [[10, 30, 60, 90, 6]], 'centro'],
]) {
  const o = imagen(w, h, cajas), c = recortarTransparente(o, ancla)
  casos[nombre] = { de: o.width + 'x' + o.height, a: c.width + 'x' + c.height, pixelesAntes: o.width * o.height, pixelesDespues: c.width * c.height, mismoAncla: igual(relativos(o, ancla), relativos(c, ancla)), paridad: [(o.width - c.width) % 2, (o.height - c.height) % 2] }
}
casos.vacia = (() => { const o = imagen(10, 10, []); return recortarTransparente(o, 'centro') === o })()
casos.llena = (() => { const o = imagen(10, 10, [[0, 0, 9, 9, 1]]); return recortarTransparente(o, 'abajo') === o })()
process.stdout.write(JSON.stringify(casos))
