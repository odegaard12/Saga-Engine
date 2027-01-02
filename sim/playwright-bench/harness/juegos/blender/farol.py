"""Dinamo: el farol de manivela. blender -b --factory-startup --python farol.py -- <salida> <res> <muestras> <nada|luz|manivela|movil>..."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import taller as T
from taller import *
from math import degrees
a=sys.argv[sys.argv.index('--')+1:]; SAL,T.RES,T.SPP,QUE=a[0],int(a[1]),int(a[2]),a[3:]
VUELTA=16
verde=lambda:color('#2d6b57')
G=[None]   # el farol entero, un poco más grande que la base que lo lleva
def farol(luz_on):
    G[0]=grupo(); G[0].scale=(1.18,)*3
    torno([(0,0),(.7,0),(.74,.04),(.74,.12),(.66,.17),(.64,.5),(.68,.55),(.68,.62),(.5,.68),(.46,.7)],verde())
    aro(.655,.022,(0,0,.24),laton()); aro(.655,.022,(0,0,.46),laton())
    cil(.45,.7,(0,0,1.04),mat('vidrio2','#fff3d0' if luz_on else '#dfe9f2',.04,trans=.92),bev=.02)
    bola(.15,(0,0,1.0),luz('#ffd060',26) if luz_on else mat('bombilla','#cfd6de',.12,trans=.6),(1,1,1.45)); cil(.06,.24,(0,0,.78),laton())
    for k in range(4): t=pi/4+k*pi/2; tubo([(.5*cos(t),.5*sin(t),.66),(.5*cos(t),.5*sin(t),1.42)],.028,laton())
    torno([(.54,1.38),(.6,1.42),(.56,1.5),(.3,1.72),(.17,1.76),(.17,1.87),(0,1.91)],verde()); aro(.5,.028,(0,0,1.04),laton())
    tubo([(.6*cos(t),0,1.42+.82*sin(t)) for t in [pi*k/28 for k in range(29)]],.028,acero()); cil(.07,.34,(0,0,2.24),oscura(),(0,90,0),.03)
    suelta()
def ambiente(k):
    """Penumbra: la luz del taller a `k`. Encendido, además, cuatro luces cálidas alrededor del cristal alumbran la base."""
    for o in bpy.context.scene.objects:
        if o.type=='LIGHT': o.data.energy*=k
    bg=bpy.context.scene.world.node_tree.nodes; next(n for n in bg if n.type=='BACKGROUND').inputs[1].default_value*=k
def calida():
    for a in (-90,-20,200,90):
        l=bpy.data.lights.new('b','POINT'); l.energy=16; l.color=(1,.66,.28); l.shadow_soft_size=.12; o=bpy.data.objects.new('b',l); o.location=(1.02*cos(rd(a)),1.02*sin(rd(a)),1.12); bpy.context.scene.collection.objects.link(o)
AZIMUT=-52   # el eje de la manivela mira casi a la cámara: se ve el círculo entero
def soporte():
    u=Vector((cos(rd(AZIMUT)),sin(rd(AZIMUT)),0)); return grupo(tuple(u*.66+Vector((0,0,.47))),(0,90,AZIMUT),G[0])
def eje(): soporte(); cil(.17,.12,(0,0,.02),laton(),bev=.025); cil(.1,.14,(0,0,.1),hierro(),bev=.02); suelta()
def brazo(grado):
    g=grupo((0,0,.17),(0,0,grado),soporte()); caja((.12,.6,.06),(0,.25,0),acero(),.025); cil(.1,.09,(0,0,.01),laton(),bev=.025); cil(.04,.3,(0,.5,.14),acero()); cil(.1,.3,(0,.5,.21),color('#ee7a35'),bev=.045); suelta(); return g
def redondo(w,h,r,n=10): return [(sx*(w/2-r)+r*cos(a0+k*pi/2/n),sy*(h/2-r)+r*sin(a0+k*pi/2/n)) for sx,sy,a0 in ((1,1,0),(-1,1,pi/2),(-1,-1,pi),(1,-1,3*pi/2)) for k in range(n+1)]
def movil():
    grupo((0,0,1.0),(90,0,0)); prisma(redondo(1.14,2.2,.2),.14,(0,0,0),acero(),bev=.035); prisma(redondo(1.04,2.1,.16),.02,(0,0,.07),mat('pantalla','#1d2c4d',.16,capa=.8),bev=.006); prisma(redondo(.3,.075,.036),.01,(0,.93,.083),negro(),bev=.003)
    prisma([(.06,.62),(-.3,-.1),(-.03,-.1),(-.1,-.64),(.3,.12),(.04,.12)],.03,(0,-.03,.09),luz('#ffc94a',2.2),bev=.01); suelta()
def encuadra(loc,mira,lente): c=bpy.context.scene.camera; c.location=loc; c.data.lens=lente; c.rotation_euler=(Vector(mira)-c.location).to_track_quat('-Z','Y').to_euler()
def saca(n): bpy.context.scene.render.filepath=os.path.join(SAL,n+'.png'); bpy.ops.render.render(write_still=True); print('HECHO',n,flush=True)
for q in QUE:
    limpio()
    if q=='movil': movil(); encuadra((0,-9.5,2.2),(0,0,1),120); saca('movil'); continue
    peana(); farol(q=='luz'); eje(); ambiente({'nada':.5,'luz':.62}.get(q,.72)); encuadra((0,-8.9,5),(0,0,1.0),86)
    if q=='luz': calida()
    if q!='manivela': saca('farol_'+('apagado' if q=='nada' else 'encendido')); continue
    # Sólo el brazo: lo demás tapa pero no se pinta, y así el mismo brazo vale con el farol apagado o encendido.
    for o in bpy.data.objects: o.is_holdout=True
    r=bpy.context.scene.render; r.use_border=True; r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=.4,.99,.08,.66
    for k in range(VUELTA):
        antes=set(bpy.data.objects); brazo(k*360/VUELTA); saca(f'manivela_{k:02d}')
        for o in set(bpy.data.objects)-antes: bpy.data.objects.remove(o)
