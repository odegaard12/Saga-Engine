# python hold_ligero.py Ch01 …: salida/agarres_crudo/hold_<id>.glb (Blender) + el agarre de antes (árbol de nodos) -> salida/agarres/hold_<id>.glb
# Los objetos no llevan geometría (van una vez en objetos-mano.glb): solo su sitio en la mano, los giros de brazo y dedos y el tubo de la gaita.
import sys,json,struct,os,re,glob,gzip,numpy as np
R=os.environ['SAGA_ROCKETBOX']+'/'; os.makedirs(R+'salida/agarres',exist_ok=True)
T={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def lee(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]
    def acc(i): a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; c=C[a['type']]; t=np.dtype(T[a['componentType']]); o=v.get('byteOffset',0)+a.get('byteOffset',0); s=v.get('byteStride',0) or t.itemsize*c; return np.stack([np.frombuffer(B,t,c,o+k*s) for k in range(a['count'])])
    return j,acc
lado=lambda S:re.compile('^mixamorig:'+S+'(Shoulder|Arm|ForeArm|Hand|Hand(Thumb|Index|Middle|Ring|Pinky)[123])$')
CUBRE=dict(bordon=[lado('Right')],paraguas=[lado('Right')],cesta=[lado('Left')],gaita=[lado('Left'),lado('Right'),re.compile('^mixamorig:(Neck|Head)$')])
def menos(t,q,tol=2e-4): # quita los fotogramas que salen solos al interpolar
    k=[0]; i=0
    while i<len(t)-1:
        j=len(t)-1
        while j>i+1:
            u=((t[i+1:j]-t[i])/(t[j]-t[i]))[:,None]; m=q[i]*(1-u)+q[j]*u; m/=np.linalg.norm(m,axis=1,keepdims=True)
            if np.abs(m-q[i+1:j]).max()<tol: break
            j-=1
        k.append(j); i=j
    return np.array(k)
for ID in sys.argv[1:]:
    v,_=lee(glob.glob(R+f'copia_actuales/hold-{ID}.*.glb')[0]); n,acc=lee(R+f'salida/agarres_crudo/hold_{ID}.glb'); por={x['name']:x for x in n['nodes']}; bin_=bytearray(); V=[]; A=[]
    def pon(d,ct,ty,**k):
        while len(bin_)%4: bin_.append(0)
        V.append({'buffer':0,'byteOffset':len(bin_),'byteLength':d.nbytes}); bin_.extend(d.tobytes()); A.append(dict(bufferView=len(V)-1,componentType=ct,count=len(d),type=ty,**k)); return len(A)-1
    N=[]; faltan=[]
    for x in v['nodes']:
        x=dict(x); y=por.get(x.get('name'))
        if y is None: faltan.append(x.get('name'))
        elif x['name']=='mouthpiece': b=n['accessors'][n['meshes'][y['mesh']]['primitives'][0]['attributes']['POSITION']]; x['translation']=[(p+q)/2 for p,q in zip(b['min'],b['max'])]      # al final del tubo, que en cada uno mide lo suyo
        elif not x.get('extras',{}).get('malla'):     # huesos y raíces de los objetos
            for k in('translation','rotation','scale'):
                x.pop(k,None)
                if k in y: x[k]=y[k]
        N.append(x)
    i=[k for k,x in enumerate(N) if x.get('name')=='pipe'][0]; m=v['meshes'][N[i]['mesh']]; q=n['meshes'][por['pipe']['mesh']]['primitives'][0]; a=q['attributes']; pos,nor=acc(a['POSITION']),acc(a['NORMAL']); at={'POSITION':pon(pos.astype('<f4'),5126,'VEC3',min=pos.min(0).tolist(),max=pos.max(0).tolist()),'NORMAL':pon(nor.astype('<f4'),5126,'VEC3')}
    if 'TEXCOORD_0' in a: at['TEXCOORD_0']=pon(acc(a['TEXCOORD_0']).astype('<f4'),5126,'VEC2')
    pr={k:x for k,x in m['primitives'][0].items() if k not in('attributes','indices')}; pr.update(attributes=at,indices=pon(acc(q['indices']).ravel().astype('<u2'),5123,'SCALAR')); m=dict(m,primitives=[pr])
    AN=[]; idx={x.get('name'):k for k,x in enumerate(N)}; mem={}
    for an in n['animations']:
        ob=an['name'].split('_')[1]; S=[];H=[]
        for c in an['channels']:
            h=n['nodes'][c['target']['node']]['name']
            if c['target']['path']!='rotation' or not any(r.match(h) for r in CUBRE[ob]): continue
            s=an['samplers'][c['sampler']]; t=acc(s['input']).ravel().astype('f8'); g=acc(s['output']).astype('f8')
            for k in range(1,len(g)):
                if g[k]@g[k-1]<0: g[k]*=-1
            k=menos(t,g); tt=t[k].astype('<f4'); cl=tt.tobytes()
            if cl not in mem: mem[cl]=pon(tt,5126,'SCALAR',min=[float(tt.min())],max=[float(tt.max())])
            S.append({'input':mem[cl],'output':pon(np.round(g[k]*32767).astype('<i2'),5122,'VEC4',normalized=True)}); H.append({'sampler':len(S)-1,'target':{'node':idx[h],'path':'rotation'}})
        AN.append({'name':an['name'],'channels':H,'samplers':S})
    while len(bin_)%4: bin_.append(0)
    g={'asset':{'version':'2.0'},'scene':v.get('scene',0),'scenes':v['scenes'],'nodes':N,'meshes':[m],'accessors':A,'bufferViews':V,'buffers':[{'byteLength':len(bin_)}],'animations':AN}
    js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4); d=struct.pack('<III',0x46546C67,2,28+len(js)+len(bin_))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_)
    open(R+f'salida/agarres/hold_{ID}.glb','wb').write(d); print(ID,len(d)//1024,'KB, con gzip',len(gzip.compress(d))//1024,'KB;',len(AN),'clips; canales',sum(len(x['channels']) for x in AN),'antes',sum(len(x['channels']) for x in v['animations']),'nodos sin pareja',faltan)
