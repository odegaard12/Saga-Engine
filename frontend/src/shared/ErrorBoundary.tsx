import React from 'react'
import './error-boundary.css'
import { reportarError } from './reportarErrores'
import { t } from '../i18n'
import { prepararVersionNueva } from './versionGuard'

type ErrorBoundaryProps = {
  children: React.ReactNode
  surface?: string
}

type ErrorBoundaryState = {
  hasError: boolean
  message: string
  stack?: string
  /** Volviendo a bajar la app (el botón de limpiar la caché). */
  bajando?: boolean
}

/**
 * La pila sólo en desarrollo (servidor local) o con `?debug=1` (el mismo parámetro que el GPS de depuración). Antes
 * salía siempre: al jugador no le dice nada y enseña rutas internas de la app (auditoría 23/10).
 */
export function mostrarDetallesTecnicos(): boolean {
  try {
    const url = new URL(window.location.href)
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true
    return url.searchParams.get('debug') === '1'
  } catch {
    return false
  }
}

/** Sin red no se puede volver a bajar la app: entonces sólo se ofrece recargar. */
export function puedeLimpiarCache(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Error inesperado en la interfaz.',
      stack: error instanceof Error ? error.stack : undefined,
    }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    // Keep this intentionally small. It helps field debugging without exposing data in the UI.
    console.error('[SAGA ErrorBoundary]', {
      surface: this.props.surface || 'SAGA Engine',
      error,
      componentStack: info.componentStack,
    })
    // También al servidor, para analizar la partida (ver reportarErrores.ts).
    reportarError({
      tipo: 'js',
      mensaje: `[${this.props.surface || 'SAGA'}] ${error instanceof Error ? error.message : String(error)}`,
      pila: error instanceof Error ? error.stack : undefined,
    })
  }

  private reload = () => {
    window.location.reload()
  }

  private goHome = () => {
    window.location.href = '/'
  }

  /**
   * Baja la app otra vez ENCIMA de la guardada y recarga. No borra nada: ni el mapa ni las fotos (23/10), ni la propia app
   * (24/12: `navigator.onLine` dice que sí con una barra que no da datos; se borraba todo y la recarga no tenía qué abrir).
   * Si no llega entera, se recarga con lo que había.
   */
  private clearCacheAndReload = async () => {
    this.setState({ bajando: true })
    try {
      if (puedeLimpiarCache()) await prepararVersionNueva({ deCero: true })
    } finally {
      window.location.reload()
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const surface = this.props.surface || 'SAGA Engine'
    // La app se ha caído: el idioma de ahora, sin hooks.
    const showDetails = mostrarDetallesTecnicos()
    const conRed = puedeLimpiarCache()

    return (
      <main className="saga-error-boundary" role="alert">
        <section className="saga-error-boundary__card">
          <p className="saga-error-boundary__eyebrow">SAGA Engine</p>
          <h1>{t('common.errorApp.noCargo').replace('{surface}', surface)}</h1>
          <p className="saga-error-boundary__message">
            {t('common.errorApp.mensaje')}
            {conRed ? t('common.errorApp.conRed') : t('common.errorApp.sinRed')}
          </p>

          <div className="saga-error-boundary__actions">
            <button type="button" onClick={this.reload}>
              {t('common.errorApp.recargar')}
            </button>
            {conRed ? (
              <button type="button" onClick={this.clearCacheAndReload} disabled={this.state.bajando}>
                {this.state.bajando ? t('common.errorApp.bajando') : t('common.errorApp.limpiar')}
              </button>
            ) : null}
            <button type="button" onClick={this.goHome}>
              {t('common.errorApp.inicio')}
            </button>
          </div>

          {showDetails ? (
            <details className="saga-error-boundary__details">
              <summary>{t('common.errorApp.detalles')}</summary>
              <pre>
                {this.state.message}
                {this.state.stack ? `\n\n${this.state.stack}` : ''}
              </pre>
            </details>
          ) : null}
        </section>
      </main>
    )
  }
}
