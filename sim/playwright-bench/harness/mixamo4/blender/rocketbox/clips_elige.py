# python clips_elige.py : trozos elegidos de los movimientos grabados -> salida/anim/clips.json {clip:{hueso:{t,q}}}
import numpy as np,json
import os; R=os.environ['SAGA_ROCKETBOX']+'/salida/anim/'
def lee(n): z=np.load(R+n+'.npz'); return z['q'].astype('f8'),[str(x) for x in z['huesos']],z['h'].astype('f8'),float(z['zp'])
def mul(a,b): x,y,z,w=np.moveaxis(a,-1,0); X,Y,Z,W=np.moveaxis(b,-1,0); return np.stack([w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z],-1)
conj=lambda q:q*np.array([-1,-1,-1,1.])
def pot(q,k): w=np.clip(q[...,3:],-1,1); s=np.where(w<0,-1,1); a=np.arccos(np.clip(w*s,-1,1)); n=np.linalg.norm(q[...,:3],axis=-1,keepdims=True)+1e-12; return np.concatenate([q[...,:3]*s/n*np.sin(a*k),np.cos(a*k)],-1)
def menos(t,q,tol):
    k=[0]; i=0
    while i<len(t)-1:
        j=min(len(t)-1,i+24)
        while j>i+1:
            u=((t[i+1:j]-t[i])/(t[j]-t[i]))[:,None]; m=q[i]*(1-u)+q[j]*u; m/=np.linalg.norm(m,axis=1,keepdims=True)
            if np.abs(m-q[i+1:j]).max()<tol: break
            j-=1
        k.append(j); i=j
    return np.array(k)
G={ # clip: [movimiento, desde, hasta (s)]
 # 01/01: hablar con las manos cerca del cuerpo (alcance < 0,4 m: el compañero está a 0,96).
 'ge__hablar@m':('m_gestic_talk_neutral_01',6.4,10.1),'ge__hablar@f':('f_gestic_talk_neutral_01',9.6,13.3),
 'ge__salute@m':('m_wave_01',.15,2.5),'ge__salute@f':('f_wave_01',.35,3.0),'ge__clapping@m':('m_claphands_01',.35,4.7),'ge__clapping@f':('f_claphands_01',1.0,5.0),
 'ge__pensar@m':('m_gestic_thoughtful_01',.6,5.4),'ge__pensar@f':('f_gestic_thoughtful_01',.75,6.0),'ge__dismissing_gesture':('m_gestic_presentation_right_01',7.3,10.9),
 'ge__being_cocky@m':('m_gestic_talk_neutral_01',24.2,27.0),'ge__being_cocky@f':('f_gestic_talk_neutral_01',16.2,18.7),'ge__festejo@m':('m_cheer_04',.3,4.5),'ge__festejo@f':('f_wave_02',.75,3.5)}
# la espalda se rehace sobre la cadera del reposo del juego (el gesto no mueve la cadera) y la cabeza queda como en reposo: mirarA le suma luego lo suyo
_c=.7071067811865476; _I={k:np.array(v) for k,v in json.load(open(R+'idle.json')).items()}; HI=mul(np.array([_c,0,0,_c]),_I['Hips'])
def rot(q,v): u=q[...,:3]; w=q[...,3:]; t=2*np.cross(u,v); return v+w*t+np.cross(u,t)
def eje(e,g): g=np.radians(np.asarray(g,float))/2; return np.concatenate([np.array(e,float)*np.sin(g)[...,None],np.cos(g)[...,None]],-1)
def aplomo(q,H,c):
    q=q.copy(); ix=[H.index(k) for k in('Hips','Spine','Spine1','Spine2','Neck','Head')]; W=q[:,ix[0]]; M=[]
    for i in ix[1:]: W=mul(W,q[:,i]); M.append(W)      # giros de mundo de la espalda, tal como se grabaron
    f=rot(M[2],np.array([0,0,1.])); ap=0 if 'dismissing' in c else np.degrees(np.mean(np.arctan2(f[:,0],f[:,2]))); g=eje([0,1,0],-ap); M=[mul(np.broadcast_to(g,m.shape),m) for m in M]
    if 'dismissing' not in c:
        f=rot(M[4],np.array([0,0,1.])); sube=(-5 if 'pensar' in c else -11)-np.degrees(np.mean(np.arcsin(f[:,1])))
        for k,p in((3,.45),(4,1)): M[k]=mul(np.broadcast_to(eje([-1,0,0],sube*p),M[k].shape),M[k])
    P=np.broadcast_to(HI,M[0].shape)
    for i,m in zip(ix[1:],M): q[:,i]=mul(conj(P),m); P=m
    for i in ix[1:]:
        for t in range(1,len(q)):
            if (q[t,i]*q[t-1,i]).sum()<0: q[t,i]*=-1
    return q
ARR={'Hips','Spine','Spine1','Spine2','Neck','Head'}; S={}; tot=0
for c,(n,a,b) in G.items():
    q,H,h,zp=lee(n); q=q[int(a*30):int(b*30)+1].copy(); q/=np.linalg.norm(q,axis=-1,keepdims=True); t=np.arange(len(q))/30
    if 'being_cocky' in c:      # los hombros suben de verdad: se suma el encogimiento grabado aparte, centrado y algo más marcado
        e,_,_,_=lee(c[-1]+'_gestic_shrug_01'); u=np.linspace(0,len(e)-1,len(q)); i0=np.floor(u).astype(int); i1=np.minimum(i0+1,len(e)-1); f=(u-i0)[:,None]
        for k in('LeftShoulder','RightShoulder','Neck','Head'):
            j=H.index(k); x=e[:,j]*np.sign((e[:,j]*e[0,j]).sum(-1,keepdims=True)); x=x[i0]*(1-f)+x[i1]*f; x/=np.linalg.norm(x,axis=1,keepdims=True); q[:,j]=mul(q[:,j],pot(mul(conj(x[:1]),x),1.6 if 'Sh' in k else 1))
    q=aplomo(q,H,c); d={}
    for j,k in enumerate(H):
        if k=='Hips' or 'Leg' in k or 'Foot' in k or 'Toe' in k: continue      # los gestos no tocan las piernas
        tol=.004 if 'Hand' in k and k[-1].isdigit() else .0012; i=menos(t,q[:,j],tol); d[k]={'t':[round(float(v),4) for v in t[i]],'q':[int(v) for v in np.round(q[i,j]*32767).ravel()]}; tot+=len(i)
    S[c]=d; print(c,round(t[-1],2),'s',sum(len(v['t']) for v in d.values()),'llaves')
CI={'lo__walking@m':'m_walk_neutral','lo__walking@f':'f_walk_neutral','lo__running@m':'m_run_neutral','lo__running@f':'f_run_neutral'}   # andar y correr: el ciclo entero, con piernas y cadera (altura sobre la de reposo)
for c,n in CI.items():
    q,H,h,zp=lee(n); q=q.copy(); q/=np.linalg.norm(q,axis=-1,keepdims=True); i=H.index('Hips'); q[:,i]=mul(np.array([-_c,0,0,_c]),q[:,i]); q[-1]=q[0]; t=np.arange(len(q))/30; d={}
    for j,k in enumerate(H):
        for u in range(1,len(q)):
            if (q[u,j]*q[u-1,j]).sum()<0: q[u,j]*=-1
        i=menos(t,q[:,j],.004 if 'Hand' in k and k[-1].isdigit() else .0015); d[k]={'t':[round(float(v),4) for v in t[i]],'q':[int(v) for v in np.round(q[i,j]*32767).ravel()]}; tot+=len(i)
    y=h[:,1]-zp; y[-1]=y[0]; d['Cadera']={'t':[round(float(v),4) for v in t],'p':[round(float(v),4) for x in y for v in(0,x,0)]}; S[c]=d; print(c,round(t[-1],3),'s avanza',round(float(h[-1,2]/t[-1]),2),'m/s')
json.dump(S,open(R+'clips.json','w')); print('total',tot,'llaves',tot*12//1024,'KB sin comprimir')
