import { useEffect, useMemo, useState } from 'react'
import { MOTIVO_CONGELADA, useCongelada } from '../../lib/congelacion'
import {
  ensayarDesbloqueables,
  fetchDesbloqueables,
  guardarDesbloqueables,
  type DesbloqueablesResponse,
  type ReglaVestuario,
} from '../../lib/adminApi'
import { describeAdminError } from '../../lib/adminErrors'
import { suscribirOperaciones } from '../../lib/accionesDeJugador'
import { darEstrellasPorCola, darPieza, darPiezasATodos, quitarPieza, quitarPiezaATodos } from '../../lib/accionesDeVestuario'
import { recordarDesbloqueables } from '../../lib/estrellasEnCache'
import {
  boton,
  botonPeligro,
  botonPrincipal,
  caja,
  chip,
  ETIQUETA_TIPO_PIEZA,
  fila,
  formatoHora,
  nota,
  notaError,
  notaOk,
  selector,
  tabla,
  tablaWrap,
  td,
  th,
} from './estilos'
import { EN_REVISION, type Complemento } from '../../../player/avatares3d/mixamo/catalogo'
import { idDeRegla, nombreDePieza, resumenDeEnsayo, seccionesGuardadas } from './vestuarioComun'
import CampoNumero from '../CampoNumero'

type Seccion = 'jugadores' | 'objetos' | 'reglas' | 'catalogo' | 'estrellas' | 'eventos'

const TIPOS_PIEZA = ['mx', 'ropa', 'estilo', 'hair', 'calzado', 'item', 'gesto']

/**
 * Panel «Desbloqueables»: el vestuario que se gana jugando.
 *
 * Interruptor global (apagado por defecto: no cambia nada a nadie), catálogo
 * libre/bloqueado, reglas «cuando X → recibe Y» con «¿quién lo recibiría?» antes
 * de guardar, matriz jugador×pieza para regalar/retirar y el historial. La UI de
 * candados de la tienda del jugador va aparte. Ver backend/app/runtime/desbloqueos.py.
 */
export default function DesbloqueablesPanel() {
  const congelada = useCongelada()
  const [datos, setDatos] = useState<DesbloqueablesResponse | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [seccion, setSeccion] = useState<Seccion>('jugadores')
  const [abierto, setAbierto] = useState('')
  const [borradorBloqueados, setBorradorBloqueados] = useState<string[] | null>(null)
  const [borradorReglas, setBorradorReglas] = useState<ReglaVestuario[] | null>(null)
  const [aplicarALoJugado, setAplicarALoJugado] = useState(true)
  const [ensayo, setEnsayo] = useState('')
  const [borradorEstrellas, setBorradorEstrellas] = useState<{
    por_nodo: number
    precios: Record<string, number>
  } | null>(null)
  const [regalo, setRegalo] = useState(5)

  /**
   * Recarga lo del servidor. `guardado` es lo que se acaba de guardar: sólo se
   * tira el borrador de ESAS secciones. Antes se tiraban todos, y guardar las
   * reglas borraba sin aviso los precios a medio poner de «Estrellas».
   */
  async function cargar(guardado?: object) {
    setError('')
    try {
      const respuesta = await fetchDesbloqueables()
      setDatos(respuesta)
      recordarDesbloqueables(respuesta)
      const tirar = seccionesGuardadas(guardado)
      if (tirar.bloqueados) setBorradorBloqueados(null)
      if (tirar.reglas) setBorradorReglas(null)
      if (tirar.estrellas) setBorradorEstrellas(null)
    } catch (e) {
      setError(describeAdminError(e, 'cargar'))
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  // Lo que se da o quita va por la cola (con op_id, sin perderse sin cobertura): al terminar, se recarga la matriz.
  useEffect(
    () =>
      suscribirOperaciones((evento) => {
        if (evento.tipo === 'hecha' && ['conceder', 'retirar', 'estrellas'].includes(evento.op.tipo)) void cargar()
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  // Lo que la tienda tiene oculto (EN_REVISION) no se enseña aquí: seguiría saliendo «bloqueado» sin que nadie lo vea.
  // Siguen en `bloqueados` (se guardan tal cual) para que, al volver a la tienda, conserven su estado.
  const catalogo = useMemo(
    () =>
      (datos?.catalogo || []).filter(
        (p) => !(p.tipo === 'item' && EN_REVISION.has(p.clave.slice(5) as Complemento))
      ),
    [datos]
  )
  const bloqueados = useMemo(
    () => borradorBloqueados ?? (datos?.catalogo || []).filter((p) => !p.libre).map((p) => p.clave),
    [borradorBloqueados, datos]
  )
  const reglas = borradorReglas ?? datos?.config.reglas ?? []
  const estrellas = borradorEstrellas ?? datos?.config.estrellas ?? { por_nodo: 1, precios: {} }
  const activos = Boolean(datos?.config.activos)

  async function guardar(cuerpo: Parameters<typeof guardarDesbloqueables>[0], exito: string) {
    // 04/12: con la misión congelada no se toca la tienda (el servidor contesta 423).
    if (congelada) {
      setError(MOTIVO_CONGELADA)
      return
    }
    setOcupado(true)
    setAviso('')
    setError('')
    try {
      const { httpStatus, data } = await guardarDesbloqueables(cuerpo)
      if (httpStatus === 423) {
        setError(String((data as { mensaje?: unknown } | null)?.mensaje || MOTIVO_CONGELADA))
        return
      }
      if (httpStatus === 409) {
        setError('Otra pestaña guardó antes. Recarga y vuelve a intentarlo.')
        return
      }
      if (httpStatus !== 200) {
        setError((data?.errores || [data?.detail || `HTTP ${httpStatus}`]).join(' · '))
        return
      }
      const recibidos = Object.keys(data?.concedidos || {}).length
      const cambiados = (data?.sustituciones || []).length
      setAviso(
        `${exito}${recibidos ? ` · ${recibidos} jugador(es) reciben piezas` : ''}${cambiados ? ` · ${cambiados} avatar(es) cambiados` : ''}`
      )
      await cargar(cuerpo)
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    } finally {
      setOcupado(false)
    }
  }

  async function ensayarYConfirmar(
    cuerpo: Parameters<typeof ensayarDesbloqueables>[0],
    pregunta: string
  ) {
    const resultado = await ensayarDesbloqueables(cuerpo)
    const texto = resumenDeEnsayo(resultado, catalogo)
    setEnsayo(texto)
    return window.confirm(`${pregunta}\n\n${texto}`)
  }

  async function cambiarInterruptor() {
    if (!datos) return
    try {
      if (!activos) {
        const ok = await ensayarYConfirmar(
          { activar: true },
          'Encender los desbloqueables: las piezas bloqueadas se ganan jugando y las reglas se aplican a lo ya jugado.'
        )
        if (!ok) return
      } else if (
        !window.confirm(
          '¿Apagar los desbloqueables? Todo vuelve a estar libre (lo ganado se conserva).'
        )
      ) {
        return
      }
      await guardar(
        { revision: datos.config.revision, activos: !activos },
        activos ? 'Apagados' : 'Encendidos'
      )
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    }
  }

  async function guardarCatalogo() {
    if (!datos) return
    try {
      if (activos) {
        const ok = await ensayarYConfirmar({ bloqueados }, '¿Guardar el catálogo?')
        if (!ok) return
      }
      await guardar({ revision: datos.config.revision, bloqueados }, 'Catálogo guardado')
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    }
  }

  async function guardarReglas() {
    if (!datos) return
    try {
      if (activos && aplicarALoJugado) {
        const ok = await ensayarYConfirmar(
          { reglas },
          '¿Guardar las reglas y aplicarlas también a lo ya jugado?'
        )
        if (!ok) return
      }
      await guardar(
        { revision: datos.config.revision, reglas, aplicar_a_lo_jugado: aplicarALoJugado },
        'Reglas guardadas'
      )
    } catch (e) {
      setError(describeAdminError(e, 'guardar'))
    }
  }

  async function guardarEstrellas() {
    if (!datos) return
    await guardar({ revision: datos.config.revision, estrellas }, 'Estrellas guardadas')
  }

  async function preciosDeSerie() {
    if (!datos) return
    if (!window.confirm('¿Volver a los precios de serie? Se pierden los precios que hayas puesto a mano.')) return
    await guardar(
      { revision: datos.config.revision, estrellas: { por_nodo: estrellas.por_nodo, precios: {} } },
      'Precios de serie restaurados'
    )
  }

  async function darEstrellas(cantidad: number, jugadores?: string[]) {
    if (!cantidad) return
    const quien = jugadores
      ? jugadores.length === 1
        ? datos?.jugadores.find((j) => j.user === jugadores[0])?.display_name || jugadores[0]
        : `${jugadores.length} jugadores`
      : 'TODOS los jugadores'
    if (
      !window.confirm(
        `¿${cantidad > 0 ? 'Dar' : 'Quitar'} ${Math.abs(cantidad)} estrella(s) a ${quien}?`
      )
    )
      return
    setError('')
    let r: Awaited<ReturnType<typeof darEstrellasPorCola>> | null = null
    for (const destino of jugadores ?? [null]) {
      const nombre = destino ? datos?.jugadores.find((j) => j.user === destino)?.display_name || destino : ''
      r = await darEstrellasPorCola(destino, nombre, cantidad)
      if (r.estado === 'rechazada') break
    }
    if (!r) return
    if (r.estado === 'pendiente') setAviso('Sin cobertura: las estrellas se darán solas al volver la señal.')
    else if (r.estado === 'rechazada') setError(r.error)
    else setAviso(`Estrellas actualizadas (${cantidad > 0 ? '+' : ''}${cantidad})`)
  }

  async function quienLoRecibiria() {
    try {
      setEnsayo(resumenDeEnsayo(await ensayarDesbloqueables({ reglas }), catalogo))
    } catch (e) {
      setError(describeAdminError(e, 'cargar'))
    }
  }

  async function alternarPieza(jugador: string, nombre: string, clave: string, tiene: boolean) {
    const pieza = nombreDePieza(catalogo, clave)
    if (tiene) {
      if (!window.confirm(`¿Quitar «${pieza}» a ${nombre}? Si la lleva puesta, se le pone otra libre.`)) return
    } else if (!window.confirm(`¿Dar «${pieza}» a ${nombre}?`)) return
    const r = await (tiene ? quitarPieza(jugador, nombre, clave, pieza) : darPieza(jugador, nombre, clave, pieza))
    if (r.estado === 'rechazada') setError(r.error)
    else if (r.estado === 'pendiente') setAviso('Sin cobertura: se enviará solo al volver la señal.')
  }

  async function regalarATodos(regla: ReglaVestuario) {
    const piezas = regla.da.map((c) => nombreDePieza(catalogo, c))
    if (!window.confirm(`¿Dar ${piezas.join(', ')} a todos los jugadores?`)) return
    const r = await darPiezasATodos(regla.da, piezas, regla.nota || 'regalo de la organización')
    if (r.estado === 'rechazada') setError(r.error)
    else if (r.estado === 'pendiente') setAviso('Sin cobertura: se enviará solo al volver la señal.')
    else setAviso(`Dado a ${Object.keys((r.data as { concedidos?: object }).concedidos || {}).length} jugador(es)`)
  }

  /**
   * 25/11: «Quitar a todos», el espejo de «Regalar a todos». Una operación por pieza por la cola (op_id, sin perderse sin
   * cobertura). Lo retirado no se vuelve a ganar jugando, pero se puede volver a dar.
   */
  async function quitarATodos(claves: string[]) {
    const conElla = (clave: string) =>
      (datos?.jugadores || []).filter((j) => j.piezas[clave] && !j.piezas[clave].retirado).length
    const conAlguien = claves.filter((c) => conElla(c) > 0)
    if (!conAlguien.length) {
      setAviso('Nadie la tiene ahora mismo: no hay nada que quitar.')
      return
    }
    const lineas = conAlguien.map((c) => {
      const n = conElla(c)
      return `«${nombreDePieza(catalogo, c)}» a ${n} ${n === 1 ? 'jugador' : 'jugadores'}`
    })
    if (
      !window.confirm(
        `¿Quitar ${lineas.join(', ')}?\n\nA quien la lleve puesta se le pone otra libre. No la volverán a ganar jugando; se puede volver a dar con «Regalar a todos» o tocando su casilla en «Jugadores».`
      )
    )
      return
    setError('')
    let quitados = 0
    for (const clave of conAlguien) {
      const r = await quitarPiezaATodos(clave, nombreDePieza(catalogo, clave), 'retirada de la organización')
      if (r.estado === 'rechazada') {
        setError(r.error)
        return
      }
      if (r.estado === 'pendiente') {
        setAviso('Sin cobertura: se quitará sola al volver la señal.')
        return
      }
      quitados += ((r.data as { retirados?: string[] }).retirados || []).length
    }
    setAviso(`Quitado a ${quitados} ${quitados === 1 ? 'jugador' : 'jugadores'}`)
  }

  if (!datos) {
    return (
      <div className="admin-cms-local-panel admin-settings-panel admin-panel-modern">
        <p style={error ? notaError : nota}>{error || 'Cargando…'}</p>
      </div>
    )
  }

  /** «Lo da el nodo N»: las reglas de nodo que la entregan. */
  const nodosQueLoDan = (clave: string) =>
    reglas
      .filter((x) => x.cuando.nodo && x.da.includes(clave))
      .map((x) => {
        const i = datos.nodos.findIndex((n) => n.id === x.cuando.nodo)
        return i >= 0 ? `Lo da el nodo ${i + 1}` : 'Lo da un nodo'
      })

  const piezasBloqueadas = catalogo.filter((p) => bloqueados.includes(p.clave))

  return (
    <div className="admin-cms-local-panel admin-settings-panel admin-panel-modern">
      <div className="admin-panel-hero desbloqueables-hero">
        <div>
          <h2 className="saga-oculto-visual">Objetos de los jugadores</h2>
          <p>
            Lo especial de la tienda (tocados, objetos, colores y gestos) se gana jugando. Los 10
            personajes son libres siempre. Lo ganado es para siempre; con sospecha se concede igual
            (sin regla) y en modo prueba no se gana nada.
          </p>
        </div>
        <div className="admin-panel-count">
          <strong>{datos.combinaciones_libres.toLocaleString()}</strong>
          <span>combinaciones libres</span>
        </div>
      </div>

      <section className="admin-settings-section-modern">
        <div style={fila}>
          <button
            type="button"
            style={activos ? botonPeligro : botonPrincipal}
            disabled={ocupado}
            onClick={() => void cambiarInterruptor()}
          >
            {activos ? 'Apagar desbloqueables' : 'Encender desbloqueables'}
          </button>
          <span style={{ ...nota, margin: 0 }}>
            {activos
              ? `Activos desde ${formatoHora(datos.config.activado_ms)}`
              : 'Apagados: a los jugadores no les cambia nada (todo libre).'}
          </span>
        </div>
        {error ? <p style={notaError}>{error}</p> : null}
        {aviso ? <p style={notaOk}>{aviso}</p> : null}
        <div style={{ ...fila, marginTop: 12, flexWrap: 'nowrap', overflowX: 'auto' }}>
          {(['jugadores', 'objetos', 'reglas', 'catalogo', 'estrellas', 'eventos'] as Seccion[]).map((s) => (
            <button
              key={s}
              type="button"
              style={{ ...(seccion === s ? botonPrincipal : boton), flex: 'none', whiteSpace: 'nowrap', minHeight: 44 }}
              onClick={() => setSeccion(s)}
            >
              {
                {
                  jugadores: 'Jugadores',
                  objetos: 'Objetos',
                  reglas: 'Reglas',
                  catalogo: 'Bloqueos',
                  estrellas: 'Estrellas',
                  eventos: 'Historial',
                }[s]
              }
            </button>
          ))}
        </div>
      </section>

      {seccion === 'catalogo' ? (
        <section className="admin-settings-section-modern">
          <p style={nota}>
            Toca una pieza para pasarla de libre (verde) a «se gana jugando» (gris). Los personajes
            no se bloquean.
          </p>
          {TIPOS_PIEZA.map((tipo) => (
            <div key={tipo} style={caja}>
              <strong style={{ color: '#e2e8f0', fontSize: 13 }}>
                {ETIQUETA_TIPO_PIEZA[tipo]}
              </strong>
              <div style={{ ...fila, marginTop: 8 }}>
                {catalogo
                  .filter((p) => p.tipo === tipo)
                  .map((p) => {
                    const libre = !bloqueados.includes(p.clave)
                    return (
                      <button
                        key={p.clave}
                        type="button"
                        style={{
                          ...chip(libre, !libre && Boolean(p.sin_regla)),
                          cursor: p.bloqueable ? 'pointer' : 'default',
                        }}
                        disabled={!p.bloqueable}
                        title={libre ? 'Libre' : p.se_consigue || ''}
                        onClick={() =>
                          setBorradorBloqueados(
                            libre
                              ? [...bloqueados, p.clave]
                              : bloqueados.filter((c) => c !== p.clave)
                          )
                        }
                      >
                        {p.nombre} · {libre ? 'libre' : p.sin_regla ? 'sin regla' : 'bloqueada'}
                      </button>
                    )
                  })}
              </div>
            </div>
          ))}
          <p style={nota}>
            «Sin regla» = bloqueada y ninguna regla la da (se podrá regalar o, más adelante, ganar en un
            cofre).
          </p>
          <div style={{ ...fila, marginTop: 10 }}>
            <button
              type="button"
              style={botonPrincipal}
              disabled={ocupado || borradorBloqueados === null}
              onClick={() => void guardarCatalogo()}
            >
              Guardar catálogo
            </button>
            <button
              type="button"
              style={boton}
              disabled={borradorBloqueados === null}
              onClick={() => setBorradorBloqueados(null)}
            >
              Descartar
            </button>
          </div>
        </section>
      ) : null}

      {seccion === 'estrellas' ? (
        <section className="admin-settings-section-modern">
          <p style={nota}>
            Las estrellas se ganan por cada nodo superado (no por rapidez: ir deprisa no da ventaja)
            y se gastan en la tienda comprando piezas que están bloqueadas. Sin precio, la pieza no
            se compra: sólo se gana por reglas o se regala. Retirar una pieza comprada devuelve sus
            estrellas.
          </p>
          <div style={{ ...fila, marginTop: 8 }}>
            <label style={{ fontSize: 13 }}>
              Estrellas por nodo superado{' '}
              <CampoNumero
                min={0}
                max={20}
                value={estrellas.por_nodo}
                style={{ ...selector, width: 70 }}
                onCommit={(n) => setBorradorEstrellas({ ...estrellas, por_nodo: n })}
              />
            </label>
            <span style={{ ...nota, margin: 0 }}>
              Con {datos.nodos.length} nodos, una partida completa da{' '}
              {datos.nodos.length * estrellas.por_nodo} estrellas.
            </span>
          </div>
          {TIPOS_PIEZA.map((tipo) => {
            // Sólo lo que el servidor vende: lo oculto en la tienda (en revisión) no lleva precio y no sale aquí.
            const piezas = piezasBloqueadas.filter(
              (p) => p.tipo === tipo && p.clave in estrellas.precios
            )
            if (!piezas.length) return null
            return (
              <div key={tipo} style={caja}>
                <strong style={{ color: '#e2e8f0', fontSize: 13 }}>
                  {ETIQUETA_TIPO_PIEZA[tipo]} · precio (0 = no se compra)
                </strong>
                <div style={{ ...fila, marginTop: 8 }}>
                  {piezas.map((p) => (
                    <label
                      key={p.clave}
                      style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}
                    >
                      {p.nombre}
                      <CampoNumero
                        min={0}
                        max={99}
                        value={estrellas.precios[p.clave] ?? 0}
                        style={{ ...selector, width: 62 }}
                        onCommit={(n) => {
                          const precios = { ...estrellas.precios }
                          // 0 se guarda tal cual (no se compra); un campo vacío NO es 0: vuelve al valor anterior al salir.
                          precios[p.clave] = n
                          setBorradorEstrellas({ ...estrellas, precios })
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
          {piezasBloqueadas.length === 0 ? (
            <p style={nota}>
              No hay piezas bloqueadas: bloquea alguna en «Catálogo» para ponerle precio.
            </p>
          ) : null}
          <div style={{ ...fila, marginTop: 10 }}>
            <button
              type="button"
              style={botonPrincipal}
              disabled={ocupado || borradorEstrellas === null}
              onClick={() => void guardarEstrellas()}
            >
              Guardar estrellas
            </button>
            <button
              type="button"
              style={boton}
              disabled={borradorEstrellas === null}
              onClick={() => setBorradorEstrellas(null)}
            >
              Descartar
            </button>
            <button type="button" style={boton} disabled={ocupado} onClick={() => void preciosDeSerie()}>
              Precios de serie
            </button>
          </div>

          <div style={{ ...caja, marginTop: 14 }}>
            <strong style={{ color: '#e2e8f0', fontSize: 13 }}>Monedero de cada jugador</strong>
            <div style={{ ...fila, marginTop: 8 }}>
              <label style={{ fontSize: 13 }}>
                Cantidad{' '}
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={regalo}
                  style={{ ...selector, width: 62 }}
                  onChange={(e) =>
                    setRegalo(Math.max(1, Math.min(99, Math.round(Number(e.target.value)) || 1)))
                  }
                />
              </label>
              <button
                type="button"
                style={boton}
                disabled={ocupado}
                onClick={() => void darEstrellas(regalo)}
              >
                Dar a todos
              </button>
            </div>
            <div style={tablaWrap}>
              <table style={tabla}>
                <thead>
                  <tr>
                    <th style={th}>Jugador</th>
                    <th style={th}>Saldo</th>
                    <th style={th}>Ganadas</th>
                    <th style={th}>Regalo</th>
                    <th style={th}>Gastadas</th>
                    <th style={th} />
                  </tr>
                </thead>
                <tbody>
                  {datos.jugadores.map((j) => (
                    <tr key={j.user}>
                      <td style={td}>{j.display_name}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{j.estrellas?.saldo ?? 0}</td>
                      <td style={td}>{j.estrellas?.ganadas ?? 0}</td>
                      <td style={td}>{j.estrellas?.extra ?? 0}</td>
                      <td style={td}>{j.estrellas?.gastadas ?? 0}</td>
                      <td style={td}>
                        <button
                          type="button"
                          style={boton}
                          disabled={ocupado}
                          onClick={() => void darEstrellas(regalo, [j.user])}
                        >
                          +{regalo}
                        </button>{' '}
                        <button
                          type="button"
                          style={boton}
                          disabled={ocupado}
                          onClick={() => void darEstrellas(-regalo, [j.user])}
                        >
                          -{regalo}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {seccion === 'reglas' ? (
        <section className="admin-settings-section-modern">
          {reglas.length === 0 ? <p style={nota}>Sin reglas todavía.</p> : null}
          {reglas.map((r) => (
            <div
              key={r.id}
              style={{
                ...caja,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ color: '#e2e8f0', fontSize: 13 }}>
                <strong>{textoDeRegla(r, datos)}</strong>
                <br />
                El jugador recibe: {r.da.map((c) => nombreDePieza(catalogo, c)).join(', ')}
              </div>
              <div style={fila}>
                {r.cuando.tipo === 'regalo_admin' ? (
                  <button
                    type="button"
                    style={boton}
                    disabled={ocupado || !activos}
                    onClick={() => void regalarATodos(r)}
                  >
                    Regalar a todos
                  </button>
                ) : null}
                {r.cuando.tipo === 'regalo_admin' ? (
                  <button type="button" style={boton} disabled={ocupado || !activos} onClick={() => void quitarATodos(r.da)}>
                    Quitar a todos
                  </button>
                ) : null}
                <button
                  type="button"
                  style={botonPeligro}
                  onClick={() => setBorradorReglas(reglas.filter((x) => x.id !== r.id))}
                >
                  Borrar regla
                </button>
              </div>
            </div>
          ))}

          <NuevaRegla
            datos={datos}
            piezas={piezasBloqueadas}
            onAnadir={(r) => setBorradorReglas([...reglas, { ...r, id: idDeRegla(r, reglas) }])}
          />

          <div style={{ ...fila, marginTop: 12 }}>
            <button
              type="button"
              style={boton}
              onClick={() => setBorradorReglas(fusionarPropuesta(reglas, datos.propuesta))}
            >
              Usar la propuesta inicial
            </button>
            <button type="button" style={boton} onClick={() => void quienLoRecibiria()}>
              ¿Quién lo recibiría?
            </button>
            <label
              style={{ ...nota, margin: 0, display: 'inline-flex', gap: 6, alignItems: 'center' }}
            >
              <input
                type="checkbox"
                checked={aplicarALoJugado}
                onChange={(e) => setAplicarALoJugado(e.target.checked)}
              />
              Aplicar también a lo ya jugado
            </label>
            <button
              type="button"
              style={botonPrincipal}
              disabled={ocupado || borradorReglas === null}
              onClick={() => void guardarReglas()}
            >
              Guardar reglas
            </button>
            <button
              type="button"
              style={boton}
              disabled={borradorReglas === null}
              onClick={() => setBorradorReglas(null)}
            >
              Descartar
            </button>
          </div>
          {ensayo ? (
            <pre style={{ ...caja, whiteSpace: 'pre-wrap', color: '#cbd5e1', fontSize: 12 }}>
              {ensayo}
            </pre>
          ) : null}
          <p style={nota}>
            Las reglas de un nodo concreto también se ponen desde el cajón del nodo («Recompensa de
            vestuario»).
          </p>
        </section>
      ) : null}

      {seccion === 'jugadores' ? (
        <section className="admin-settings-section-modern">
          <p style={nota}>Toca un jugador para ver y cambiar lo que tiene. Ganado = lo consiguió jugando · Regalo = se lo diste · Quitado = se lo retiraste.</p>
          {datos.jugadores.map((j) => {
            const tiene = piezasBloqueadas.filter((p) => j.piezas[p.clave] && !j.piezas[p.clave].retirado)
            const regalos = tiene.filter((p) => j.piezas[p.clave].por === 'admin').length
            return (
              <div key={j.user} style={{ borderTop: '1px solid rgba(148,163,184,.3)' }}>
                <button
                  type="button"
                  style={{ ...fila, width: '100%', justifyContent: 'space-between', background: 'none', border: 0, color: 'inherit', minHeight: 52, cursor: 'pointer', textAlign: 'left' }}
                  aria-expanded={abierto === j.user}
                  onClick={() => setAbierto(abierto === j.user ? '' : j.user)}
                >
                  <span>
                    <strong>{j.display_name}</strong>
                    <br />
                    <span style={{ ...nota, margin: 0 }}>
                      {tiene.length ? `Tiene ${tiene.length} de ${piezasBloqueadas.length} · ${tiene.length - regalos} ganados, ${regalos} regalados` : 'No tiene nada de lo bloqueado'} · {(j.metros / 1000).toFixed(1)} km
                    </span>
                  </span>
                  <span aria-hidden="true">{abierto === j.user ? '−' : '+'}</span>
                </button>
                {abierto === j.user
                  ? TIPOS_PIEZA.map((tipo) => {
                      const deTipo = piezasBloqueadas.filter((p) => (p as { tipo?: string }).tipo === tipo)
                      if (!deTipo.length) return null
                      return (
                        <div key={tipo} style={{ padding: '0 4px 8px' }}>
                          <div style={{ ...nota, margin: '6px 0 2px', fontWeight: 800 }}>{ETIQUETA_TIPO_PIEZA[tipo]}</div>
                          {deTipo.map((p) => (
                            <FilaDePieza
                              key={p.clave}
                              nombre={p.nombre}
                              pieza={j.piezas[p.clave]}
                              onCambiar={(tieneAhora) => void alternarPieza(j.user, j.display_name, p.clave, tieneAhora)}
                            />
                          ))}
                        </div>
                      )
                    })
                  : null}
              </div>
            )
          })}
        </section>
      ) : null}

      {seccion === 'objetos' ? (
        <section className="admin-settings-section-modern">
          <p style={nota}>Lo que se gana jugando, por tipo. Toca un objeto para ver quién lo tiene y darlo o quitarlo.</p>
          {TIPOS_PIEZA.map((tipo) => {
            const deTipo = piezasBloqueadas.filter((p) => (p as { tipo?: string }).tipo === tipo)
            if (!deTipo.length) return null
            return (
              <div key={tipo}>
                <div style={{ ...nota, margin: '10px 0 2px', fontWeight: 800 }}>{ETIQUETA_TIPO_PIEZA[tipo]}</div>
                {deTipo.map((p) => {
                  const con = datos.jugadores.filter((j) => j.piezas[p.clave] && !j.piezas[p.clave].retirado)
                  return (
                    <div key={p.clave} style={{ borderTop: '1px solid rgba(148,163,184,.3)' }}>
                      <button
                        type="button"
                        style={{ ...fila, width: '100%', justifyContent: 'space-between', background: 'none', border: 0, color: 'inherit', minHeight: 52, cursor: 'pointer', textAlign: 'left' }}
                        aria-expanded={abierto === p.clave}
                        onClick={() => setAbierto(abierto === p.clave ? '' : p.clave)}
                      >
                        <span>
                          <strong>{p.nombre}</strong>
                          <br />
                          <span style={{ ...nota, margin: 0 }}>{[p.se_consigue || 'Solo se regala', ...nodosQueLoDan(p.clave)].join(' · ')}</span>
                        </span>
                        <strong>
                          {con.length} de {datos.jugadores.length}
                        </strong>
                      </button>
                      {abierto === p.clave ? (
                        <div style={{ padding: '0 4px 8px' }}>
                          <button
                            type="button"
                            style={{ ...boton, minHeight: 44, marginBottom: 6 }}
                            disabled={ocupado || !con.length}
                            onClick={() => void quitarATodos([p.clave])}
                          >
                            Quitar a todos
                          </button>
                          {datos.jugadores.map((j) => (
                            <FilaDePieza
                              key={j.user}
                              nombre={j.display_name}
                              pieza={j.piezas[p.clave]}
                              onCambiar={(tieneAhora) => void alternarPieza(j.user, j.display_name, p.clave, tieneAhora)}
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </section>
      ) : null}

      {seccion === 'eventos' ? (
        <section className="admin-settings-section-modern">
          {datos.eventos.length === 0 ? <p style={nota}>Aún no se ha concedido nada.</p> : null}
          <div style={tablaWrap}>
            <table style={tabla}>
              <tbody>
                {datos.eventos.map((e) => (
                  <tr key={e.id}>
                    <td style={td}>{formatoHora(e.creado_ms)}</td>
                    <td style={td}>
                      {datos.jugadores.find((j) => j.user === e.jugador)?.display_name || e.jugador}
                    </td>
                    <td style={{ ...td, color: e.accion === 'retirado' ? '#fca5a5' : '#86efac' }}>
                      {e.accion}
                    </td>
                    <td style={td}>{nombreDePieza(catalogo, e.clave)}</td>
                    <td style={td}>
                      {e.fuente}
                      {e.sospecha ? ' · con sospecha' : ''}
                      {e.motivo ? ` · ${e.motivo}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  )
}

function textoDeRegla(regla: ReglaVestuario, datos: DesbloqueablesResponse): string {
  const guardada = datos.reglas.find(
    (r) => r.id === regla.id && JSON.stringify(r.cuando) === JSON.stringify(regla.cuando)
  )
  if (guardada?.texto) return guardada.texto
  const tipo = datos.tipos.find((t) => t.tipo === regla.cuando.tipo)
  const c = regla.cuando
  const nodo = c.nodo ? datos.nodos.find((n) => n.id === c.nodo)?.title || c.nodo : ''
  return `${tipo?.etiqueta || c.tipo}${nodo ? `: «${nodo}»` : c.n ? `: ${c.n}` : c.km ? `: ${c.km} km` : ''}`
}

/** La propuesta inicial, sin pisar las reglas de nodo que ya haya. */
function fusionarPropuesta(
  actuales: ReglaVestuario[],
  propuesta: ReglaVestuario[]
): ReglaVestuario[] {
  const deNodo = actuales.filter((r) => r.cuando.tipo === 'nodo')
  return [...propuesta.filter((p) => !deNodo.some((r) => r.id === p.id)), ...deNodo]
}

function NuevaRegla({
  datos,
  piezas,
  onAnadir,
}: {
  datos: DesbloqueablesResponse
  piezas: { clave: string; nombre: string }[]
  onAnadir: (regla: Omit<ReglaVestuario, 'id'>) => void
}) {
  const [tipo, setTipo] = useState('nodos')
  const [nodo, setNodo] = useState('')
  const [n, setN] = useState(3)
  const [km, setKm] = useState(5)
  const [da, setDa] = useState<string[]>([])
  const parametros = datos.tipos.find((t) => t.tipo === tipo)?.parametros || []

  function anadir() {
    if (!da.length) return
    const cuando: ReglaVestuario['cuando'] = { tipo }
    if (parametros.includes('nodo')) {
      if (!nodo) return
      cuando.nodo = nodo
    }
    if (parametros.includes('n')) cuando.n = Math.max(1, Math.round(n))
    if (parametros.includes('km')) cuando.km = Math.max(0.1, km)
    onAnadir({ cuando, da })
    setDa([])
  }

  return (
    <div style={caja}>
      <strong style={{ color: '#e2e8f0', fontSize: 13 }}>Nueva regla</strong>
      <div style={{ ...fila, marginTop: 8 }}>
        <span style={{ ...nota, margin: 0 }}>Cuando</span>
        <select style={selector} value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {datos.tipos.map((t) => (
            <option key={t.tipo} value={t.tipo}>
              {t.etiqueta}
            </option>
          ))}
        </select>
        {parametros.includes('nodo') ? (
          <select style={selector} value={nodo} onChange={(e) => setNodo(e.target.value)}>
            <option value="">— elige nodo —</option>
            {datos.nodos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        ) : null}
        {parametros.includes('n') ? (
          <input
            style={{ ...selector, width: 64 }}
            type="number"
            min={1}
            value={n}
            onChange={(e) => setN(Number(e.target.value))}
          />
        ) : null}
        {parametros.includes('km') ? (
          <input
            style={{ ...selector, width: 72 }}
            type="number"
            min={0.1}
            step={0.5}
            value={km}
            onChange={(e) => setKm(Number(e.target.value))}
          />
        ) : null}
      </div>
      <p style={{ ...nota, marginTop: 10 }}>
        El jugador recibe: {da.length ? da.map((c) => piezas.find((p) => p.clave === c)?.nombre || c).join(', ') : 'elige abajo lo que recibe'}
      </p>
      {TIPOS_PIEZA.map((tipo) => {
        const deTipo = piezas.filter((p) => (p as { tipo?: string }).tipo === tipo)
        if (!deTipo.length) return null
        return (
          <div key={tipo} style={{ marginTop: 8 }}>
            <span style={{ ...nota, margin: 0 }}>{ETIQUETA_TIPO_PIEZA[tipo]}</span>
            <div style={{ ...fila, marginTop: 4 }}>
              {deTipo.map((p) => {
                const marcada = da.includes(p.clave)
                return (
                  <button
                    key={p.clave}
                    type="button"
                    style={chip(marcada)}
                    onClick={() => setDa(marcada ? da.filter((c) => c !== p.clave) : [...da, p.clave])}
                  >
                    {p.nombre}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      <button
        type="button"
        style={{ ...boton, marginTop: 8 }}
        disabled={!da.length}
        onClick={anadir}
      >
        Añadir regla
      </button>
    </div>
  )
}

/** Una fila «nombre · estado · Dar/Quitar»: el estado en palabras. */
function FilaDePieza({
  nombre,
  pieza,
  onCambiar,
}: {
  nombre: string
  pieza: { retirado?: boolean; sospecha?: boolean; por?: string } | undefined
  onCambiar: (tiene: boolean) => void
}) {
  const tiene = Boolean(pieza && !pieza.retirado)
  const estado = !pieza
    ? 'Sin conseguir'
    : pieza.retirado
      ? 'Quitado'
      : pieza.por === 'admin'
        ? 'Regalo'
        : pieza.sospecha
          ? 'Ganado, con sospecha'
          : 'Ganado'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '2px 0' }}>
      <span style={{ flex: 1 }}>
        {nombre}
        <br />
        <span style={{ fontSize: 13, fontWeight: tiene ? 800 : 500, opacity: tiene ? 1 : 0.7 }}>{estado}</span>
      </span>
      <button type="button" style={{ ...(tiene ? botonPeligro : boton), minHeight: 44, minWidth: 80 }} onClick={() => onCambiar(tiene)}>
        {tiene ? 'Quitar' : 'Dar'}
      </button>
    </div>
  )
}
