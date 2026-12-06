import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerStage } from '../../../../types/player'
import type { ResolvedCircuitMatrixMinigame } from '../../core/resolver'
import { partidasGuardadas } from '../../core/partidasGuardadas'
import { useRegenerarAoOcultar } from '../../core/useRegenerarAoOcultar'
import { useTextos } from '../../core/useTextos'
import { useVictoriaAlMomento } from '../../core/victoriaAlMomento'
import { sha256Hex } from '../../../utils/sha256'
import { registrarEvidencia } from '../../../avance/evidencia'
import { girosDelMosaico, ordenDelMosaico } from './barajado'
import { useSinRetoEnPantalla } from '../../../hooks/useSinRetoEnPantalla'
import { useSalidaDePantalla } from '../../../ui/movimiento'

/** 30/10: la penalización de la pregunta final, por nodo; antes vivía en un ref y cerrar la hoja o recargar la borraba. */
const penalPregunta = partidasGuardadas<number>('place_mosaic')
/**
 * 28/11: el tablero a medias (orden, giros, movimientos y fase). Cerrar y abrir la hoja (o recargar) daba un tablero
 * nuevo con 0 movimientos: «Mezclar» (+30 s) salía gratis y se saltaba «Sin movimientos». Al volver no hay vista previa
 * (sería una ayuda gratis). Se borra al superar el nodo.
 */
type TableroGuardado = { order: number[]; giros: number[]; moves: number; phase: Phase; intento?: number }
const tableros = partidasGuardadas<TableroGuardado>('place_mosaic_tablero')

interface Props {
  resolved: ResolvedCircuitMatrixMinigame
  stage: PlayerStage
  helperText: string
  submitting: boolean
  /** `false` = el nodo no se aceptó: el botón Continuar tiene que volver a servir. */
  onWin: (penaltyMs?: number) => Promise<void | boolean>
  /** El reloj del nodo no corre hasta aquí: lo arranca Comenzar. */
  onComezar?: () => void
  /** Cierra la hoja: la victoria ya salió al ganar. */
  onCerrar?: () => void
}

type Phase = 'preview' | 'playing' | 'completed' | 'question' | 'success' | 'failed'

const STYLES = `
.mosaic-shell,
.mosaic-shell * {
  box-sizing: border-box;
}

.mosaic-shell {
  width: 100%;
  overflow: hidden;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .09);
  border-radius: var(--theme-radius-panel, 22px);
  background:
    radial-gradient(
      circle at 50% -15%,
      rgba(var(--theme-done), .12),
      transparent 35%
    ),
    var(--mg-board);
  color: var(--mg-text);
}

.mosaic-body {
  display: grid;
  gap: 14px;
  padding: 16px;
}

.mosaic-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mosaic-head h2 {
  margin: 0;
  color: var(--mg-text);
  font-size: clamp(23px,7vw,30px);
  line-height: 1.02;
  font-weight: 950;
  letter-spacing: -.04em;
}

.mosaic-head p {
  max-width: 48ch;
  margin: 6px 0 0;
  color: var(--mg-text-2);
  font-size: 14px;
  line-height: 1.4;
}

.mosaic-counter {
  flex: 0 0 auto;
  display: grid;
  justify-items: center;
  min-width: 64px;
  padding: 6px 10px;
  border: 1px solid var(--saga-pizarra-raya, rgba(var(--a-texto-rgb, 255, 255, 255), .14));
  border-radius: var(--theme-radius-card, 15px);
  background: var(--saga-pizarra-tarjeta, rgba(var(--a-texto-rgb, 255, 255, 255), .08));
}

/* 22/11: la cifra en el texto del tema (el verde es para «bien», no para un contador) y el rótulo legible fuera. */
.mosaic-counter strong {
  display: block;
  color: var(--mg-text);
  font-size: 20px;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.mosaic-counter span {
  display: block;
  margin-top: 2px;
  color: var(--mg-text-2);
  font-size: 11px;
  font-weight: 800;
}

.mosaic-card {
  display: grid;
  gap: 10px;
  padding: 11px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .07);
  border-radius: var(--theme-radius-card, 18px);
  background: var(--mg-deep);
}

/*
  El tablero se queda con el hueco que sobre, no al reves.

  Es cuadrado, asi que en un movil estrecho y alto se hacia tan alto como ancho
  y empujaba los botones fuera de la pantalla: en un iPhone 12 no se veia el de
  ver referencia y el de amosar de novo quedaba a medias. Ahora tiene un techo
  en altura -la pantalla menos lo que ocupan cabecera y botones- y se centra.
*/
.mosaic-board {
  display: grid;
  gap: 4px;
  width: 100%;
  /* 4/12: con el móvil girado (390 px de alto) quedaban 90 px y las piezas salían como píldoras de 25 px: nunca menos de 240
     (la hoja se desliza). */
  max-width: min(100%, max(240px, calc(100dvh - 300px)));
  margin: 0 auto;
  padding: 3px;
  border-radius: var(--theme-radius-card, 17px);
  background: var(--mg-deep);
  aspect-ratio: 1;
}

.mosaic-tile {
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background-color: var(--mg-cell);
  background-repeat: no-repeat;
  cursor: pointer;
  box-shadow:
    inset 0 0 0 1px
    rgba(var(--a-texto-rgb, 255, 255, 255), .18);
}

.mosaic-tile:active {
  filter: brightness(1.07);
}

/* 22/11: la pieza girada gira de verdad (antes saltaba 90° en seco) y el aro de la elegida entra fundido. */
.mosaic-tile {
  /* 4/12: el aro de la elegida aparece sin transición de box-shadow (repintado por fotograma); el giro sí se anima. */
  transition: transform var(--saga-dur-media, .24s) var(--saga-curva-entra, cubic-bezier(.2,.8,.3,1));
}

/* 22/11: cada pantalla (memorizar, tablero, completado, pregunta, resultado) entra fundida; antes se cambiaban en seco. */
.mosaic-body,
.mosaic-result {
  animation: mosaic-entra var(--saga-dur-media, .24s) var(--saga-curva-entra, ease-out) both;
}

@keyframes mosaic-entra {
  from { opacity: 0; transform: translateY(6px); }
}

.mosaic-tile.selected {
  position: relative;
  z-index: 2;
  box-shadow:
    0 0 0 3px var(--theme-primary),
    0 0 18px color-mix(in srgb, var(--theme-primary) 34%, transparent);
}

.mosaic-help {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--mg-text-2);
  font-size: 13px;
  line-height: 1.35;
}

.mosaic-help b {
  color: var(--mg-good);
}

.mosaic-progress {
  display: grid;
  gap: 7px;
  padding-top: 2px;
}

.mosaic-progress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--mg-text-2);
  font-size: 12px;
  font-weight: 800;
}

.mosaic-progress-head b {
  color: rgba(var(--a-texto-rgb, 244, 244, 245), .82);
}

.mosaic-progress-track {
  height: 8px;
  overflow: hidden;
  border-radius: var(--theme-radius-pill, 999px);
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .08);
}

.mosaic-progress-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background:
    linear-gradient(
      90deg,
      rgb(var(--theme-done)),
      rgb(var(--theme-done-soft))
    );
  /* 4/12: la barra crece con scaleX (compositor), no con width (maquetación en cada fotograma). */
  transform-origin: left center;
  transition: transform .28s ease;
}

.mosaic-actions {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0,1fr);
  gap: 9px;
}

.mosaic-shell button {
  min-height: 45px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .11);
  border-radius: var(--theme-radius-card, 13px);
  background: var(--mg-cell);
  color: var(--mg-text);
  font: inherit;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.25;
  cursor: pointer;
}

.mosaic-shell button.primary {
  border-color: var(--theme-primary);
  background: var(--theme-primary);
  color: var(--mg-on-primary);
}

.mosaic-shell button:disabled {
  opacity: .45;
  cursor: not-allowed;
}

.mosaic-preview {
  position: relative;
  overflow: hidden;
  border-radius: var(--theme-radius-card, 18px);
  background: var(--mg-deep);
  aspect-ratio: 1;
}

.mosaic-preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mosaic-preview-overlay {
  position: absolute;
  inset: auto 10px 10px;
  display: grid;
  gap: 7px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .12);
  border-radius: var(--theme-radius-card, 12px);
  /* 4/12: sin desenfoque de fondo (se rehacía con cada cambio debajo); el fondo casi opaco ya se lee. */
  background: color-mix(in srgb, var(--mg-deep) 88%, transparent);
  color: var(--mg-text);
  font-size: 12px;
  font-weight: 850;
}

.mosaic-preview-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.mosaic-preview-meta b {
  color: var(--mg-good);
  font-size: 11px;
  letter-spacing: .02em;
  text-transform: uppercase;
}

.mosaic-preview-meta span {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--mg-good) 34%, transparent);
  border-radius: var(--theme-radius-pill, 999px);
  background: color-mix(in srgb, var(--mg-good) 11%, transparent);
  color: var(--mg-good);
  font-size: 12px;
  font-weight: 950;
}

.mosaic-preview-progress {
  height: 4px;
  overflow: hidden;
  border-radius: var(--theme-radius-pill, 999px);
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .12);
}

.mosaic-preview-progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: rgb(var(--theme-done));
  /* 11/11: transform, no width: se repinta cada 100 ms y así no recalcula la maquetación. */
  transform-origin: left;
  transition: transform .1s linear;
}

.mosaic-completed {
  display: grid;
  gap: 13px;
}

.mosaic-completed-photo {
  position: relative;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--mg-good) 26%, transparent);
  border-radius: var(--theme-radius-card, 18px);
  background: var(--mg-deep);
  aspect-ratio: 1;
  box-shadow:
    0 18px 44px rgba(var(--theme-ink-deep, 0, 0, 0), .28);
}

.mosaic-completed-photo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mosaic-completed-badge {
  position: absolute;
  inset: auto 12px 12px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 12px;
  border: 1px solid color-mix(in srgb, var(--mg-good) 35%, transparent);
  border-radius: var(--theme-radius-pill, 999px);
  background: var(--mg-good-fondo);
  color: var(--mg-good);
  font-size: 11px;
  font-weight: 950;
  letter-spacing: .03em;
  text-transform: uppercase;
}

.mosaic-completed-badge i {
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: var(--theme-radius-pill, 999px);
  background: var(--theme-primary);
  color: var(--mg-on-primary);
  font-style: normal;
  font-size: 13px;
}

.mosaic-next-step {
  display: grid;
  gap: 5px;
  padding: 12px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .07);
  border-radius: var(--theme-radius-card, 14px);
  background: var(--mg-deep);
}

.mosaic-next-step strong {
  color: var(--mg-text);
  font-size: 14px;
}

.mosaic-next-step span {
  color: rgba(var(--a-texto-rgb, 244, 244, 245), .78);
  font-size: 11px;
  line-height: 1.42;
}

.mosaic-question {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), .08);
  border-radius: var(--theme-radius-card, 18px);
  background: var(--mg-deep);
}

.mosaic-question h3 {
  margin: 0;
  color: var(--mg-text);
  font-size: 20px;
  line-height: 1.15;
}

.mosaic-question p {
  margin: 0;
  color: rgba(var(--a-texto-rgb, 244, 244, 245), .78);
  font-size: 12px;
  line-height: 1.42;
}

.mosaic-choices {
  display: grid;
  gap: 8px;
}

.mosaic-choice {
  display: grid;
  grid-template-columns:
    29px minmax(0,1fr);
  align-items: center;
  gap: 9px;
  text-align: left;
}

.mosaic-choice-index {
  display: grid;
  width: 27px;
  height: 27px;
  place-items: center;
  border-radius: var(--theme-radius-pill, 999px);
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .07);
  color: rgba(var(--a-texto-rgb, 244, 244, 245), .78);
  font-size: 10px;
  font-weight: 950;
}

.mosaic-choice.active
.mosaic-choice-index {
  background: var(--theme-primary);
  color: var(--mg-on-primary);
}

.mosaic-choice.active {
  border-color: var(--theme-primary);
  background: color-mix(in srgb, var(--theme-primary) 22%, var(--mg-board));
}

.mosaic-message {
  color: var(--mg-warn);
  font-size: 13px;
  font-weight: 800;
}

/* 22/11: sin mensaje no ocupa sitio (dejaba un hueco vacío entre el tablero y los botones). */
.mosaic-message:empty {
  display: none;
}

.mosaic-result {
  min-height: 390px;
  display: grid;
  place-items: center;
  padding: 24px;
}

.mosaic-result-inner {
  width: min(100%,410px);
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
}

.mosaic-result-icon {
  width: 66px;
  height: 66px;
  display: grid;
  place-items: center;
  border-radius: var(--theme-radius-pill, 999px);
  background: color-mix(in srgb, var(--mg-good) 15%, transparent);
  color: var(--mg-good);
  font-size: 31px;
  font-weight: 950;
}

.mosaic-result.failed
.mosaic-result-icon {
  background: color-mix(in srgb, var(--mg-warn) 13%, transparent);
  color: var(--mg-warn);
}

.mosaic-result strong {
  color: var(--mg-text);
  font-size: 25px;
  line-height: 1.08;
}

.mosaic-result p {
  max-width: 36ch;
  margin: 0;
  color: rgba(var(--a-texto-rgb, 244, 244, 245), .78);
  font-size: 13px;
  line-height: 1.48;
}

.mosaic-result button {
  width: min(100%,290px);
}

.mosaic-result.success {
  position: relative;
  overflow: hidden;
}

.mosaic-result.success::before {
  content: "";
  position: absolute;
  inset: -45%;
  pointer-events: none;
  background:
    conic-gradient(
      from 0deg,
      transparent,
      color-mix(in srgb, var(--mg-good) 15%, transparent),
      transparent 22%,
      transparent 55%,
      color-mix(in srgb, var(--mg-good) 10%, transparent),
      transparent 78%
    );
  animation:
    mosaic-success-glow
    1.4s ease-out
    both;
}

.mosaic-result.success
.mosaic-result-inner {
  position: relative;
  z-index: 1;
}

/* 5/11: demostración de girar (piezas giradas): dos giros de 90° y para; nada en bucle. */
.mosaic-demo {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: rgba(var(--a-texto-rgb, 255, 255, 255), .08);
  color: rgba(var(--a-texto-rgb, 226, 238, 255), .9);
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.35;
}
.mosaic-demo-pieza {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: linear-gradient(135deg, rgb(var(--theme-info)) 0 50%, var(--theme-primary) 50% 100%);
  box-shadow: 0 0 0 2px var(--mg-text);
  animation: mosaic-demo-gira 1s cubic-bezier(.3,.7,.2,1) .4s 2 both;
}
@keyframes mosaic-demo-gira { from { transform: rotate(0deg); } to { transform: rotate(90deg); } }
@keyframes mosaic-success-glow {
  from {
    opacity: 0;
    transform: scale(.72) rotate(-18deg);
  }

  45% {
    opacity: 1;
  }

  to {
    opacity: 0;
    transform: scale(1.18) rotate(28deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mosaic-demo-pieza { animation: none; transform: rotate(90deg); }
  .mosaic-tile { transition: none; }
  @keyframes mosaic-entra { from { opacity: 0; } }
  .mosaic-progress-track i,
  .mosaic-preview-progress i {
    transition: none;
  }

  .mosaic-result.success::before {
    animation: none;
  }
}

@media (max-width: 460px) {
  .mosaic-body {
    padding: 13px;
  }

  /*
    Los dos botones siguen uno al lado del otro tambien en movil.

    Se apilaban, y cada uno ocupaba su fila entera: entre eso y el tablero
    cuadrado, el segundo boton se salia de la pantalla. Los textos son cortos y
    caben de sobra en dos columnas.
  */
  .mosaic-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }

  .mosaic-shell button {
    min-height: 48px;
    padding: 8px 10px;
    font-size: 14px;
  }
}
`

function clampInteger(value: unknown, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value)

  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return Math.max(minimum, Math.min(maximum, Math.round(parsed)))
}

function validImage(value: unknown) {
  const image = String(value || '').trim()

  return (
    image.length <= 600_000 &&
    (image.startsWith('data:image/jpeg;base64,') ||
      image.startsWith('data:image/png;base64,') ||
      image.startsWith('data:image/webp;base64,'))
  )
}

function choicesOf(value: unknown) {
  return Array.isArray(value)
    ? value
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, 4)
    : []
}

function solvedOrder(order: number[], giros?: number[]) {
  return order.every((value, index) => value === index && !((giros?.[value] ?? 0) % 4))
}

function haptic(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern)
  }
}

export function PlaceMosaicRuntimeScreen({
  resolved,
  stage,
  helperText,
  submitting,
  onWin,
  onComezar,
  onCerrar,
}: Props) {
  const textos = useTextos()
  const t = textos.mosaic
  const config = resolved.config

  const imageData = String(config.image_data_url || '')

  const gridSize = clampInteger(config.grid_size ?? config.grid_cols, 4, 2, 5)

  // Niveles (30/10): piezas giradas (tocar otra vez la elegida la gira 90°). 6/12 (el organizador): nunca hay «Ver
  // referencia» y la pregunta del lugar va siempre, venga lo que venga en una config vieja.
  const girarPiezas = config.rotate_pieces === true

  const conReferencia = false

  const totalPieces = gridSize * gridSize

  const configuredPreviewMs = clampInteger(config.preview_ms, 5000, 0, 6000)

  // 27/11: la del nivel, tal cual. Antes 2,5 s se convertía en 5 s y el nivel 1 (4 s) enseñaba la foto MENOS que los
  // niveles 2-4.
  const previewMs = configuredPreviewMs

  const maxMoves = clampInteger(config.max_moves, 0, 0, 500)

  const finalQuestion = String(config.final_question || '').trim()

  /**
   * Revisión 19/10: fallar la pregunta final no costaba nada, así que se
   * probaban las opciones una a una. Cada fallo suma lo mismo que un fallo de
   * la Trampa de palabras (30 s), o el `penalty_ms` del nodo si lo trae.
   */
  const rawPenaltyMs = Number((config as unknown as Record<string, unknown>).penalty_ms)
  const penaltyPorFalloMs = Number.isFinite(rawPenaltyMs) && rawPenaltyMs >= 0 ? rawPenaltyMs : 30_000
  const claveNodo = String(stage?.id ?? '')
  // Lo que suma esta prueba (pregunta final fallada, «Mezclar», reintento tras quedarse sin movimientos): se manda con la
  // victoria como `penaltyMs`. `penalizacionMs` es el mismo número para pintarlo (el ref no repinta).
  const penaltyPreguntaRef = useRef(penalPregunta.get(claveNodo) ?? 0)
  const [penalizacionMs, setPenalizacionMs] = useState(penaltyPreguntaRef.current)
  const sumarPenalizacion = () => {
    if (penaltyPorFalloMs <= 0) return
    penaltyPreguntaRef.current += penaltyPorFalloMs
    penalPregunta.set(claveNodo, penaltyPreguntaRef.current)
    setPenalizacionMs(penaltyPreguntaRef.current)
  }
  const costeEnSegundos = penaltyPorFalloMs > 0 ? t.costeSegundos(Math.round(penaltyPorFalloMs / 1000)) : ''

  const finalChoices = choicesOf(config.final_choices)

  const correctIndex = clampInteger(
    config.final_correct_index,
    0,
    0,
    Math.max(0, finalChoices.length - 1)
  )

  // El servidor ya no manda el índice correcto en claro, sino su hash salado
  // (project_place_mosaic_for_player). Un paquete viejo, guardado antes de la
  // 5.49, aún trae el índice: se acepta mientras dure.
  const answerHash = typeof config.final_answer_hash === 'string' ? config.final_answer_hash : ''
  const answerSalt = typeof config.final_answer_salt === 'string' ? config.final_answer_salt : ''
  const respuestaCorrecta = (indice: number) =>
    answerHash && answerSalt
      ? sha256Hex(`${answerSalt}:${indice}`) === answerHash
      : indice === correctIndex

  // 6/12: la pregunta va siempre (el panel y el servidor ya no dejan guardar un mosaico sin ella). Un nodo viejo que no
  // la tiene se juega sin pregunta en vez de quedarse roto: nunca bloquea la ruta.
  const requireQuestion = finalQuestion.length >= 3 && finalChoices.length >= 2

  const invalidConfig = !validImage(imageData)

  const [tableroGuardado] = useState(() => {
    const g = tableros.get(claveNodo)
    return g && g.order?.length === totalPieces && g.giros?.length === totalPieces ? g : undefined
  })
  const restauradoRef = useRef(Boolean(tableroGuardado))
  // 28/11 (tercera pasada): cada tablero es `<semilla del jugador>:<intento>`; el servidor lo rehace (ver barajado.ts).
  const intentoRef = useRef(tableroGuardado?.intento ?? 0)
  const semillaBase = String((config as unknown as Record<string, unknown>).seed ?? '') || `nodo-${claveNodo}`
  const semillaDe = (intento: number) => `${semillaBase}:${intento}`

  const [order, setOrder] = useState<number[]>(
    () => tableroGuardado?.order ?? ordenDelMosaico(totalPieces, semillaDe(intentoRef.current))
  )

  const [selected, setSelected] = useState<number | null>(null)

  const [giros, setGiros] = useState<number[]>(
    () => tableroGuardado?.giros ?? girosDelMosaico(totalPieces, girarPiezas, semillaDe(intentoRef.current))
  )

  const [moves, setMoves] = useState(tableroGuardado?.moves ?? 0)

  const [phase, setPhase] = useState<Phase>(
    tableroGuardado?.phase ?? (previewMs > 0 ? 'preview' : 'playing')
  )

  useEffect(() => {
    if (invalidConfig) return
    tableros.set(claveNodo, {
      order,
      giros,
      moves,
      phase: phase === 'preview' ? 'playing' : phase,
      intento: intentoRef.current,
    })
    // Resuelto: lo que el servidor necesita para ver que no se hizo en menos movimientos de los posibles.
    if (phase === 'completed') registrarEvidencia(claveNodo, { game: 'place_mosaic', i: intentoRef.current, moves })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se guarda lo que cambia en el tablero
  }, [order, giros, moves, phase])

  /**
   * Aqui el reloj arranca al entrar, no con un boton.
   *
   * Este reto no tiene pantalla de explicacion: se abre y ya esta la foto de
   * referencia delante, que es parte de la prueba -mirarla es justo lo que hay
   * que hacer-. Asi que cuenta desde el primer momento.
   */
  useEffect(() => {
    onComezar?.()
    // Solo al entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [answerIndex, setAnswerIndex] = useState<number | null>(null)

  const [message, setMessage] = useState('')


  const [previewKind, setPreviewKind] = useState<'intro' | 'peek'>('intro')

  const [previewRemainingMs, setPreviewRemainingMs] = useState(previewMs)

  /**
   * 14/11: cuenta cada `reset`. Salir en la memorización rebarajaba y dejaba `phase === 'preview'` (el mismo valor): el
   * efecto de abajo no se volvía a ejecutar y el `setTimeout` de la vista previa vieja pasaba a «jugando» sin que se
   * hubiera visto la referencia del tablero nuevo.
   */
  const [intento, setIntento] = useState(0)


  const activePreviewDuration = previewKind === 'peek' ? 1400 : previewMs

  const previewSeconds = Math.max(1, Math.ceil(previewRemainingMs / 1000))

  const previewProgress =
    activePreviewDuration > 0
      ? Math.max(0, Math.min(100, (previewRemainingMs / activePreviewDuration) * 100))
      : 0

  const reset = useCallback(
    (showPreview = true) => {
      intentoRef.current += 1
      const nuevoOrden = ordenDelMosaico(totalPieces, semillaDe(intentoRef.current))
      const nuevosGiros = girosDelMosaico(totalPieces, girarPiezas, semillaDe(intentoRef.current))
      const fase: Phase = showPreview && previewMs > 0 ? 'preview' : 'playing'
      // 29/11: guardado YA, no en el efecto del siguiente render. Una salida cobrada vuelve a montar el juego (la `key`
      // de la hoja) en el mismo toque y ese render no llegaba: el montaje nuevo recuperaba el tablero de antes de
      // salir, el de la captura. Con vista previa: tras barajar, la referencia del tablero nuevo se ve (no es gratis).
      if (!invalidConfig)
        tableros.set(claveNodo, { order: nuevoOrden, giros: nuevosGiros, moves: 0, phase: fase, intento: intentoRef.current })
      setOrder(nuevoOrden)
      setGiros(nuevosGiros)
      setSelected(null)
      setMoves(0)
      setAnswerIndex(null)
      setMessage('')
      setPreviewKind('intro')
      setPreviewRemainingMs(previewMs)
      setIntento((n) => n + 1)
      setPhase(fase)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- semillaDe sólo depende de la semilla y el nodo
    [previewMs, totalPieces, girarPiezas, semillaBase, claveNodo, invalidConfig]
  )

  /**
   * Antitrampas: capturar la foto de referencia + el orden mezclado y
   * resolverlo con calma fuera de la app.
   *
   * `reset(true)` ya existe para el intro/peek: reusarlo aquí no es un
   * mecanismo nuevo, es el mismo camino de siempre -reshuffle de verdad,
   * vuelve a preview-. Lo que se pierde al salir son los movimientos ya
   * hechos, no tiempo aparte: el coste es rehacer el rompecabezas, no una
   * resta en el reloj.
   */
  useRegenerarAoOcultar(phase === 'preview' || phase === 'playing', () => reset(true))

  // Las pantallas de resultado no llevan patrón que capturar. La pregunta final
  // sí es reto (revisión 19/10): salir a buscar la respuesta cuenta.
  useSinRetoEnPantalla(phase !== 'preview' && phase !== 'playing' && phase !== 'question')

  useEffect(() => {
    // Con un tablero guardado, la primera vez se sigue donde se dejó (sin barajar ni vista previa).
    if (restauradoRef.current) {
      restauradoRef.current = false
      return
    }
    reset(true)
  }, [imageData, gridSize, reset])

  useEffect(() => {
    if (phase !== 'preview') return

    const duration = previewKind === 'peek' ? 1400 : previewMs

    if (duration <= 0) {
      setPhase('playing')
      return
    }

    setPreviewRemainingMs(duration)

    const startedAt = performance.now()

    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt

      setPreviewRemainingMs(Math.max(0, duration - elapsed))
    }, 100)

    const timer = window.setTimeout(() => {
      setPreviewRemainingMs(0)
      setPhase('playing')
    }, duration)

    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timer)
    }
  }, [phase, previewKind, previewMs, intento])

  function enterSuccess() {
    haptic([20, 35, 75])
    setMessage('')
    setPhase('success')
  }

  function pressTile(position: number) {
    if (phase !== 'playing') {
      return
    }

    if (selected === null) {
      haptic(10)
      setSelected(position)
      // 22/11: sin aviso amarillo; la ayuda de debajo del tablero ya dice «Ahora toca otra para intercambiarlas».
      setMessage('')
      return
    }

    if (selected === position) {
      if (girarPiezas) {
        // La pieza elegida, tocada otra vez, gira 90° y sigue elegida (cuenta como movimiento).
        const pieza = order[position]
        const nextGiros = [...giros]
        nextGiros[pieza] = nextGiros[pieza] + 1
        const nextMoves = moves + 1
        haptic(8)
        setGiros(nextGiros)
        setMoves(nextMoves)
        if (solvedOrder(order, nextGiros)) {
          haptic([18, 28, 55])
          setSelected(null)
          setPhase('completed')
          return
        }
        if (maxMoves > 0 && nextMoves >= maxMoves) {
          haptic([45, 55, 45])
          setPhase('failed')
        }
        return
      }
      setSelected(null)
      setMessage('')
      return
    }

    const nextOrder = [...order]

    ;[nextOrder[selected], nextOrder[position]] = [nextOrder[position], nextOrder[selected]]

    const nextMoves = moves + 1

    haptic(12)
    setOrder(nextOrder)
    setMoves(nextMoves)
    setSelected(null)
    setMessage('')

    if (solvedOrder(nextOrder, giros)) {
      haptic([18, 28, 55])
      setPhase('completed')
      return
    }

    if (maxMoves > 0 && nextMoves >= maxMoves) {
      haptic([45, 55, 45])
      setPhase('failed')
    }
  }

  /**
   * 14/11 (decisión del organizador): rebarajar a mano («Mezclar») o reintentar tras quedarse sin movimientos ya no es gratis:
   * `moves` vuelve a 0, y con `max_moves` era la forma de no tener límite. Cuesta lo mismo que fallar la pregunta final
   * (30 s, o el `penalty_ms` del nodo). Salir de la app lo cobra el antitrampas por su lado (+30 s): no pasa por aquí.
   */
  function mezclarConCoste(conVistaPrevia: boolean) {
    sumarPenalizacion()
    reset(conVistaPrevia)
  }

  function checkQuestion() {
    if (phase !== 'question' || answerIndex === null) {
      return
    }

    if (respuestaCorrecta(answerIndex)) {
      enterSuccess()
      return
    }

    haptic([38, 45, 38])
    sumarPenalizacion()
    setAnswerIndex(null)
    setMessage(t.noCoincide)
  }

  const canContinue = phase === 'success' || (phase === 'completed' && !requireQuestion)

  // 29/11: la victoria sale al ganar (o a la cola sin red), una vez; «Continuar» sólo cierra la hoja. Antes se
  // enviaba aquí y cerrar con la X o recargar en esta pantalla obligaba a repetir el juego.
  const victoria = useVictoriaAlMomento(
    canContinue,
    async () => {
      // 6/12: otra vez aquí: tras recargar en la pregunta final, la evidencia (en memoria) se había perdido y el servidor
      // marcaba «evidence_missing» a un jugador honrado. El tablero guardado conserva `moves` e `intento`.
      registrarEvidencia(claveNodo, { game: 'place_mosaic', i: intentoRef.current, moves })
      const superado = await onWin(penaltyPreguntaRef.current || undefined)
      if (superado !== false) {
        penalPregunta.delete(claveNodo)
        tableros.delete(claveNodo)
      }
      return superado
    },
    onCerrar
  )
  const continuing = victoria.estado === 'enviando'
  const continueRoute = async () => victoria.continuar()

  // 22/11: cada pantalla entra fundida (`mosaic-entra`) y ahora también se va fundida: la de antes se pinta un
  // momento más (useSalidaDePantalla). Sólo el dibujo; la fase, los relojes y `onWin` ya van con la nueva.
  return useSalidaDePantalla(phase, pantallaDelMosaico())

  // Sin sangrar de nuevo a propósito: es el cuerpo de siempre, sólo que ahora devuelve la pantalla a `useSalidaDePantalla`.
  function pantallaDelMosaico() {
  if (invalidConfig) {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaMosaico}>
        <style>{STYLES}</style>

        <div className="mosaic-result failed">
          <div className="mosaic-result-inner">
            <div className="mosaic-result-icon">!</div>

            <strong>{t.noConfigurado}</strong>

            <p>{t.noConfiguradoDetalle}</p>
          </div>
        </div>
      </section>
    )
  }

  if (phase === 'preview') {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaVistaPrevia}>
        <style>{STYLES}</style>

        <div className="mosaic-body">
          <header className="mosaic-head">
            <div>
              <h2>{t.observaElLugar}</h2>

              <p>{t.memorizaLaFoto}</p>
            </div>
          </header>

          {girarPiezas && previewKind === 'intro' ? (
            // 5/11: con piezas giradas, una demostración de 2 s (dos vueltas y para) de cómo se juega.
            <div className="mosaic-demo" aria-label={t.demoGirar}>
              <span className="mosaic-demo-pieza" aria-hidden="true" />
              <span>{t.demoGirar}</span>
            </div>
          ) : null}

          <div className="mosaic-preview">
            <img src={imageData} alt={String(config.image_alt || t.altFotoLugar)} />

            <div className="mosaic-preview-overlay">
              <div className="mosaic-preview-meta">
                <b>{previewKind === 'peek' ? t.referenciaRapida : t.memoriza}</b>

                <span>{previewSeconds}</span>
              </div>

              <div>{previewKind === 'peek' ? t.detalleRapido : t.observaConCalma}</div>

              <div className="mosaic-preview-progress">
                <i
                  style={{
                    transform: `scaleX(${previewProgress / 100})`,
                  }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            className="primary"
            onClick={() => {
              setPreviewRemainingMs(0)
              setPhase('playing')
            }}
          >
            {previewKind === 'peek' ? t.volverAlMosaico : t.empezarAhora}
          </button>
        </div>
      </section>
    )
  }

  if (phase === 'completed') {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaImagenCompletada}>
        <style>{STYLES}</style>

        <div className="mosaic-body">
          <header className="mosaic-head">
            <div>
              <h2>{t.imagenCompletada}</h2>

              <p>{t.todasColocadas}</p>
            </div>
          </header>

          <div className="mosaic-completed">
            <div className="mosaic-completed-photo">
              <img src={imageData} alt={String(config.image_alt || t.altFotoCompletada)} />

              <div className="mosaic-completed-badge">
                <i>✓</i>
                {t.completado}
              </div>
            </div>

            {requireQuestion ? (
              <div className="mosaic-next-step">
                <strong>{t.quedaComprobacion}</strong>

                <span>{t.observaElElemento}</span>
              </div>
            ) : (
              <div className="mosaic-next-step">
                <strong>{t.retoCompletado}</strong>

                <span>{t.yaPuedesContinuar}</span>
              </div>
            )}

            <button
              type="button"
              className="primary"
              disabled={!requireQuestion && (submitting || continuing)}
              onClick={() => {
                if (requireQuestion) {
                  setAnswerIndex(null)
                  setMessage('')
                  setPhase('question')
                  return
                }

                void continueRoute()
              }}
            >
              {requireQuestion
                ? t.ahoraResponde
                : submitting || continuing
                  ? textos.juego.avanzando
                  : textos.juego.continuarSiguienteNodo}
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (phase === 'success') {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaMosaicoCompletado}>
        <style>{STYLES}</style>

        <div className="mosaic-result success">
          <div className="mosaic-result-inner">
            <div className="mosaic-result-icon">✓</div>

            <strong>{t.lugarVerificado}</strong>

            <p>{t.lugarVerificadoDetalle}</p>

            <button
              type="button"
              className="primary"
              disabled={submitting || continuing}
              onClick={() => void continueRoute()}
            >
              {submitting || continuing ? textos.juego.avanzando : textos.juego.continuarSiguienteNodo}
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (phase === 'failed') {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaMosaicoNoCompletado}>
        <style>{STYLES}</style>

        <div className="mosaic-result failed">
          <div className="mosaic-result-inner">
            <div className="mosaic-result-icon">!</div>

            <strong>{t.sinMovimientos}</strong>

            <p>{t.sinMovimientosDetalle}</p>

            <button type="button" onClick={() => mezclarConCoste(true)}>
              {t.intentarDeNuevo}
              {costeEnSegundos}
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (phase === 'question') {
    return (
      <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaPregunta}>
        <style>{STYLES}</style>

        <div className="mosaic-body">
          <header className="mosaic-head">
            <div>
              <h2>{t.ahoraResponde}</h2>

              <p>{t.preguntaAyuda}</p>
            </div>
          </header>

          <section className="mosaic-question">
            <h3>{finalQuestion}</h3>

            <p>{t.preguntaSelecciona}</p>

            <div className="mosaic-choices">
              {finalChoices.map((choice, index) => (
                <button
                  key={`${choice}-${index}`}
                  type="button"
                  className={['mosaic-choice', answerIndex === index ? 'active' : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => {
                    setAnswerIndex(index)
                    setMessage('')
                  }}
                >
                  <span className="mosaic-choice-index">{index + 1}</span>

                  <span>{choice}</span>
                </button>
              ))}
            </div>

            <div className="mosaic-message" aria-live="polite">
              {message}
            </div>

            <button
              type="button"
              className="primary"
              disabled={answerIndex === null}
              onClick={checkQuestion}
            >
              {t.comprobar}
            </button>
          </section>
        </div>
      </section>
    )
  }

  const rawDescription = String(stage.content || helperText || '').trim()

  const description = rawDescription || t.descripcionPorDefecto

  const movesLeft = maxMoves > 0 ? Math.max(0, maxMoves - moves) : null

  const correctPieces = order.reduce(
    (total, originalPiece, position) => total + (originalPiece === position && !(giros[originalPiece] % 4) ? 1 : 0),
    0
  )

  const completionPercent = Math.round((correctPieces / totalPieces) * 100)

  return (
    <section key={phase} className="mosaic-shell saga-glass-panel" aria-label={t.ariaMosaico}>
      <style>{STYLES}</style>

      <div className="mosaic-body">
        <header className="mosaic-head">
          <div>
            <h2>{t.reconstruye}</h2>

            <p>{description}</p>
          </div>

          <div className="mosaic-counter">
            <strong>{movesLeft === null ? moves : movesLeft}</strong>

            <span>{movesLeft === null ? t.movimientos : t.restantes}</span>
          </div>
        </header>

        <section className="mosaic-card">
          <div
            className="mosaic-board"
            style={{
              gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            }}
          >
            {order.map((originalPiece, position) => {
              const row = Math.floor(originalPiece / gridSize)

              const col = originalPiece % gridSize

              const x = gridSize <= 1 ? 0 : (col / (gridSize - 1)) * 100

              const y = gridSize <= 1 ? 0 : (row / (gridSize - 1)) * 100

              return (
                // 22/11: la clave es la PIEZA (no el hueco), así su giro va con ella y al cambiarla de sitio no da
                // vueltas; `intento` hace que al rebarajar nazcan nuevas en vez de girar hasta su giro nuevo.
                <button
                  key={`${intento}-${originalPiece}`}
                  type="button"
                  className={['mosaic-tile', selected === position ? 'selected' : '']
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={
                    selected === position
                      ? t.ariaPiezaSeleccionada(position + 1)
                      : t.ariaSeleccionarPieza(position + 1)
                  }
                  style={{
                    backgroundImage: `url("${imageData}")`,
                    backgroundSize: `${gridSize * 100}% ${gridSize * 100}%`,
                    backgroundPosition: `${x}% ${y}%`,
                    ...(giros[originalPiece] ? { transform: `rotate(${giros[originalPiece] * 90}deg)` } : null),
                  }}
                  onClick={() => pressTile(position)}
                />
              )
            })}
          </div>

          <div className="mosaic-help">
            <span>
              <b>{selected === null ? t.tocaUnaPieza : t.ahoraTocaOtra}</b>{' '}
              {selected === null ? t.paraSeleccionarla : t.paraIntercambiarlas}
              {girarPiezas && selected !== null ? ` ${t.tocalaOtraVezParaGirar}` : ''}
            </span>

            <span>
              {gridSize} × {gridSize}
            </span>
          </div>

          <div
            className="mosaic-progress"
            aria-label={t.ariaProgreso(correctPieces, totalPieces)}
          >
            <div className="mosaic-progress-head">
              <span>{t.piezasBien}</span>

              <b>
                {correctPieces}/{totalPieces}
              </b>
            </div>

            <div className="mosaic-progress-track">
              <i
                style={{
                  transform: `scaleX(${completionPercent / 100})`,
                }}
              />
            </div>
          </div>
        </section>

        <div className="mosaic-message" aria-live="polite">
          {message}
        </div>

        {penalizacionMs > 0 ? (
          <div className="mosaic-message">{t.penalizacionTotal(Math.round(penalizacionMs / 1000))}</div>
        ) : null}

        <div className="mosaic-actions">
          <button type="button" onClick={() => mezclarConCoste(false)}>
            {t.mezclar}
            {costeEnSegundos}
          </button>

          {/* 4/11: con piezas giradas, tocar la elegida la gira y tocar otra las cambia: sin esto no había forma de
              dejar una pieza ya girada en su sitio y pasar a otra (el siguiente toque la movía).
              22/11: el hueco está siempre (oculto sin pieza elegida): al aparecer no encoge a los otros botones. */}
          {girarPiezas && phase === 'playing' ? (
            <button
              type="button"
              disabled={selected === null}
              aria-hidden={selected === null}
              style={selected === null ? { visibility: 'hidden' } : undefined}
              onClick={() => {
                setSelected(null)
                setMessage('')
              }}
            >
              {t.soltarPieza}
            </button>
          ) : null}

          {conReferencia ? (
          <button
            type="button"
            onClick={() => {
              setSelected(null)
              setMessage('')
              setPreviewKind('peek')
              setPreviewRemainingMs(1400)
              setPhase('preview')
            }}
          >
            {t.verReferencia}
          </button>
          ) : null}
        </div>
      </div>
    </section>
  )
  }
}

export default PlaceMosaicRuntimeScreen
