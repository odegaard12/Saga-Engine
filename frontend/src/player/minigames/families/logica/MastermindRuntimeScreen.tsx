import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { PlayerStage } from '../../../../types/player'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import type { ResolvedMinigame } from '../../core/resolver'
import { ObjetoDeJuego } from '../../core/ObjetoDeJuego'
import { Pasos } from '../../core/Pasos'
import cofre from '../../objetos3d/mastermind.webp'
import anda from '../../objetos3d/mastermind_anda.webp'
import cofreAbierto from '../../objetos3d/cofre_abierto.webp'
import ficha0 from '../../objetos3d/ficha0.webp'
import ficha1 from '../../objetos3d/ficha1.webp'
import ficha2 from '../../objetos3d/ficha2.webp'
import ficha3 from '../../objetos3d/ficha3.webp'
import ficha4 from '../../objetos3d/ficha4.webp'
import ficha5 from '../../objetos3d/ficha5.webp'
import ficha6 from '../../objetos3d/ficha6.webp'
import ficha7 from '../../objetos3d/ficha7.webp'
import { semillaDelIntento } from '../sequenceCode/semilla'
import { Aviso, Cabecera, anotarPartida, anotarPrueba, usePartida, useTextosDeLogica } from './comun'
import { generarCodigo, pistas } from './motor'

interface Props {
  resolved: ResolvedMinigame
  stage: PlayerStage
  submitting: boolean
  onWin: (penaltyMs?: number) => Promise<void | boolean>
  onComezar?: () => void
}

/** Fichas 3D: símbolo en relieve + color, se distinguen también sin ver colores. */
const FICHAS = [ficha0, ficha1, ficha2, ficha3, ficha4, ficha5, ficha6, ficha7]
function Simbolo({ i, etiqueta }: { i: number; etiqueta: string }) {
  return (
    <img className="lg-simbolo" src={FICHAS[i]} alt={etiqueta} draggable={false} />
  )
}

/** Mastermind (30/10): código secreto por semilla de jugador; pistas de bien colocados y en otro sitio. */
export function MastermindRuntimeScreen({ resolved, stage, submitting, onWin, onComezar }: Props) {
  const tx = useTextosDeLogica()
  const t = tx.mastermind
  const cfg = resolved.config as unknown as Record<string, unknown>
  const largo = Math.max(3, Math.min(5, Number(cfg.code_length) || 5))
  const simbolos = Math.max(4, Math.min(8, Number(cfg.symbols) || 6))
  const maximo = Math.max(1, Number(cfg.max_attempts) || 10)
  // 27/11: con más posiciones que símbolos el código lleva repetidos (generarCodigo): sin dejar repetir no se ganaba.
  const repetir = cfg.repeats === true || largo > simbolos
  const penaS = Math.max(0, Number(cfg.penalty_s) || 30)
  const { partida, cambiar, olvidar } = usePartida(stage?.id, 'mastermind')
  const rondas = Math.max(1, Number(cfg.rounds) || 1)
  const ronda = Number(partida.datos.ronda) || 1
  const semilla = `${semillaDelIntento(cfg, stage?.id, partida.intento)}${ronda > 1 ? `:r${ronda}` : ''}`
  const intentos = (partida.datos.intentos as number[][] | undefined) ?? []
  const [fila, setFila] = useState<number[]>([])
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'pena'; texto: string } | null>(null)
  // 22/11: reabierta ya resuelta (hoja cerrada con el envío rechazado o a medias): «Reintentar» tiene que estar.
  const [rechazado, setRechazado] = useState(() => partida.datos.resuelto === true)
  // Con las reglas o ya resuelto no hay reto delante: salir de la app ahí no cuenta (como en los demás juegos).
  useSinRetoEnPantalla(!partida.empezado || partida.datos.resuelto === true)

  const secreto = useMemo(
    () => generarCodigo(semilla, largo, simbolos, repetir),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la config no cambia con el juego abierto
    [semilla, largo, simbolos, repetir]
  )

  // 01/01: la lista tiene tope de alto: sin esto, desde el quinto intento el último (el que hace falta leer) quedaba escondido.
  const lista = useRef<HTMLDivElement>(null)
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight })
  }, [intentos.length])

  const ganar = async () => {
    anotarPartida(stage?.id, 'mastermind', partida, { intentos: intentos.length + 1, rondas })
    const ok = await onWin(partida.fallos * penaS * 1000)
    if (ok === false) setRechazado(true)
    else olvidar()
  }

  const probar = () => {
    if (fila.length !== largo || submitting) return
    const p = pistas(secreto, fila)
    setFila([])
    if (p.exactas === largo && ronda < rondas) {
      setAviso({ tono: 'bien', texto: tx.interrogatorio.bien })
      cambiar((q) => {
        anotarPrueba(q, ronda, fila)
        q.datos.ronda = ronda + 1
        q.datos.intentos = []
      })
      return
    }
    if (p.exactas === largo) {
      cambiar((q) => {
        anotarPrueba(q, ronda, fila)
        q.datos.intentos = [...intentos, fila]
        q.datos.resuelto = true
      })
      void ganar()
      return
    }
    if (intentos.length + 1 >= maximo) {
      setAviso({ tono: 'pena', texto: t.agotado(penaS) })
      cambiar((q) => {
        q.fallos += 1
        q.intento += 1
        q.datos.intentos = []
      })
      return
    }
    // 5/11: el resultado del intento, grande y en verde (o ámbar si no acertó ninguno).
    setAviso({ tono: p.exactas + p.casi ? 'bien' : 'pena', texto: t.resultado(p.exactas, p.casi) })
    cambiar((q) => (q.datos.intentos = [...intentos, fila]))
  }

  if (!partida.empezado) {
    const [frase, ...pasos] = t.intro(largo, maximo, repetir)
    return (
      <div key="inicio" className="lg-root mg-entra">
        <ObjetoDeJuego src={cofre} anda={anda} />
        <Cabecera
          titulo={t.titulo}
          chips={rondas > 1 ? <span className="lg-chip">{tx.ronda(1, rondas)}</span> : null}
        >
          {frase}
        </Cabecera>
        <Pasos pasos={pasos} />
        <button
          type="button"
          className="lg-boton primary"
          onClick={() => {
            cambiar((p) => {
              p.empezado = true
              p.t0 = Date.now()
            })
            onComezar?.()
          }}
        >
          {tx.empezar}
        </button>
      </div>
    )
  }

  const resuelto = partida.datos.resuelto === true
  return (
    <div key="juego" className="lg-root mg-entra">
      <Cabecera
        titulo={t.titulo}
        chips={
          <>
            {rondas > 1 ? (
              <span className="lg-chip">{tx.ronda(Math.min(ronda, rondas), rondas)}</span>
            ) : null}
            <span className="lg-chip">{t.quedan(Math.max(0, maximo - intentos.length))}</span>
            {partida.fallos ? (
              <span className="lg-chip lg-chip-pena">
                {tx.penalizacion(partida.fallos * penaS)}
              </span>
            ) : null}
          </>
        }
      />
      <div className="lg-intentos" aria-live="polite" ref={lista}>
        {intentos.map((intento, n) => {
          // Ganado: sólo la fila que abrió el cofre, y el sitio para él.
          if (resuelto && n < intentos.length - 1) return null
          const p = pistas(secreto, intento)
          return (
            <div key={n} className="lg-tarjeta lg-intento">
              <span className="lg-pesada-n">{n + 1}</span>
              <span className="lg-intento-fichas">
                {intento.map((s, i) => (
                  <Simbolo key={i} i={s} etiqueta={t.simbolo(s)} />
                ))}
              </span>
              <span
                className="lg-marcas"
                style={{ '--columnas': Math.ceil(largo / 2) } as CSSProperties}
                role="img"
                aria-label={`${p.exactas} ${t.exactas}, ${p.casi} ${t.casi}`}
              >
                {Array.from({ length: largo }, (_, k) => (
                  <span
                    key={k}
                    className="lg-clavija"
                    data-tipo={
                      k < p.exactas ? 'exacta' : k < p.exactas + p.casi ? 'casi' : undefined
                    }
                    style={{ animationDelay: `${k * 110}ms` }}
                  />
                ))}
              </span>
            </div>
          )
        })}
      </div>
      {resuelto ? (
        <>
          <ObjetoDeJuego src={cofreAbierto} celebra />
          <Aviso tono="bien">{submitting ? tx.enviando : tx.resuelto}</Aviso>
          {rechazado ? (
            <button
              type="button"
              className="lg-boton primary"
              disabled={submitting}
              onClick={() => {
                setRechazado(false)
                void ganar()
              }}
            >
              {tx.reintentar}
            </button>
          ) : null}
        </>
      ) : (
        <>
          {/* 22/11: la fila que se está montando, marcada con el azul de acción; el hueco siguiente late. */}
          <div className="lg-tarjeta lg-fila-actual">
            {Array.from({ length: largo }, (_, i) =>
              fila[i] === undefined ? (
                <span
                  key={i}
                  className="lg-hueco"
                  data-siguiente={i === fila.length || undefined}
                  aria-hidden="true"
                />
              ) : (
                <Simbolo key={i} i={fila[i]} etiqueta={t.simbolo(fila[i])} />
              )
            )}
          </div>
          <div
            className="lg-paleta"
            role="group"
            aria-label={t.titulo}
            style={{ '--fichas': simbolos > 6 ? 4 : simbolos } as CSSProperties}
          >
            {Array.from({ length: simbolos }, (_, s) => (
              <button
                key={s}
                type="button"
                className="lg-boton"
                aria-label={t.simbolo(s)}
                disabled={submitting || fila.length >= largo || (!repetir && fila.includes(s))}
                onClick={() => setFila((f) => [...f, s])}
              >
                <Simbolo i={s} etiqueta="" />
              </button>
            ))}
          </div>
          <div className="lg-fila">
            <button
              type="button"
              className="lg-boton"
              disabled={!fila.length || submitting}
              onClick={() => setFila((f) => f.slice(0, -1))}
            >
              {t.borrar}
            </button>
            <button
              type="button"
              className="lg-boton primary"
              disabled={fila.length !== largo || submitting}
              onClick={probar}
            >
              {t.probar}
            </button>
          </div>
          {aviso ? <Aviso tono={aviso.tono}>{aviso.texto}</Aviso> : null}
          {/* 7/11: sin leyenda fija: la línea del resultado ya dice «● bien colocados · ○ en otro sitio». */}
        </>
      )}
    </div>
  )
}

export default MastermindRuntimeScreen
