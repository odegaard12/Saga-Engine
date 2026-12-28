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
import { Cuenta, Fila, Grupo, Opciones } from '../Fila'
import { ETIQUETA_TIPO_PIEZA, formatoHora } from './estilos'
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
      <div className="fl-panel">
        <p className="fl-suelta" data-tono={error ? 'error' : undefined} role={error ? 'alert' : 'status'}>
          {error || 'Cargando…'}
        </p>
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
  const deTipo = (piezas: typeof catalogo) =>
    TIPOS_PIEZA.map((tipo) => ({ tipo, piezas: piezas.filter((p) => p.tipo === tipo) })).filter((x) => x.piezas.length)

  return (
    <div className="fl-panel">
      <Cuenta>{datos.jugadores.length} jugadores</Cuenta>
      <Opciones
        etiqueta="Qué ver"
        opciones={
          [
            ['jugadores', 'Jugadores'],
            ['objetos', 'Objetos'],
            ['reglas', 'Reglas'],
            ['catalogo', 'Bloqueos'],
            ['estrellas', 'Estrellas'],
            ['eventos', 'Historial'],
          ] as const
        }
        valor={seccion}
        onCambiar={setSeccion}
      />
      <Fila
        titulo="Se gana jugando"
        nota={activos ? `Encendido desde las ${formatoHora(datos.config.activado_ms)}` : 'Apagado: en la tienda todo está libre'}
        accion={
          <button type="button" className={activos ? 'fl-accion peligro' : 'fl-accion verde'} disabled={ocupado} onClick={() => void cambiarInterruptor()}>
            {activos ? 'Apagar' : 'Encender'}
          </button>
        }
      />
      {error ? (
        <p className="fl-suelta" data-tono="error" role="alert">
          {error}
        </p>
      ) : null}
      {aviso ? (
        <p className="fl-suelta" data-tono="bien" role="status">
          {aviso}
        </p>
      ) : null}

      {seccion === 'jugadores'
        ? datos.jugadores.map((j) => {
            const tiene = piezasBloqueadas.filter((p) => j.piezas[p.clave] && !j.piezas[p.clave].retirado)
            const regalos = tiene.filter((p) => j.piezas[p.clave].por === 'admin').length
            return (
              <Fila
                key={j.user}
                perezosa
                titulo={j.display_name}
                nota={
                  tiene.length
                    ? `${tiene.length - regalos} ganados, ${regalos} regalados · ${(j.metros / 1000).toFixed(1)} km`
                    : `Nada todavía · ${(j.metros / 1000).toFixed(1)} km`
                }
                valor={`${tiene.length} de ${piezasBloqueadas.length}`}
              >
                {deTipo(piezasBloqueadas).map(({ tipo, piezas }) => (
                  <div key={tipo}>
                    <Grupo>{ETIQUETA_TIPO_PIEZA[tipo]}</Grupo>
                    {piezas.map((p) => (
                      <FilaDePieza
                        key={p.clave}
                        nombre={p.nombre}
                        pieza={j.piezas[p.clave]}
                        onCambiar={(tieneAhora) => void alternarPieza(j.user, j.display_name, p.clave, tieneAhora)}
                      />
                    ))}
                  </div>
                ))}
              </Fila>
            )
          })
        : null}

      {seccion === 'objetos'
        ? deTipo(piezasBloqueadas).map(({ tipo, piezas }) => (
            <div key={tipo}>
              <Grupo>{ETIQUETA_TIPO_PIEZA[tipo]}</Grupo>
              {piezas.map((p) => {
                const con = datos.jugadores.filter((j) => j.piezas[p.clave] && !j.piezas[p.clave].retirado)
                return (
                  <Fila
                    key={p.clave}
                    perezosa
                    titulo={p.nombre}
                    nota={[p.se_consigue || 'Solo se regala', ...nodosQueLoDan(p.clave)].join(' · ')}
                    valor={`${con.length} de ${datos.jugadores.length}`}
                  >
                    <div>
                      {datos.jugadores.map((j) => (
                        <FilaDePieza
                          key={j.user}
                          nombre={j.display_name}
                          pieza={j.piezas[p.clave]}
                          onCambiar={(tieneAhora) => void alternarPieza(j.user, j.display_name, p.clave, tieneAhora)}
                        />
                      ))}
                    </div>
                    <div className="fl-acciones">
                      <button type="button" className="fl-accion peligro" disabled={ocupado || !con.length} onClick={() => void quitarATodos([p.clave])}>
                        Quitar a todos
                      </button>
                    </div>
                  </Fila>
                )
              })}
            </div>
          ))
        : null}

      {seccion === 'reglas' ? (
        <>
          {reglas.length === 0 ? <p className="fl-suelta">Sin reglas todavía.</p> : null}
          {reglas.map((r) => (
            <Fila
              key={r.id}
              titulo={textoDeRegla(r, datos)}
              nota={`El jugador recibe: ${r.da.map((c) => nombreDePieza(catalogo, c)).join(', ')}`}
            >
              <div className="fl-acciones">
                {r.cuando.tipo === 'regalo_admin' ? (
                  <>
                    <button type="button" className="fl-accion verde" disabled={ocupado || !activos} onClick={() => void regalarATodos(r)}>
                      Regalar a todos
                    </button>
                    <button type="button" className="fl-accion" disabled={ocupado || !activos} onClick={() => void quitarATodos(r.da)}>
                      Quitar a todos
                    </button>
                  </>
                ) : null}
                <button type="button" className="fl-accion peligro" onClick={() => setBorradorReglas(reglas.filter((x) => x.id !== r.id))}>
                  Borrar regla
                </button>
              </div>
            </Fila>
          ))}
          <NuevaRegla
            datos={datos}
            piezas={piezasBloqueadas}
            onAnadir={(r) => setBorradorReglas([...reglas, { ...r, id: idDeRegla(r, reglas) }])}
          />
          <Fila
            titulo="Aplicar también a lo ya jugado"
            accion={
              <input
                type="checkbox"
                aria-label="Aplicar también a lo ya jugado"
                checked={aplicarALoJugado}
                onChange={(e) => setAplicarALoJugado(e.target.checked)}
              />
            }
          />
          <div className="fl-acciones fl-suelta">
            <button type="button" className="fl-accion" onClick={() => void quienLoRecibiria()}>
              ¿Quién lo recibiría?
            </button>
            <button type="button" className="fl-accion" onClick={() => setBorradorReglas(fusionarPropuesta(reglas, datos.propuesta))}>
              Usar la propuesta inicial
            </button>
          </div>
          {ensayo ? <pre className="fl-orden-de-consola">{ensayo}</pre> : null}
          <p className="fl-nota fl-suelta">Las de un nodo concreto también se ponen en el editor del nodo («Recompensa de vestuario»).</p>
          <Pie
            texto="Guardar reglas"
            sinCambios={borradorReglas === null}
            ocupado={ocupado}
            onGuardar={() => void guardarReglas()}
            onDescartar={() => setBorradorReglas(null)}
          />
        </>
      ) : null}

      {seccion === 'catalogo' ? (
        <>
          <p className="fl-suelta">
            Marca lo que está libre para todos; lo que no, se gana jugando. Los personajes no se bloquean. «Sin regla»: bloqueada y
            ninguna regla la da (se puede regalar).
          </p>
          {deTipo(catalogo).map(({ tipo, piezas }) => (
            <Fila
              key={tipo}
              perezosa
              titulo={ETIQUETA_TIPO_PIEZA[tipo]}
              valor={`${piezas.filter((p) => !bloqueados.includes(p.clave)).length} de ${piezas.length} libres`}
            >
              <div>
                {piezas.map((p) => {
                  const libre = !bloqueados.includes(p.clave)
                  return (
                    <Fila
                      key={p.clave}
                      titulo={p.nombre}
                      nota={libre ? undefined : p.se_consigue || undefined}
                      valor={libre ? 'libre' : p.sin_regla ? 'sin regla' : 'bloqueada'}
                      tono={!libre && p.sin_regla ? 'aviso' : undefined}
                      accion={
                        <input
                          type="checkbox"
                          aria-label={`${p.nombre}, libre`}
                          checked={libre}
                          disabled={!p.bloqueable}
                          onChange={() => setBorradorBloqueados(libre ? [...bloqueados, p.clave] : bloqueados.filter((c) => c !== p.clave))}
                        />
                      }
                    />
                  )
                })}
              </div>
            </Fila>
          ))}
          <Pie
            texto="Guardar bloqueos"
            sinCambios={borradorBloqueados === null}
            ocupado={ocupado}
            onGuardar={() => void guardarCatalogo()}
            onDescartar={() => setBorradorBloqueados(null)}
          />
        </>
      ) : null}

      {seccion === 'estrellas' ? (
        <>
          <Fila
            titulo="Estrellas por nodo superado"
            nota={`Una partida completa da ${datos.nodos.length * estrellas.por_nodo}. No dependen de la rapidez.`}
            accion={
              <CampoNumero
                className="fl-numero"
                ariaLabel="Estrellas por nodo superado"
                min={0}
                max={20}
                value={estrellas.por_nodo}
                onCommit={(n) => setBorradorEstrellas({ ...estrellas, por_nodo: n })}
              />
            }
          />
          <Grupo dato="0 = no se compra">Precios</Grupo>
          {/* Sólo lo que el servidor vende: lo oculto en la tienda (en revisión) no lleva precio y no sale aquí. */}
          {deTipo(piezasBloqueadas.filter((p) => p.clave in estrellas.precios)).map(({ tipo, piezas }) => (
            <Fila key={tipo} perezosa titulo={ETIQUETA_TIPO_PIEZA[tipo]} valor={piezas.length}>
              <div>
                {piezas.map((p) => (
                  <Fila
                    key={p.clave}
                    titulo={p.nombre}
                    accion={
                      <CampoNumero
                        className="fl-numero"
                        ariaLabel={`Precio de ${p.nombre}`}
                        min={0}
                        max={99}
                        value={estrellas.precios[p.clave] ?? 0}
                        onCommit={(n) => {
                          const precios = { ...estrellas.precios }
                          // 0 se guarda tal cual (no se compra); un campo vacío NO es 0: vuelve al valor anterior al salir.
                          precios[p.clave] = n
                          setBorradorEstrellas({ ...estrellas, precios })
                        }}
                      />
                    }
                  />
                ))}
              </div>
            </Fila>
          ))}
          {piezasBloqueadas.length === 0 ? (
            <p className="fl-suelta">No hay piezas bloqueadas: bloquea alguna en «Bloqueos» para ponerle precio.</p>
          ) : null}
          <div className="fl-acciones">
            <button type="button" className="fl-accion" disabled={ocupado} onClick={() => void preciosDeSerie()}>
              Volver a los precios de serie
            </button>
          </div>

          <Grupo>Monedero de cada jugador</Grupo>
          <Fila
            titulo="Dar o quitar de"
            accion={
              <>
                <input
                  type="number"
                  className="fl-numero"
                  aria-label="Cuántas estrellas dar o quitar"
                  min={1}
                  max={99}
                  value={regalo}
                  onChange={(e) => setRegalo(Math.max(1, Math.min(99, Math.round(Number(e.target.value)) || 1)))}
                />
                <button type="button" className="fl-accion verde" disabled={ocupado} onClick={() => void darEstrellas(regalo)}>
                  Dar a todos
                </button>
              </>
            }
          />
          {datos.jugadores.map((j) => (
            <Fila
              key={j.user}
              titulo={j.display_name}
              nota={`${j.estrellas?.ganadas ?? 0} ganadas · ${j.estrellas?.extra ?? 0} de regalo · ${j.estrellas?.gastadas ?? 0} gastadas`}
              valor={j.estrellas?.saldo ?? 0}
              accion={
                <>
                  <button type="button" className="fl-accion" aria-label={`Quitar ${regalo} a ${j.display_name}`} disabled={ocupado} onClick={() => void darEstrellas(-regalo, [j.user])}>
                    −{regalo}
                  </button>
                  <button type="button" className="fl-accion verde" aria-label={`Dar ${regalo} a ${j.display_name}`} disabled={ocupado} onClick={() => void darEstrellas(regalo, [j.user])}>
                    +{regalo}
                  </button>
                </>
              }
            />
          ))}
          <Pie
            texto="Guardar estrellas"
            sinCambios={borradorEstrellas === null}
            ocupado={ocupado}
            onGuardar={() => void guardarEstrellas()}
            onDescartar={() => setBorradorEstrellas(null)}
          />
        </>
      ) : null}

      {seccion === 'eventos' ? (
        <>
          {datos.eventos.length === 0 ? <p className="fl-suelta">Aún no se ha concedido nada.</p> : null}
          {datos.eventos.map((e) => (
            <Fila
              key={e.id}
              titulo={nombreDePieza(catalogo, e.clave)}
              nota={[
                formatoHora(e.creado_ms),
                datos.jugadores.find((j) => j.user === e.jugador)?.display_name || e.jugador,
                e.fuente,
                e.sospecha ? 'con sospecha' : '',
                e.motivo || '',
              ]
                .filter(Boolean)
                .join(' · ')}
              valor={e.accion}
              tono={e.accion === 'retirado' ? 'error' : undefined}
            />
          ))}
        </>
      ) : null}
    </div>
  )
}

/** El pie de las tres pestañas que se guardan: sin cambios pendientes no hay nada que descartar ni que guardar. */
function Pie({
  texto,
  sinCambios,
  ocupado,
  onGuardar,
  onDescartar,
}: {
  texto: string
  sinCambios: boolean
  ocupado: boolean
  onGuardar: () => void
  onDescartar: () => void
}) {
  return (
    <div className="fl-pie">
      {sinCambios ? null : (
        <button type="button" className="fl-accion" onClick={onDescartar}>
          Descartar
        </button>
      )}
      <button type="button" className="fl-guardar" disabled={ocupado || sinCambios} onClick={onGuardar}>
        {texto}
      </button>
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
    <Fila titulo="Nueva regla" nota="Cuando pasa esto, el jugador recibe aquello">
      <div className="fl-campos">
        <label>
          Cuando
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {datos.tipos.map((t) => (
              <option key={t.tipo} value={t.tipo}>
                {t.etiqueta}
              </option>
            ))}
          </select>
        </label>
        {parametros.includes('nodo') ? (
          <label>
            Nodo
            <select value={nodo} onChange={(e) => setNodo(e.target.value)}>
              <option value="">Elige un nodo</option>
              {datos.nodos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {parametros.includes('n') ? (
          <label>
            Cuántos
            <input type="number" min={1} value={n} onChange={(e) => setN(Number(e.target.value))} />
          </label>
        ) : null}
        {parametros.includes('km') ? (
          <label>
            Kilómetros
            <input type="number" min={0.1} step={0.5} value={km} onChange={(e) => setKm(Number(e.target.value))} />
          </label>
        ) : null}
      </div>
      {TIPOS_PIEZA.map((tipo) => {
        const deTipo = piezas.filter((p) => (p as { tipo?: string }).tipo === tipo)
        if (!deTipo.length) return null
        return (
          <fieldset key={tipo} className="fl-marcas">
            <legend>{ETIQUETA_TIPO_PIEZA[tipo]}</legend>
            {deTipo.map((p) => (
              <label key={p.clave} className="fl-casilla">
                <input
                  type="checkbox"
                  checked={da.includes(p.clave)}
                  onChange={(e) => setDa(e.target.checked ? [...da, p.clave] : da.filter((c) => c !== p.clave))}
                />
                {p.nombre}
              </label>
            ))}
          </fieldset>
        )
      })}
      <p role="status">
        El jugador recibe: {da.length ? da.map((c) => piezas.find((p) => p.clave === c)?.nombre || c).join(', ') : 'marca arriba lo que recibe'}
      </p>
      <div className="fl-acciones">
        <button type="button" className="fl-accion verde" disabled={!da.length || (parametros.includes('nodo') && !nodo)} onClick={anadir}>
          Añadir regla
        </button>
      </div>
    </Fila>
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
    <Fila
      titulo={nombre}
      nota={estado}
      accion={
        <button type="button" className={tiene ? 'fl-accion peligro' : 'fl-accion verde'} onClick={() => onCambiar(tiene)}>
          {tiene ? 'Quitar' : 'Dar'}
        </button>
      }
    />
  )
}
