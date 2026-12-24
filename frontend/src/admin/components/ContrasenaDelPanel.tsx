import { useState, type FormEvent } from 'react'
import { changeAdminPassword } from '../lib/adminApi'
import { motivoDelCambioDeClave } from '../lib/adminErrors'

/** 23/12: cambiar la contraseña del panel cuando se quiera (antes, solo si el servidor lo exigía al entrar). */
export default function ContrasenaDelPanel() {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)

  async function cambiar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEnviando(true)
    setAviso(null)
    try {
      const r = await changeAdminPassword(actual.trim(), nueva.trim(), repetida.trim())
      setAviso(
        r.ok
          ? { ok: true, texto: 'Contraseña cambiada. Las demás sesiones del panel se han cerrado.' }
          : { ok: false, texto: motivoDelCambioDeClave(r.detalle) }
      )
      if (r.ok) {
        setActual('')
        setNueva('')
        setRepetida('')
      }
    } catch {
      setAviso({ ok: false, texto: 'Sin conexión: no se ha cambiado. Prueba otra vez con cobertura.' })
    } finally {
      setEnviando(false)
    }
  }

  const campos = [
    ['Contraseña actual', actual, setActual, 'current-password'],
    ['Contraseña nueva (10 caracteres o más)', nueva, setNueva, 'new-password'],
    ['Repite la nueva', repetida, setRepetida, 'new-password'],
  ] as const

  return (
    <section className="admin-settings-section-modern" data-seccion="panel">
      <div className="admin-settings-section-head">
        <strong>Contraseña del panel</strong>
        <span>La que usas tú para entrar aquí. Tres palabras con guiones valen y se recuerdan bien. Al cambiarla se cierran las demás sesiones abiertas.</span>
      </div>
      <form className="admin-settings-grid-modern" style={{ gridTemplateColumns: '1fr' }} onSubmit={(e) => void cambiar(e)}>
        {campos.map(([etiqueta, valor, poner, autocompletar]) => (
          <label key={etiqueta} className="admin-wide-field">
            {etiqueta}
            <input
              type="password"
              value={valor}
              autoComplete={autocompletar}
              onChange={(event) => poner(event.target.value)}
              required
            />
          </label>
        ))}
        <button type="submit" disabled={enviando || !actual || !nueva || !repetida}>
          {enviando ? 'Cambiando…' : 'Cambiar la contraseña del panel'}
        </button>
        {aviso ? (
          <div role={aviso.ok ? 'status' : 'alert'} style={{ color: aviso.ok ? 'var(--s-ok)' : 'var(--s-error)' }}>
            {aviso.texto}
          </div>
        ) : null}
      </form>
    </section>
  )
}
