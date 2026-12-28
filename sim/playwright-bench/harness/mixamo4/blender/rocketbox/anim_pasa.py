# blender -b --factory-startup --python anim_pasa.py -- <clip> … : movimiento de Rocketbox -> giros locales del esqueleto del juego (salida/anim/<clip>.npz)
# R(t) = X⁻¹ · W(t)·Wreposo⁻¹·C⁻¹ · X·g   (W: giro del hueso de origen; C: lo que se giró ese hueso al poner el cuerpo en la T del juego; g: el giro del juego en su T)
import bpy,sys,glob,os,numpy as np
R=os.environ['SAGA_ROCKETBOX']+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Quaternion,Matrix,Vector
import pose
pose.ALZA.clear(); os.makedirs(R+'salida/anim',exist_ok=True)
H={'Hips':('Pelvis',None),'Spine':('Spine','Hips'),'Spine1':('Spine1','Spine'),'Spine2':('Spine2','Spine1'),'Neck':('Neck','Spine2'),'Head':('Head','Neck')}
for a,l in (('L','Left'),('R','Right')):
    H.update({l+'Shoulder':(a+' Clavicle','Spine2'),l+'Arm':(a+' UpperArm',l+'Shoulder'),l+'ForeArm':(a+' Forearm',l+'Arm'),l+'Hand':(a+' Hand',l+'ForeArm'),l+'UpLeg':(a+' Thigh','Hips'),l+'Leg':(a+' Calf',l+'UpLeg'),l+'Foot':(a+' Foot',l+'Leg'),l+'ToeBase':(a+' Toe0',l+'Foot')})
    for i,d in enumerate(('Thumb','Index','Middle','Ring','Pinky')):
        for j in range(3): H[f'{l}Hand{d}{j+1}']=(f'{a} Finger{i}'+(str(j) if j else ''),f'{l}Hand' if j==0 else f'{l}Hand{d}{j}')
X,X_=pose.X,pose.X_; REF={}
def referencia(s):
    if s in REF: return REF[s]
    bpy.ops.wm.read_factory_settings(use_empty=True); D=R+'descargas/rocketbox/'+{'m':'Male_Adult_05','f':'Female_Adult_01'}[s]
    bpy.ops.import_scene.fbx(filepath=glob.glob(D+'/Export/*_facial.fbx')[0],use_anim=False); A=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; MA=A.matrix_world
    P={b.name:MA@b.head_local for b in A.data.bones}; tip=P['Bip01 L Toe0']-P['Bip01 L Foot']; gz=Quaternion() if tip.y<0 else Quaternion((0,0,1),3.14159265)
    ar=bpy.data.armatures.new('Armature'); arm=bpy.data.objects.new('Armature',ar); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
    for k,(b,_) in H.items(): e=ar.edit_bones.new('mixamorig:'+k); e.head=gz@P['Bip01 '+b]; e.tail=e.head+Vector((0,0,.05))
    for k,(_,p) in H.items():
        if p: ar.edit_bones['mixamorig:'+k].parent=ar.edit_bones['mixamorig:'+p]
    bpy.ops.object.mode_set(mode='OBJECT'); W=pose.mundos(arm,None)
    r={k:(gz@(MA@A.data.bones['Bip01 '+b].matrix_local).to_quaternion(),W['mixamorig:'+k]@ar.bones['mixamorig:'+k].matrix_local.to_quaternion().inverted()) for k,(b,_) in H.items()}
    REF[s]=(r,(gz@P['Bip01 Pelvis']).z,gz); return REF[s]
for n in sys.argv[sys.argv.index('--')+1:]:
    r,zp,_=referencia(n[0]); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=glob.glob(R+f'descargas/rocketbox_anim/{n}/*.fbx')[0])
    A=[o for o in bpy.data.objects if o.type=='ARMATURE' and 'Bip01 Pelvis' in o.data.bones][0]; sc=bpy.context.scene; f1=int(max(a.frame_range[1] for a in bpy.data.actions)); Q=[]; hp=[]; prev=None
    inv={k:(w.inverted()@c.inverted()) for k,(w,c) in r.items()}; g={k:X@Quaternion((v[3],v[0],v[1],v[2])) for k in H for v in [pose.J['reposo']['mixamorig:'+k]['q']]}
    for f in range(1,f1+1):
        sc.frame_set(f); M=A.matrix_world; W={}
        for k,(b,_) in H.items(): W[k]=X_@((M@A.pose.bones['Bip01 '+b].matrix).to_quaternion()@r[k][0].inverted()@r[k][1].inverted()@g[k])
        Q.append([tuple(W[p].inverted()@W[k] if p else W[k]) for k,(_,p) in H.items()]); h=(M@A.pose.bones['Bip01 Pelvis'].matrix).translation; hp.append((h.x,h.z,-h.y))
    Q=np.array(Q,'f4')[...,[1,2,3,0]]
    for t in range(1,len(Q)): s=np.sign((Q[t]*Q[t-1]).sum(-1)); s[s==0]=1; Q[t]*=s[:,None]
    np.savez(R+f'salida/anim/{n}.npz',q=Q,h=np.array(hp,'f4'),zp=zp,huesos=np.array(list(H))); print('OK',n,Q.shape,'cadera',np.round(np.ptp(np.array(hp),0),3))
