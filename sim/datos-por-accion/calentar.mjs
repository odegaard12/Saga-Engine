// Deja el perfil del navegador como un móvil que ya bajó la ruta entera (la parte «App» y el mapa).
import { abrir, entrar, etiqueta, esperarCalma, registro } from './lib.mjs'
const [datos, perfil] = process.argv.slice(2)
const { ctx, page } = await abrir(datos, perfil)
await etiqueta('calentar')
await entrar(page)
console.log('calma', await esperarCalma(30000, 420000))
const reg = await registro()
console.log('peticiones', reg.length, 'MB', (reg.reduce((a, r) => a + r.bajada, 0) / 1e6).toFixed(1))
await ctx.close()
