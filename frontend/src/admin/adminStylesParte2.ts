/** Segunda mitad de la hoja de estilos del panel: ver adminStyles.ts. */
export const estilosAdminParte2 = `

.admin-root:not(.admin-root-login-only) .admin-drawer {
  width: min(520px, 100%);
}

/* Legacy operator shell pass */
.admin-root:not(.admin-root-login-only) {
  height: 100vh;
  overflow: hidden;
  padding: 10px;
  background:
    radial-gradient(circle at 18% 12%, rgba(var(--a-ok-rgb, 16, 185, 129), 0.12), transparent 28%),
    radial-gradient(circle at 84% 10%, rgba(var(--a-acento-rgb, 123, 227, 160), 0.10), transparent 30%),
    linear-gradient(180deg, var(--a-fondo, #0b1220) 0%, var(--a-superficie, #0f172a) 58%, var(--a-superficie, #111827) 100%);
}

.admin-root:not(.admin-root-login-only) .admin-drawer {
  width: min(480px, calc(100vw - 28px)) !important;
  border-left: 1px solid rgba(var(--a-texto-rgb, 255, 255, 255), 0.08) !important;
  background:
    linear-gradient(180deg, rgba(17,24,39,0.92), rgba(17,24,39,0.96)) !important;
  backdrop-filter: blur(24px) saturate(125%);
  -webkit-backdrop-filter: blur(24px) saturate(125%);
}

.admin-root:not(.admin-root-login-only) .admin-drawer-body {
  padding: 16px !important;
}

@media (max-width: 1180px) {
  .admin-root:not(.admin-root-login-only) {
    height: auto;
    overflow: auto;
  }
}

.admin-drawer-editable .admin-drawer-body {
  gap: 12px;
}

/* Non-blocking map editor drawer */
.admin-root:not(.admin-root-login-only) .admin-drawer-overlay--nonblocking {
  pointer-events: none !important;
  background: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

.admin-root:not(.admin-root-login-only) .admin-drawer-overlay--nonblocking .admin-drawer {
  pointer-events: auto !important;
}

.admin-root:not(.admin-root-login-only) .admin-drawer-overlay--nonblocking::before,
.admin-root:not(.admin-root-login-only) .admin-drawer-overlay--nonblocking::after {
  pointer-events: none !important;
  display: none !important;
}

.admin-root:not(.admin-root-login-only) .admin-drawer {
  box-shadow:
    -22px 0 60px rgba(var(--a-fondo-rgb, 2, 6, 23), 0.38),
    inset 1px 0 0 rgba(255,255,255,0.08);
}

.admin-root:not(.admin-root-login-only) .admin-map-dragging-node {
  cursor: grabbing !important;
}

`
