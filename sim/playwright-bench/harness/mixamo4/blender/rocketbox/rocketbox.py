# blender -b --factory-startup --python rocketbox.py -- <id>=<carpeta de Rocketbox> …  -> salida/glb/<id>.glb con el esqueleto EXACTO del juego y gestos de cara
import bpy,sys,os,glob,numpy as np
R=os.environ['SAGA_ROCKETBOX']+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Quaternion,Matrix,Vector
import pose
os.makedirs(R+'salida/crudo',exist_ok=True)
pose.ALZA.clear()
H={'Hips':('Pelvis',None),'Spine':('Spine','Hips'),'Spine1':('Spine1','Spine'),'Spine2':('Spine2','Spine1'),'Neck':('Neck','Spine2'),'Head':('Head','Neck')}
for a,l in (('L','Left'),('R','Right')):
    H.update({l+'Shoulder':(a+' Clavicle','Spine2'),l+'Arm':(a+' UpperArm',l+'Shoulder'),l+'ForeArm':(a+' Forearm',l+'Arm'),l+'Hand':(a+' Hand',l+'ForeArm'),l+'UpLeg':(a+' Thigh','Hips'),l+'Leg':(a+' Calf',l+'UpLeg'),l+'Foot':(a+' Foot',l+'Leg'),l+'ToeBase':(a+' Toe0',l+'Foot')})
    for i,d in enumerate(('Thumb','Index','Middle','Ring','Pinky')):
        for j in range(3): H[f'{l}Hand{d}{j+1}']=(f'{a} Finger{i}'+(str(j) if j else ''),f'{l}Hand' if j==0 else f'{l}Hand{d}{j}')
REPOSO={'AU_12':.42,'AK_03':.22,'AK_19':.1,'AK_20':.1}      # la cara nunca en blanco: una pizca de sonrisa
# gestos que se quedan, sumando los de la biblioteca (nombres de ARKit y visemas)
G={'parpadeo':{'AK_09':1,'AK_10':1},'sonrisa':{'AU_12':.8,'AU_06':.6,'AU_25':.4},'risa':{'HB_07':1,'AU_06':.7,'AU_12':.3},'cejas':{'AK_03':.8,'AK_04':.8,'AK_05':.8,'AK_21':.25,'AK_22':.25},
   'enfado':{'AK_01':.9,'AK_02':.9,'AK_30':.5,'AK_31':.5,'AK_50':.35,'AK_51':.35},'sorpresa':{'AK_03':.9,'AK_04':.9,'AK_05':.9,'AK_21':.7,'AK_22':.7,'AK_25':.4},'boca_a':{'AA_VI_10':1},'boca_o':{'AA_VI_13':1},'boca_m':{'AA_VI_01':1},
   'boca_e':{'AA_VI_11':1},'boca_f':{'AA_VI_02':1},'boca_u':{'AA_VI_14':1},'guino':{'AK_09':1,'AU_12':.25,'AK_20':.35},'mejillas':{'AU_06':.8,'AK_20':.35,'AK_21':.35},'pena':{'AK_03':.9,'AK_30':.5,'AK_31':.5,'AK_01':.25,'AK_02':.25},'morros':{'AK_38':.8,'AK_32':.35},'labio':{'AK_46':.35,'AK_47':.35,'AK_36':.5},
   'mira_arr':{'AK_17':.7,'AK_18':.7},'mira_abj':{'AK_11':.7,'AK_12':.7},'mira_izq':{'AK_15':.8,'AK_14':.8},'mira_der':{'AK_13':.8,'AK_16':.8}}
if os.environ.get('CRUDO'): G={k:{k:1} for k in os.environ['CRUDO'].split(',')}      # para mirar gestos sueltos
for arg in sys.argv[sys.argv.index('--')+1:]:
    ID,D=arg.split('='); D=R+'descargas/rocketbox/'+D; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=glob.glob(D+'/Export/*_facial.fbx')[0],use_anim=False)
    A=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; o=[o for o in bpy.data.objects if o.type=='MESH'][0]; me=o.data; n=len(me.vertices); MA=A.matrix_world; MO=o.matrix_world.copy()
    P={b.name:MA@b.head_local for b in A.data.bones}; tip=P['Bip01 L Toe0']-P['Bip01 L Foot']; giro=Matrix.Identity(4) if tip.y<0 else Matrix.Rotation(3.14159265,4,'Z'); P={k:giro@v for k,v in P.items()}; print('MIRA',[round(x,3) for x in tip],'izq x',round(P['Bip01 L Hand'].x,2))
    suelo=min((giro@MO@v.co).z for v in me.vertices); B=giro@MO
    # esqueleto nuevo, con los nombres y la jerarquía del juego
    ar=bpy.data.armatures.new('Armature'); arm=bpy.data.objects.new('Armature',ar); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
    for k,(b,_) in H.items(): e=ar.edit_bones.new('mixamorig:'+k); e.head=P['Bip01 '+b]; e.tail=e.head+Vector((0,0,.05))
    for k,(_,p) in H.items():
        if p: ar.edit_bones['mixamorig:'+k].parent=ar.edit_bones['mixamorig:'+p]
    bpy.ops.object.mode_set(mode='OBJECT'); pose.posar(arm,None)
    # pesos: los huesos de la cara pasan a la cabeza, porque los gestos van como formas
    al={'Bip01 '+b:k for k,(b,_) in H.items()}; nom=list(H); W=np.zeros((n,len(nom)),'f8'); gr=[al.get(g.name,'Hips' if g.name in('Bip01','Bip01 Footsteps') else 'Head') for g in o.vertex_groups]
    for v in me.vertices:
        for g in v.groups: W[v.index,nom.index(gr[g.group])]+=g.weight
    top=np.argsort(-W,1)[:,4:]; np.put_along_axis(W,top,0,1); s=W.sum(1); print('sin peso',int((s<1e-6).sum())); W[s<1e-6,nom.index('Hips')]=1; W/=W.sum(1,keepdims=True)
    K=np.stack([np.array(arm.pose.bones['mixamorig:'+k].matrix@arm.data.bones['mixamorig:'+k].matrix_local.inverted()) for k in nom]); S=np.einsum('vk,kij->vij',W,K); b3=np.array(B)[:3,:3]; b1=np.array(B)[:3,3]
    def lee(k): a=np.empty(n*3,'f4'); k.data.foreach_get('co',a); return a.reshape(-1,3).astype('f8')@b3.T
    kb=me.shape_keys.key_blocks; base=lee(kb[0]); cero=base.copy(); base=base+sum(p*(lee([x for x in kb if x.name.startswith(c+'_')][0])-cero) for c,p in REPOSO.items()); q=base+b1; nueva=np.einsum('vij,vj->vi',S[:,:3,:3],q)+S[:,:3,3]; formas={}
    for g,d in G.items():
        t=np.zeros_like(base)
        for c,p in d.items(): t+=p*(lee([x for x in kb if x.name.startswith(c+'_')][0])-cero)
        formas[g]=np.einsum('vij,vj->vi',S[:,:3,:3],t); print('  gesto',g,'mueve',round(float(np.linalg.norm(t,axis=1).max())*1000,1),'mm')
    nc=np.empty(len(me.loops)*3,'f4'); me.corner_normals.foreach_get('vector',nc); li=np.empty(len(me.loops),'i4'); me.loops.foreach_get('vertex_index',li); nn=np.einsum('lij,lj->li',S[li][:,:3,:3],nc.reshape(-1,3)@(b3/np.linalg.norm(b3[:,0])).T); nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9
    if 'parpadeo' in formas:      # el párpado va plegado: se ilumina con las normales que tiene al cerrarse, si no sale negro al parpadear
        ce=nueva+formas['parpadeo']; me.calc_loop_triangles(); tr=np.array([t.vertices for t in me.loop_triangles]); fn=np.cross(ce[tr[:,1]]-ce[tr[:,0]],ce[tr[:,2]]-ce[tr[:,0]]); vn=np.zeros_like(ce)
        for j in range(3): np.add.at(vn,tr[:,j],fn)
        vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; d=np.linalg.norm(formas['parpadeo'],axis=1); w=np.clip((d/d.max()-.08)/.2,0,1)[li][:,None]; nn=nn*(1-w)+vn[li]*w; nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9
    o.shape_key_clear(); o.modifiers.clear(); o.parent=None; o.matrix_world=Matrix.Identity(4); me.vertices.foreach_set('co',nueva.astype('f4').ravel()); me.update()
    for p in me.polygons: p.use_smooth=True
    me.normals_split_custom_set(nn.tolist()); o.shape_key_add(name='Basis',from_mix=False)
    for g,t in formas.items(): k=o.shape_key_add(name=g,from_mix=False); k.data.foreach_set('co',(nueva+t).astype('f4').ravel())
    o.vertex_groups.clear()
    for j,k in enumerate(nom):
        g=o.vertex_groups.new(name='mixamorig:'+k)
        for v in np.nonzero(W[:,j]>1e-4)[0]: g.add([int(v)],float(W[v,j]),'REPLACE')
    # la T del juego pasa a ser el reposo, con sus mismos ejes
    bpy.context.view_layer.objects.active=arm; bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='EDIT')
    for b in ar.edit_bones: v=pose.J['reposo'][b.name]['q']; h=b.head.copy(); b.use_connect=False; b.matrix=Matrix.Translation(h)@(pose.X@Quaternion((v[3],v[0],v[1],v[2]))).to_matrix().to_4x4(); b.length=.05
    bpy.ops.object.mode_set(mode='OBJECT'); o.name=ID
    def img(n,color=True):
        i=bpy.data.images.load(R+f'salida/tex/{ID}/{n}.png')
        if not color: i.colorspace_settings.name='Non-Color'
        return i
    me.calc_loop_triangles(); lab=np.load(R+f'salida/partes/{ID}.npy'); viejos=[m.name.split('_',1)[1][:4] for m in me.materials]; cara=np.zeros(len(me.polygons),int)      # una prenda, un material: el empaquetador hace de cada uno una malla
    for t,q in zip(me.loop_triangles,lab): cara[t.polygon_index]=q
    PARTES=['Body','HairRaiz','BodyManos','Shirt','Pants','Shoes','Dentro','Extra','Hair','Eyelashes']; me.materials.clear(); im={}
    for q in PARTES:
        n='cabeza' if q in('Body','HairRaiz') else 'pelo' if q in('Hair','Eyelashes') else 'cuerpo'; m=bpy.data.materials.new(q); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; x=t.nodes.new('ShaderNodeTexImage')
        if not os.path.exists(R+f'salida/tex/{ID}/{n}.png'): me.materials.append(m); continue
        im.setdefault(n,img(n)); x.image=im[n]; t.links.new(x.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.85; me.materials.append(m)
    me.polygons.foreach_set('material_index',cara.astype('i4')); me.update()
    g=o.modifiers.new('a','ARMATURE'); g.object=arm; o.parent=arm; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); arm.select_set(True)
    bpy.ops.export_scene.gltf(filepath=R+f'salida/crudo/{ID}.glb',use_selection=True,export_image_format='NONE',export_animations=False,export_morph=True,export_morph_normal=False,export_yup=True); print('GLB',ID,os.path.getsize(R+f'salida/crudo/{ID}.glb')//1024,'KB','tris',sum(len(p.vertices)-2 for p in me.polygons),'alto',round(float(np.ptp(nueva[:,2])),2))
