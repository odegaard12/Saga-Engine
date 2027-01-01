import { prepararCuerpoParaElMapa, simplificadorListo } from './avatar'
import { cargarPersonaje, olvidarFallos, personajeCargado } from './cargador'
import { esMxId, type MxId } from './catalogo'

/**
 * La cola que saca los personajes de la caché del móvil y deja su cuerpo listo para montarlo. Es una para toda la app: la usan la capa del
 * mapa y, al reabrir, la pantalla de carga (ver ../adelantar.ts).
 *
 * Leer un modelo es casi todo ESPERA (la caché, abrir sus texturas, el worker): se leen `CARGAS_A_LA_VEZ`. Lo que sí ocupa el hilo (preparar sus
 * mallas) va por turnos, una malla cada vez y dejando pintar al mapa entre dos. 29/12: de uno en uno y con pausas fijas eran ~0,8 s por personaje,
 * diez personajes casi 15 s, y el dueño los esperaba mirando el número del grupo. 31/12: el sitio se suelta al acabar de LEER; hasta tener también sus
 * mallas, el cuarto no empezaba a leerse hasta 5 s después que los tres primeros.
 */
const CARGAS_A_LA_VEZ = 3
let cargando = 0
const esperanSuCarga: (() => void)[] = []
let turno: Promise<unknown> = Promise.resolve()
const enCurso = new Map<MxId, Promise<void>>()
const preparados = new Set<MxId>()

/** Con el mapa moviéndose se le deja más sitio entre dos mallas (lo pone la capa en cada fotograma). */
export const ritmo = { enMovimiento: false }

const pausa = (ms: number) => new Promise<void>((ok) => window.setTimeout(ok, ms))

async function leer(mx: MxId): Promise<void> {
  if (cargando >= CARGAS_A_LA_VEZ) await new Promise<void>((ok) => esperanSuCarga.push(ok))
  cargando += 1
  try {
    // El simplificador (WebAssembly) tiene que estar listo antes de crear el primer cuerpo; si falla, se pinta entero.
    await Promise.all([cargarPersonaje(mx), simplificadorListo.catch(() => undefined)])
  } finally {
    cargando -= 1
    esperanSuCarga.shift()?.()
  }
  for (let resto = 1, hechas = 0; resto > 0; hechas += 1) {
    const n = hechas
    const trozo = turno.then(() => pausa(ritmo.enMovimiento ? 40 : 4)).then(() => prepararCuerpoParaElMapa(mx, n))
    turno = trozo.catch(() => undefined)
    // Prepararlas antes sólo ahorra el tirón: si una falla, se hará al montar el cuerpo.
    resto = await trozo.catch(() => 0)
  }
  preparados.add(mx)
}

/** Lee un personaje y prepara sus mallas. Quien lo pide mientras otro lo está leyendo espera al mismo. */
export function leerPersonaje(mx: MxId): Promise<void> {
  const ya = enCurso.get(mx)
  if (ya) return ya
  const p = leer(mx).finally(() => enCurso.delete(mx))
  enCurso.set(mx, p)
  return p
}

/** En memoria Y con sus mallas listas: montar su cuerpo ya no da un tirón. (`personajeCargado` es cierto antes de prepararlas.) */
export function personajePreparado(mx: MxId): boolean {
  return preparados.has(mx) && personajeCargado(mx)
}

/** Los lee por adelantado. Lo que falle se olvida: el mapa lo volverá a intentar a su hora. */
export async function adelantarPersonajes(ids: unknown[]): Promise<void> {
  const r = await Promise.allSettled(ids.filter(esMxId).map(leerPersonaje))
  if (r.some((x) => x.status === 'rejected')) olvidarFallos()
}
