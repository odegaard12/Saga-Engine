import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchListos } from '../lib/adminApi'
import { lanzarOperacion } from '../lib/accionesDeJugador'
import { usePocosDatos } from '../lib/pocosDatos'
import AccionesDeMision from './AccionesDeMision'
import InvitarJugadores from './InvitarJugadores'
import CongelarMision from './CongelarMision'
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

const CLAVE = 'saga:admin:listos'
const INTERVALO_MS = 30_000
const INTERVALO_POCOS_MS = 60_000

type Guardado = { tabla: TablaListos; okMs: number }

function leerGuardado(): Guardado | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE)
    const g = crudo ? (JSON.parse(crudo) as Guardado) : null
    return g && g.tabla && Array.isArray(g.tabla.filas) ? g : null
  } catch {
    return null
  }
}

function guardar(g: Guardado) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(g))
  } catch {
    // modo privado: vale mientras esté abierta
  }
}

const COLOR = {
  verde: 'var(--s-ok)',
  ambar: 'var(--s-aviso)',
  gris: 'var(--s-texto-3)',
  nunca: 'var(--s-texto-3)',
  rojo: 'var(--s-error)',
}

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
  const [elegido, setElegido] = useState<string | null>(null)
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
  const ficha = tabla.filas.findIndex((f) => f.id === elegido)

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

  const queHacer = tabla.filas
    .map((f, i) => ({ f, e: estados[i] }))
    .filter(({ e }) => e.problemas.length)

  return (
    <section className="listos" aria-label="¿Listo para salir?">
      <style>{CSS}</style>
      <div className={ficha >= 0 ? 'listos-cuerpo con-ficha' : 'listos-cuerpo'}>
        <div className="listos-tabla">
          <div className="listos-cabecera">
            <span className="listos-pastilla" style={{ color: atrasado ? COLOR.ambar : undefined }} role="status">
              <i style={{ background: atrasado ? COLOR.ambar : COLOR.verde }} />
              {g
                ? atrasado
                  ? `Sin actualizar desde ${horaCorta(g.okMs, Date.now())}`
                  : `Panel al día: ${horaCorta(g.okMs, Date.now())}`
                : 'Cargando…'}
            </span>
            {tabla.mc ? <span className="listos-suave">misión cambiada {horaCorta(tabla.mc * 1000, ahora).replace(/^(\d)/, 'hoy $1')}</span> : null}
          </div>
          {/* 03/12: la salida de emergencia de la clave y la salida, a mano aquí (cobertura mínima, ~100 B). */}
          <div className="listos-caja" style={{ marginTop: 0, marginBottom: 12 }}>
            <AccionesDeMision puerta={tabla.pk} onHecha={refrescar} />
            <CongelarMision />
          </div>
          {tabla.filas.length ? (
            <p className="listos-resumen">
              {cuenta.listos} listos · {cuenta.sinNoticias} sin noticias hoy · {cuenta.problemas} con problemas
            </p>
          ) : null}

          <div className="listos-fila listos-encabezado" aria-hidden="true">
            <span>Jugador · último contacto</span>
            <span>Descarga</span>
            <span>Versión</span>
            <span>Medido</span>
          </div>
          <ul className="listos-lista">
            {tabla.filas.map((f, i) => {
              const e = estados[i]
              const p = f.parte
              const gris = e.cifrasGrises
              const color = (malo: boolean) => (gris ? COLOR.gris : malo ? COLOR.rojo : undefined)
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    className={`listos-fila${i % 2 ? ' par' : ''}${f.id === elegido ? ' elegida' : ''}`}
                    onClick={() => setElegido(f.id === elegido ? null : f.id)}
                    aria-expanded={f.id === elegido}
                  >
                    <span className="listos-jugador">
                      <strong>
                        <i style={{ background: COLOR[e.contacto] }} />
                        {f.nombre}
                      </strong>
                      <small style={{ color: e.contacto === 'ambar' ? COLOR.ambar : undefined }}>
                        {textoContacto(e, f, ahora)}
                      </small>
                    </span>
                    <span className="listos-cifra" style={{ color: color(e.descarga !== null && e.descarga < 100) }}>
                      {e.descarga === null ? '¿?' : `${e.descarga} %`}
                    </span>
                    <span className="listos-cifra" style={{ color: color(e.versionVieja) }}>
                      {p?.v || '¿?'}
                    </span>
                    <span
                      className="listos-cifra"
                      style={{ color: gris ? COLOR.gris : e.misionCambiada ? COLOR.ambar : undefined }}
                    >
                      {f.medidoMs ? horaCorta(f.medidoMs, ahora) : '—'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {!tabla.filas.length && g ? <p className="listos-suave">No hay jugadores en la misión.</p> : null}

          <p className="listos-leyenda">
            <span><i style={{ background: COLOR.verde }} /> &lt; 5 min</span>
            <span><i style={{ background: COLOR.ambar }} /> 5-60 min</span>
            <span><i style={{ background: COLOR.gris }} /> sin noticias &gt; 1 h</span>
          </p>
          <p className="listos-suave">
            Cada fila es lo que contó el móvil a la hora de «Medido». Gris = no sabemos cómo está ahora. Ámbar en «Medido» =
            la misión cambió después.
          </p>

          {queHacer.length ? (
            <div className="listos-caja">
              <strong>Qué hacer</strong>
              <ul>
                {queHacer.map(({ f, e }) => (
                  <li key={f.id} style={{ color: e.contacto === 'nunca' ? COLOR.ambar : undefined }}>
                    {f.nombre}: {e.problemas.join(' ')}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <InvitarJugadores />
        </div>

        {ficha >= 0 ? (
          <Ficha
            f={tabla.filas[ficha]}
            e={estados[ficha]}
            ahora={ahora}
            mc={tabla.mc}
            enviando={enviando === tabla.filas[ficha].id}
            onVisto={() => void visto(tabla.filas[ficha])}
            onCerrar={() => setElegido(null)}
          />
        ) : null}
      </div>
    </section>
  )
}

function Ficha(props: {
  f: FilaListos
  e: EstadoFila
  ahora: number
  mc: number
  enviando: boolean
  onVisto: () => void
  onCerrar: () => void
}) {
  const { f, e, ahora } = props
  const p = f.parte
  const caja = useRef<HTMLElement | null>(null)
  // En el móvil la ficha va debajo de la tabla: se trae a la vista al elegir a alguien.
  useEffect(() => caja.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), [f.id])
  const pasos: { color: string; titulo: string; hora: string; texto: string }[] = []
  if (p && f.medidoMs) {
    pasos.push({
      color: e.descarga === 100 ? COLOR.verde : COLOR.rojo,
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
        ].join(' · '),
      ].join('\n'),
    })
  }
  if (f.contactoMs) {
    pasos.push({
      color: COLOR[e.contacto],
      titulo: 'Último contacto',
      hora: horaCorta(f.contactoMs, ahora),
      texto: 'el móvil tenía red y la app abierta',
    })
  }
  if (e.misionCambiada && props.mc) {
    pasos.push({
      color: COLOR.ambar,
      titulo: 'La misión cambió',
      hora: horaCorta(props.mc * 1000, ahora),
      texto: 'su copia es de antes: al abrir con red, actualizará',
    })
  }
  if (e.contacto === 'gris' || e.contacto === 'nunca') {
    pasos.push({ color: COLOR.gris, titulo: 'Nada de su móvil', hora: 'hoy', texto: 'ni latido, ni caja negra, ni cola' })
  }
  if (f.vistoMs) {
    pasos.push({ color: COLOR.verde, titulo: 'Lo has visto en su móvil', hora: horaCorta(f.vistoMs, ahora), texto: 'anotado a mano' })
  }
  const subtitulo =
    e.contacto === 'nunca'
      ? 'Nunca ha conectado'
      : e.contacto === 'gris'
        ? `Sin noticias desde ${f.contactoMs ? horaCorta(f.contactoMs, ahora) : '¿?'}`
        : `Último contacto hace ${Math.max(1, e.haceMin ?? 0)} min`

  return (
    <aside ref={caja} className="listos-ficha" aria-label={`Ficha de ${f.nombre}`}>
      <div className="listos-ficha-cabeza">
        <div>
          <h3>{f.nombre}</h3>
          <small>{subtitulo}</small>
        </div>
        <button type="button" className="listos-cerrar" onClick={props.onCerrar} aria-label="Cerrar la ficha">
          ×
        </button>
      </div>
      <p className="listos-seccion">Lo que sabemos, con su hora</p>
      <ol className="listos-pasos">
        {pasos.map((paso, n) => (
          <li key={n}>
            <i style={{ background: paso.color }} />
            <div>
              <strong>{paso.titulo}</strong>
              <span className="listos-suave">{paso.hora}</span>
              <p>{paso.texto}</p>
            </div>
          </li>
        ))}
      </ol>
      {e.cifrasGrises && e.descarga === 100 && !e.vistoAMano ? (
        <div className="listos-aviso">
          <strong>Probablemente lista, pero no lo sabemos</strong>
          <p>
            Su móvil no ha dicho nada desde entonces. Lo de antes puede seguir valiendo, o el navegador pudo borrar la
            descarga. Pídele que abra la app 1 minuto con datos, o mira su pantalla: «Todo descargado».
          </p>
        </div>
      ) : null}
      <button type="button" className="listos-boton" disabled={props.enviando} onClick={props.onVisto}>
        {props.enviando ? 'Anotando…' : 'Marcar «lo he visto en su móvil»'}
      </button>
      <p className="listos-suave listos-centro">Queda anotado con tu hora: {horaCorta(Date.now(), Date.now())}, a mano</p>
    </aside>
  )
}

const CSS = `
.listos { color: inherit; font-size: 14px; }
.listos-cuerpo { display: grid; gap: 16px; align-items: start; }
@media (min-width: 900px) { .listos-cuerpo.con-ficha { grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); } }
.listos-cabecera { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin-bottom: 12px; }
.listos-pastilla { display: inline-flex; gap: 8px; align-items: center; padding: 5px 12px; border-radius: 999px;
  background: rgba(var(--s-linea-rgb, 148, 163, 184), .16); font-weight: 700; font-size: 13px; }
.listos i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; flex: none; }
.listos-suave { color: var(--s-texto-2); font-size: 13px; }
.listos-resumen { margin: 0 0 10px; font-weight: 700; }
.listos-lista { list-style: none; margin: 0; padding: 0; }
.listos-fila { display: grid; grid-template-columns: minmax(0, 1fr) 64px 64px 72px; gap: 8px; align-items: center;
  width: 100%; padding: 9px 8px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit;
  text-align: left; cursor: pointer; }
.listos-fila.par { background: rgba(var(--s-linea-rgb, 148, 163, 184), .07); }
.listos-fila.elegida { outline: 2px solid var(--s-acento); outline-offset: -2px; }
.listos-fila:focus-visible { outline: 2px solid var(--s-acento); outline-offset: -2px; }
.listos-encabezado { cursor: default; padding-top: 4px; padding-bottom: 4px; font-size: 10px; letter-spacing: .02em;
  text-transform: uppercase; color: var(--s-texto-2); }
.listos-jugador { display: grid; gap: 2px; min-width: 0; }
.listos-jugador strong { display: flex; gap: 8px; align-items: center; font-size: 15px; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.listos-jugador small { padding-left: 18px; color: var(--s-texto-2); font-size: 12px; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.listos-cifra { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.listos-leyenda { display: flex; flex-wrap: wrap; gap: 14px; margin: 14px 0 4px; font-size: 13px; }
.listos-leyenda span { display: inline-flex; gap: 6px; align-items: center; }
.listos-caja { margin-top: 14px; padding: 12px 14px; border-radius: 14px; background: rgba(var(--s-linea-rgb, 148, 163, 184), .1); }
.listos-caja ul { margin: 8px 0 0; padding-left: 18px; }
.listos-caja li { margin: 3px 0; }
.listos-ficha { padding: 14px; border-radius: 16px; background: rgba(var(--s-linea-rgb, 148, 163, 184), .08); }
.listos-ficha-cabeza { display: flex; justify-content: space-between; gap: 8px; align-items: start; }
.listos-ficha h3 { margin: 0; font-size: 22px; }
.listos-cerrar { border: 0; background: transparent; color: inherit; font-size: 24px; line-height: 1; cursor: pointer;
  padding: 4px 8px; }
.listos-seccion { margin: 14px 0 6px; font-size: 11px; letter-spacing: .04em; text-transform: uppercase;
  color: var(--s-texto-2); }
.listos-pasos { list-style: none; margin: 0; padding: 0; }
.listos-pasos li { display: grid; grid-template-columns: 14px minmax(0, 1fr); gap: 10px; padding: 6px 0; }
.listos-pasos li i { margin-top: 5px; }
.listos-pasos strong { margin-right: 8px; }
.listos-pasos p { margin: 3px 0 0; white-space: pre-line; color: var(--s-texto-2); font-size: 13px; }
.listos-aviso { margin: 12px 0; padding: 12px 14px; border-radius: 14px; background: rgba(var(--s-aviso-rgb, 245, 158, 11), .2); }
.listos-aviso strong { color: var(--s-aviso); }
.listos-aviso p { margin: 6px 0 0; font-size: 13px; }
.listos-boton { width: 100%; margin-top: 8px; padding: 13px; border: 1px solid rgba(var(--s-linea-rgb, 148, 163, 184), .35);
  border-radius: 14px; background: rgba(var(--s-linea-rgb, 148, 163, 184), .18); color: inherit; font: inherit; font-weight: 700;
  cursor: pointer; }
.listos-centro { text-align: center; }
@media (max-width: 420px) { .listos-fila { grid-template-columns: minmax(0, 1fr) 60px 56px 52px; gap: 6px; } }
.listos-encabezado span { overflow: hidden; text-overflow: ellipsis; }
`

