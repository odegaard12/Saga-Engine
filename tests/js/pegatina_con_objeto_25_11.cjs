// 25/11/2026 (ensayo general): el objeto de una pegatina es el del NODO, no el texto leído. Ejecuta
// avance/decisiones.ts tal cual; lo comprueba tests/test_ensayo_general.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

const m = crearEntorno().cargar('src/player/avance/decisiones.ts')
const nodo = (extra) => ({ id: 9002, title: 'Pegatina', qr_payload: 'K7Q2-ZX', ...extra })

process.stdout.write(
  JSON.stringify({
    llave: m.objetoDePegatina(nodo({ physical_node_kind: 'collectible', physical_item_id: 'llave', physical_item_label: 'Llave' })),
    pista: m.objetoDePegatina(nodo({ physical_qr: { kind: 'clue', item_id: 'pista', label: 'Pista' } })),
    puerta: m.objetoDePegatina(nodo({ physical_node_kind: 'requirement', physical_item_id: 'llave' })),
    sin_objeto: m.objetoDePegatina(nodo({ physical_node_kind: 'collectible' })),
    minijuego: m.objetoDePegatina({ id: 3, title: 'Juego', reward_item_id: 'x' }),
    de_mapa: m.objetoDePegatina({ id: 4, title: 'Gemas', physical_node_kind: 'collectible', physical_item_id: 'gema', is_map_collectible: true }),
  })
)
