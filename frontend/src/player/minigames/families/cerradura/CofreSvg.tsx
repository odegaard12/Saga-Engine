/**
 * El cofre nuevo (boceto v3 06): madera con tablas y vetas, bandas de hierro con remaches y una placa dorada con las
 * tres cerraduras (◆ ● ▲) que se encienden con el color de cada llave. Sobre la peana blanca con aro magenta de los
 * nodos de minijuego. Abierto: tapa arriba, oro y brillo. Los colores van horneados en el dibujo (no dependen del tema).
 */
const C = {
  madera: '#9a5b2e', // no-tema: madera del cofre
  maderaClara: '#b9733d', // no-tema: madera del cofre
  maderaOscura: '#5e3418', // no-tema: madera del cofre
  hierro: '#64748b', // no-tema: bandas de hierro
  hierroLuz: '#94a3b8', // no-tema: bandas de hierro
  remache: '#e2e8f0', // no-tema: remaches
  oro: '#f5b82e', // no-tema: placa dorada
  oroOscuro: '#b7791f', // no-tema: placa dorada
  apagada: '#3f2a14', // no-tema: cerradura sin llave
  peana: '#e2e6ea', // no-tema: peana de los nodos 3D
  aro: '#c026d3', // no-tema: aro magenta de los nodos de minijuego
  moneda: '#fde68a', // no-tema: monedas del cofre abierto
}

function Glifo({ i, x, y, color }: { i: number; x: number; y: number; color: string }) {
  if (i === 0)
    return <path d={`M${x} ${y - 7} L${x + 7} ${y} L${x} ${y + 7} L${x - 7} ${y} Z`} fill={color} />
  if (i === 1) return <circle cx={x} cy={y} r={6.5} fill={color} />
  return <path d={`M${x} ${y - 7} L${x + 7.5} ${y + 6} L${x - 7.5} ${y + 6} Z`} fill={color} />
}

export function CofreSvg({
  colores,
  encendidas,
  abierto = false,
  ancho = 190,
}: {
  colores: string[]
  /** Qué cerraduras se ven encendidas (llave conocida). */
  encendidas: boolean[]
  abierto?: boolean
  ancho?: number
}) {
  return (
    <svg
      viewBox="0 0 200 180"
      width={ancho}
      height={(ancho * 180) / 200}
      role="img"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cofre-madera" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.maderaClara} />
          <stop offset="1" stopColor={C.madera} />
        </linearGradient>
        <linearGradient id="cofre-oro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.oro} />
          <stop offset="1" stopColor={C.oroOscuro} />
        </linearGradient>
        <radialGradient id="cofre-brillo">
          <stop offset="0" stopColor={C.oro} stopOpacity="0.85" />
          <stop offset="1" stopColor={C.oro} stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Peana con aro magenta */}
      <ellipse cx="100" cy="160" rx="78" ry="15" fill={C.aro} />
      <ellipse cx="100" cy="155" rx="74" ry="13" fill={C.peana} />
      {abierto ? <circle cx="100" cy="60" r="70" fill="url(#cofre-brillo)" /> : null}
      {/* Cuerpo */}
      <rect
        x="42"
        y="72"
        width="116"
        height="78"
        rx="6"
        fill="url(#cofre-madera)"
        stroke={C.maderaOscura}
        strokeWidth="3"
      />
      {[92, 112, 132].map((y) => (
        <line
          key={y}
          x1="45"
          y1={y}
          x2="155"
          y2={y}
          stroke={C.maderaOscura}
          strokeOpacity="0.55"
          strokeWidth="2"
        />
      ))}
      {abierto ? (
        <>
          {/* Tapa abierta, hacia atrás */}
          <path
            d="M46 72 L56 22 Q100 8 144 22 L154 72 Z"
            fill={C.maderaOscura}
            stroke={C.maderaOscura}
            strokeWidth="3"
          />
          <path
            d="M52 70 L60 28 Q100 16 140 28 L148 70 Z"
            fill="url(#cofre-madera)"
            opacity="0.85"
          />
          {[60, 76, 92, 108, 124, 140].map((x, k) => (
            <ellipse
              key={x}
              cx={x}
              cy={70 - (k % 2) * 5}
              rx="9"
              ry="5"
              fill={C.moneda}
              stroke={C.oroOscuro}
              strokeWidth="1.5"
            />
          ))}
        </>
      ) : (
        /* Tapa cerrada, abombada */
        <path
          d="M42 76 L42 52 Q100 26 158 52 L158 76 Z"
          fill="url(#cofre-madera)"
          stroke={C.maderaOscura}
          strokeWidth="3"
        />
      )}
      {/* Bandas de hierro con remaches */}
      {[60, 140].map((x) => (
        <g key={x}>
          <rect
            x={x - 6}
            y={abierto ? 72 : 40}
            width="12"
            height={abierto ? 78 : 110}
            fill={C.hierro}
          />
          <rect
            x={x - 6}
            y={abierto ? 72 : 40}
            width="3"
            height={abierto ? 78 : 110}
            fill={C.hierroLuz}
          />
          {[82, 102, 122, 142].map((y) => (
            <circle key={y} cx={x} cy={y} r="2.4" fill={C.remache} />
          ))}
        </g>
      ))}
      <rect x="42" y="72" width="116" height="7" fill={C.hierro} />
      {/* Placa dorada con las tres cerraduras */}
      <rect
        x="72"
        y="82"
        width="56"
        height="30"
        rx="5"
        fill="url(#cofre-oro)"
        stroke={C.oroOscuro}
        strokeWidth="2"
      />
      {[0, 1, 2].map((i) => (
        <Glifo
          key={i}
          i={i}
          x={84 + i * 16}
          y={97}
          color={encendidas[i] ? colores[i] : C.apagada}
        />
      ))}
    </svg>
  )
}
