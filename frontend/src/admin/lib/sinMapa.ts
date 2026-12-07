/**
 * 7/12: un panel abierto desde «Más» del campo (Tienda, Jugadores, Ajustes…) es una visita que no necesita el mapa de
 * edición. Con la bandera puesta el editor NO baja ni monta Leaflet: eran ~12 KB de JS, ~8 teselas de satélite y las
 * rutas a pie de OpenStreetMap detrás de un panel que las tapaba, y con poca cobertura eso era la espera de la tienda.
 * Va fuera de React porque la decide quien abre el editor antes de que se pida el trozo del editor.
 */
let visitaSinMapa = false

export function fijarSinMapa(valor: boolean): void {
  visitaSinMapa = valor
}

export function sinMapaAhora(): boolean {
  return visitaSinMapa
}
