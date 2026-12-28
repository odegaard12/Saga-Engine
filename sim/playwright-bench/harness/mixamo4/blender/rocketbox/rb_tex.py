# python rb_tex.py <id>=<carpeta> …: texturas de Rocketbox listas para el juego (párpado con piel, boca sin reflejos, ojos con brillo, pelo sin ribete)
import sys,os,glob,numpy as np; from PIL import Image; from scipy.ndimage import gaussian_filter as G,label,binary_dilation as dil,binary_fill_holes as rell,distance_transform_edt as edt,grey_closing
R=os.environ['SAGA_ROCKETBOX']+'/'
BARBA=set(); HOMBRES={'Ch01','Ch08','Ch23','Ch28','Ch31'}; PLANTILLA={'Ch08':('Ch01','Ch23','Ch31'),'Ch28':('Ch01','Ch23','Ch31'),'Ch21':('Ch02','Ch26','Ch37')}
def pelo_de(c,ID):
    L=c.shape[0]; q=L//512; a=c[::q,::q]; y,x=np.mgrid[:512,:512]/512; lum=a@[.3,.59,.11]
    F=np.stack([lum,a[...,0]-a[...,1],a[...,1]-a[...,2],np.sqrt(np.maximum(G(lum**2,2.5)-G(lum,2.5)**2,0))],-1); F=np.stack([G(F[...,i],.7) for i in range(4)],-1); vale=lum>.012
    dentro=((x-.5)/.155)**2+((y-.33)/.215)**2<1; cuello=(y>.42)&(y<.60)&(x>.12)&(x<.88)&~((abs(x-.5)<.16)&(y<.62) if ID in BARBA else np.zeros_like(x,bool)); arriba=(y<.30)&((x<.24)|(x>.76))&vale
    cara=(((x-.5)/.105)**2+((y-.36)/.10)**2<1)&(y>.33)&(y<.40)&(abs(x-.5)>.045); frente=(abs(x-.5)<.045)&(y>.19 if ID!='Ch21' else y>.4)&(y<.23 if ID!='Ch21' else y<.41); sk=cara|frente|(cuello&(y>.50)&(y<.56)&(abs(x-.5)<.3) if ID not in BARBA else cara|frente|((y>.52)&(y<.56)&(abs(x-.5)>.25)&(abs(x-.5)<.4)))
    def ll(s):
        X=F[s]; m=np.median(X,0); X=X[np.abs(X-m).sum(1)<np.quantile(np.abs(X-m).sum(1),.95)]; C=np.cov(X.T)+np.eye(4)*2e-4; d=F-X.mean(0); return -.5*np.einsum('...i,ij,...j->...',d,np.linalg.inv(C),d)-.5*np.log(np.linalg.det(C))
    p=1/(1+np.exp(-np.clip(ll(arriba)-ll(sk),-30,30)*.6)); p=np.where((lum<.05)&(y<.40)&((abs(x-.5)>.2)|(y<.19)),1,p); p=grey_closing(p,size=(5,5))
    oreja=((abs(x-.5)-.257)/.047)**2+((y-.35)/.08)**2<1; zona=(y<.5)&(vale|(y<.40))&~(oreja&(ID in('Ch26','Ch37')))&~((ID in HOMBRES)&(abs(x-.5)<.25)&(y>.31)); bajo=(y>.62)&(x>.36)&vale&(p>.5)                                       # abajo: la coleta y el moño, enteros
    ojos=(abs(y-.283)<.032)&(abs(x-.5)>.03)&(abs(x-.5)<.115); boca=((x-.5)/.065)**2+((y-.41)/.022)**2<1; nariz=((x-.5)/.04)**2+((y-.35)/.035)**2<1
    fuera=G((((ID=='Ch21')&(y<.262))|~(((x-.5)/.10)**2+((y-.335)/.12)**2<1)).astype(float),6)      # en mitad de la cara solo valen las cejas
    cejas=np.exp(-((y-.252)/.014)**2)*((abs(x-.5)>.02)&(abs(x-.5)<.125)); m=p*np.maximum(fuera,cejas*.5)*zona; m[ojos|boca|nariz]=0
    e,k=label(bajo); t=np.bincount(e.ravel()); t[0]=0; m=np.maximum(m,np.isin(e,np.nonzero(t>900)[0])*1.); return np.clip(G(m,.8)*1.15-.05,0,1)
g8=lambda a:Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
for arg in sys.argv[1:]:
    ID,D=arg.split('='); T=glob.glob(R+f'descargas/rocketbox/{D}/Textures/*.tga'); f=lambda s:(lambda i:i.resize((1024,1024),Image.LANCZOS) if s.startswith('head') else i)(Image.open([x for x in T if x.endswith(s)][0]).convert('RGBA' if s.startswith('opac') else 'RGB')); o=R+f'salida/tex/{ID}/'; os.makedirs(o,exist_ok=True)
    c=np.asarray(f('head_color.tga').convert('RGB'),float)/255; L=c.shape[0]; sp=np.asarray(f('head_specular.tga').convert('L'),float)/255; y,x=np.mgrid[:L,:L]/L
    # párpados: el hueco oscuro pintado en la foto se rellena con la piel de alrededor y se le deja la línea de pestañas abajo
    MM=[]; n=0; M=np.zeros((L,L),bool)
    for lado in(0,1):
        caja=(x>(.385 if lado==0 else .515))&(x<(.485 if lado==0 else .615))&(y>.235)&(y<.33); lum=c@[.3,.59,.11]; sat=1-c.min(-1)/np.maximum(c.max(-1),.01); cand=caja&(((lum<np.quantile(lum[caja],.02)+.09)|(sat>.56))&(lum<.42)); e,k=label(cand)
        if not k: continue
        t=np.bincount(e.ravel())[1:]; m=rell(e==1+t.argmax()); m=G(m.astype(float),L/340)>.42; m=dil(m,iterations=max(2,L//500)); m=np.mean([np.load(R+f'salida/tex/{k}/M.npy')[lado] for k in PLANTILLA[ID]],0)>.5 if ID in PLANTILLA else m; MM.append(m); M|=m; n+=int(m.sum()); w=(~dil(m,iterations=L//250)&dil(m,iterations=L//40)).astype(float); piel=np.stack([G(c[...,i]*w,L/70)/np.maximum(G(w,L/70),1e-6) for i in range(3)],-1)
        ys,xs=np.nonzero(m); alto=np.zeros((L,L)); inf=np.full(L,-1); 
        for X in np.unique(xs): inf[X]=ys[xs==X].max()
        ok=inf>=0; inf=np.where(ok,G(np.where(ok,inf,0).astype(float),(L/110))/np.maximum(G(ok.astype(float),L/110),1e-6),-1)
        d=np.where(m,inf[None,:]-np.arange(L)[:,None],0).clip(0); h=max(1,(ys.max()-ys.min())); som=1-.16*np.clip(1-(d/h),0,1)-.10*np.clip(d/h,0,1); pest=np.exp(-(d/(L/420))**2)*m
        r=np.random.default_rng(3).normal(size=(L,L)); r=G(r,1.2); r/=r.std(); q=np.clip(piel*1.34,0,.93)*som[...,None]*(1+.018*r[...,None])*(1-.6*pest[...,None]); a=np.clip(G(m.astype(float),L/900),0,1)[...,None]; c=c*(1-a)+q*a
    boca=(x<.175)&((y>.66)|((y>.59)&(x<.1))); ojo=(x>.19)&(x<.36)&(y>.83); c=np.where(boca[...,None],c*np.array([.8,.72,.72]),c); me=np.where(boca&(G(c@[.3,.59,.11],3)<.27),.9,0); np.save(o+'M.npy',np.array(MM)); print(ID,L,'parpado px',n)
    g8(c*.94).resize((1024,1024),Image.LANCZOS).save(o+'cabeza.png'); ro=np.clip(.80-.45*sp,.42,.85); ro=np.where(boca,1,ro); ro=np.where(ojo,.10,ro); mk=np.asarray(Image.fromarray((pelo_de(c,ID)*255).astype('uint8')).resize((L,L),Image.BILINEAR),float)/255; ro=np.where(mk>.5,np.maximum(ro,.72),ro); a=np.stack([mk,ro,me],-1); g8(a).resize((512,512),Image.LANCZOS).save(o+'cabeza_r.png')
    nm=np.asarray(f('head_normal.tga').convert('RGB'),float)/255; a=np.clip(G(M.astype(float),L/500),0,1)[...,None]; g8(nm*(1-a)+np.array([.5,.5,1])*a).resize((1024,1024),Image.LANCZOS).save(o+'cabeza_nm.png'); g8(np.asarray(f('body_color.tga').convert('RGB'),float)/255*.95).resize((1024,1024),Image.LANCZOS).save(o+'cuerpo.png'); f('body_normal.tga').convert('RGB').resize((512,512),Image.LANCZOS).save(o+'cuerpo_nm.png')
    if not [x for x in T if x.endswith('opacity_color.tga')]: continue
    p=np.asarray(f('opacity_color.tga').convert('RGBA').resize((1024,1024),Image.LANCZOS)).copy(); i=edt(p[...,3]<150,return_distances=False,return_indices=True); p[...,:3]=p[...,:3][tuple(i)]; Image.merge('RGBA',[Image.fromarray(p[...,k]) for k in range(4)]).save(o+'pelo.png')
