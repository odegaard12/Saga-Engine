import { abrirBaseConLimite } from './missionPack'

/**
 * La foto hecha y todavía no enviada se guarda en el móvil: si el jugador cierra la app, el sistema la mata por falta
 * de memoria o se va la batería, al volver a abrir la cámara la encuentra (con su nota) en la vista previa.
 *
 * Un hueco por jugador. La foto y la nota van en filas distintas: teclear la nota no reescribe los MB de la foto.
 * Caduca a las 24 h (una foto de ayer en otro sitio ya no es la del reto de hoy). Quien llama captura los fallos: sin
 * almacenamiento la cámara funciona igual, sólo que sin esta red.
 */

const BASE = 'SagaFotoBorrador'
const ALMACEN = 'borrador'
export const CADUCIDAD_BORRADOR_MS = 24 * 60 * 60 * 1000

type Fila = { id: string; valor: string; creada_ms: number }

const abrir = () =>
  abrirBaseConLimite(BASE, 1, (db) => {
    if (!db.objectStoreNames.contains(ALMACEN)) db.createObjectStore(ALMACEN, { keyPath: 'id' })
  })

async function operar<T>(modo: IDBTransactionMode, uso: (a: IDBObjectStore) => IDBRequest<T>[]): Promise<T[]> {
  const db = await abrir()
  try {
    return await new Promise<T[]>((resolver, rechazar) => {
      const tx = db.transaction(ALMACEN, modo)
      const pet = uso(tx.objectStore(ALMACEN))
      tx.oncomplete = () => resolver(pet.map((p) => p.result))
      tx.onerror = tx.onabort = () => rechazar(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function guardarFotoBorrador(usuario: string, foto: string, nota: string): Promise<void> {
  const ahora = Date.now()
  await operar('readwrite', (a) => [
    a.put({ id: `foto:${usuario}`, valor: foto, creada_ms: ahora } as Fila),
    a.put({ id: `nota:${usuario}`, valor: nota, creada_ms: ahora } as Fila),
  ])
}

export async function guardarNotaBorrador(usuario: string, nota: string): Promise<void> {
  const [fila] = await operar<Fila | undefined>('readonly', (a) => [a.get(`foto:${usuario}`)])
  if (!fila) return // sin foto guardada no hay a qué colgar la nota
  await operar('readwrite', (a) => [a.put({ id: `nota:${usuario}`, valor: nota, creada_ms: fila.creada_ms } as Fila)])
}

export async function leerBorrador(usuario: string): Promise<{ foto: string; nota: string } | null> {
  const [foto, nota] = await operar<Fila | undefined>('readonly', (a) => [a.get(`foto:${usuario}`), a.get(`nota:${usuario}`)])
  if (!foto?.valor) return null
  if (Date.now() - foto.creada_ms > CADUCIDAD_BORRADOR_MS) {
    await borrarBorrador(usuario)
    return null
  }
  return { foto: foto.valor, nota: nota?.valor ?? '' }
}

export async function borrarBorrador(usuario: string): Promise<void> {
  await operar('readwrite', (a) => [a.delete(`foto:${usuario}`), a.delete(`nota:${usuario}`)]).catch(() => undefined)
}
