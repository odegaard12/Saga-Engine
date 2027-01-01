import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchListos } from '../lib/adminApi'
import { guardar, leerGuardado, type Guardado } from '../lib/listosGuardado'
import { lanzarOperacion } from '../lib/accionesDeJugador'
import { usePocosDatos } from '../lib/pocosDatos'
import AccionesDeMision from './AccionesDeMision'
import InvitarJugadores from './InvitarJugadores'
import CongelarMision from './CongelarMision'
import { Fila, Grupo } from './Fila'
import '../styles/congelar.css'
import {
  estadoDeFila,
  fusionar,
  horaCorta,
  peticionDe,
  resumen,
  tablaVacia,
  type EstadoFila,
  type FilaListos,
  type TablaListos,
} from '../lib/listos'

/**
 * 30/11: «¿Listo para salir?» (boceto aprobado por el organizador): una fila por jugador con lo que su móvil contó en su
 * parte de preparación, con la hora de cada dato. Las cuentas están en lib/listos.ts; aquí sólo se pinta y se sondea.
 *
 * Consumo: pide sólo diferencias (`since`), cada 30 s (60 s con «Pocos datos») y nunca con la pestaña oculta. Sin
 * cobertura se queda la última tabla (guardada en este dispositivo) y la cabecera pasa a ámbar.
 */

const INTERVALO_MS = 30_000
const INTERVALO_POCOS_MS = 60_000

function textoContacto(e: EstadoFila, f: FilaListos, ahora: number): string {
  if (e.contacto === 'nunca') return 'nunca ha conectado'
  if (e.contacto === 'gris') return f.contactoMs ? `sin noticias desde ${horaCorta(f.contactoMs, ahora)}` : 'sin noticias'
  const bajando = e.descarga !== null && e.descarga < 100 && !e.cifrasGrises ? ' · bajando' : ''
  return `hace ${Math.max(1, e.haceMin ?? 0)} min${bajando}`
}

function siNo(v: number | null | undefined, si: string, no: string): string {
  return v === 1 ? `${si} ✓` : v === 0 ? `${no} ✗` : `${si} ¿?`
}

export default function ListosParaSalirPanel() {
  const [pocos] = usePocosDatos()
  const [g, setG] = useState<Guardado | null>(() => leerGuardado())
  const [falloMs, setFalloMs] = useState<number | null>(null)
  const [enviando, setEnviando] = useState('')
  const [, setTic] = useState(0)
  const actual = useRef(g)
  actual.current = g

  const refrescar = useCallback(async () => {
    const previa = actual.current?.tabla ?? tablaVacia()
    try {
      const r = await fetchListos(peticionDe(previa))
      const nuevo = { tabla: fusionar(previa, r), okMs: Date.now() }
      guardar(nuevo)
      setG(nuevo)
      setFalloMs(null)
    } catch {
      setFalloMs(Date.now())
    }
  }, [])

  useEffect(() => {
    void refrescar()
    const cada = pocos ? INTERVALO_POCOS_MS : INTERVALO_MS
    const id = window.setInterval(() => {
      setTic((n) => n + 1)
      if (document.visibilityState !== 'hidden') void refrescar()
    }, cada)
    const alVolver = () => {
      if (document.visibilityState !== 'hidden') void refrescar()
    }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('online', alVolver)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('online', alVolver)
    }
  }, [pocos, refrescar])

  const tabla = g?.tabla ?? tablaVacia()
  // La hora del servidor ahora: la de la última respuesta más lo que ha pasado aquí desde entonces.
  const ahora = g ? tabla.s + (Date.now() - g.okMs) : Date.now()
  const estados = tabla.filas.map((f) => estadoDeFila(f, ahora, tabla))
  const cuenta = resumen(estados)
  const atrasado = !g || falloMs !== null || Date.now() - g.okMs > 3 * (pocos ? INTERVALO_POCOS_MS : INTERVALO_MS)

  async function visto(f: FilaListos) {
    setEnviando(f.id)
    await lanzarOperacion({
      tipo: 'visto',
      profileId: f.id,
      accion: 'visto',
      cuerpo: { user: f.id, hora_ms: Date.now() },
      etiqueta: 'Lo he visto en su móvil',
    }).catch(() => undefined)
    setEnviando('')
    void refrescar()
  }

  return (
    <section className="fl-panel" aria-label="¿Listo para salir?">
      <p className="fl-suelta fl-nota" data-tono={atrasado ? 'aviso' : undefined} role="status">
        {g
          ? atrasado
            ? `Sin actualizar desde ${horaCorta(g.okMs, Date.now())}`
            : `Al día: ${horaCorta(g.okMs, Date.now())}`
          : 'Cargando…'}
        {tabla.mc ? ` · la misión cambió ${horaCorta(tabla.mc * 1000, ahora).replace(/^(\d)/, 'hoy a las $1')}` : ''}
      </p>
      {tabla.ge?.map((texto) => (
        <p key={texto} className="fl-suelta fl-nota" data-tono="aviso">
          {texto}
        </p>
      ))}

      <Grupo
        dato={tabla.filas.length ? `${cuenta.listos} listos · ${cuenta.sinNoticias} sin noticias hoy · ${cuenta.problemas} con problemas` : null}
      >
        Jugadores
      </Grupo>
      {tabla.filas.map((f, i) => {
        const e = estados[i]
        const p = f.parte
        return (
          <Fila
            key={f.id}
            perezosa
            titulo={f.nombre}
            nota={textoContacto(e, f, ahora)}
            valor={
              p
                ? `${e.descarga === null ? 'Descarga sin medir' : `${e.descarga} %`}${e.versionVieja ? ` · app ${p.v || 'antigua'}` : ''}${e.misionCambiada ? ' · misión de antes' : ''}`
                : 'Sin datos'
            }
            tono={
              e.cifrasGrises || !p
                ? undefined
                : e.versionVieja || (e.descarga !== null && e.descarga < 100)
                  ? 'error'
                  : e.misionCambiada
                    ? 'aviso'
                    : e.descarga === 100
                      ? 'bien'
                      : undefined
            }
          >
            <Ficha f={f} e={e} ahora={ahora} mc={tabla.mc} enviando={enviando === f.id} onVisto={() => void visto(f)} />
          </Fila>
        )
      })}
      {!tabla.filas.length && g ? <p className="fl-suelta">No hay jugadores en la misión.</p> : null}

      <Grupo>Salida</Grupo>
      {/* 03/12: la salida de emergencia de la clave y la salida, a mano aquí (cobertura mínima, ~100 B). */}
      <div className="fl-suelta">
        <AccionesDeMision puerta={tabla.pk} onHecha={refrescar} />
      </div>
      <Fila titulo="Congelar la misión" nota="Que nadie cambie nada durante la partida">
        <CongelarMision />
      </Fila>
      <Fila titulo="Invitar jugadores" nota="Enlace y QR para entrar">
        <InvitarJugadores />
      </Fila>
    </section>
  )
}

function Ficha(props: { f: FilaListos; e: EstadoFila; ahora: number; mc: number; enviando: boolean; onVisto: () => void }) {
  const { f, e, ahora } = props
  const p = f.parte
  const pasos: { titulo: string; hora: string; texto: string }[] = []
  if (p && f.medidoMs) {
    pasos.push({
      titulo: e.descarga === 100 ? 'Preparación completa' : `Preparación a medias (${e.descarga ?? '¿?'} %)`,
      hora: horaCorta(f.medidoMs, ahora),
      texto: [
        `app ${p.a ?? '¿?'} % · misión ${p.m ?? '¿?'} % · mapa ${p.t ?? '¿?'} %${p.z ? ` (z${p.z}${p.mc ? '' : ', a medias'})` : ''} · ${p.v || '¿?'}`,
        [
          siNo(p.s, 'sesión', 'sesión caducada'),
          siNo(p.pu, 'ubicación', 'ubicación'),
          siNo(p.pc, 'cámara', 'cámara'),
          siNo(p.pm, 'movimiento', 'movimiento'),
          siNo(p.ps, 'almacenamiento persistente', 'almacenamiento no persistente'),
          p.pj ? `faltan ${p.pj} personajes` : p.pj === 0 ? 'personajes ✓' : 'personajes ¿?',
          ...(p.ab ? [`se abre en ${Math.round(Number(p.ab.split('/').pop()))} s`] : []),
        ].join(' · '),
      ].join('\n'),
    })
  }
  if (f.contactoMs) {
    pasos.push({ titulo: 'Último contacto', hora: horaCorta(f.contactoMs, ahora), texto: 'El móvil tenía red y la app abierta.' })
  }
  if (e.misionCambiada && props.mc) {
    pasos.push({
      titulo: 'La misión cambió',
      hora: horaCorta(props.mc * 1000, ahora),
      texto: 'Su copia es de antes: al abrir con red, actualizará.',
    })
  }
  if (e.contacto === 'gris' || e.contacto === 'nunca') {
    pasos.push({ titulo: 'Nada de su móvil', hora: 'hoy', texto: 'Ni latido, ni caja negra, ni cola.' })
  }
  if (f.vistoMs) {
    pasos.push({ titulo: 'Lo has visto en su móvil', hora: horaCorta(f.vistoMs, ahora), texto: 'Anotado a mano.' })
  }

  return (
    <>
      {e.problemas.length ? <p data-tono="aviso">{e.problemas.join(' ')}</p> : null}
      <ol className="fl-pasos">
        {pasos.map((paso) => (
          <li key={paso.titulo}>
            <time>{paso.hora}</time>
            <div>
              <strong>{paso.titulo}</strong>
              <p className="fl-nota">{paso.texto}</p>
            </div>
          </li>
        ))}
      </ol>
      {e.cifrasGrises && e.descarga === 100 && !e.vistoAMano ? (
        <p data-tono="aviso">
          Probablemente está lista, pero su móvil no ha dicho nada desde entonces. Pídele que abra la app 1 minuto con datos, o
          mira su pantalla: «Todo descargado».
        </p>
      ) : null}
      <div className="fl-acciones">
        <button type="button" className="fl-accion verde" disabled={props.enviando} onClick={props.onVisto}>
          {props.enviando ? 'Anotando…' : 'Marcar «lo he visto en su móvil»'}
        </button>
      </div>
    </>
  )
}
