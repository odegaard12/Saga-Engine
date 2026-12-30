/* eslint-disable */
// @ts-nocheck
// GENERADO por frontend/scripts/portar-motor-mixamo.mjs a partir de
// sim/playwright-bench/harness/mixamo4/look.js. NO se edita a mano: se vuelve a generar.
// Tinte de la ropa y el pelo por shader: matiz/saturacion/valor, color base con mezcla y tartan procedural.
// Un material tintado conserva el sombreado de la textura original (luminancia) y cambia solo el color.
//
// Dos extras en el mismo programa:
//  - SEGUNDO TINTE por vertice (`aRopa`, 0 = arriba, 1 = abajo): una prenda que es UNA sola malla con dos partes
//    (la sudadera con pantalon corto de Ch02) lleva el color de camiseta arriba y el de pantalon abajo.
//  - RECORTE del pelo bajo un tocado: el pelo que queda dentro del tocado (por encima de su borde y dentro de su
//    contorno) no se pinta. Asi no atraviesa gorros ni cascos en ningun personaje, y el que asoma por debajo del
//    borde (patillas, nuca, coletas) se sigue viendo. El recorte va en el espacio del tocado (`uClipM`), que sigue
//    a la cabeza en cada fotograma.
import { THREE } from './stage'

const PLAID = `
        #ifdef USE_MAP
        if (uPlO > 0.5 && uPlO < 1.5) { vec2 f = fract(vMapUv * uPlS);
          float A = clamp(smoothstep(0.17,0.13,abs(f.x-0.25)) + smoothstep(0.17,0.13,abs(f.y-0.25)),0.,1.) * 0.62;
          float B = clamp(smoothstep(0.07,0.045,abs(f.x-0.62)) + smoothstep(0.07,0.045,abs(f.y-0.62)),0.,1.) * 0.75;
          float C = clamp(smoothstep(0.02,0.012,abs(f.x-0.86)) + smoothstep(0.02,0.012,abs(f.y-0.86)),0.,1.) * 0.9;
          base = mix(base, uPlA, A); base = mix(base, uPlB, B); base = mix(base, uPlC, C); base *= 0.93 + 0.07 * sin((vMapUv.x + vMapUv.y) * uPlS * 40.0); }
        #endif`

// Estampados de la camiseta (30/11, tienda nueva): rayas, marinera, cuadros, franja, degradado, ola, camuflaje, escudo
// vikingo, numero en el pecho e impermeable (chubasquero: mas contraste y cremallera), sobre la prenda de CADA personaje
// sin mallas nuevas. Van en las coordenadas de la prenda en reposo (`aEst`, en metros: vuelta alrededor del tronco o
// del brazo y altura; las mide avatar.js al medir el cuerpo), asi siguen a la tela al andar y no dependen de como esten
// repartidas las UV de cada modelo. `uPlO` dice cual (2 rayas, 3 marinera, 4 cuadros, 5 leñador, 6 franja, 7 degradado,
// 8 ola, 9 camuflaje, 10 escudo, 11 numero, 12 impermeable; 1 es el tartan por UV de siempre) y `uPlA` es el segundo
// color. La altura va referida al pecho (0 = hueso Spine2) y la vuelta es 0 en el centro del pecho: el escudo y el
// numero caen en el mismo sitio en los 10 personajes. Las mangas llevan la vuelta desplazada +10 (fuera del pecho). El borde se suaviza con fwidth y, cuando las rayas son mas finas que
// un pixel (lejos en el mapa), se funden en su color medio en vez de hacer muare.
export const PATRON = `
        if (uPlO > 1.5) { vec2 e = vRcE; float m = 0.0;
          // Costuras (hombro y espalda): la vuelta salta dentro de un triangulo. Ahi se usa la otra coordenada, que es continua, y lejos del
          // pecho (+5): con un 0 la franja, el numero y la cremallera salian a trozos en los hombros (28/12).
          if (fwidth(e.x) > 3.5 * (fwidth(e.y) + fwidth(vRcF))) e.x = 5.0 + vRcF;
          l = mix(l, 0.3, 0.97);
          if (uPlO < 5.5) { float per = uPlO < 2.5 ? 0.075 : uPlO < 3.5 ? 0.036 : uPlO < 4.5 ? 0.05 : 0.1;
            float an = uPlO > 2.5 && uPlO < 3.5 ? 0.42 : 0.5;
            vec2 q = e / per, w = max(fwidth(q), vec2(1e-4)), d = abs(fract(q) - 0.5);
            vec2 ke = clamp((an * 0.5 - d) / w + 0.5, 0.0, 1.0); ke = mix(ke, vec2(an), clamp(w * 2.0 - 0.6, 0.0, 1.0));
            m = uPlO < 3.5 ? ke.y : 0.5 * (ke.x + ke.y);
          } else if (uPlO < 6.5) { m = clamp((0.035 - abs(e.x)) / (fwidth(e.x) + 1e-4) + 0.5, 0.0, 1.0);
          } else if (uPlO < 7.5) { m = smoothstep(0.1, -0.4, e.y);
          } else if (uPlO < 8.5) { float qo = (e.y + 0.012 * sin(e.x * 62.83185)) / 0.06, wo = max(fwidth(qo), 1e-4);
            m = mix(clamp((0.16 - abs(fract(qo) - 0.5)) / wo + 0.5, 0.0, 1.0), 0.32, clamp(wo * 2.0 - 0.6, 0.0, 1.0));
          } else if (uPlO < 9.5) { float nr = 0.0, am = 0.65; vec2 pr = vec2(vRcF, e.y) * 9.0;
            for (int o = 0; o < 2; o++) { vec2 i0 = floor(pr), f0 = fract(pr); f0 = f0 * f0 * (3.0 - 2.0 * f0);
              float h00 = fract(sin(dot(i0, vec2(127.1, 311.7))) * 43758.5453), h10 = fract(sin(dot(i0 + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
              float h01 = fract(sin(dot(i0 + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453), h11 = fract(sin(dot(i0 + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
              nr += am * mix(mix(h00, h10, f0.x), mix(h01, h11, f0.x), f0.y); am = 0.35; pr = pr * 2.3 + 7.1; }
            m = smoothstep(0.55, 0.58, nr); base = mix(base, base * 0.55, smoothstep(0.4, 0.43, nr) * (1.0 - m));
          } else if (uPlO < 11.5) { vec2 p = vec2(e.x, e.y + 0.06) / 0.07; float wp = max(fwidth(p.y), 1e-4);
            if (uPlO < 10.5) { float an2 = p.y > -0.2 ? 1.0 : 1.0 + (p.y + 0.2);
              float ds = max(max(abs(p.x) - an2, p.y - 1.0), -1.2 - p.y);
              float dentro = clamp(-ds / wp + 0.5, 0.0, 1.0), borde = clamp((ds + 0.2) / wp + 0.5, 0.0, 1.0);
              float aspa = clamp((0.16 - min(abs(p.x - p.y * 0.85 + 0.08), abs(p.x + p.y * 0.85 - 0.08))) / wp + 0.5, 0.0, 1.0);
              base = mix(base, mix(mix(vec3(0.70, 0.2, 0.17), vec3(0.96, 0.95, 0.9), aspa), uPlA, borde), dentro);
            } else { vec2 a1 = vec2(-0.6, 0.9), b1 = vec2(0.6, 0.9), b2 = vec2(-0.15, -1.1);
              vec2 pa = p - a1, ba = b1 - a1, pb = p - b1, bb = b2 - b1;
              float d1 = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)), d2 = length(pb - bb * clamp(dot(pb, bb) / dot(bb, bb), 0.0, 1.0));
              m = clamp((0.2 - min(d1, d2)) / wp + 0.5, 0.0, 1.0); }
          } else { l = min(1.0, pow(max(l, 0.0), 1.5) * 1.35);
            base = mix(base, vec3(0.1), clamp((0.006 - abs(e.x)) / (fwidth(e.x) + 1e-4) + 0.5, 0.0, 1.0) * step(e.y, 0.25)); }
          base = mix(base, uPlA, m); c = base * (0.12 + 1.15 * sqrt(max(l, 0.0))); }`

// Borde del pelo (tarjetas con alfa) sin dientes ni puntitos (con RC_PELO, ver `suavizar`):
//  - el alfa de los niveles de mip lejanos se reescala (los mechones finos se promedian con el hueco y, con un
//    corte duro a 0,5, desaparecian a trozos: el "pixelado" de los rizos y la barba),
//  - con multimuestreo (RC_A2C) el alfa se afila a un pixel y va a la cobertura (alpha to coverage): borde suave
//    sin ordenar nada; sin el, corte duro a `alphaTest` y opaco,
//  - el recorte bajo el tocado (rcVer) se multiplica aqui, ya suavizado.
const ALFA = `
      #ifdef RC_PELO
      { float a = diffuseColor.a;
        #ifdef USE_MAP
        { vec2 t = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(t), dy = dFdy(t);
          a *= 1.0 + max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))) * 0.25; }
        #endif
        float corte = 0.5;
        #ifdef USE_ALPHATEST
        corte = alphaTest;
        #endif
        #ifdef RC_A2C
        a = clamp((a - corte) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0) * rcVer;
        if (a < 0.004) discard;
        diffuseColor.a = a;
        #else
        if (a < corte || rcVer < 0.5) discard;
        diffuseColor.a = 1.0;
        #endif
      }
      #else
      #include <alphatest_fragment>
      #endif`

/**
 * 28/12: la cabeza (piel y peinado esculpido, `mascara`) bajo un tocado: por encima del borde se mete dentro de el y justo debajo
 * se cine, como el pelo suelto. No se recorta nada: la cabeza sigue cerrada se mire desde donde se mire. Lo usa tambien la
 * malla junta del mapa (fusionCuerpo.ts).
 */
export const APRIETA_CABEZA = `
      if (uClipOn > 0.5) {
        vec3 rcP = (uClipM * vec4(transformed, 1.0)).xyz, rcQ = rcP, rcA = vec3(uClipR.x / 2.6, max(uClipH, 0.01), uClipR.z / 2.6);
        float rcY = rcP.y - uClipR.y, rcS = length(rcP.xz / rcA.xz), rcT = 1.0 - 2.5 * min(rcY, 0.0), rcE = length(vec3(rcP.x, max(rcY, 0.0), rcP.z) / rcA);
        if (rcY > 0.0) { float rcD = mix(0.96, 0.82, smoothstep(0.0, 0.02, rcY)); if (rcE > rcD) { rcQ.xz *= rcD / rcE; rcQ.y = uClipR.y + rcY * rcD / rcE; } }
        else if (rcS > rcT) rcQ.xz *= mix(1.0, (rcT + (rcS - rcT) * 0.07) / rcS, smoothstep(-0.08, -0.02, rcY));
        transformed += inverse(mat3(uClipM)) * (rcQ - rcP);
      }`

function uniforms() {
  const set = () => ({ hue: { value: 0 }, sat: { value: 1 }, val: { value: 1 }, tint: { value: new THREE.Color('#fff') }, amt: { value: 0 }, plA: { value: new THREE.Color() }, plB: { value: new THREE.Color() }, plC: { value: new THREE.Color() }, plO: { value: 0 }, plS: { value: 6 } })
  return { a: set(), b: set(), dos: { value: 0 }, clipOn: { value: 0 }, clipM: { value: new THREE.Matrix4() }, clipR: { value: new THREE.Vector3(1, 0, 1) }, clipH: { value: 0.1 } }
}

function preparar(m) {
  if (m.userData.rc) return m.userData.rc
  const U = m.userData.rc = uniforms()
  if (m.userData.mascara) m.defines = Object.assign({}, m.defines, { RC_MASCARA: 1 })
  m.onBeforeCompile = s => {
    const A = U.a, B = U.b
    s.shaderName = 'cuerpo' // three escribe el nombre del material en el programa: con el de cada personaje, el navegador no reconocia que son el mismo
    Object.assign(s.uniforms, { uHue: A.hue, uSat: A.sat, uVal: A.val, uTint: A.tint, uAmt: A.amt, uPlA: A.plA, uPlB: A.plB, uPlC: A.plC, uPlO: A.plO, uPlS: A.plS,
      uHue2: B.hue, uSat2: B.sat, uVal2: B.val, uTint2: B.tint, uAmt2: B.amt, uPlA2: B.plA, uPlB2: B.plB, uPlC2: B.plC, uPlO2: B.plO, uPlS2: B.plS,
      uDos: U.dos, uClipOn: U.clipOn, uClipM: U.clipM, uClipR: U.clipR, uClipH: U.clipH })
    s.vertexShader = 'uniform mat4 uClipM; uniform float uDos,uClipOn,uClipH; uniform vec3 uClipR; varying vec3 vRcP; varying float vRopa; attribute vec3 aEst; varying vec2 vRcE; varying float vRcF;\n#ifdef RC_DOS\nattribute float aRopa;\n#endif\n#ifndef RC_MECHON\n#define RC_MECHON true\n#endif\n' + s.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
      #ifdef RC_MASCARA${APRIETA_CABEZA}
      #endif
      vRcP = (uClipM * vec4(transformed, 1.0)).xyz;
      #ifdef RC_PELO
      // 27/12: el tocado APRIETA el pelo. Junto al borde, lo que sobresale del contorno de la cabeza se pega a el y se va
      // soltando en 8 cm hacia abajo: asi sale de debajo de la boina, y no cortado en el aire a su alrededor.
      if (uClipOn > 0.5 && RC_MECHON) {
        float rcS = length(vRcP.xz / (uClipR.xz / 2.6)), rcW = smoothstep(-0.08, -0.008, vRcP.y - uClipR.y);
        float rcT = 1.03 + 2.5 * max(0.0, uClipR.y - 0.004 - vRcP.y); // mas abajo la frente es mas ancha que el borde
        if (rcS > rcT) {
          vec3 rcQ = vRcP; rcQ.xz *= mix(1.0, (rcT + (rcS - rcT) * 0.07) / rcS, rcW);
          transformed += inverse(mat3(uClipM)) * (rcQ - vRcP); vRcP = rcQ;
        }
      }
      #endif
      vRcE = aEst.xy; vRcF = aEst.z;
      #ifdef RC_DOS
      vRopa = aRopa * uDos;
      #else
      vRopa = 0.0;
      #endif`)
    const una = (suf) => `{ vec3 c = diffuseColor.rgb; vec3 k = vec3(0.57735); float cs = cos(uHue${suf}), sn = sin(uHue${suf});
        c = c * cs + cross(k, c) * sn + k * dot(k, c) * (1.0 - cs);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat${suf}) * uVal${suf};
        vec3 base = uTint${suf};` + PLAID.replaceAll('uPlO', 'uPlO' + suf).replaceAll('uPlS', 'uPlS' + suf).replaceAll('uPlA', 'uPlA' + suf).replaceAll('uPlB', 'uPlB' + suf).replaceAll('uPlC', 'uPlC' + suf) + PATRON.replaceAll('uPlO', 'uPlO' + suf).replaceAll('uPlA', 'uPlA' + suf) + `
        vec3 tg = base * (0.12 + 1.15 * sqrt(max(l, 0.0)));
        rc${suf || '1'} = mix(c, tg, uAmt${suf}); }`
    s.fragmentShader = 'uniform float uHue,uSat,uVal,uAmt,uPlO,uPlS,uHue2,uSat2,uVal2,uAmt2,uPlO2,uPlS2,uClipOn;uniform vec3 uTint,uPlA,uPlB,uPlC,uTint2,uPlA2,uPlB2,uPlC2,uClipR;varying vec3 vRcP;varying float vRopa;varying vec2 vRcE; varying float vRcF;\n' +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float rcVer = 1.0;
      #ifndef RC_MASCARA
      if (uClipOn > 0.5) {
        // dentro del tocado = por encima del borde (s1 > 0) Y dentro de su contorno (s2 > 0). Cada borde se funde en
        // un pixel (fwidth): el corte sale suavizado y no en escalera
        // 27/12: ya no baja por delante; el flequillo y las sienes, apretados (arriba), asoman enteros bajo el borde.
        float s1 = vRcP.y - uClipR.y - 0.004, s2 = 1.0 - sqrt((vRcP.x * vRcP.x) / (uClipR.x * uClipR.x) + (vRcP.z * vRcP.z) / (uClipR.z * uClipR.z));
        float k1 = clamp(s1 / max(fwidth(s1), 1e-5) + 0.5, 0.0, 1.0), k2 = clamp(s2 / max(fwidth(s2), 1e-5) + 0.5, 0.0, 1.0);
        rcVer = 1.0 - k1 * k2;
        #ifndef RC_PELO
        if (rcVer < 0.5) discard;
        #endif
      }
      #endif`)
        .replace('#include <alphatest_fragment>', ALFA)
        .replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 rc1 = diffuseColor.rgb, rc2 = diffuseColor.rgb, rcO = diffuseColor.rgb;
        ${una('')}
        if (vRopa > 0.001) ${una('2')}
        diffuseColor.rgb = mix(rc1, rc2, clamp(vRopa, 0.0, 1.0));
        #ifdef RC_MASCARA
        diffuseColor.rgb = mix(rcO, diffuseColor.rgb, texture2D(roughnessMap, vMapUv).r); // 27/12: el rojo del mapa de rugosidad dice donde hay pelo
        #endif
      }`)
        .replace('#include <opaque_fragment>', `
      #ifdef RC_MASCARA
      outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.5, metalnessFactor); // 27/12: dentro de la boca no entra el cielo (salia azul pizarra)
      #endif
      #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'rc10' + (m.defines && m.defines.RC_MASCARA ? 'm' : '') + (m.defines && m.defines.RC_DOS ? 'd' : '') + (m.defines && m.defines.RC_PELO ? 'p' : '') + (m.defines && m.defines.RC_A2C ? 'a' : '')
  m.needsUpdate = true
  return U
}

function poner(S, p) {
  p = p || {}
  S.hue.value = (p.hue || 0) * Math.PI / 180; S.sat.value = p.sat ?? 1; S.val.value = p.val ?? 1; S.tint.value.set(p.tint || '#ffffff'); S.amt.value = p.amt || 0
  S.plO.value = p.patron ? p.patron : p.plaid ? 1 : 0; if (p.plaid) { S.plA.value.set(p.plaid.a); S.plB.value.set(p.plaid.b); S.plC.value.set(p.plaid.c); S.plS.value = p.plaid.s || 6 }
  if (p.patron) S.plA.value.set(p.color2 || 'white')   // estampado (ver PATRON): manda sobre el tartan
}

/** Tinte de una prenda. Con `abajo` (y una malla con `aRopa`), la parte de abajo lleva su propio tinte. */
export function look(m, p, abajo) {
  const U = preparar(m)
  poner(U.a, p)
  if (abajo !== undefined && m.defines && m.defines.RC_DOS) { poner(U.b, abajo); U.dos.value = 1 } else U.dos.value = 0
}

/** Marca un material para el segundo tinte por vertice (antes de compilarlo). */
export function lookDoble(m) { m.defines = Object.assign({}, m.defines, { RC_DOS: 1 }); preparar(m); m.needsUpdate = true }

/** Recorte del pelo bajo un tocado: `M` lleva del espacio de la malla al del tocado; `r` = (semieje x, altura de corte, semieje z). */
export function recortar(m, M, r, h = 0.1) {
  const U = preparar(m)
  if (!M) { U.clipOn.value = 0; return }
  U.clipOn.value = 1; U.clipM.value.copy(M); U.clipR.value.copy(r); U.clipH.value = h
}

/**
 * Pelo, barba, cejas y pestanas con el borde suavizado (ver ALFA). `a2c`: el destino tiene multimuestreo (el objetivo
 * del mapa, la tienda con antialias, el banco). El pelo se pinta tras la piel y los tocados (renderOrder 1, avatar.js),
 * escribe profundidad y su alfa se SUMA al del destino: sobre la cara queda 1 (el cuerpo no se ve translucido por el
 * borde del pelo) y el color se sustituye, como un opaco. 30/12: va con los opacos y no con los transparentes, que se
 * pintan al final: a quien pasa por delante de un nodo o de su foto se le cortaba solo el pelo. Y sin las dos pasadas de
 * three (atras y delante), que se ven igual y costaban el doble de programas y de dibujos.
 */
export function suavizar(m, a2c) {
  m.defines = Object.assign({}, m.defines, { RC_PELO: 1 }, a2c ? { RC_A2C: 1 } : {})
  if (!a2c && m.defines.RC_A2C) delete m.defines.RC_A2C
  if (!m.alphaTest) m.alphaTest = 0.5
  m.alphaToCoverage = !!a2c
  m.transparent = false; m.depthWrite = true
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendEquationAlpha = THREE.AddEquation
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor
  preparar(m); m.needsUpdate = true
}
