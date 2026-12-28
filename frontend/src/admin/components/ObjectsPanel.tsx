import { useState } from 'react'
import ItemIconSvg from '../../player/components/ItemIconSvg'
import type { AdminReactOverviewStage } from '../lib/adminApi'
import { coincide } from '../lib/filtrarTexto'
import { Buscador, Cuenta, Fila, Opciones } from './Fila'

export type AdminItem = {
  id: string
  label: string
  description: string
  recipeUsedIn?: string
}

export type AdminRecipe = {
  id: string
  label: string
  inputs: Array<{ id: string; label: string; quantity: number }>
  outputs: Array<{ id: string; label: string; quantity: number }>
}

const ITEMS: AdminItem[] = [
  // Tecnología
  { id: 'llave_rota', label: 'Llave Rota', description: 'Parte de una llave maestra. Necesita cinta para ser reparada.', recipeUsedIn: 'Reparar Llave' },
  { id: 'cinta_aislante', label: 'Cinta Aislante', description: 'Cinta adhesiva fuerte. Se usa para reparaciones rápidas.', recipeUsedIn: 'Reparar Llave' },
  { id: 'bateria_litio', label: 'Batería de Litio', description: 'Fuente de energía de alta capacidad para dispositivos EMP.', recipeUsedIn: 'EMP / Decodificador' },
  { id: 'cables_cobre', label: 'Cables de Cobre', description: 'Cables conductores para electrónica avanzada.', recipeUsedIn: 'Dispositivo EMP' },
  { id: 'placa_base', label: 'Placa Base', description: 'Tarjeta electrónica base para integrar componentes.', recipeUsedIn: 'EMP / Escáner Biométrico' },
  { id: 'chip_encriptado', label: 'Chip Encriptado', description: 'Circuito con datos cifrados de alta seguridad.', recipeUsedIn: 'Decodificador Cuántico' },
  { id: 'antena_frecuencia', label: 'Antena de Frecuencia', description: 'Antena para captar ondas de comunicación lejanas.', recipeUsedIn: 'Decodificador Cuántico' },
  { id: 'sensor_optico', label: 'Sensor Óptico', description: 'Lente electrónica para escaneo biométrico.', recipeUsedIn: 'Escáner Biométrico' },
  { id: 'cristal_enfoque', label: 'Cristal de Enfoque', description: 'Prisma de precisión para escaneo biométrico.', recipeUsedIn: 'Escáner Biométrico' },

  // Medieval / Fantasía
  { id: 'gemas_antiguas', label: 'Gemas Antiguas', description: 'Piedras preciosas grabadas con símbolos ancestrales.', recipeUsedIn: 'Amuleto del Guardián' },
  { id: 'fragmento_escudo', label: 'Fragmento de Escudo', description: 'Trozo de metal reforzado de un antiguo guerrero.', recipeUsedIn: 'Amuleto del Guardián' },
  { id: 'hilo_plata', label: 'Hilo de Plata', description: 'Fibra metálica brillante para forja y tejido místico.', recipeUsedIn: 'Amuleto / Escudo Rúnico' },
  { id: 'hierbas_curativas', label: 'Hierbas Curativas', description: 'Plantas medicinales recolectadas en el bosque.', recipeUsedIn: 'Elixir de Alquimia' },
  { id: 'frasco_cristal', label: 'Frasco de Cristal', description: 'Recipiente transparente para pócimas y elixires.', recipeUsedIn: 'Elixir de Alquimia' },
  { id: 'agua_purificada', label: 'Agua Purificada', description: 'Agua pura de manantial para mezclas de alquimia.', recipeUsedIn: 'Elixir de Alquimia' },
  { id: 'placa_hierro', label: 'Placa de Hierro', description: 'Lámina de hierro resistente para forjar escudos.', recipeUsedIn: 'Escudo Rúnico' },
  { id: 'runa_proteccion', label: 'Runa de Protección', description: 'Símbolo grabado en piedra que repele energías.', recipeUsedIn: 'Escudo Rúnico' },

  // Místico / Arcano
  { id: 'esfera_cristal', label: 'Esfera de Cristal', description: 'Orbe de vidrio místico capaz de canalizar energías.', recipeUsedIn: 'Orbe de Fuego Arcano' },
  { id: 'esencia_ignea', label: 'Esencia Ígnea', description: 'Extracto de fuego concentrado de las profundidades.', recipeUsedIn: 'Orbe de Fuego Arcano' },
  { id: 'polvo_estelar', label: 'Polvo Estelar', description: 'Residuo cósmico brillante que imbuye poder místico.', recipeUsedIn: 'Orbe de Fuego / Amuleto Visión' },
  { id: 'fragmento_reliquia', label: 'Fragmento de Reliquia', description: 'Pieza de un artefacto sagrado olvidado.', recipeUsedIn: 'Reliquia Sagrada' },
  { id: 'esencia_sagrada', label: 'Esencia Sagrada', description: 'Gota de bendición divina.', recipeUsedIn: 'Reliquia Sagrada' },
  { id: 'pergamino_antiguo', label: 'Pergamino Antiguo', description: 'Papel antiguo con encantamientos inscritos.', recipeUsedIn: 'Reliquia Sagrada' },
  { id: 'ojo_mistico', label: 'Ojo Místico', description: 'Talismán en forma de ojo que ve lo oculto.', recipeUsedIn: 'Amuleto de Visión' },

  // Resultados Ensamblados
  { id: 'llave_maestra', label: 'Llave Maestra', description: 'Llave reparada capaz de abrir compartimentos cerrados.' },
  { id: 'emp_device', label: 'Carga EMP', description: 'Dispositivo electromagnético capaz de hackear nodos.' },
  { id: 'decodificador_cuantico', label: 'Decodificador Cuántico', description: 'Dispositivo cibernético para descifrar señales.' },
  { id: 'escaner_biometrico', label: 'Escáner Biométrico', description: 'Lector biométrico para autorizar acceso.' },
  { id: 'amuleto_guardian', label: 'Amuleto del Guardián', description: 'Protector que otorga paso seguro a zonas prohibidas.' },
  { id: 'elixir_alquimia', label: 'Elixir de Alquimia', description: 'Pócima revitalizante que permite superar pruebas físicas.' },
  { id: 'escudo_runico', label: 'Escudo Rúnico', description: 'Barrera mágica forjada con runas antiguas.' },
  { id: 'orbe_fuego', label: 'Orbe de Fuego Arcano', description: 'Esfera mística que disipa nieblas y desbloquea el mapa.' },
  { id: 'reliquia_sagrada', label: 'Reliquia Sagrada', description: 'Artefacto divino que completa grandes hazañas.' },
  { id: 'amuleto_vision', label: 'Amuleto de Visión Suprema', description: 'Talismán que revela pistas ocultas.' },
]

const RECIPES: AdminRecipe[] = [
  {
    id: 'fix_broken_key',
    label: 'Reparar Llave Maestra',
    inputs: [
      { id: 'llave_rota', label: 'Llave Rota', quantity: 1 },
      { id: 'cinta_aislante', label: 'Cinta Aislante', quantity: 1 },
    ],
    outputs: [{ id: 'llave_maestra', label: 'Llave Maestra', quantity: 1 }],
  },
  {
    id: 'craft_emp_device',
    label: 'Construir Dispositivo EMP',
    inputs: [
      { id: 'bateria_litio', label: 'Batería de Litio', quantity: 2 },
      { id: 'cables_cobre', label: 'Cables de Cobre', quantity: 3 },
      { id: 'placa_base', label: 'Placa Base', quantity: 1 },
    ],
    outputs: [{ id: 'emp_device', label: 'Carga EMP', quantity: 1 }],
  },
  {
    id: 'quantum_decoder',
    label: 'Decodificador Cuántico',
    inputs: [
      { id: 'chip_encriptado', label: 'Chip Encriptado', quantity: 1 },
      { id: 'antena_frecuencia', label: 'Antena Frecuencia', quantity: 1 },
      { id: 'bateria_litio', label: 'Batería Litio', quantity: 1 },
    ],
    outputs: [{ id: 'decodificador_cuantico', label: 'Decodificador Cuántico', quantity: 1 }],
  },
  {
    id: 'biometric_scanner',
    label: 'Escáner Biométrico',
    inputs: [
      { id: 'sensor_optico', label: 'Sensor Óptico', quantity: 1 },
      { id: 'placa_base', label: 'Placa Base', quantity: 1 },
      { id: 'cristal_enfoque', label: 'Cristal Enfoque', quantity: 1 },
    ],
    outputs: [{ id: 'escaner_biometrico', label: 'Escáner Biométrico', quantity: 1 }],
  },
  {
    id: 'guardian_amulet',
    label: 'Amuleto del Guardián',
    inputs: [
      { id: 'gemas_antiguas', label: 'Gemas Antiguas', quantity: 2 },
      { id: 'fragmento_escudo', label: 'Fragmento Escudo', quantity: 1 },
      { id: 'hilo_plata', label: 'Hilo de Plata', quantity: 1 },
    ],
    outputs: [{ id: 'amuleto_guardian', label: 'Amuleto del Guardián', quantity: 1 }],
  },
  {
    id: 'alchemy_elixir',
    label: 'Elixir de Alquimia',
    inputs: [
      { id: 'hierbas_curativas', label: 'Hierbas Curativas', quantity: 2 },
      { id: 'frasco_cristal', label: 'Frasco Cristal', quantity: 1 },
      { id: 'agua_purificada', label: 'Agua Purificada', quantity: 1 },
    ],
    outputs: [{ id: 'elixir_alquimia', label: 'Elixir de Alquimia', quantity: 1 }],
  },
  {
    id: 'runic_shield',
    label: 'Escudo Rúnico',
    inputs: [
      { id: 'placa_hierro', label: 'Placa de Hierro', quantity: 2 },
      { id: 'runa_proteccion', label: 'Runa Protección', quantity: 1 },
      { id: 'hilo_plata', label: 'Hilo de Plata', quantity: 1 },
    ],
    outputs: [{ id: 'escudo_runico', label: 'Escudo Rúnico', quantity: 1 }],
  },
  {
    id: 'fire_orb',
    label: 'Orbe de Fuego Arcano',
    inputs: [
      { id: 'esfera_cristal', label: 'Esfera Cristal', quantity: 1 },
      { id: 'esencia_ignea', label: 'Esencia Ígnea', quantity: 2 },
      { id: 'polvo_estelar', label: 'Polvo Estelar', quantity: 1 },
    ],
    outputs: [{ id: 'orbe_fuego', label: 'Orbe de Fuego Arcano', quantity: 1 }],
  },
  {
    id: 'sacred_relic',
    label: 'Reliquia Sagrada',
    inputs: [
      { id: 'fragmento_reliquia', label: 'Fragmento Reliquia', quantity: 2 },
      { id: 'esencia_sagrada', label: 'Esencia Sagrada', quantity: 1 },
      { id: 'pergamino_antiguo', label: 'Pergamino Antiguo', quantity: 1 },
    ],
    outputs: [{ id: 'reliquia_sagrada', label: 'Reliquia Sagrada', quantity: 1 }],
  },
  {
    id: 'vision_amulet',
    label: 'Amuleto de Visión Suprema',
    inputs: [
      { id: 'ojo_mistico', label: 'Ojo Místico', quantity: 1 },
      { id: 'gemas_antiguas', label: 'Gemas Antiguas', quantity: 1 },
      { id: 'polvo_estelar', label: 'Polvo Estelar', quantity: 1 },
    ],
    outputs: [{ id: 'amuleto_vision', label: 'Amuleto Visión', quantity: 1 }],
  },
]

interface ObjectsPanelProps {
  stages?: AdminReactOverviewStage[]
  onCreateNodesWithItems?: (items: Array<{ id: string; label: string }>) => void
  onSelectStage?: (stage: AdminReactOverviewStage) => void
}

export default function ObjectsPanel({
  stages = [],
  onCreateNodesWithItems,
  onSelectStage,
}: ObjectsPanelProps) {
  const [busqueda, setBusqueda] = useState('')
  const [pestana, setPestana] = useState<'recetas' | 'ingredientes' | 'resultados'>('recetas')

  function findNodeForItem(itemId: string) {
    return stages.find((s) => {
      if (s.physical_item_id === itemId) return true
      const config =
        typeof (s as any).config === 'object' && (s as any).config
          ? ((s as any).config as Record<string, unknown>)
          : {}
      if (config.reward_item_id === itemId) return true
      return false
    })
  }

  function findNodesRequiringItem(itemId: string) {
    return stages.filter((s) => {
      const reqId = (s as any).required_item_id || ''
      return reqId === itemId
    })
  }

  // Lo que sale de una receta es un resultado; lo demás, ingredientes.
  const resultados = new Set(RECIPES.flatMap((r) => r.outputs.map((o) => o.id)))
  const recetasVistas = RECIPES.filter((r) => coincide(busqueda, r.label, ...r.inputs.map((x) => x.label), ...r.outputs.map((x) => x.label)))
  const objetosVistos = ITEMS.filter(
    (item) => resultados.has(item.id) === (pestana === 'resultados') && coincide(busqueda, item.label, item.id, item.description)
  )

  // 28/12: una fila por receta u objeto; lo que falta y el botón, a la derecha.
  return (
    <div className="fl-panel">
      <Cuenta>{RECIPES.length} recetas</Cuenta>
      <Opciones
        etiqueta="Qué objetos ver"
        opciones={[['recetas', 'Recetas'], ['ingredientes', 'Ingredientes'], ['resultados', 'Resultados']] as const}
        valor={pestana}
        onCambiar={setPestana}
      />
      <Buscador valor={busqueda} onCambiar={setBusqueda} texto="Buscar un objeto" etiqueta="Buscar objetos" />

      {pestana === 'recetas'
        ? recetasVistas.map((receta) => {
            const faltan = receta.inputs.filter((x) => !findNodeForItem(x.id))
            return (
              <Fila
                key={receta.id}
                delante={<ItemIconSvg itemId={receta.outputs[0]?.id || receta.id} size={28} />}
                titulo={receta.outputs[0]?.label || receta.label}
                nota={receta.inputs.map((x) => (x.quantity > 1 ? `${x.label} ×${x.quantity}` : x.label)).join(', ')}
                valor={faltan.length ? `Faltan ${faltan.length}` : 'En el mapa'}
                tono={faltan.length ? 'aviso' : 'bien'}
              >
                {receta.inputs.map((x) => {
                  const nodo = findNodeForItem(x.id)
                  return (
                    <Fila
                      key={x.id}
                      titulo={`${x.label} ×${x.quantity}`}
                      valor={nodo ? nodo.title || `Nodo ${nodo.index + 1}` : 'Sin nodo'}
                      tono={nodo ? undefined : 'aviso'}
                    />
                  )
                })}
                {faltan.length && onCreateNodesWithItems ? (
                  <div className="fl-acciones">
                    <button
                      type="button"
                      className="fl-accion verde"
                      onClick={() => onCreateNodesWithItems(faltan.map((x) => ({ id: x.id, label: x.label })))}
                    >
                      Poner en el mapa {faltan.length === 1 ? 'el que falta' : `los ${faltan.length} que faltan`}
                    </button>
                  </div>
                ) : null}
              </Fila>
            )
          })
        : objetosVistos.map((item) => {
            const loEntrega = findNodeForItem(item.id)
            const loPiden = findNodesRequiringItem(item.id).length
            return (
              <Fila
                key={item.id}
                delante={<ItemIconSvg itemId={item.id} size={28} />}
                titulo={item.label}
                nota={loPiden ? `Lo ${loPiden === 1 ? 'pide 1 nodo' : `piden ${loPiden} nodos`}` : undefined}
                valor={loEntrega ? loEntrega.title || `Nodo ${loEntrega.index + 1}` : 'Sin nodo'}
                tono={loPiden && !loEntrega ? 'aviso' : undefined}
              >
                <p>{item.description}</p>
                <div className="fl-acciones">
                  {loEntrega && onSelectStage ? (
                    <button type="button" className="fl-accion" onClick={() => onSelectStage(loEntrega)}>
                      Abrir el nodo que lo entrega
                    </button>
                  ) : null}
                  {onCreateNodesWithItems ? (
                    <button
                      type="button"
                      className="fl-accion verde"
                      onClick={() => onCreateNodesWithItems([{ id: item.id, label: item.label }])}
                    >
                      Poner en el mapa
                    </button>
                  ) : null}
                </div>
              </Fila>
            )
          })}
      {(pestana === 'recetas' ? recetasVistas : objetosVistos).length === 0 ? (
        <p className="fl-suelta" role="status">
          Ningún objeto coincide.
        </p>
      ) : null}
    </div>
  )
}
