import * as THREE from 'three'
import type { AvatarMotor } from './avatar'

/**
 * 23/12: tela y piel de cerca (tienda y ficha). En el mapa no se usa: ahí un cuerpo mide 60 px y sólo gastaría batería.
 *
 * Cada personaje trae UNA textura de 512 px para todo el cuerpo (unos 60 px de cara), y de cerca la ropa parecía plástico y
 * la piel, yeso. Aquí, sin descargar nada, en el mismo programa del material:
 *  - todo: la textura con el detalle realzado (máscara de enfoque contra su propio nivel de mip);
 *  - tela: grano jaspeado y pliegues finos en las coordenadas de la prenda (`aEst`, en metros) y la pelusilla que aclara el
 *    contorno (sin ella el borde caía a negro);
 *  - piel: la luz que entra y sale por dentro (la sombra tira a rojo y no a negro), poro fino y contorno suave;
 *  - pelo: el brillo alargado de cada mechón (según cae) y la luz que atraviesa el borde, que salía negro.
 */
const RUIDO = `
float rcAzar(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rcRuido(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rcAzar(i), rcAzar(i + vec2(1.0, 0.0)), f.x), mix(rcAzar(i + vec2(0.0, 1.0)), rcAzar(i + vec2(1.0, 1.0)), f.x), f.y); }
float rcPliegue(vec2 e) { vec2 q = vec2(e.x * 17.0 + 3.0 * rcRuido(e * 5.0), e.y * 34.0 + 4.0 * rcRuido(e * 6.0 + 9.0));
  return rcRuido(q) * 0.0016 + rcRuido(q * 2.3 + 5.0) * 0.0006; }
vec3 rcRelieve(vec3 pos, vec3 n, vec2 dh) { vec3 vx = dFdx(pos), vy = dFdy(pos), r1 = cross(vy, n), r2 = cross(n, vx);
  float det = dot(vx, r1); return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2)); }
`

const MAPA_NITIDO = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  { // Sólo la luz: realzar también el color sacaba a relucir las manchas de la compresión.
    const vec3 rcL = vec3(0.2126, 0.7152, 0.0722); float ln = dot(sampledDiffuseColor.rgb, rcL);
    sampledDiffuseColor.rgb *= clamp(1.0 + (ln - dot(textureLod(map, vMapUv, 1.6).rgb, rcL)) / max(ln, 0.04) * RC_NITIDEZ, 0.4, 1.8); }
  diffuseColor *= sampledDiffuseColor;
#endif`

type Papel = 'tela' | 'piel' | 'pelo'

function detallar(m: THREE.Material, papel: Papel, tieneEst: boolean) {
  if (m.userData.detalle) return
  m.userData.detalle = papel
  const antes = m.onBeforeCompile
  const claveAntes = m.customProgramCacheKey
  const tela = papel === 'tela' && tieneEst
  m.onBeforeCompile = function (this: THREE.Material, s, r) {
    antes?.call(m, s, r)
    ;(s as { shaderName?: string }).shaderName = 'cuerpo' // ver look.ts
    let f = s.fragmentShader
    f = '#define RC_NITIDEZ 0.45\n' + RUIDO + f
    f = f.replace('#include <map_fragment>', MAPA_NITIDO)
    if (tela)
      f = f
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      { vec2 e = vRcE, ex = dFdx(e), ey = dFdy(e); float ancho = max(length(ex), length(ey));
        if (ancho < 0.02) { float h = rcPliegue(e);
          normal = rcRelieve(-vViewPosition, normal, vec2(rcPliegue(e + ex) - h, rcPliegue(e + ey) - h)); }
        float grano = rcRuido(e * vec2(520.0, 900.0)) + rcRuido(e * vec2(900.0, 260.0) + 7.0) - 1.0;
        diffuseColor.rgb *= 1.0 + 0.16 * grano * (1.0 - smoothstep(0.0009, 0.003, ancho)); }`
        )
    if (papel === 'piel')
      f = f.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      #ifdef USE_MAP
      { vec2 u = vMapUv * 2200.0, ux = dFdx(u), uy = dFdy(u); float ancho = max(length(ux), length(uy));
        if (ancho < 0.9) { float h = rcRuido(u) + rcRuido(u * 0.43 + 3.0);
          normal = normalize(mix(normal, rcRelieve(-vViewPosition, normal, 0.00011 * vec2(rcRuido(u + ux) + rcRuido((u + ux) * 0.43 + 3.0) - h, rcRuido(u + uy) + rcRuido((u + uy) * 0.43 + 3.0) - h)), 1.0 - smoothstep(0.35, 0.9, ancho))); } }
      #endif`
      )
    f = f.replace(
      '#include <opaque_fragment>',
      papel === 'pelo'
        ? `
      #if defined(USE_MAP) && NUM_DIR_LIGHTS > 0
      { // La hebra cae: su dirección es la vertical pegada a la superficie (por triángulo salía a parches).
        vec3 arriba = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, hebra = arriba - normal * dot(arriba, normal);
        float largo = length(hebra);
        if (largo > 0.05) { hebra = normalize(hebra / largo + normal * (rcRuido(vMapUv * vec2(260.0, 5.0)) - 0.5) * 0.35);
          float th = dot(hebra, normalize(directionalLights[0].direction + geometryViewDir)), s = sqrt(max(0.0, 1.0 - th * th));
          float cara = smoothstep(-0.1, 0.6, dot(normal, directionalLights[0].direction)) * smoothstep(0.05, 0.35, largo);
          outgoingLight += diffuseColor.rgb * cara * (0.35 * pow(s, 14.0) + 0.9 * pow(s, 70.0)); }
        float borde = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 2.0);
        outgoingLight += diffuseColor.rgb * 0.7 * borde; }
      #endif
      #include <opaque_fragment>`
        : papel === 'tela'
        ? `{ float borde = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.5);
        outgoingLight += (diffuseColor.rgb * 0.55 + 0.03) * borde; }
      #include <opaque_fragment>`
        : `{ vec3 piel = diffuseColor.rgb; float luz = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(piel, vec3(0.333)), 0.02);
        float borde = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0);
        outgoingLight += piel * vec3(0.20, 0.08, 0.05) * (1.0 - smoothstep(0.05, 0.75, luz)) + piel * vec3(0.32, 0.23, 0.19) * borde; }
      #include <opaque_fragment>`
    )
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => (claveAntes ? claveAntes.call(m) : '') + '|cerca' + papel + (tela ? 'e' : '')
  m.needsUpdate = true
}

/** Pone el detalle de cerca a la ropa y la piel de un avatar ya vestido (cada material, una vez). */
export function detalleDeCerca(av: AvatarMotor): void {
  for (const p of av.parts)
    if (p.role !== 'lash')
      detallar(p.mat, p.role === 'skin' ? 'piel' : p.role === 'hair' ? 'pelo' : 'tela', !!p.mesh.geometry.attributes.aEst && !!p.mat.userData.rc)
}

/** La luz principal da sombra: barbilla, pelo, mangas y lo que se lleva puesto dejan de flotar. */
export function sombraDeEstudio(r: THREE.WebGLRenderer, llave: THREE.DirectionalLight): void {
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFShadowMap
  llave.castShadow = true
  llave.target.position.set(0, 0.95, 0)
  const c = llave.shadow.camera
  c.left = c.bottom = -1.25
  c.right = c.top = 1.25
  c.near = 0.5
  c.far = 9
  llave.shadow.mapSize.set(1024, 1024)
  llave.shadow.bias = -0.0004
  llave.shadow.normalBias = 0.012
  llave.shadow.radius = 5
}
