import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { FieldProof } from '../../types/player'
import { redBuenaParaOriginales } from '../offline/redEstado'
import { bajarFotoEntera, obtenerFotoEntera } from '../offline/fieldProofCache'
import { enteraDeLaPendiente } from '../offline/localFirst'
import { useCubreElMapa } from '../hooks/useCubreElMapa'
import { useTextosDePantallas } from './useTextosDePantallas'
import { usePresencia, useValorCongelado } from '../ui/movimiento'
import { ESPERA_DE_LA_GRANDE_MS } from './fotoDelVisor'
import { botonCerrarHoja } from '../ui/estilos'
import { IconoDescarga } from './PlayerIcons'

type FieldPhotoViewerProps = {
  proofs: FieldProof[]
  viewerUser: string
  open: boolean
  onClose: () => void
  onDelete: (proofId: string) => void
}

export function FieldPhotoViewer({
  proofs: proofsProp,
  viewerUser,
  open,
  onClose,
  onDelete,
}: FieldPhotoViewerProps) {
  const T = useTextosDePantallas().ui.campo

  // Entra y sale con el mismo movimiento que el resto. Al cerrar el padre
  // vacia la lista en el mismo instante: se congela mientras se va.
  const proofs = useValorCongelado(proofsProp, open)
  const presencia = usePresencia(open && proofsProp.length > 0)
  // Visor a pantalla completa: el mapa de detrás no necesita latir (ni mientras se va: ver SwipeableSheet).
  useCubreElMapa((open && proofsProp.length > 0) || presencia.montada)

  const [index, setIndex] = useState(0)
  // 15/11: la foto que se está viendo (por id). Antes, al llegar otra foto el visor volvía a la primera.
  const viendoRef = useRef('')
  const abiertoRef = useRef(false)

  useEffect(() => {
    if (!open) {
      abiertoRef.current = false
      return
    }
    // Al abrir: la primera. Con el visor ya abierto y la lista cambiada: se queda en la misma foto (si sigue ahí).
    const posicion = abiertoRef.current ? proofs.findIndex((p) => p.id === viendoRef.current) : -1
    abiertoRef.current = true
    setIndex(posicion >= 0 ? posicion : 0)
  }, [open, proofs])

  const safeIndex = Math.max(0, Math.min(index, proofs.length - 1))
  const proof = proofs[safeIndex]
  // 24/12: una pendiente de subir llega sólo con su miniatura: la entera se lee del móvil mientras se mira, y se suelta.
  const [enElMovil, setEnElMovil] = useState({ id: '', url: '' })
  const idPendiente = presencia.montada && proof && !proof.image_url ? proof.id : ''
  useEffect(() => {
    if (!idPendiente) return undefined
    let vigente = true
    void enteraDeLaPendiente(idPendiente).then((url) => vigente && url && setEnElMovil({ id: idPendiente, url }))
    return () => {
      vigente = false
      setEnElMovil({ id: '', url: '' })
    }
  }, [idPendiente])
  const completaUrl = proof?.image_url || (idPendiente && enElMovil.id === idPendiente ? enElMovil.url : '')
  const ligeraUrl = proof?.preview_url || ''

  // Se enseña la versión ligera (la que ya está guardada) y, en cuanto la entera carga (en caché o por red), se cambia.
  // Si no llega (sin cobertura y sin guardar) se queda la ligera: nunca una foto vacía.
  const [completaDe, setCompletaDe] = useState('')
  useEffect(() => {
    if (!ligeraUrl || !completaUrl) return
    const precarga = new Image()
    let vigente = true
    precarga.onload = () => vigente && setCompletaDe(completaUrl)
    // 06/12 (datos por acción): pasar las fotos de un sitio no baja la entera de cada una; sólo la que se queda en pantalla.
    // Ya guardada: se usa. Si no, sólo se baja con buena red y sin «ahorro de datos» (si no, se queda la ligera).
    // 7/12: y se baja en trozos que se retoman (la entera pesa 3-8 MB), no con la petición de la imagen, que si se corta
    // vuelve a empezar. Cuando está guardada, la imagen sale de la caché.
    const espera = window.setTimeout(() => {
      void (typeof caches === 'undefined' ? Promise.resolve(undefined) : caches.match(completaUrl).catch(() => undefined)).then(async (guardada) => {
        if (!vigente) return
        if (guardada) {
          precarga.src = completaUrl
          return
        }
        if (!redBuenaParaOriginales()) return
        try {
          await bajarFotoEntera(completaUrl, { cancelado: () => !vigente })
          if (vigente) precarga.src = completaUrl
        } catch {
          // Cortada: los trozos quedan y la próxima vez retoma. Mientras, se sigue viendo la ligera.
        }
      })
    }, ESPERA_DE_LA_GRANDE_MS)
    return () => {
      vigente = false
      window.clearTimeout(espera)
      precarga.onload = null
    }
  }, [ligeraUrl, completaUrl])

  if (!presencia.montada || proofs.length === 0) return null

  viendoRef.current = proof.id
  const canDelete = proof.user === viewerUser
  const imageUrl = ligeraUrl && completaDe !== completaUrl ? ligeraUrl : completaUrl || proof.thumbnail_url || ''

  function close() {
    setIndex(0)
    onClose()
  }

  function deleteCurrent() {
    onDelete(proof.id)
    if (proofs.length <= 1) close()
  }

  async function downloadPhoto() {
    // Descargar = siempre la calidad completa (la original), bajada en trozos que se retoman si se corta.
    const url = completaUrl || (await enteraDeLaPendiente(proof.id)) || imageUrl
    const guardar = (href: string, extension: string, revocar: boolean) => {
      const a = document.createElement('a')
      a.href = href
      a.download = `foto_campo_${proof.id || 'photo'}.${extension}`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      if (revocar) setTimeout(() => URL.revokeObjectURL(href), 10000)
    }
    obtenerFotoEntera(url)
      .then((blob) => guardar(URL.createObjectURL(blob), /png/i.test(blob.type) ? 'png' : /webp/i.test(blob.type) ? 'webp' : 'jpg', true))
      .catch((e) => {
        // Sin Cache API o sin red a medias: el enlace de siempre (el navegador lo baja entero).
        console.error('Error downloading photo', e)
        try {
          guardar(url, 'jpg', false)
        } catch {
          // nada más que hacer
        }
      })
  }

  return (
    <div
      className="saga-mov-capa"
      data-saga-anim="foto-fondo"
      data-estado={presencia.estado}
      data-animando={presencia.animando ? 'true' : 'false'}
      onTransitionEnd={presencia.alTerminar}
      style={overlay}
      onClick={close}
    >
      <section
        className="saga-mov-tarjeta"
        data-saga-anim="foto-tarjeta"
        data-estado={presencia.estado}
        data-animando={presencia.animando ? 'true' : 'false'}
        style={sheet}
        onClick={(event) => event.stopPropagation()}
        aria-label={T.fotos}
      >
        <div style={header}>
          <div>
            <strong style={title}>{T.fotos}</strong>
            <span style={counter}>
              {safeIndex + 1}/{proofs.length}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              style={downloadButton}
              onClick={() => void downloadPhoto()}
              title={T.descargar}
              aria-label={T.descargar}
            >
              <IconoDescarga size={18} />
            </button>
            <button type="button" style={closeButton} onClick={close} aria-label={T.cerrar}>
              ×
            </button>
          </div>
        </div>

        {/* 7/12: la miniatura de fondo (siempre guardada) llena el marco mientras llega la ligera o la entera: sin hueco ni salto. */}
        <div style={proof.thumbnail_url ? { ...imageFrame, background: `rgb(var(--theme-ink-deep)) center / contain no-repeat url("${proof.thumbnail_url}")` } : imageFrame}>
          <img src={imageUrl} alt="" style={image} />
        </div>

        <div style={meta}>
          <strong>{proof.display_name || proof.user || T.jugador}</strong>
          {proof.stage_title ? <small>{proof.stage_title}</small> : null}
          {proof.note ? <p>{proof.note}</p> : null}
        </div>

        {proofs.length > 1 ? (
          <div style={nav}>
            <button
              type="button"
              style={navButton}
              disabled={safeIndex === 0}
              onClick={() => setIndex((v) => Math.max(0, v - 1))}
            >
              {T.anterior}
            </button>
            <button
              type="button"
              style={navButton}
              disabled={safeIndex >= proofs.length - 1}
              onClick={() => setIndex((v) => Math.min(proofs.length - 1, v + 1))}
            >
              {T.siguiente}
            </button>
          </div>
        ) : null}

        {canDelete ? (
          <button type="button" className="saga-toque" style={deleteButton} onClick={deleteCurrent}>
            {T.eliminar}
          </button>
        ) : null}
      </section>
    </div>
  )
}

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 7600,
  display: 'grid',
  alignItems: 'center',
  padding: '16px 12px',
  background: 'rgba(var(--theme-ink-deep), .75)',
  backdropFilter: 'var(--theme-blur)',
  WebkitBackdropFilter: 'var(--theme-blur)',
}

const sheet: CSSProperties = {
  width: 'min(100%, 540px)',
  margin: '0 auto',
  maxHeight: '92dvh',
  padding: 16,
  borderRadius: 'var(--theme-radius-panel)',
  background: 'linear-gradient(180deg, rgb(var(--theme-ink)) 0%, rgb(var(--theme-ink-deep)) 100%)',
  color: '#f8fafc',
  // 26/12: en columna, y la que cede es la foto: con nota y varias fotos, «Eliminar foto» se salía del marco.
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  border: '1px solid rgba(var(--theme-info), 0.25)',
  boxShadow: '0 25px 60px rgba(0, 0, 0, 0.7), 0 0 30px rgba(var(--theme-info-mid), 0.15)',
}

const header: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
}

const title: CSSProperties = {
  display: 'block',
  fontSize: 19,
  fontWeight: 950,
  letterSpacing: '-0.03em',
}

const counter: CSSProperties = {
  display: 'inline-flex',
  marginTop: 4,
  minHeight: 21,
  padding: '0 8px',
  alignItems: 'center',
  borderRadius: 'var(--theme-radius-pill)',
  background: 'rgba(255,255,255,.12)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 950,
}

const closeButton: CSSProperties = botonCerrarHoja

const imageFrame: CSSProperties = {
  width: '100%',
  flex: '0 1 min(62dvh, 560px)',
  minHeight: 160,
  position: 'relative',
  borderRadius: 'var(--theme-radius-panel)',
  overflow: 'hidden',
  background: 'rgb(var(--theme-ink-deep))',
  display: 'grid',
  placeItems: 'center',
  border: '1px solid rgba(255,255,255,.08)',
}

const image: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  display: 'block',
}

const meta: CSSProperties = {
  display: 'grid',
  gap: 4,
  fontSize: 13,
  color: '#e2e8f0',
}

const nav: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 8,
}

const navButton: CSSProperties = {
  minHeight: 44,
  borderRadius: 'var(--saga-radio-control)',
  border: '1px solid rgba(255,255,255,.12)',
  background: 'rgba(255,255,255,.08)',
  color: '#f8fafc',
  fontSize: 12,
  fontWeight: 900,
}

const deleteButton: CSSProperties = {
  minHeight: 42,
  borderRadius: 'var(--saga-radio-control)',
  border: '1px solid rgba(248,113,113,.24)',
  background: 'rgba(127,29,29,.32)',
  color: '#fecaca',
  fontSize: 13,
  fontWeight: 950,
}

const downloadButton: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 'var(--theme-radius-pill)',
  border: '1px solid rgba(var(--theme-done-soft), .30)',
  background: 'rgba(var(--theme-done), .16)',
  color: 'rgb(var(--theme-done-soft))',
  display: 'grid',
  placeItems: 'center',
  fontSize: 16,
  cursor: 'pointer',
}
