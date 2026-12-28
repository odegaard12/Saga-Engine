import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { styles as estilosDelPanel } from './src/admin/adminStyles'

/**
 * Version de la app, leida del fichero VERSION de la raiz.
 *
 * Se usa para versionar la URL del worker de vision. Cloudflare cachea los
 * .js por delante del backend y servia el worker viejo aunque la imagen
 * estuviera desplegada: el arranque se quedaba colgado para siempre.
 */
function readAppVersion(): string {
  try {
    return readFileSync(resolve(process.cwd(), '..', 'VERSION'), 'utf8').trim() || 'dev'
  } catch {
    return 'dev'
  }
}


/**
 * Lista de paquetes que necesita el JUGADOR, para guardarlos sin red.
 *
 * El service worker sólo veía los <script>/<link> del HTML, es decir el paquete
 * de arranque. Todo lo que se carga con import() dinámico (el mapa, cada
 * minijuego, los paneles) se guardaba únicamente si el jugador lo había usado
 * ya con cobertura: un minijuego que aún no había abierto no estaba en caché y
 * sin red el nodo no cargaba.
 *
 * Este plugin recorre el grafo del build desde la entrada del jugador
 * (imports estáticos y dinámicos) y escribe `player-precache.json` con TODO lo
 * alcanzable, dejando fuera lo que sólo carga el panel de administración
 * (AdminApp y su Leaflet) y el banco del mapa. El backend lo sirve en
 * `/player-precache.json` y `pwaShell.ts` lo usa al preparar el modo offline.
 */
function listaDePaquetesDelJugador(): Plugin {
  // 24/11: también la página propia del panel (admin.html, cuyo trozo de entrada lleva el HTML como fachada).
  const soloAdmin = /[\\/]src[\\/](admin[\\/]AdminApp|banco[\\/]BancoMapa)\.tsx?$|[\\/]frontend[\\/]admin\.html$/
  return {
    name: 'saga-player-precache',
    apply: 'build',
    /**
     * `order: 'post'`: después de que Vite quite los trozos que sólo llevaban CSS
     * (`tienda.css` importado desde un módulo sin código deja un `tienda-*.js`
     * vacío que Vite borra en su propio `generateBundle`). Con el orden normal la
     * lista se escribía ANTES de esa limpieza y apuntaba a un fichero que no
     * existe: cada pantalla de carga decía «Faltan 1 archivos de la aplicación»
     * y no dejaba entrar sin pulsar «Entrar igualmente».
     */
    generateBundle: { order: 'post', handler(_opciones, bundle) {
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk')
      const porNombre = new Map(chunks.map((c) => [c.fileName, c]))
      // La del jugador (index.html); desde el 24/11 también está la del panel (admin.html).
      const entrada = chunks.find((c) => c.isEntry && /[\\/]index\.html$/.test(c.facadeModuleId ?? ''))
      if (!entrada) return
      // Desde el 24/11 AdminApp lo importan las dos páginas (admin.html directo, App.tsx con import()): va en un trozo
      // común SIN fachada, así que se reconoce por los módulos que lleva.
      const esDeAdmin = (c: (typeof chunks)[number]) =>
        soloAdmin.test(c.facadeModuleId ?? '') || Object.keys(c.modules).some((id) => soloAdmin.test(id))

      const alcanzables = new Set<string>()
      const visitar = (nombre: string) => {
        if (alcanzables.has(nombre)) return
        const chunk = porNombre.get(nombre)
        if (!chunk) return
        // El panel de administración y el banco no viajan al móvil del jugador.
        if (esDeAdmin(chunk)) return
        alcanzables.add(nombre)
        for (const hijo of [...chunk.imports, ...chunk.dynamicImports]) visitar(hijo)
      }
      visitar(entrada.fileName)

      // Lo que carga el panel de administración (o el banco) y NO el jugador:
      // sus chunks y las hojas de estilo que cuelgan de ellos.
      const desdeAdmin = new Set<string>()
      const recorrerAdmin = (nombre: string) => {
        if (desdeAdmin.has(nombre)) return
        const chunk = porNombre.get(nombre)
        if (!chunk) return
        desdeAdmin.add(nombre)
        for (const hijo of [...chunk.imports, ...chunk.dynamicImports]) recorrerAdmin(hijo)
      }
      for (const c of chunks) {
        if (esDeAdmin(c)) recorrerAdmin(c.fileName)
      }
      const cssDe = (nombre: string): string[] => (porNombre.get(nombre) as any)?.viteMetadata?.importedCss ?? []
      const recursosDe = (nombre: string): string[] => (porNombre.get(nombre) as any)?.viteMetadata?.importedAssets ?? []

      const ficheros = new Set<string>()
      for (const nombre of alcanzables) {
        ficheros.add(nombre)
        cssDe(nombre).forEach((f) => ficheros.add(f))
        recursosDe(nombre).forEach((f) => ficheros.add(f))
      }
      // Sólo de admin = colgado de admin y no alcanzable desde el jugador.
      const excluidos = new Set<string>()
      for (const nombre of desdeAdmin) {
        if (alcanzables.has(nombre)) continue
        excluidos.add(nombre)
        cssDe(nombre).forEach((f) => excluidos.add(f))
        recursosDe(nombre).forEach((f) => excluidos.add(f))
      }
      // Trabajadores y otros recursos sueltos que no cuelgan de ningún import
      // (p. ej. el worker de MapLibre): se guardan todos los que no sean admin.
      for (const fichero of Object.values(bundle)) {
        const nombre = fichero.fileName
        if (nombre === 'index.html' || excluidos.has(nombre)) continue
        if (fichero.type === 'chunk' ? !alcanzables.has(nombre) : nombre.startsWith('assets/')) {
          ficheros.add(nombre)
        }
      }

      // Informe opcional para medir qué pesa dentro de cada chunk:
      //   SAGA_ANALIZAR=ruta.json npm run build
      if (process.env.SAGA_ANALIZAR) {
        const informe = chunks.map((c) => ({
          fichero: c.fileName,
          imports: c.imports,
          dinamicos: c.dynamicImports,
          modulos: Object.entries(c.modules)
            .map(([id, m]) => ({ id: id.replace(/^.*node_modules[/]/, 'nm/').replace(/^.*[/]src[/]/, 'src/'), bytes: (m as any).renderedLength }))
            .sort((a, b) => b.bytes - a.bytes),
        }))
        writeFileSync(process.env.SAGA_ANALIZAR, JSON.stringify(informe))
      }

      // Los modelos de los avatares 3D no salen del grafo de módulos —los pide el código con
      // GLTFLoader— pero hacen falta sin cobertura: van en la lista, así que se bajan en la
      // pantalla de carga (parte «App») y no de fondo. No están en git (licencia): el servidor
      // los sirve desde SAGA_AVATAR_DIR y aquí sólo se leen sus NOMBRES del manifiesto versionado
      // (ver scripts/preparar-avatares.mjs).
      const rutaManifiesto = resolve(process.cwd(), 'src', 'player', 'avatares3d', 'mixamo', 'manifiesto.json')
      const avatares: string[] = []
      if (existsSync(rutaManifiesto)) {
        const man = JSON.parse(readFileSync(rutaManifiesto, 'utf8')) as {
          anims?: string
          objetos?: string
          personajes?: Record<string, string>
          agarres?: Record<string, string>
          caras?: Record<string, string>
        }
        const nombres = [man.anims, man.objetos, ...Object.values(man.personajes ?? {}), ...Object.values(man.agarres ?? {}), ...Object.values(man.caras ?? {})]
        for (const n of nombres) if (n) avatares.push('/assets/avatares/' + n)
      }
      // 7/11: jszip (96 KB) sólo sirve para «Descargar pruebas de campo» y se pide al pulsarlo: fuera de la caché
      // del jugador, no se baja en la pantalla de carga. Sin red, ese botón avisa de que hace falta cobertura.
      const soloAlPulsar = /^assets\/jszip[.-]/
      // 14/11: los dos iconos grandes de instalación ya no los baja el service worker al instalarse (ver CORE_URLS en
      // public/sw.js): van aquí, y `ordenarPendientes` (pwaShell.ts) los deja los últimos de la descarga.
      const iconosDeInstalacion = ['/saga-app-icon-512.png', '/apple-touch-icon-precomposed.png']
      const lista = [
        ...new Set([
          ...[...ficheros].filter((f) => f !== 'index.html' && !soloAlPulsar.test(f)).map((f) => '/' + f),
          ...avatares,
          ...iconosDeInstalacion,
        ]),
      ].sort()
      // Los nombres llevan el hash del contenido: la huella de la lista ES la
      // identidad de esta compilación. Sirve para diagnosticar «versión nueva» y
      // para saber que la lista guardada en el móvil es de otra compilación.
      const revision = createHash('sha1').update(lista.join('\n')).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'player-precache.json',
        source: JSON.stringify({ revision, files: lista }, null, 2) + '\n',
      })
    } },
  }
}

/**
 * La página del panel (`admin.html`) lista para pintarse con la PRIMERA respuesta (24/11, acceso con poca cobertura).
 *
 *  - Mete la hoja de AdminApp (`styles`, la misma que inyecta el componente) donde dice `<!--saga:estilos-del-panel-->`:
 *    el formulario que trae la página se ve igual que el de React y el cambio de uno a otro no se nota.
 *  - Saca las hojas de estilo globales de la cabecera y las pone al final: en la cabecera bloquean el primer pintado
 *    (otra ida y vuelta antes de ver el formulario). El código no corre hasta que llegan, así que el panel de React
 *    nunca se pinta sin ellas.
 *  - Pide en paralelo, con prioridad baja, lo que se ve al entrar (el panel de campo, un `import()` que si no se pediría
 *    en otra ronda después de AdminApp): mientras se teclea la clave ya está bajando.
 */
function paginaDelPanel(): Plugin {
  const panelDeCampo = /[\\/]src[\\/]admin[\\/]components[\\/]campo[\\/]PanelDeCampo\.tsx$/
  // 03/12: el mapa del panel de campo va en su propio trozo (import() desde PanelDeCampo): se precarga también.
  const mapaDeCampo = /[\\/]src[\\/]admin[\\/]components[\\/]campo[\\/]MapaDeCampo\.tsx$/
  return {
    name: 'saga-pagina-del-panel',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.filename.endsWith('admin.html')) return html
        html = html.replace('<!--saga:estilos-del-panel-->', `<style>${estilosDelPanel}</style>`)
        const hojas: string[] = []
        html = html.replace(/\s*<link rel="stylesheet"[^>]*>/g, (hoja) => {
          hojas.push(hoja.trim())
          return ''
        })
        const extra: string[] = []
        const chunks = Object.values(ctx.bundle ?? {}).filter((f) => f.type === 'chunk')
        const porNombre = new Map(chunks.map((c) => [c.fileName, c]))
        const campo = chunks.find((c) => panelDeCampo.test(c.facadeModuleId ?? ''))
        if (campo) {
          const js = new Set<string>()
          const css = new Set<string>()
          const visitar = (nombre: string) => {
            if (js.has(nombre) || html.includes(`/${nombre}"`)) return
            const chunk = porNombre.get(nombre)
            if (!chunk) return
            js.add(nombre)
            ;((chunk as any).viteMetadata?.importedCss ?? []).forEach((f: string) => css.add(f))
            chunk.imports.forEach(visitar)
          }
          visitar(campo.fileName)
          const mapa = chunks.find((c) => mapaDeCampo.test(c.facadeModuleId ?? ''))
          if (mapa) visitar(mapa.fileName)
          js.forEach((f) => extra.push(`<link rel="modulepreload" crossorigin href="/${f}" fetchpriority="low">`))
          css.forEach((f) => extra.push(`<link rel="preload" as="style" crossorigin href="/${f}" fetchpriority="low">`))
        }
        // 28/12 (abrir sin conexión): los ficheros del panel, para que sw-panel.js los guarde (lib/sinConexion.ts). Los
        // import() sólo se siguen si llevan código del panel: la vista previa de los juegos no se guarda entera.
        const delPanel = /[\\/]src[\\/]admin[\\/]/
        const ficheros = new Set<string>()
        const seguir = (nombre: string) => {
          const chunk = porNombre.get(nombre)
          if (!chunk || ficheros.has(nombre)) return
          ficheros.add(nombre)
          ;((chunk as any).viteMetadata?.importedCss ?? []).forEach((f: string) => ficheros.add(f))
          chunk.imports.forEach(seguir)
          for (const hijo of chunk.dynamicImports) {
            if (Object.keys(porNombre.get(hijo)?.modules ?? {}).some((id) => delPanel.test(id))) seguir(hijo)
          }
        }
        chunks.filter((c) => /[\\/]frontend[\\/]admin\.html$/.test(c.facadeModuleId ?? '')).forEach((c) => seguir(c.fileName))
        const lista = `<meta name="panel-ficheros" content="${[...ficheros].map((f) => '/' + f).join(' ')}">`
        return html.replace('</body>', `${[...hojas, ...extra, lista].join('\n    ')}\n  </body>`)
      },
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backend = env.SAGA_DEV_BACKEND_URL || 'http://127.0.0.1:8097'
  const allowedHosts = [
    'localhost',
    '127.0.0.1',
    ...String(env.SAGA_DEV_ALLOWED_HOSTS || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ]

  return {
    plugins: [react(), listaDePaquetesDelJugador(), paginaDelPanel()],
    define: {
      __SAGA_VERSION__: JSON.stringify(readAppVersion()),
    },
    build: {
      // esbuild (el minificador por defecto) renombra variables locales a
      // 1-2 caracteres, y en un componente tan grande como PlayerApp.tsx
      // (miles de bindings locales) se vio de verdad colisionando dos
      // variables DISTINTAS con el mismo nombre corto en ámbitos que sí se
      // solapan -"Cannot access 'X' before initialization" en producción,
      // en cada actualización de posición del GPS, reproducido con
      // Playwright/CDP-. Cambiar SOLO el nombre en duda no lo arregló: el
      // mismo fallo saltó en la siguiente variable que ocupó esa posición.
      // terser es más lento pero mucho más conservador con el ámbito;
      // sigue minificando igual de bien, solo que sin este fallo.
      minify: 'terser',
      // Los vendors van en paquetes propios y estables: tocar código de la app
      // no cambia el hash de MapLibre/three/React, y el móvil no los rebaja.
      rolldownOptions: {
        // 24/11: dos páginas: la del jugador y la del panel (ver paginaDelPanel).
        input: { index: resolve(process.cwd(), 'index.html'), admin: resolve(process.cwd(), 'admin.html') },
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-maplibre', test: /node_modules[\\/]maplibre-gl[\\/]/, priority: 30 },
              { name: 'vendor-three', test: /node_modules[\\/]three[\\/]/, priority: 30 },
              { name: 'vendor-leaflet', test: /node_modules[\\/]leaflet[\\/]/, priority: 30 },
              // 14/11: `react-dom/server` (solo lo usa el panel para imprimir QR) estaba dentro de vendor-react, que baja
              // TODO jugador: 66 → 45 KB gz en el camino crítico de arranque. Va en su propio paquete, que solo pide el admin.
              { name: 'vendor-react-server', test: /node_modules[\\/]react-dom[\\/](server|cjs[\\/]react-dom-server)/, priority: 25 },
              { name: 'vendor-react', test: /node_modules[\\/](?:react|scheduler|@tanstack|zustand)[\\/]|node_modules[\\/]react-dom[\\/](?!server|cjs[\\/]react-dom-server)/, priority: 30 },
            ],
          },
        },
      },
    },
    /**
     * El worker del escáner QR (jsQR + qrNucleo) se compila aparte y Vite no le
     * pasa terser: salía con todos los espacios, 230 KB. Con el minificador de
     * rolldown se queda en lo que pesa jsQR. Es la ÚNICA copia de jsQR del
     * jugador desde la auditoría 23/10 (ya no hay `vendor-jsqr` en el hilo principal).
     */
    worker: {
      rolldownOptions: { output: { minify: true } },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      // shared/game_registry.json vive en la raíz del repo, fuera de frontend/.
      fs: { allow: ['..'] },
      allowedHosts,
      proxy: {
        '/api': {
          target: backend,
          changeOrigin: true,
        },
        '^/admin(?:/|$)': {
          target: backend,
          changeOrigin: true,
        },
        '/player': {
          target: backend,
          changeOrigin: true,
        },
      },
    },
  }
})
