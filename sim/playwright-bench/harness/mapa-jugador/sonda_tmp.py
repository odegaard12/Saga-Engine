import json,sys
sys.path.insert(0,'.')
from pw import URL, abrir, esperar
P = r"""async ([z,p]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: 0 })
  for (let i=0;i<4;i++) await new Promise(r=>requestAnimationFrame(r))
  await new Promise(r=>setTimeout(r,250))
  const P = window.__sagaPos(), d = window.__sagaAvatares()?.diagnostico(), tres = d ? d.tresD : new Set()
  const kLon = 111320*Math.cos(c.lat*Math.PI/180), xy=q=>[(q.lon-c.lon)*kLon,(q.lat-c.lat)*111320]
  const M = window.__h.medidasPeana(z, c.lat)
  const f = window.__h.otros().map(o=>{const v=P[o.user]; const r=xy(o), a=v&&v.dibujo?xy(v.dibujo):null
    return [Math.round(Math.hypot(...r)*10)/10, a?Math.round(Math.hypot(...a)*10)/10:null, tres.has(o.user)?'3':'2', v&&v.abanico?'ab':'']})
  return {z, podio:Math.round(M.podio*10)/10, pies:Math.round(M.pies*10)/10, aro:Math.round(M.aro*10)/10, peana:Math.round(M.peana*10)/10, n3:[...tres].length, f}
}"""
with abrir(URL+"&esc=nodo13&yonodo=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c=pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 18.5, pitch: 60, bearing: 0 }); return 0 }",[c])
    esperar(25000)
    for z in [16.2,17,17.5,18,18.5,19,19.5]:
        r=pag.evaluate(P,[z,60]); print(json.dumps(r))
