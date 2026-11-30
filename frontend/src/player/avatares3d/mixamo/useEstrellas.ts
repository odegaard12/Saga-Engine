import { useCallback, useEffect, useState } from 'react'
import {
  avancesSinSubir,
  EVENTO_COMPRAS,
  EVENTO_DESBLOQUEOS,
  leerCompras,
  leerDevueltas,
  olvidarDevueltas,
  type Desbloqueos,
} from './desbloqueosTienda'
import { conCompras, monedero, resolverCompras } from './monedero'

/**
 * El monedero de estrellas a la vista (30/11): confirmadas, sin confirmar y disponibles (ver monedero.ts), lo comprado
 * sin confirmar ya como tuyo (`estado`) y las compras que el servidor devolvió y aún no se han enseñado.
 */
export function useEstrellas(usuario: string, d: Desbloqueos | null) {
  const [avances, setAvances] = useState(0)
  const [compras, setCompras] = useState(() => (usuario ? leerCompras(usuario) : []))
  const [devueltas, setDevueltas] = useState(() => (usuario ? leerDevueltas(usuario) : []))
  useEffect(() => {
    if (!usuario) return undefined
    let vivo = true
    const mirar = () => {
      setCompras(leerCompras(usuario))
      setDevueltas(leerDevueltas(usuario))
      void avancesSinSubir(usuario).then((n) => vivo && setAvances(n))
    }
    mirar()
    window.addEventListener(EVENTO_COMPRAS, mirar)
    window.addEventListener(EVENTO_DESBLOQUEOS, mirar)
    // Los avances suben solos con la cola (y entonces pasan a confirmadas): se vuelve a mirar cada poco.
    const reloj = window.setInterval(mirar, 15_000)
    return () => {
      vivo = false
      window.clearInterval(reloj)
      window.removeEventListener(EVENTO_COMPRAS, mirar)
      window.removeEventListener(EVENTO_DESBLOQUEOS, mirar)
    }
  }, [usuario])
  const vivas = resolverCompras(d, compras).vivas
  const verDevueltas = useCallback(() => {
    olvidarDevueltas(usuario)
    setDevueltas([])
  }, [usuario])
  return {
    monedero: monedero(d, vivas, avances),
    vivas,
    devueltas,
    estado: conCompras(d, vivas),
    verDevueltas,
  }
}
