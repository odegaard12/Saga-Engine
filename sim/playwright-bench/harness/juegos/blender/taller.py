"""Taller de los objetos 3D de los juegos (Blender 5.2, Cycles): luz, cámara, materiales y piezas. Lo usan los demás guiones de esta carpeta."""
import bpy,sys,math,random
from math import pi,sin,cos,radians as rd
from mathutils import Vector
RES,SPP=480,48
def limpio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=SPP; s.cycles.use_denoising=True; s.cycles.max_bounces=6
    s.render.threads_mode='FIXED'; s.render.threads=3; s.render.resolution_x=s.render.resolution_y=RES; s.render.film_transparent=True
    s.view_settings.view_transform='Khronos PBR Neutral'; s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value=(.62,.72,.88,1); bg.inputs[1].default_value=.55
    out=nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(bg.outputs[0],out.inputs[0])
    def area(loc,e,size,col):
        l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=size; l.color=col; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector((0,0,.7))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(o)
    area((-3.4,-3.2,5.2),420,2.2,(1,.93,.82)); area((4,-1.5,2.6),110,3,(.75,.86,1)); area((1.5,4,4),260,2.5,(1,.96,.9))
    c=bpy.data.cameras.new('c'); c.lens=88; o=bpy.data.objects.new('c',c); o.location=(0,-8.9,5.0); o.rotation_euler=(Vector((0,0,.70))-o.location).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(o); s.camera=o
    M.clear(); P[0]=None; global FU; FU=bpy.data.fonts.load('C:/Windows/Fonts/seguibl.ttf')
M={}
def mat(n,col,r=.5,m=0,emi=0,grano=0,trans=0,capa=0):
    if n in M: return M[n]
    x=bpy.data.materials.new(n); x.use_nodes=True; t=x.node_tree; b=next(k for k in t.nodes if k.type=='BSDF_PRINCIPLED')
    h=col.lstrip('#'); lin=[(lambda v:v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in (0,2,4)]
    b.inputs['Base Color'].default_value=(*lin,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=m
    if capa: b.inputs['Coat Weight'].default_value=capa; b.inputs['Coat Roughness'].default_value=.12
    if trans: b.inputs['Transmission Weight'].default_value=trans; b.inputs['IOR'].default_value=1.3
    if emi: b.inputs['Emission Color'].default_value=(*lin,1); b.inputs['Emission Strength'].default_value=emi
    if grano:
        tc=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1.2,9,9) if grano==1 else (14,14,14)
        no=t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=3; no.inputs['Detail'].default_value=7; no.inputs['Distortion'].default_value=1.2 if grano==1 else 0
        cr=t.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position=.34; cr.color_ramp.elements[1].position=.68
        cr.color_ramp.elements[0].color=(*[v*.52 for v in lin],1); cr.color_ramp.elements[1].color=(*[min(1,v*1.22) for v in lin],1)
        bu=t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.25; bu.inputs['Distance'].default_value=.02
        L=t.links.new; L(tc.outputs['Object'],mp.inputs[0]); L(mp.outputs[0],no.inputs['Vector']); L(no.outputs[0],cr.inputs[0]); L(cr.outputs[0],b.inputs['Base Color']); L(no.outputs[0],bu.inputs['Height']); L(bu.outputs[0],b.inputs['Normal'])
    M[n]=x; return x
madera=lambda:mat('madera','#a4683a',.55,grano=1,capa=.25); oscura=lambda:mat('oscura','#5d3722',.55,grano=1,capa=.25); clara=lambda:mat('clara','#d9b07a',.55,grano=1,capa=.2)
laton=lambda:mat('laton','#d8a24a',.24,1); hierro=lambda:mat('hierro','#4b5563',.38,.9); acero=lambda:mat('acero','#c3cbd4',.25,1); blanco=lambda:mat('blanco','#f1f3f5',.35,capa=.5)
pizarra=lambda:mat('pizarra','#26324a',.45,capa=.3); negro=lambda:mat('negro','#161b26',.4,capa=.3); cuero=lambda:mat('cuero','#8a4b2d',.6,grano=2); papel=lambda:mat('papel','#efe3c8',.85,grano=2)
color=lambda c:mat(c,c,.32,capa=.6); luz=lambda c,k=4:mat('l'+c,c,.4,emi=k)
AZ,RO,AM,VE,NA,MO='#22a7c4','#e0457b','#f2b417','#2fa866','#ee7a35','#7f63d9'
def fin(o,m,bev=0,liso=True,seg=3):
    o.data.materials.clear(); o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=rd(35); b.harden_normals=False
    if liso:
        for p in o.data.polygons: p.use_smooth=True
        w=o.modifiers.new('w','WEIGHTED_NORMAL'); w.keep_sharp=True
    if P[0]: o.parent=P[0]
    return o
P=[None]
def grupo(loc=(0,0,0),rot=(0,0,0),padre=None):
    o=bpy.data.objects.new('g',None); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=[rd(v) for v in rot]; o.parent=padre; P[0]=o; return o
def suelta(): P[0]=None
R=lambda r:[rd(v) for v in r]
def caja(s,loc,m,bev=.03,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=R(rot)); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return fin(o,m,min(bev,min(s)*.45))
def cil(r,h,loc,m,rot=(0,0,0),bev=.02,v=64,r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=loc,rotation=R(rot)); return fin(bpy.context.object,m,bev)
def bola(r,loc,m,esc=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=r,location=loc); o=bpy.context.object
    if esc: o.scale=esc
    return fin(o,m)
def aro(r,g,loc,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=g,major_segments=72,minor_segments=18,location=loc,rotation=R(rot)); return fin(bpy.context.object,m)
def torno(perf,m,loc=(0,0,0),n=64):
    v=[(r*cos(2*pi*k/n),r*sin(2*pi*k/n),z) for r,z in perf for k in range(n)]; f=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(perf)-1) for k in range(n)]
    me=bpy.data.meshes.new('t'); me.from_pydata(v,[],f); o=bpy.data.objects.new('t',me); bpy.context.scene.collection.objects.link(o); o.location=loc; return fin(o,m,.012)
def tubo(pts,g,m,cerrado=False):
    c=bpy.data.curves.new('c','CURVE'); c.dimensions='3D'; c.bevel_depth=g; c.bevel_resolution=6; s=c.splines.new('POLY'); s.points.add(len(pts)-1); s.use_cyclic_u=cerrado
    for q,p in zip(s.points,pts): q.co=(*p,1)
    o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o); c.materials.append(m); o.parent=P[0]; return o
def texto(t,tam,loc,m,rot=(90,0,0),ext=.012):
    c=bpy.data.curves.new('x','FONT'); c.body=t; c.size=tam; c.align_x='CENTER'; c.align_y='CENTER'; c.extrude=ext; c.bevel_depth=.004; c.font=FU
    o=bpy.data.objects.new('x',c); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=R(rot); c.materials.append(m); o.parent=P[0]; return o
def prisma(pts,h,loc,m,rot=(0,0,0),bev=.02):
    n=len(pts); v=[(x,y,-h/2) for x,y in pts]+[(x,y,h/2) for x,y in pts]; f=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    me=bpy.data.meshes.new('p'); me.from_pydata(v,[],f); o=bpy.data.objects.new('p',me); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=R(rot); return fin(o,m,bev,liso=False)
def simbolo(i,r,loc,m,rot=(0,0,0),h=.05):
    if i==0: return cil(r*.8,h,loc,m,rot,.01)
    if i==1: p=[(0,r),(r*.92,-r*.65),(-r*.92,-r*.65)]
    if i==2: p=[(-r*.75,-r*.75),(r*.75,-r*.75),(r*.75,r*.75),(-r*.75,r*.75)]
    if i==3: p=[(0,-r),(r,0),(0,r),(-r,0)]
    if i==4: p=[((r if k%2==0 else r*.45)*sin(k*pi/5),(r if k%2==0 else r*.45)*cos(k*pi/5)) for k in range(10)][::-1]
    if i==5: a,b=r*.32,r*.9; p=[(-a,-b),(a,-b),(a,-a),(b,-a),(b,a),(a,a),(a,b),(-a,b),(-a,a),(-b,a),(-b,-a),(-a,-a)]
    return prisma(p,h,loc,m,rot,.012)
def llave(loc,rot,m,c,k=1):
    g=grupo(loc,rot); g.scale=(k,)*3; aro(.17,.045,(0,0,0),m); cil(.09,.05,(0,0,0),c,bev=.01); cil(.04,.62,(0,-.47,0),m,(90,0,0)); caja((.16,.06,.05),(.09,-.7,0),m,.01); caja((.12,.06,.05),(.08,-.58,0),m,.01); suelta()
def peana():
    torno([(0,-.3),(1.62,-.3),(1.7,-.26),(1.7,-.12),(1.64,-.05)],pizarra()); aro(1.56,.085,(0,0,-.045),mat('aro','#f59e0b',.3,.15,capa=.7)); cil(1.5,.12,(0,0,-.06),blanco(),bev=.02,v=96)
