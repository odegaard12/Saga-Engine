"""El objeto de cada juego haciendo el gesto del juego: la bandeja se inclina, las baquetas tocan, el cubilete se levanta…
blender -b --factory-startup --python animados.py -- <salida> <res> <muestras> <juego|juego:fotograma>...   y después animados_webp.py"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import taller as T
from taller import *
a=sys.argv[sys.argv.index('--')+1:]; SAL,T.RES,T.SPP,QUE=a[0],int(a[1]),int(a[2]),a[3:]
suave=lambda t:t*t*(3-2*t)
def brilla(nombre,c,k): m=mat(nombre,c,.32,capa=.6); b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); b.inputs['Emission Color'].default_value=b.inputs['Base Color'].default_value; b.inputs['Emission Strength'].default_value=k; return m
# Cada juego arma su escena y devuelve (cuántos fotogramas, cómo se coloca cada uno).
def laberinto():
    torno([(0,0),(.7,0),(.7,.1),(.25,.16),(.16,.45),(0,.5)],oscura())
    g=grupo((0,0,.6),(17,0,-12)); caja((1.9,1.9,.1),(0,0,0),clara(),.03)
    for s in (-1,1): caja((.12,2.05,.3),(s*.98,0,.08),oscura(),.035); caja((2.05,.12,.3),(0,s*.98,.08),oscura(),.035)
    for x,y,l,d in [(-.45,.55,.95,'h'),(-.45,.2,.7,'v'),(.1,.0,1.0,'h'),(.55,.45,.9,'v'),(-.6,-.35,.65,'h'),(.05,-.62,.6,'v'),(.5,-.4,.75,'h'),(-.35,-.7,.45,'h')]: caja((l,.07,.18) if d=='h' else (.07,l,.18),(x,y,.13),madera(),.02)
    for x,y in ((-.75,.1),(.32,.35),(.75,-.72),(-.12,-.18)): cil(.1,.015,(x,y,.055),negro(),bev=.002); aro(.1,.012,(x,y,.06),laton())
    cil(.11,.016,(.75,.78,.055),color(VE),bev=.003); b=bola(.105,(0,.78,.155),acero()); suelta()
    def pose(k): f=2*pi*k/16; g.rotation_euler=R((17+4*cos(f),12*sin(f),-12)); b.location.x=-.16-.58*cos(f)
    return 16,pose
def eco():
    torno([(0,.02),(.86,.02),(.95,.1),(.98,.4),(.95,.7),(.86,.78),(0,.78)],color('#b23a3a'))
    for z in (.09,.72): aro(.95,.055,(0,0,z),laton())
    for k in range(10):
        t=2*pi*k/10; u=t+pi/10; tubo([(cos(t),sin(t),.7),(cos(u),sin(u),.11),(cos(t+pi/5),sin(t+pi/5),.7)],.017,papel())
    cil(.88,.04,(0,0,.8),papel(),bev=.02); CP=(AZ,RO,VE,AM); pad=[]
    for k,(i,c) in enumerate([(0,AZ),(1,RO),(3,VE),(2,AM)]):
        t=pi*(.75+k/2); pad.append((.42*cos(t),.42*sin(t))); x,y=pad[k]; cil(.27,.03,(x,y,.83),brilla(f'pad{k}',c,0),bev=.012); simbolo(i,.11,(x,y,.85),negro(),h=.02)
    palo=[]
    for s in (-1,1): g=grupo(); cil(.028,1.35,(0,0,.675),clara(),r2=.04); bola(.085,(0,0,0),clara(),(1,1,1.4)); suelta(); palo.append((g,s))
    golpe=((0,0,2),(1,2,6),(0,1,10),(1,3,14))   # (baqueta, color, fotograma): una y otra, los cuatro colores
    def pose(k):
        for i,(g,s) in enumerate(palo):
            (_,p,ka),(_,q,kb)=[h for h in golpe if h[0]==i]; m=(1-cos(pi*(k-ka)/8))/2; d=min(min((k-h)%16,(h-k)%16) for h in (ka,kb))
            punta=Vector((pad[p][0]*(1-m)+pad[q][0]*m,pad[p][1]*(1-m)+pad[q][1]*m,.94+(0,.3,.46,.52,.52)[min(d,4)])); g.location=punta; g.rotation_euler=(Vector((s*1.55,-.45,1.62))-punta).to_track_quat('Z','Y').to_euler()
        for _,p,h in golpe: brilla(f'pad{p}',CP[p],{0:2.6,1:1.1}.get((k-h)%16,0))
    return 16,pose
def mastermind():
    g=grupo((0,.05,0),(0,0,-14)); caja((1.75,1.0,.95),(0,0,.5),madera(),.04)
    for z in (.2,.5,.8): caja((1.77,1.02,.015),(0,0,z),oscura(),.004)
    prisma([(.52*cos(pi*k/16),.42*sin(pi*k/16)) for k in range(17)],1.77,(0,0,1.0),madera(),(90,0,90),.02)
    for x in (-.72,.72):
        prisma([(.55*cos(pi*k/16),.45*sin(pi*k/16)) for k in range(17)],.13,(x,0,1.0),laton(),(90,0,90),.015); caja((.13,1.06,.96),(x,0,.5),laton(),.015)
        for z in (.15,.85): cil(.035,.05,(x,-.54,z),hierro(),(90,0,0),.01)
    caja((1.2,.1,.44),(0,-.53,.62),negro(),.05); caja((1.28,.06,.52),(0,-.52,.62),laton(),.06); caja((.34,.08,.12),(0,-.52,1.02),laton(),.03); f=[]
    for k,(i,c) in enumerate([(4,NA),(0,AZ),(2,AM),(5,MO)]): h=grupo((-.42+k*.28,-.58,.62),(0,0,0),g); caja((.24,.09,.28),(0,-.02,0),color(c),.035); simbolo(i,.075,(0,-.075,0),negro(),(90,0,0),.02); f.append(h)
    suelta()
    def pose(k):   # 0 vacía · 1-8 entran de una en una · 9-12 tiembla: no era · 13 salen
        for i,h in enumerate(f): e=0 if k<1+2*i else 1.18 if k==1+2*i else 1; e=.55 if k==13 else e; h.scale=(max(e,.001),)*3; h.location.y=-.58-(.16 if k==1+2*i or k==13 else 0)
        m=(0,1,-1,.6,-.4)[k-8] if 9<=k<=12 else 0; g.rotation_euler=R((0,m*2.2,-14+m*3)); g.location.x=m*.05
    return 14,pose
def dudo():
    def dado(x,y,s,r,c,caras):
        grupo((x,y,s/2),(0,0,r)); caja((s,s,s),(0,0,0),color(c),s*.16); q=s*.25; PT={1:[(0,0)],2:[(-q,-q),(q,q)],3:[(-q,-q),(0,0),(q,q)],5:[(-q,-q),(q,q),(-q,q),(q,-q),(0,0)],6:[(-q,-q),(-q,0),(-q,q),(q,-q),(q,0),(q,q)]}
        for u,v in PT[caras[0]]: cil(s*.085,.012,(u,v,s/2),blanco(),bev=.002)
        for u,v in PT[caras[1]]: cil(s*.085,.012,(u,-s/2,v),blanco(),(90,0,0),.002)
        for u,v in PT[caras[2]]: cil(s*.085,.012,(s/2,u,v),blanco(),(0,90,0),.002)
        suelta()
    dado(-.27,-.16,.36,-12,'#c23b3b',(5,2,3)); dado(.2,-.27,.36,16,AZ,(6,3,1)); dado(-.12,.3,.36,30,AM,(1,5,2)); dado(.33,.17,.36,-22,VE,(3,6,5))
    e=1.3; g=grupo((0,.56*e,0)); grupo((0,-.56*e,.54*e),(180,0,0),g); P[0].scale=(e,)*3
    torno([(0,-.62),(.44,-.62),(.47,-.56),(.52,.45),(.56,.52),(.5,.54),(.45,.44),(.41,-.5),(0,-.52)],cuero()); aro(.535,.03,(0,0,.44),laton()); aro(.475,.025,(0,0,-.5),laton()); suelta()
    def pose(k): g.rotation_euler=R((-62*suave(k/6),0,0))
    return 7,pose
def banderas():
    cil(.42,.14,(0,.1,.07),oscura(),bev=.04); cil(.085,.75,(0,.1,.45),oscura(),bev=.02); cil(.15,.2,(0,.1,.82),laton(),bev=.03); G=[]
    for s,y in ((1,0),(-1,.14)):
        G.append((grupo((0,y,.84)),s)); P[0].scale=(.84,)*3; cil(.045,1.75,(0,0,.85),madera(),bev=.01); bola(.075,(0,0,1.76),laton()); N=10
        for k,c in ((0,'#d9433f'),(1,'#f5b82e')):
            vs=[(s*(.04+i/N*.78),-.07*sin(i/N*5.2+s)*i/N,.92+j/N*.74) for i in range(N+1) for j in range(N+1)]; fs=[]
            for i in range(N):
                for j in range(N):
                    q=[i*(N+1)+j,(i+1)*(N+1)+j,(i+1)*(N+1)+j+1,i*(N+1)+j+1]
                    if i+j<N-1: fs+=[q] if k==0 else []
                    elif i+j==N-1: fs+=[[q[0],q[1],q[3]]] if k==0 else [[q[1],q[2],q[3]]]
                    else: fs+=[q] if k==1 else []
            me=bpy.data.meshes.new('t'); me.from_pydata(vs,[],fs); o=bpy.data.objects.new('t',me); bpy.context.collection.objects.link(o); me.materials.append(color(c)); o.parent=P[0]; md=o.modifiers.new('g','SOLIDIFY'); md.thickness=.025
            for p in me.polygons: p.use_smooth=True
        suelta()
    poses=[(33,33),(82,33),(82,82),(8,82)]   # cuatro gestos de brazos, uno tras otro
    def pose(k):
        i,t=k//4,suave((k%4)/4); A,B=poses[i],poses[(i+1)%4]
        for (g,s),u,v in zip(G,A,B): g.rotation_euler=R((0,s*(u+(v-u)*t),0))
    return 16,pose
def partido():
    caja((2.0,.7,.12),(0,.12,.07),oscura(),.04); caja((1.7,.16,.12),(0,-.12,.17),madera(),.03); G=[]
    for s,c,t in ((-1,RO,'7 3'),(1,VE,'9 1')):
        G.append((grupo(),s)); z=[(.36,.6),(.44,.36),(.3,.14),(.44,-.1),(.3,-.34),(.38,-.6)]
        prisma([(-.42,-.6)]+[(u-.06,v) for u,v in z[::-1]]+[(-.42,.6)] if s<0 else [(.42,.6)]+[(u-.62,v) for u,v in z]+[(.42,-.6)],.14,(0,0,0),color(c),bev=.03); texto(t,.36,(.06*s,.02,.075),blanco(),(0,0,0),.02); suelta()
    def pose(k):
        t=(0,.2,.55,.9,1,1)[k]
        for g,s in G: g.location=(s*(.62-.335*t),0,.72+(.07 if k==4 else 0)); g.rotation_euler=R((68,0,-s*10*(1-t)))
    return 6,pose
def tres_llaves():
    grupo((0,.3,0)); caja((1.5,.5,1.35),(0,0,.7),hierro(),.09); caja((1.3,.08,1.15),(0,-.26,.7),pizarra(),.05); cofre=P[0]
    for x in (-.67,.67):
        for z in (.2,1.2): cil(.045,.05,(x,-.26,z),laton(),(90,0,0),.012)
    cil(.29,.1,(0,-.33,.76),acero(),(90,0,0),.03); C=(RO,AZ,VE)
    for i,x in enumerate((-.42,0,.42)): cil(.08,.06,(x,-.32,.26),brilla(f'luz{i}',C[i],0),(90,0,0),.015)
    rueda=grupo((0,-.4,.76),(0,0,0),cofre)
    for w in (0,60,120): caja((.05,.05,.46),(0,0,0),laton(),.02,(0,w,0))
    cil(.09,.12,(0,-.02,0),laton(),(90,0,0),.03); suelta(); L=[]
    for i,(p,r) in enumerate((((-.78,-.72,.07),-30),((.02,-.62,.07),8),((.84,-.66,.07),40))): antes=set(bpy.data.objects); llave(p,(0,0,r),laton(),color(C[i])); L.append((next(o for o in set(bpy.data.objects)-antes if o.type=='EMPTY'),p,r))
    def pose(k):   # 0 quietas · cada llave salta (3) y enciende su luz · 10 todas encendidas
        for i,(g,p,r) in enumerate(L):
            s=(0,.32,.4,.14)[k-3*i] if 1<=k-3*i<=3 else 0; g.location=(p[0],p[1],p[2]+s); g.rotation_euler=R((55*s,0,r)); brilla(f'luz{i}',C[i],2.4 if k>=2+3*i else 0)
        rueda.rotation_euler=R((0,20*min(max(k-1,0),9),0))
    return 11,pose
O=dict(laberinto=laberinto,eco=eco,mastermind=mastermind,dudo=dudo,banderas=banderas,partido=partido,tres_llaves=tres_llaves)
for q in QUE or O:
    q,_,solo=q.partition(':'); limpio(); peana(); n,pose=O[q]()
    for k in ([int(v) for v in solo.split(',')] if solo else range(n)):
        pose(k); bpy.context.scene.render.filepath=os.path.join(SAL,f'{q}_{k:02d}.png'); bpy.ops.render.render(write_still=True); print('HECHO',q,k,flush=True)
