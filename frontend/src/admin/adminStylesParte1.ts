/**
 * Hoja de estilos del panel de administración.
 *
 * Vivía dentro de `AdminApp.tsx` (más de 2 200 líneas de CSS en una plantilla),
 * que la inyecta con `<style>{styles}</style>`. Se saca tal cual, sin tocar ni
 * una regla, para que el componente no quede enterrado bajo el CSS.
 */
export const estilosAdminParte1 = `
* {
  box-sizing: border-box;
}

.admin-root {
  min-height: 100vh;
  padding: 14px;
  color: var(--a-texto, #e5eefc);
  background:
    radial-gradient(circle at 0% 0%, rgba(var(--a-acento-rgb, 56, 189, 248), 0.18), transparent 28%),
    radial-gradient(circle at 100% 0%, rgba(var(--a-ok-rgb, 34, 197, 94), 0.12), transparent 30%),
    var(--a-fondo, #020617);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.admin-login-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  border-radius: 28px;
  border: 1px solid rgba(var(--a-linea-rgb, 148, 163, 184), 0.24);
  background: rgba(var(--a-superficie-rgb, 15, 23, 42), 0.76);
  box-shadow: 0 24px 80px rgba(0,0,0,0.34);
  backdrop-filter: blur(20px);
}

.admin-brand {
  width: fit-content;
  padding: 7px 10px;
  border-radius: 999px;
  background: rgba(var(--a-acento-rgb, 56, 189, 248), 0.10);
  border: 0;
  color: var(--a-acento-fuerte, #7dd3fc);
  font-size: 10px;
  font-weight: 950;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.admin-login-card p {
  margin: 8px 0 0;
  color: var(--a-texto-3, #94a3b8);
  line-height: 1.45;
}

.admin-login-form {
  display: grid;
  gap: 9px;
}

.admin-login-form label,
.admin-kicker {
  color: var(--a-acento-fuerte, #7dd3fc);
  font-size: 10px;
  font-weight: 950;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.admin-login-form input {
  height: 44px;
  border: 1px solid rgba(var(--a-linea-rgb, 148, 163, 184), 0.25);
  border-radius: 16px;
  background: rgba(var(--a-fondo-rgb, 2, 6, 23), 0.62);
  color: var(--a-texto, #e5eefc);
  padding: 0 13px;
  outline: none;
}

.admin-login-form button,
.admin-drawer-head button {
  min-height: 42px;
  border: 0;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--a-acento, #38bdf8), #818cf8);
  color: var(--a-acento-texto, #020617);
  font-weight: 950;
  cursor: pointer;
}

.pill {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 5px 8px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 900;
}

.pill.ok {
  background: rgba(var(--a-ok-rgb, 34, 197, 94), 0.14);
  color: var(--a-ok, #bbf7d0);
  border: 0;
}

.pill.warn {
  background: rgba(var(--a-aviso-rgb, 251, 191, 36), 0.12);
  color: var(--a-aviso, #fde68a);
  border: 0;
}

.admin-error {
  display: grid;
  gap: 4px;
  padding: 12px;
  border-radius: 16px;
  border: 1px solid rgba(var(--a-error-rgb, 248, 113, 113), 0.28);
  background: rgba(var(--a-error-rgb, 127, 29, 29), 0.22);
  color: var(--a-error, #fecaca);
  font-size: 12px;
}

.admin-drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  justify-content: flex-end;
  background: rgba(var(--a-fondo-rgb, 2, 6, 23), 0.58);
  backdrop-filter: blur(8px);
}

.admin-drawer {
  width: min(560px, 100%);
  height: 100%;
  overflow: auto;
  border-left: 1px solid rgba(var(--a-linea-rgb, 148, 163, 184), 0.22);
  background: rgba(var(--a-superficie-rgb, 15, 23, 42), 0.94);
  box-shadow: -24px 0 80px rgba(0,0,0,0.40);
}

.admin-drawer-head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 20px;
  border-bottom: 1px solid rgba(var(--a-linea-rgb, 148, 163, 184), 0.18);
  background: rgba(var(--a-superficie-rgb, 15, 23, 42), 0.92);
  backdrop-filter: blur(18px);
}

.admin-drawer-head h2 {
  margin: 6px 0 0;
  font-size: 26px;
  line-height: 1.05;
  letter-spacing: -0.05em;
}

.admin-drawer-body {
  display: grid;
  gap: 14px;
  padding: 20px;
}

@media (max-width: 700px) {
  .admin-root {
    padding: 8px;
  }
}

/* 27/11: entrada del panel con la piel del juego (la de la puerta de la misión): centrada, tarjeta redonda,
   etiquetas legibles, campos de 52 px y «Entrar» en píldora. Con el tema Día, clara (los --a-*). */
/* Doble clase: gana a «.admin-root:not(...)» (100vh y overflow oculto: «Entrar» quedaba fuera con el teclado). */
.admin-root.admin-root:has(> .admin-login-minimal) {
  --l-fondo: var(--a-fondo, #050c16);
  --l-texto: var(--a-texto, #f8fafc);
  --l-texto-2: var(--a-texto-2, #cbd5e1);
  --l-texto-3: var(--a-texto-3, #94a3b8);
  --l-acento: var(--a-acento, #38bdf8);
  --l-acento-texto: var(--a-acento-texto, #052033);
  --l-error: var(--a-error, #fecaca);
  height: auto;
  overflow: visible;
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding:
    max(16px, env(safe-area-inset-top, 0px))
    max(16px, env(safe-area-inset-right, 0px))
    max(16px, env(safe-area-inset-bottom, 0px))
    max(16px, env(safe-area-inset-left, 0px));
  background:
    radial-gradient(120% 60% at 50% 0%, rgba(var(--a-acento-rgb, 56, 189, 248), 0.16), transparent 60%),
    var(--l-fondo);
}

.admin-login-minimal {
  position: relative;
  width: min(420px, 100%);
  margin: 0 auto;
}

.admin-login-card-minimal {
  position: relative;
  z-index: 2;
  gap: 0;
  padding: 28px 24px 22px;
  border-radius: 24px;
  border: 0;
  background: rgba(var(--a-superficie-rgb, 11, 22, 34), 0.94);
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: var(--l-texto);
}

.admin-root .admin-login-minimal .admin-login-card-minimal .admin-brand {
  margin: 0 auto;
  padding: 7px 12px;
  background: rgba(var(--a-acento-rgb, 56, 189, 248), 0.12);
  border: 0;
  color: var(--l-acento);
  font-size: 11px;
}

.admin-login-copy {
  display: grid;
  gap: 6px;
  margin: 18px 0 22px;
  text-align: center;
}

.admin-login-card-minimal h1 {
  margin: 0;
  color: var(--l-texto);
  font-size: clamp(28px, 7.5vw, 34px);
  line-height: 1.08;
  letter-spacing: -0.02em;
}

.admin-login-card-minimal p {
  margin: 0;
  color: var(--l-texto-3);
  font-size: 15px;
}

.admin-login-card-minimal .admin-login-form {
  gap: 12px;
}

.admin-login-card-minimal .admin-login-form label {
  color: var(--l-texto-2);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
}

.admin-login-card-minimal .admin-login-form label:has(input[type='checkbox']) {
  min-height: 44px;
  font-weight: 600;
}

.admin-login-card-minimal .admin-login-form input[type='checkbox'] {
  accent-color: var(--l-acento);
}

.admin-login-card-minimal .admin-login-form input:not([type='checkbox']) {
  height: 52px;
  border: 1px solid rgba(var(--a-texto-rgb, 226, 232, 240), 0.18);
  border-radius: 14px;
  background: rgba(var(--a-fondo-rgb, 5, 12, 22), 0.7);
  color: var(--l-texto);
  /* 16 px: con menos, el iPhone amplía la página. */
  font-size: 16px;
  padding: 0 14px;
  box-shadow: none;
  scroll-margin-bottom: 160px;
}

.admin-login-card-minimal .admin-login-form input::placeholder {
  color: var(--l-texto-3);
}

.admin-login-card-minimal .admin-login-form input:focus {
  background: rgba(var(--a-texto-rgb, 226, 232, 240), 0.1);
  outline: 2px solid var(--l-texto-3);
  outline-offset: 2px;
  box-shadow: none;
}

.admin-login-card-minimal .admin-login-form button {
  min-height: 56px;
  margin-top: 4px;
  border-radius: 999px;
  background: var(--l-acento);
  color: var(--l-acento-texto);
  font-size: 17px;
  box-shadow: none;
}

.admin-login-card-minimal .admin-login-form button:disabled {
  opacity: 0.6;
  box-shadow: none;
}

/* «Ver/Ocultar»: secundario, a la altura del campo. */
.admin-login-card-minimal .admin-login-form button[type='button'] {
  min-height: 52px;
  min-width: 84px;
  margin-top: 0;
  border: 0;
  border-radius: 14px;
  background: rgba(var(--a-texto-rgb, 226, 232, 240), 0.1);
  color: var(--l-texto);
  font-size: 15px;
  box-shadow: none;
}

.admin-login-card-minimal .admin-error {
  border-color: rgba(var(--a-error-rgb, 248, 113, 113), 0.4);
  background: rgba(var(--a-error-rgb, 248, 113, 113), 0.12);
  color: var(--l-error);
  font-size: 14px;
}

.admin-login-foot {
  display: grid;
  gap: 10px;
  justify-items: center;
  margin-top: 22px;
  color: var(--l-texto-3);
  font-size: 13px;
  text-align: center;
}

.admin-login-foot > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.admin-login-foot a {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  border-radius: 999px;
  border: 0;
  background: rgba(var(--a-texto-rgb, 226, 232, 240), 0.1);
  color: var(--l-texto-2);
  text-decoration: none;
  font-weight: 700;
}

.admin-login-orb {
  position: absolute;
  z-index: 1;
  border-radius: 999px;
  filter: blur(2px);
  opacity: 0.5;
  pointer-events: none;
}

.admin-login-orb-a {
  width: 180px;
  height: 180px;
  left: -60px;
  top: -60px;
  background: radial-gradient(circle, rgba(var(--a-acento-rgb, 56, 189, 248), 0.5), transparent 68%);
}

.admin-login-orb-b {
  width: 200px;
  height: 200px;
  right: -70px;
  bottom: -70px;
  background: radial-gradient(circle, rgba(var(--a-acento-rgb, 56, 189, 248), 0.3), transparent 70%);
}

/* 360 px y pantallas bajas (horizontal, teclado): menos aire y arriba. */
@media (max-width: 380px) {
  .admin-login-card-minimal {
    padding: 22px 18px 18px;
    border-radius: 20px;
  }
}

@media (max-height: 560px) {
  .admin-root.admin-root:has(> .admin-login-minimal) {
    place-items: start center;
  }

  .admin-login-card-minimal {
    padding-top: 16px;
  }

  .admin-login-copy {
    margin: 8px 0 12px;
  }

  .admin-login-card-minimal h1 {
    font-size: 26px;
  }

  .admin-login-foot {
    margin-top: 12px;
  }
}

/* 7/12: entrada del admin como la maqueta A que eligió Óscar: fondo liso de pizarra, una sola caja redonda, marca a la
   izquierda con su icono de línea, sin degradados, sin esferas de luz y sin chip de acento. Misma lógica de siempre. */
.admin-root.admin-root:has(> .admin-login-minimal) {
  background: #0b1222;
}

.admin-login-orb {
  display: none;
}

.admin-login-card-minimal {
  background: #111b30;
  border-radius: 20px;
  padding: 22px 20px 18px;
}

.admin-root .admin-login-minimal .admin-login-card-minimal .admin-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 0;
  background: none;
  color: #94a3b8;
  font-size: 12px;
  letter-spacing: 0.08em;
}

.admin-root .admin-login-minimal .admin-login-card-minimal .admin-brand::before {
  content: '';
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f1f5f9' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l8 4v5c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V7z'/%3E%3C/svg%3E")
    center / 24px 24px no-repeat,
    #1e293b;
}

.admin-login-copy {
  margin: 16px 0 18px;
  text-align: left;
}

.admin-login-card-minimal .admin-login-form input:not([type='checkbox']) {
  border: 0;
  background: #1e293b;
}

.admin-login-card-minimal .admin-login-form button {
  border-radius: 14px;
}

.admin-login-card-minimal .admin-login-form button[type='button'] {
  background: #1e293b;
}

.admin-login-card-minimal .admin-error {
  border: 0;
  border-radius: 14px;
  background: rgba(248, 113, 113, 0.14);
}

.admin-login-card-minimal .admin-error {
  margin-top: 12px;
}

.admin-login-foot a {
  background: #1e293b;
  border-radius: 14px;
}

/* Unlocked workspace glass pass */
.admin-root:not(.admin-root-login-only) {
  height: 100vh;
  overflow: hidden;
  padding: 10px;
  color: #102033;
  background:
    radial-gradient(circle at 12% 8%, rgba(var(--a-acento-rgb, 56, 189, 248), 0.22), transparent 30%),
    radial-gradient(circle at 88% 6%, rgba(129,140,248,0.18), transparent 32%),
    radial-gradient(circle at 55% 96%, rgba(var(--a-ok-rgb, 34, 197, 94), 0.10), transparent 34%),
    linear-gradient(180deg, #eef6ff 0%, #dbeafe 42%, #c4d5e8 100%);
}

.admin-root:not(.admin-root-login-only) .admin-brand {
  background: rgba(var(--a-acento-rgb, 14, 165, 233), 0.12);
  border-color: rgba(var(--a-acento-rgb, 14, 165, 233), 0.20);
  color: #0369a1;
}

.admin-root:not(.admin-root-login-only) .admin-drawer-head button {
  min-height: 38px;
  border-radius: 999px;
  border: 1px solid rgba(var(--a-superficie-rgb, 15, 23, 42), 0.08);
}

.admin-root:not(.admin-root-login-only) .admin-kicker {
  color: #0369a1;
}

.admin-root:not(.admin-root-login-only) .pill.ok {
  color: #166534;
  background: rgba(187,247,208,0.62);
  border: 0;
}

.admin-root:not(.admin-root-login-only) .pill.warn {
  color: #92400e;
  background: rgba(254,243,199,0.70);
  border: 0;
}

.admin-root:not(.admin-root-login-only) .admin-drawer-overlay {
  background: rgba(var(--a-linea-rgb, 148, 163, 184), 0.30);
  backdrop-filter: blur(12px);
}

.admin-root:not(.admin-root-login-only) .admin-drawer {
  background:
    linear-gradient(180deg, rgba(var(--a-texto-rgb, 255, 255, 255), 0.82), rgba(var(--a-texto-rgb, 255, 255, 255), 0.58)),
    rgba(var(--a-texto-rgb, 255, 255, 255), 0.54);
  color: #102033;
  border-left: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), 0.64);
}

.admin-root:not(.admin-root-login-only) .admin-drawer-head {
  background: rgba(var(--a-texto-rgb, 255, 255, 255), 0.70);
  border-bottom-color: rgba(var(--a-superficie-rgb, 15, 23, 42), 0.08);
  color: var(--a-acento-texto, #0f172a);
}

@media (max-width: 1200px) {
  .admin-root:not(.admin-root-login-only) {
    height: auto;
    overflow: auto;
  }
}

@media (max-width: 760px) {
  .admin-root:not(.admin-root-login-only) {
    padding: 8px;
  }
}
`
