# python empaqueta.py Ch01 …: salida/crudo/<id>.glb -> salida/juego/<id>.glb: una malla por prenda, cuantizada, gestos dispersos y texturas WebP
import sys,json,struct,io,os,numpy as np
from PIL import Image
R=os.environ['SAGA_ROCKETBOX']+'/'; os.makedirs(R+'salida/juego',exist_ok=True)
ORDEN=['Body','BodyManos','Shirt','Pants','Shoes','Dentro','Extra','HairRaiz','Hair','Eyelashes']
LADO={'cabeza':(1024,82),'cabeza_nm':(512,80),'cabeza_r':(512,88),'cuerpo':(1024,82),'cuerpo_nm':(512,78),'pelo':(768,70)}
def sangra(i): # bajo lo transparente, el color de los mechones cercanos muy suavizado: sin halo en el borde y casi sin peso
    from scipy.ndimage import gaussian_filter as g, binary_dilation as d
    a=np.asarray(i,float); w=(a[...,3]>40).astype(float); r=a[...,:3].copy(); s=np.stack([g(r[...,k]*w,24) for k in range(3)],-1)/(g(w,24)[...,None]+1e-4); m=d(w>0,iterations=3); media=(r*w[...,None]).sum((0,1))/max(1,w.sum()); s=np.where(g(w,24)[...,None]>.002,s,media); r=np.where(m[...,None],r,s); al=np.where(a[...,3]<14,0,a[...,3]); return Image.fromarray(np.dstack([r,al]).clip(0,255).astype('uint8'),'RGBA')
def lee(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]; T={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    def acc(i):
        a=j['accessors'][i]; c=C[a['type']]; out=np.zeros((a['count'],c),T[a['componentType']])
        if 'bufferView' in a: v=j['bufferViews'][a['bufferView']]; out=np.frombuffer(B,T[a['componentType']],a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c).copy()
        if 'sparse' in a:
            s=a['sparse']; v=j['bufferViews'][s['indices']['bufferView']]; ix=np.frombuffer(B,T[s['indices']['componentType']],s['count'],v.get('byteOffset',0)+s['indices'].get('byteOffset',0)); v=j['bufferViews'][s['values']['bufferView']]; out[ix]=np.frombuffer(B,T[a['componentType']],s['count']*c,v.get('byteOffset',0)+s['values'].get('byteOffset',0)).reshape(-1,c)
        return out
    return j,acc
for ID in sys.argv[1:]:
    j,acc=lee(R+f'salida/crudo/{ID}.glb'); M=j['meshes'][0]; gestos=M['extras']['targetNames']; sk=j['skins'][0]; nodo=[n for n in j['nodes'] if 'mesh' in n][0]
    bin_=bytearray(); V=[]; A=[]
    def vista(d,stride=None,destino=None):
        while len(bin_)%4: bin_.append(0)
        v={'buffer':0,'byteOffset':len(bin_),'byteLength':len(d)}
        if stride: v['byteStride']=stride
        if destino: v['target']=destino
        bin_.extend(d); V.append(v); return len(V)-1
    P={j['materials'][p['material']]['name']:p for p in M['primitives']}; todo=np.concatenate([acc(p['attributes']['POSITION']) for p in P.values()]); lo=todo.min(0); c0=lo; esc=float((todo.max(0)-lo).max())/65535
    # las posiciones van en enteros de 16 bits: la escala y el origen se meten en las inversas de los huesos
    D=np.eye(4); D[:3,:3]*=esc; D[:3,3]=c0; ib=acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype('f8'); ib=np.diag([100,100,100,1.])@ib      # los huesos van en centímetros y la raíz girada 90°, como los del juego (así valen las animaciones y los agarres)
    ib=(ib@D).transpose(0,2,1).astype('<f4')
    A.append({'bufferView':vista(ib.tobytes()),'componentType':5126,'count':len(ib),'type':'MAT4'}); im=[]; tex=[]; idx={}
    def textura(n):
        if n in idx: return idx[n]
        L,q=LADO[n]; i=Image.open(R+f'salida/tex/{ID}/{n}.png'); i=i.convert('RGBA' if n=='pelo' else 'RGB'); i=i.resize((L,L),Image.LANCZOS) if i.width!=L else i; i=sangra(i) if n=='pelo' else i; o=io.BytesIO(); i.save(o,'WEBP',quality=q,method=6,exact=True,alpha_quality=75); im.append({'name':n,'mimeType':'image/webp','bufferView':vista(o.getvalue())}); tex.append({'sampler':0,'extensions':{'EXT_texture_webp':{'source':len(im)-1}}}); idx[n]=len(tex)-1; pesos[n]=len(o.getvalue())//1024; return idx[n]
    pesos={}; mats=[]; mi={}
    def material(p):
        t='cabeza' if p in('Body','HairRaiz') else 'pelo' if p in('Hair','Eyelashes') else 'cuerpo'
        if t in mi: return mi[t]
        m={'name':f'{ID}_'+{'cabeza':'piel','cuerpo':'body','pelo':'hair'}[t],'pbrMetallicRoughness':{'baseColorTexture':{'index':textura(t)},'metallicFactor':0,'roughnessFactor':.85}}
        if t=='pelo': m.update(alphaMode='MASK',alphaCutoff=.5,doubleSided=True)
        else: m['normalTexture']={'index':textura(t+'_nm')}
        if t=='cabeza': m['pbrMetallicRoughness'].update(metallicRoughnessTexture={'index':textura('cabeza_r')},roughnessFactor=1,metallicFactor=1); m['extras']={'mascara':True}
        mats.append(m); mi[t]=len(mats)-1; return mi[t]
    ms=[]; nodos=[]; tris=0; geo0=0
    for p in ORDEN:
        if p not in P: continue
        q=P[p]; a=q['attributes']; pos=acc(a['POSITION']); nor=acc(a['NORMAL']); uv=acc(a['TEXCOORD_0']); jo=acc(a['JOINTS_0']); we=acc(a['WEIGHTS_0']).astype('f8'); ix=acc(q['indices']).ravel().astype(int); n=len(pos)
        # orden de uso: comprime mejor y la tarjeta reaprovecha vértices
        _,pri=np.unique(ix,return_index=True); orden=ix[np.sort(pri)]; nuevo=np.full(n,-1); nuevo[orden]=np.arange(len(orden)); ix=nuevo[ix]; pos,nor,uv,jo,we=pos[orden],nor[orden],uv[orden],jo[orden],we[orden]; n=len(orden)
        w=np.round(we/we.sum(1,keepdims=True)*255).astype(int); w[np.arange(n),w.argmax(1)]+=255-w.sum(1); jo=np.where(w>0,jo,0).astype('u1')
        uvq=np.round(np.clip(uv,0,1)*65535).astype('<u2'); poq=np.round((pos-c0)/esc).astype('<u2'); noq=np.round(nor/np.linalg.norm(nor,axis=1,keepdims=True)*127).astype('i1'); pad=np.zeros((n,1))
        def ac(d,ct,ty,stride,**k): A.append(dict(bufferView=vista(d.tobytes(),stride,34962),componentType=ct,count=n,type=ty,**k)); return len(A)-1
        at={'POSITION':ac(np.c_[poq,pad.astype('<u2')].astype('<u2'),5123,'VEC3',8,min=poq.min(0).tolist(),max=poq.max(0).tolist()),'NORMAL':ac(np.c_[noq,pad.astype('i1')].astype('i1'),5120,'VEC3',4,normalized=True),'TEXCOORD_0':ac(uvq,5123,'VEC2',4,normalized=True),'JOINTS_0':ac(jo,5121,'VEC4',4),'WEIGHTS_0':ac(w.astype('u1'),5121,'VEC4',4,normalized=True)}
        A.append({'bufferView':vista(ix.astype('<u2').tobytes(),None,34963),'componentType':5123,'count':len(ix),'type':'SCALAR'}); pr={'attributes':at,'indices':len(A)-1,'material':material(p)}; me={'name':f'{ID}_{p}','primitives':[pr]}
        if p in('Body','Eyelashes'):      # solo la cara lleva gestos (y las pestañas, que van con el párpado); dispersos: nada más los vértices que se mueven
            tg=[]
            for t in q['targets']:
                d=np.round(acc(t['POSITION'])[orden]/esc).astype(int); k=np.nonzero(np.abs(d).max(1)>max(1,.00012/esc))[0]
                if not len(k): k=np.array([0])
                x=np.c_[d[k],np.zeros(len(k),int)].astype('<i2')[:,:3]; A.append({'componentType':5122,'count':n,'type':'VEC3','min':np.minimum(d[k].min(0),0).tolist(),'max':np.maximum(d[k].max(0),0).tolist(),'sparse':{'count':len(k),'indices':{'bufferView':vista(k.astype('<u2').tobytes()),'componentType':5123},'values':{'bufferView':vista(x.tobytes())}}}); tg.append({'POSITION':len(A)-1})
            pr['targets']=tg; me['extras']={'targetNames':gestos}; me['weights']=[0]*len(tg)
        ms.append(me); nodos.append({'name':me['name'],'mesh':len(ms)-1,'skin':0}); tris+=len(ix)//3
    # los nodos del esqueleto, tal cual; cada prenda cuelga de donde colgaba la malla
    N=[{k:v for k,v in x.items() if k not in('mesh','skin')} for x in j['nodes']]; im0=j['nodes'].index(nodo); base=len(N); N+=nodos
    for x in N[:base]:
        if im0 in x.get('children',[]): x['children']=[c for c in x['children'] if c!=im0]+list(range(base,len(N)))
    for i in sk['joints']:
        n=N[i]; n.pop('scale',None); n['translation']=[x*100 for x in n.get('translation',[0,0,0])]
        if n['name'].endswith('Hips'): x,y,z=n['translation']; n['translation']=[x,z,-y]; a,b,c,d=n.get('rotation',[0,0,0,1]); k=.5**.5; n['rotation']=[k*(a-d),k*(b+c),k*(c-b),k*(d+a)]
    raiz=[x for x in N if x['name']=='Armature'][0]; raiz.update(rotation=[.5**.5,0,0,.5**.5],scale=[.01]*3)
    es=j['scenes'][0]['nodes']
    if im0 in es: es=[c for c in es if c!=im0]+list(range(base,len(N)))
    N[im0]={'name':'vacio'}; 
    g={'asset':{'version':'2.0','copyright':'Microsoft Rocketbox (c) 2020 Microsoft, licencia MIT; adaptado para Saga'},'extensionsUsed':['KHR_mesh_quantization','EXT_texture_webp'],'extensionsRequired':['KHR_mesh_quantization','EXT_texture_webp'],'scene':0,'scenes':[{'nodes':es}],'nodes':N,'meshes':ms,'materials':mats,'textures':tex,'images':im,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'skins':[{'inverseBindMatrices':0,'joints':sk['joints'],**({'skeleton':sk['skeleton']} if 'skeleton' in sk else {})}],'accessors':A,'bufferViews':V,'buffers':[{'byteLength':len(bin_)}]}
    while len(bin_)%4: bin_.append(0)
    g['buffers'][0]['byteLength']=len(bin_); js=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode(); js+=b' '*(-len(js)%4); f=R+f'salida/juego/{ID}.glb'
    d=struct.pack('<III',0x46546C67,2,28+len(js)+len(bin_))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_); open(f,'wb').write(d); import gzip; print(ID,len(d)//1024,'KB, con gzip',len(gzip.compress(d,6))//1024,'KB; tris',tris,'texturas',pesos)
