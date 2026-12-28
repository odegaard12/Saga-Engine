// node clip_dump.mjs <anims.glb> <clip> <salida.json> : giros locales medios de un clip (desde frontend/)
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const { MeshoptDecoder } = await import(pathToFileURL(createRequire(process.cwd() + '/x.js').resolve('meshoptimizer')).href); await MeshoptDecoder.ready
const [f, nm, sal] = process.argv.slice(2), d = readFileSync(f), n = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + n)), bin = d.subarray(28 + n), V = new Map()
const T = { 5122: Int16Array, 5126: Float32Array }, P = { SCALAR: 1, VEC3: 3, VEC4: 4 }
const vista = i => { if (!V.has(i)) { const e = j.bufferViews[i].extensions.EXT_meshopt_compression, o = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(o, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter); V.set(i, [o, e.byteStride]) } return V.get(i) }
const leer = i => { const a = j.accessors[i], [o, s] = vista(a.bufferView), C = T[a.componentType], c = P[a.type], v = []; for (let k = 0; k < a.count; k++) { const b = (a.byteOffset || 0) + k * s; v.push(Array.from(new C(o.slice(b, b + c * C.BYTES_PER_ELEMENT).buffer), x => a.normalized ? x / 32767 : x)) } return v }
const a = j.animations.find(x => x.name === nm), R = {}
for (const c of a.channels) if (c.target.path === 'rotation') { const q = leer(a.samplers[c.sampler].output), m = [0, 0, 0, 0]; for (const x of q) { const s = Math.sign(x[0] * q[0][0] + x[1] * q[0][1] + x[2] * q[0][2] + x[3] * q[0][3]) || 1; for (let i = 0; i < 4; i++) m[i] += s * x[i] } const l = Math.hypot(...m); R[j.nodes[c.target.node].name.replace('mixamorig:', '')] = m.map(x => x / l) }
writeFileSync(sal, JSON.stringify(R)); console.log(nm, Object.keys(R).length, R.Hips)
