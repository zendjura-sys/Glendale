# Власні фони GameCon: усе намальовано формулами, без чужих зображень (docs/WALLPAPERS.md).
# python3 -I scripts/wallpapers.py public/images/wallpapers 1080 [назва…]  — потрібні numpy і Pillow.
import os,sys,zlib
from multiprocessing import Pool
import numpy as np
from PIL import Image,ImageFilter,ImageDraw
out=sys.argv[1]; W=int(sys.argv[2]) if len(sys.argv)>2 else 1080; H=W*13//6; S=W/1080
Y,X=np.mgrid[0:H,0:W].astype(np.float32); U=X/W; V=Y/H
hx=lambda s:np.array([int(s[i:i+2],16) for i in (0,2,4)],np.float32)/255
def grad(stops,t=V):
    p=[a for a,_ in stops]; c=np.array([hx(b)**2.2 for _,b in stops])
    return np.stack([np.interp(t,p,c[:,k]) for k in range(3)],-1).astype(np.float32)
def noise(r,cells,oct=4,aspect=True):
    a=np.zeros((H,W),np.float32); amp=1;tot=0
    for o in range(oct):
        n=max(2,int(cells*2**o)); m=max(2,int(n*(H/W if aspect else 1)))
        g=Image.fromarray(r.random((m+3,n+3)).astype(np.float32)); a+=amp*np.asarray(g.resize((W,H),Image.BICUBIC)); tot+=amp; amp*=.5
    return a/tot
def line(r,cells,oct=6,rough=.5):
    a=np.zeros(W);amp=1;tot=0
    for o in range(oct):
        n=int(cells*2**o)+3; a+=amp*np.interp(np.linspace(0,n-1,W),np.arange(n),r.random(n)); tot+=amp; amp*=rough
    return a/tot
def glow(c,x,y,rad,col,p=1.,k=2):
    d=((X/W-x)**2+((Y-y*H)/W)**2)/rad**2; c+=p*np.exp(-d**(k/2))[...,None]*hx(col)**2.2
def screen_blur(a,s):
    return np.asarray(Image.fromarray(np.clip(a*255,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s*S)),np.float32)/255
def over(c,mask,col): m=mask[...,None]; return c*(1-m)+m*col
def fblur(a,s):
    # Pillow не розмиває зображення з дробовими числами — згортка вручну, спершу рядки, потім стовпці.
    s=max(s,.35); n=max(1,int(np.ceil(3*s))); k=np.exp(-.5*(np.arange(-n,n+1)/s)**2); k/=k.sum()
    for ax in (0,1):
        o=np.zeros_like(a)
        for i,w in zip(range(-n,n+1),k): o+=w*np.roll(a,i,ax)
        a=o
    return a
def stars(c,r,n,until=.6,p=.9):
    l=np.zeros((H,W),np.float32); ys=(r.random(n)**1.4*until*H).astype(int); xs=r.integers(1,W-1,n); b=r.random(n)**4
    l[ys,xs]=b*3
    l=fblur(l,1.1*S)*4*S*S
    c+=p*np.clip(l,0,1.5)[...,None]*np.array([.85,.92,1.])
def ridges(c,r,ys,cols,haze,cells=2.2,amp=.12):
    for i,(y,col) in enumerate(zip(ys,cols)):
        h=(y-(line(r,cells*(1+.25*i),7,.52)-.5)*amp*(1+.25*i))*H
        m=np.clip((Y-h[None,:])/(1.2*S),0,1)
        n=W//5|1; hs=np.convolve(np.pad(h,n//2,'edge'),np.ones(n)/n,'valid'); hs=np.convolve(np.pad(hs,n//2,'edge'),np.ones(n)/n,'valid'); t=np.clip((Y-hs[None,:]+.03*H)/(.20*H),0,1)[...,None]
        base=hx(col)**2.2; c=over(c,m,base*(1-t)+t*(.55*base+.45*hx(haze)**2.2))
    return c
def water(c,r,y,tint,k=.75):
    y0=int(y*H); n=H-y0; src=c[max(0,y0-n):y0][::-1]
    if src.shape[0]<n: src=np.concatenate([src,np.repeat(src[-1:],n-src.shape[0],0)])
    d=np.linspace(0,1,n)[:,None]; rip=noise(r,26,3,False)[y0:]; band=np.sin((np.linspace(0,1,n)**.55*150)[:,None]+rip*9)
    dx=(band*(4+34*d)*S+(rip-.5)*70*S*d).astype(int); idx=np.clip(np.arange(W)[None]+dx,0,W-1)
    row=np.clip(np.arange(n)[:,None]+(band*(1+9*d)*S).astype(int),0,n-1); w=src[row,idx]
    c=c.copy(); c[y0:]=w*k*(1-.35*d[...,None])+hx(tint)**2.2*(1-k)+np.clip(band*rip-.45,0,1)[...,None]*.07*src.mean(0).mean(0)
    return c
def skyline(c,r,base,col,lit,hmin,hmax,wmin,wmax,p=.35,fog=None,win=True):
    x=-10*S; m=Image.new('L',(W,H)); d=ImageDraw.Draw(m); wl=Image.new('RGB',(W,H)); wd=ImageDraw.Draw(wl)
    cols=[tuple(int(v*255) for v in hx(q)) for q in lit]
    while x<W:
        bw=r.uniform(wmin,wmax)*W; bh=(hmin+(hmax-hmin)*r.random()**1.7)*H; top=base*H-bh
        d.rectangle([x,top,x+bw,H],fill=255); kind=r.random()
        if kind<.3: d.rectangle([x+bw*.2,top-.018*H,x+bw*.8,top],fill=255)
        if kind<.16: d.rectangle([x+bw*.48,top-.06*H,x+bw*.52,top],fill=255)
        if .3<kind<.42: d.polygon([(x,top),(x+bw/2,top-.03*H),(x+bw,top)],fill=255)
        if win:
            sx=wmin*W/5.2; sy=sx*1.45; c0=cols[r.integers(len(cols))]
            for yy in np.arange(top+sy,H,sy):
                run=r.random()
                for xx in np.arange(x+sx*.7,x+bw-sx*.9,sx):
                    if r.random()<p*(.4+1.1*run): b=r.uniform(.35,1); wd.rectangle([xx,yy,xx+sx*.46,yy+sy*.42],fill=tuple(int(v*b) for v in c0))
        x+=bw+r.uniform(0,.006)*W
    mk=np.asarray(m,np.float32)/255; w=(np.asarray(wl,np.float32)/255)**2.2
    body=hx(col)**2.2*np.ones(3)
    c=over(c,mk,body); 
    if fog: t=np.clip((V-(base-hmax*.7))/(hmax*1.1),0,1)[...,None]; c=c*(1-.55*t*mk[...,None])+.55*t*mk[...,None]*hx(fog)**2.2
    c=c+w*1.1*mk[...,None]+screen_blur(w,14)*1.0+screen_blur(w,5)*.5
    return c
def warp(r,cells=1.4,k=.55):
    a=noise(r,cells,3); b=noise(r,cells,3); xi=np.clip((X+(a-.5)*2*k*W),0,W-1).astype(int); yi=np.clip((Y+(b-.5)*2*k*W),0,H-1).astype(int)
    return noise(r,cells*1.3,4)[yi,xi]
def silk(r,stops,folds=3.2,shine=.22,ang=.55):
    k=H/W; a=U*np.cos(ang)+V*k*np.sin(ang); b=-U*np.sin(ang)+V*k*np.cos(ang); f=r.uniform(0,6.28,6)
    w=.16*np.sin(b*1.7+f[0])+.10*np.sin(b*2.9+a*1.1+f[1])+.05*np.sin(b*4.7-a*1.9+f[2])
    q=(a+w)*folds; h=np.sin(q*2+f[3])*.6+np.sin(q*3.3+b*1.2+f[4])*.28+np.sin(q*5.9-b*.8+f[5])*.12
    gy,gx=np.gradient(h); l=(gx*np.cos(ang)+gy*np.sin(ang))*W/11
    t=np.clip(.5+.30*h+.24*l+.10*(V-.5),0,1); c=grad(stops,t)
    return c+shine*(np.clip(.5+.5*h,0,1)**6*np.clip(.5+l,0,1))[...,None]*(c.max(-1,keepdims=True)*.6+c*.6)
def tube(c,pts,col,w=7,p=1.):
    i=Image.new('L',(W,H)); d=ImageDraw.Draw(i); d.line([(x*W,y*H) for x,y in pts],fill=255,width=max(2,int(w*S)),joint='curve')
    a=np.asarray(i.filter(ImageFilter.GaussianBlur(1.2*S)),np.float32)/255; col=hx(col)**2.2
    for s,k in ((14,.9),(48,1.1),(130,1.5)): c+=p*k*np.asarray(i.filter(ImageFilter.GaussianBlur(s*S)),np.float32)[...,None]/255*col
    c+=p*a[...,None]*(col*.6+.7)
# ─── місто
def city_rain(r):
    c=grad([(0,'070d24'),(.35,'16264f'),(.62,'4a3f78'),(1,'0a0f22')]); glow(c,.72,.52,.55,'d4577a',.45)
    c+=(noise(r,3)-.5)[...,None]*.05*np.clip(1-V*1.5,0,1)[...,None]
    c=skyline(c,r,.80,'2a2f5c',['7fa8ff','b58cff'],.12,.38,.05,.12,.28,'5a4a86'); c=skyline(c,r,.86,'141a3a',['ffc27a','8fd0ff','ff8fb0'],.08,.30,.07,.17,.34,'2c2a58'); c=skyline(c,r,.93,'080b1c',['ffd9a0','7fc4ff'],.05,.17,.12,.26,.3); return c
def city_moon(r):
    c=grad([(0,'050b1f'),(.5,'12386b'),(.75,'2f6f9a'),(1,'06121f')]); stars(c,r,900,.5); glow(c,.30,.20,.40,'8fc8ff',.32); glow(c,.30,.20,.085,'f4f8ff',1.1,10)
    c=skyline(c,r,.72,'0f2f55',['a9d8ff'],.06,.24,.04,.10,.12,'3a7ea6'); c=skyline(c,r,.74,'0a1f3a',['ffd59a','a9d8ff'],.04,.17,.06,.14,.3); return water(c,r,.745,'0a2038',.8)
def city_dawn(r):
    c=grad([(0,'243b72'),(.35,'7a6aa8'),(.58,'f09a86'),(.72,'ffd3a1'),(1,'6b4a6a')]); glow(c,.5,.64,.42,'ffcf8a',.8)
    for b,col,h in ((.76,'a87a96',.24),(.82,'7a5684',.22),(.89,'4a3a68',.18),(.97,'231e40',.14)): c=skyline(c,r,b,col,['ffe2b0'],.05,h,.05,.14,.08,'d99a92' if b<.85 else None)
    return c
def city_street(r):
    c=grad([(0,'0b0a22'),(.45,'2a1650'),(.6,'a03a7e'),(1,'090714')]); glow(c,.5,.56,.32,'ff8a5c',.9)
    for i in (4,3,2,1,0):
        for side in (0,1):
            u=U if side==0 else 1-U; e=.385-.066*(4-i)*0-.0; e=[.13,.205,.275,.335,.385][i]; top=[.10,.21,.31,.385,.44][i]
            m=np.clip((e-u)/.002,0,1)*np.clip((V-top-(.5-e)*0)/.001,0,1); col=[ '07060f','110c26','1f1440','3a2060','5e2f78'][i]; c=over(c,m,hx(col)**2.2)
            g=r.random((int(H/(34*S))+2,int(W/(22*S))+2)); gy=(Y/(34*S)).astype(int); gx=(X/(22*S)).astype(int); on=(g[gy,gx]<.24)&((Y%(34*S))<13*S)&((X%(22*S))<10*S)
            lc=hx(['ffb36b','6bd0ff','ff7ac0','ffcf8f','ffc9a0'][i])**2.2; w=(on*m*(u<e-.012)*(V>top+.012)).astype(np.float32)[...,None]*lc*(.75-.09*i); c=c+w+screen_blur(w,10)*.9
    for x,y,col in ((.16,.42,'31e0ff'),(.86,.36,'ff4fa0'),(.27,.53,'ffb03a'),(.77,.50,'7a6bff')): tube(c,[(x,y),(x,y+.055)],col,10,.55)
    return water(c,r,.70,'140a26',.72)
def city_bridge(r):
    c=grad([(0,'081a33'),(.45,'1f5a78'),(.66,'7fb5ae'),(1,'0a1c2a')]); glow(c,.75,.60,.5,'ffd08a',.5); stars(c,r,500,.35,.6)
    c=skyline(c,r,.66,'2f6478',['ffe0a8','bfeaff'],.03,.13,.03,.08,.25,'5f9aa0')
    i=Image.new('L',(W,H)); d=ImageDraw.Draw(i); deck=.655
    for tx in (.22,.88):
        for o in (-.018,.018): d.rectangle([(tx+o-.005)*W,.36*H,(tx+o+.005)*W,.70*H],fill=255)
        for yy in (.38,.44,.50,.56): d.rectangle([(tx-.02)*W,yy*H,(tx+.02)*W,(yy+.004)*H],fill=255)
    d.rectangle([0,deck*H,W,(deck+.007)*H],fill=255)
    f=lambda x:deck-.012-(deck-.012-.365)*(((x-.55)/.33)**2 if .22<=x<=.88 else max(0,1-(.22-x)/.34)**1.6 if x<.22 else max(0,1-(x-.88)/.34)**1.6)
    q=np.linspace(0,1,400); d.line([(x*W,f(x)*H) for x in q],fill=255,width=int(5*S))
    for x in np.arange(.01,1,.022): d.line([(x*W,f(x)*H),(x*W,deck*H)],fill=170,width=max(1,int(2*S)))
    c=over(c,np.asarray(i.filter(ImageFilter.GaussianBlur(.8*S)),np.float32)/255,hx('08202e')**2.2)
    l=np.zeros((H,W),np.float32); 
    for x in np.arange(.01,1,.044): l[int(f(x)*H),int(x*W)]=1; l[int((deck-.004)*H),int(x*W)]=1
    l=Image.fromarray((l*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2*int(3*S)+1)); a=np.asarray(l,np.float32)[...,None]/255*hx('ffdf9f')**2.2; c=c+a+screen_blur(a,9)*4
    return water(c,r,.70,'0c2836',.8)
def city_snow(r):
    c=grad([(0,'10203f'),(.5,'46618f'),(.75,'a9b9d6'),(1,'e8edf6')]); c=skyline(c,r,.72,'6d83ab',['ffdca0'],.08,.26,.05,.12,.12,'a9b9d6'); c=skyline(c,r,.80,'3b4f7a',['ffcf85','ffe3b0'],.05,.18,.08,.18,.3,'7f93ba')
    h=(.80-.03*(line(r,2,3)-.5))*H; m=np.clip((Y-h[None])/(6*S),0,1); c=over(c,m,grad([(.78,'c3d0e6'),(1,'7f95bf')]))
    for n,s,p in ((500,1.4,.9),(160,3.2,.8),(40,8,.5)):
        l=np.zeros((H,W),np.float32); l[r.integers(0,H,n),r.integers(0,W,n)]=1; a=fblur(l,s*S); c+=p*np.clip(a/a.max(),0,1)[...,None]
    return c
# ─── гори й море
def sea_sunset(r):
    c=grad([(0,'1f2b63'),(.28,'6c4f96'),(.46,'e8748a'),(.58,'ffc07a'),(1,'2a1b46')]); glow(c,.5,.555,.33,'ffd98f',.8); glow(c,.5,.535,.075,'fff3cf',1.2,12)
    n=noise(r,2.2,5,False); st=np.clip((n-.5)*4,0,1)*np.clip(1-np.abs(V-.33)*4,0,1); c=over(c,st*.45,hx('ffb0a0')**2.2)
    c=ridges(c,r,[.60],['7a4a80'],'c96f86',2,.05); return water(c,r,.60,'2a1b46',.85)
def alps(r):
    c=grad([(0,'0f2f63'),(.4,'4f8fc4'),(.62,'cfe6ee'),(1,'0b2b3a')]); glow(c,.8,.4,.5,'ffe2b8',.35)
    return ridges(c,r,[.47,.56,.65,.75,.87],['8fb6d2','5f92b4','356f90','1c4c66','0a2836'],'cfe6ee',2.3,.17)
def aurora_lake(r):
    c=grad([(0,'04102a'),(.45,'0d3f5c'),(.62,'2a7a7c'),(1,'04101e')]); stars(c,r,1300,.6)
    for k,(col,y,p) in enumerate((('3dffb0',.33,.95),('35c8ff',.26,.5),('b06bff',.20,.45))):
        base=(y+.16*(line(r,2,4)-.5)+.05*np.sin(np.linspace(0,7+k,W)+k))*1.; d=base[None]-V; ray=.55+.45*np.interp(np.linspace(0,1,W),np.linspace(0,1,140),r.random(140))[None]
        a=np.where(d>0,np.exp(-d/.13),np.exp(d/.012))*ray; c+=p*a[...,None]*hx(col)**2.2
    c=ridges(c,r,[.55,.60],['12475a','071f2c'],'1d6a6c',2.6,.17); return water(c,r,.645,'04121c',.85)
def mist(r):
    c=grad([(0,'e9c9a8'),(.3,'d9a9a0'),(.6,'8f86a8'),(1,'2c3352')]); glow(c,.32,.22,.45,'fff0cf',.5)
    return ridges(c,r,[.36,.44,.52,.61,.71,.83],['c9a2a4','a98ba0','85769a','615f8a','424a74','232c4c'],'e6b9a8',1.8,.13)
def night_peaks(r):
    c=grad([(0,'050720'),(.45,'22205c'),(.68,'7a4a94'),(1,'0a0a1e')]); m=np.exp(-((U-.2-V*.9+.1)/.17)**2)*(.35+noise(r,4,6)); c+=.30*m[...,None]*hx('b9a0ff')**2.2; stars(c,r,2600,.68,1)
    return ridges(c,r,[.64,.72,.83],['3a2f6e','1f1c48','0b0b22'],'7a4a94',2.6,.19)
def cove(r):
    c=grad([(0,'0a5f8f'),(.3,'2fa5c4'),(.42,'bff0ee'),(1,'063a55')]); c=ridges(c,r,[.43],['3f8a98'],'9fdcdc',3,.06); c=water(c,r,.44,'0a7f9f',.45)
    d=np.clip((V-.44)/.56,0,1); n=noise(r,14,2,False); c+=(np.clip(n-.6,0,1)*(1-d)*d*1.6)[...,None]*hx('b9fff2')**2.2
    h=(.90-.09*np.linspace(0,1,W)+.02*(line(r,3,4)-.5))*H; m=np.clip((Y-h[None])/(26*S),0,1); foam=np.exp(-((Y-h[None])/(14*S))**2); c=over(c,m,grad([(.8,'f3dcb0'),(1,'d9b27e')])); return over(c,foam*.8,np.ones(3))
# ─── неон
def neon_grid(r):
    c=grad([(0,'0a0524'),(.40,'3a0f62'),(.555,'ff4f8f'),(.56,'0a0420'),(1,'12062e')]); stars(c,r,600,.4)
    d=np.sqrt((U-.5)**2+((V-.44)*H/W)**2); sun=np.clip((.25-d)/.003,0,1); stripe=np.where((V>.42)&(((V-.42)*H/W*26)%1<np.clip((V-.42)*7,0,.65)),0,1); c=over(c,sun*stripe*(V<.557),grad([(.33,'ffe27a'),(.5,'ff5fa0')])); glow(c,.5,.44,.42,'ff5f9f',.35)
    z=np.clip(V-.557,1e-4,1); gx=np.abs(((U-.5)/z*.5+.5)%1-.5); gy=np.abs(((.12/z)%1)-.5); l=np.maximum(np.clip(1-gx*z*W/(3.2*S)*2,0,1),np.clip(1-gy*z*z/.12*H/(2.4*S),0,1))*(V>.557); a=(l*np.clip(z*7,0,1))[...,None]*hx('31d8ff')**2.2
    return c+a*.9+screen_blur(np.clip(a,0,1),12)*1.6
def neon_arcs(r):
    c=grad([(0,'0a0c26'),(.5,'120e36'),(1,'0a0a20')]); q=np.linspace(0,2*np.pi,420)
    for x,y,R,col in ((-.02,.24,.62,'2fd6ff'),(1.08,.52,.70,'ff4fb0'),(.02,.90,.58,'7a5cff')):
        glow(c,x,y,R*1.1,col,.10)
        for k,w in ((1,8),(.86,3)): tube(c,[(x+R*k*np.cos(v),y+R*k*np.sin(v)*W/H) for v in q],col,w,.8 if k==1 else .22)
    return c
def neon_waves(r):
    c=grad([(0,'05061a'),(.5,'140b3c'),(1,'04101e')]); q=np.linspace(-.05,1.05,300)
    for i in range(9): t=i/8; col=['27e0ff','4aa8ff','7a78ff','b45cff','ff4fc0'][min(4,int(t*5))]; tube(c,[(x,.34+.32*t+.07*np.sin(x*5+t*3.4)+.025*np.sin(x*11-t*5)) for x in q],col,4,.42)
    return c
def neon_hex(r):
    c=grad([(0,'07131f'),(.5,'0a2a3c'),(1,'060d18')]); s=96*S; qx=X/(s*np.sqrt(3)); qy=Y/(s*3)
    def cell(ox): fx=(qx+ox)%1-.5; fy=(qy+ox)%1-.5; return np.abs(fx)*np.sqrt(3),np.abs(fy)*3,np.floor(qx+ox),np.floor(qy+ox)
    A,B=cell(0),cell(.5); da=A[0]**2+A[1]**2; db=B[0]**2+B[1]**2; use=da<db; hx_,hy=np.where(use,A[0],B[0]),np.where(use,A[1],B[1]); e=np.maximum(hx_,hx_*.5+hy*np.sqrt(3)/2); R=np.sqrt(3)/2
    seed=(np.where(use,A[2],B[2]+50)*127.1+np.where(use,A[3],B[3]+90)*311.7); rn=np.abs(np.sin(seed)*43758.5453)%1; f=np.exp(-((U-.65)**2+((V-.42)*H/W)**2)/.35)
    edge=np.exp(-((R-e)/.035)**2); lit=(rn>.86); c+=(edge*(.10+.75*f))[...,None]*hx('29d3e8')**2.2; a=(lit*np.clip((R-e)*8,0,1)*(.15+.75*f))[...,None]*np.where((rn>.94)[...,None],hx('ff5fa8')**2.2,hx('2fe0d0')**2.2); return c+a*.6+screen_blur(np.clip(a,0,1),30)*.9
def neon_rain(r):
    c=grad([(0,'0a0a22'),(.5,'1a1040'),(1,'0a0c20')]); P=['ff4f9a','37c8ff','ffb347','8a5cff','2fe0b0']
    for _ in range(5): glow(c,r.random(),r.random(),.5,P[r.integers(5)],.06)
    for i in range(34):
        x,y=r.random(),r.random(); R=r.uniform(.03,.13); col=hx(P[r.integers(5)])**2.2; p=r.uniform(.12,.5)
        d=np.sqrt((U-x)**2+((V-y)*H/W)**2); e=.004+R*.06*(i%3); m=np.clip((R-d)/e,0,1); c+=p*(m*(.55+.45*np.clip((d/R)**6,0,1)))[...,None]*col
    return c
def neon_orbit(r):
    c=grad([(0,'060414'),(1,'0b0824')]); stars(c,r,1500,1,.8); glow(c,.5,.42,.6,'5b3bff',.4); d=np.sqrt((U-.5)**2+((V-.42)*H/W)**2); m=np.clip((.24-d)/.003,0,1); z=np.sqrt(np.clip(1-(d/.24)**2,0,1)); nx=(U-.5)/.24; ny=(V-.42)*H/W/.24; l=np.clip(-.6*nx-.5*ny+.62*z,0,1); band=noise(r,2,5,False); c=over(c,m,grad([(0,'2b1a80'),(.5,'c04fd8'),(1,'ff9fb0')],np.clip(ny*.35+.5+(band-.5)*.8,0,1))*(.12+1.1*l)[...,None]); c+=np.exp(-((d-.243)/.012)**2)[...,None]*hx('b48cff')**2.2*.5*np.clip(-nx*.6-ny*.5+.5,0,1)[...,None]
    t=np.linspace(0,2*np.pi,400); 
    pts=[(.5+.40*np.cos(v)*np.cos(-.35)-.085*np.sin(v)*np.sin(-.35),.42+(.40*np.cos(v)*np.sin(-.35)+.085*np.sin(v)*np.cos(-.35))*W/H) for v in t]
    k=c.copy(); tube(k,pts,'6fe0ff',5,.6); back=m*(ny*np.cos(.35)+nx*np.sin(.35)<0); return over(k,back,c)
# ─── абстрактні
def ab_silk_blue(r): return silk(r,[(0,'061a4a'),(.35,'1f5fd0'),(.65,'6fb8f5'),(1,'dff1ff')])
def ab_silk_rose(r): return silk(r,[(0,'2a0f3a'),(.35,'a0366f'),(.7,'f59a86'),(1,'ffe3c4')],2.6,.22,.75)
def ab_sand(r): return silk(r,[(0,'5a3a26'),(.4,'b98455'),(.75,'e9c799'),(1,'fbeeda')],5.2,.10,.9)
def ab_ink(r): return silk(r,[(0,'0a0c10'),(.45,'2a2f3a'),(.8,'6a7484'),(1,'c9d2de')],2.9,.3,.4)
def blobs(r,bg,cols):
    c=grad([(0,bg),(1,bg)]); 
    for i,q in enumerate(cols):
        a=np.exp(-((U-r.uniform(.0,1))**2+((V-(i+.5)/len(cols))*H/W+(r.random()-.5)*.3)**2)/r.uniform(.10,.24)); c=over(c,np.clip(a*.95,0,1),hx(q)**2.2)
    t=(warp(r,1.2,.4)-.5); return c*(1+t[...,None]*.7)
def ab_mint(r): return blobs(r,'0f4a52',['1f9a8a','8fe0c0','2f7fb0','d4f0c0','186a80'])
def ab_peach(r): return blobs(r,'7a4a8a',['ff9f7a','ffd0a0','c96fc0','ff7f9a','8f7ae0'])
ALL={'misto':['city_rain','city_moon','city_dawn','city_street','city_bridge','city_snow'],'pryroda':['sea_sunset','alps','aurora_lake','mist','night_peaks','cove'],'neon':['neon_grid','neon_arcs','neon_waves','neon_hex','neon_rain','neon_orbit'],'spokii':['ab_silk_blue','ab_silk_rose','ab_sand','ab_ink','ab_mint','ab_peach']}
def one(n):
    r=np.random.default_rng(zlib.crc32(n.encode())); c=globals()[n](r); c=np.clip(c,0,None); c=c/(1+np.clip(c-.75,0,None)); c=np.clip(c,0,1)**(1/2.2)+(r.random((H,W,1))-.5)/110
    i=Image.fromarray((np.clip(c,0,1)*255).astype(np.uint8)); q=82
    while True:
        i.save(f'{out}/{n}.webp',quality=q,method=4)
        if os.path.getsize(f'{out}/{n}.webp')<390_000 or q<40: break
        q-=8
    # Мініатюра для вибору: зверху вже лежить скляна картка, щоб видно було, як фон виглядатиме в застосунку.
    w,h=240,520; t=i.resize((w,h),Image.LANCZOS); box=(16,330,w-16,h-24); m=Image.new('L',(w*4,h*4)); ImageDraw.Draw(m).rounded_rectangle([v*4 for v in box],72,fill=255); m=m.resize((w,h),Image.LANCZOS)
    g=Image.blend(t.filter(ImageFilter.GaussianBlur(11)),Image.new('RGB',(w,h),'white'),.16); t.paste(g,(0,0),m); e=Image.new('L',(w*4,h*4)); ImageDraw.Draw(e).rounded_rectangle([v*4 for v in box],72,outline=120,width=5); e=e.resize((w,h),Image.LANCZOS); t.paste(Image.new('RGB',(w,h),'white'),(0,0),e)
    l=Image.new('L',(w*4,h*4)); d=ImageDraw.Draw(l)
    for y,x,a in ((362,150,235),(388,196,150),(408,172,150)): d.rounded_rectangle([36*4,y*4,x*4,(y+(12 if a>200 else 8))*4],24,fill=a)
    l=l.resize((w,h),Image.LANCZOS); t.paste(Image.new('RGB',(w,h),'white'),(0,0),l); t.save(f'{out}/{n}-s.webp',quality=78,method=6)
    return n,os.path.getsize(f'{out}/{n}.webp')//1024,q
if __name__=='__main__':
    names=sys.argv[3:] or sum(ALL.values(),[])
    with Pool(4) as p:
        for x in p.imap_unordered(one,names): print(*x,flush=True)
