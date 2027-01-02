"""Las dos chispas del radar: la buena (bola con un rayo) y la falsa (mina con pinchos); se distinguen por la forma, no sólo por el color.
blender -b --factory-startup --python chispas.py -- <salida> <res> <muestras>   (WebP: recortar y guardar a 160 px)"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import taller as T
from taller import *
a=sys.argv[sys.argv.index('--')+1:]; SAL,T.RES,T.SPP=a[0],int(a[1]),int(a[2])
def saca(n):
    c=bpy.context.scene.camera; c.location=(0,-9,1.6); c.data.lens=150; c.rotation_euler=(Vector((0,0,0))-c.location).to_track_quat('-Z','Y').to_euler()
    bpy.context.scene.render.filepath=os.path.join(SAL,n+'.png'); bpy.ops.render.render(write_still=True); print('HECHO',n,flush=True)
limpio(); bola(1,(0,0,0),mat('buena','#22b866',.16,emi=.35,capa=1)); aro(1.0,.075,(0,0,0),laton(),(8,0,0))
g=grupo((0,-.96,.14),(81,0,0)); prisma([(.1,.66),(-.36,-.08),(-.04,-.08),(-.12,-.66),(.36,.12),(.05,.12)],.14,(0,0,0),luz('#fff3c4',1.3),bev=.035); suelta(); saca('chispa')
limpio(); bola(.8,(0,0,0),mat('mala','#c9303c',.3,capa=.9)); f=(1+5**.5)/2
for v in [(s*x,t*y,u*z) for x,y,z in ((0,1,f),(1,f,0),(f,0,1)) for s in (1,-1) for t in (1,-1) for u in (1,-1)]:
    d=Vector(v).normalized(); e=(d.cross(Vector((0,0,1)))); q=d.to_track_quat('Z','Y').to_euler(); cil(.17,.34,tuple(d*.9),hierro(),tuple(math.degrees(w) for w in q),.01,r2=.03)
g=grupo((0,-.84,.14),(81,0,0)); [prisma([(-.42,-.1),(.42,-.1),(.42,.1),(-.42,.1)],.12,(0,0,0),blanco(),(0,0,r),.03) for r in (45,-45)]; suelta(); saca('chispa_falsa')
