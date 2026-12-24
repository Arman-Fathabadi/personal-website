import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as gf
from PIL import Image
R=np.random.default_rng(4)
def fbm(n,beta,lo=1,hi=9999,seed=0):
    r=np.random.default_rng(seed); f=np.fft.fftfreq(n)*n; k=np.hypot(*np.meshgrid(f,f)); k[0,0]=1
    a=np.where((k>=lo)&(k<=hi),k**(-beta/2),0); a[0,0]=0
    x=np.fft.ifft2(np.fft.fft2(r.standard_normal((n,n)))*a).real; return (x-x.mean())/x.std()
def u(x): lo,hi=np.percentile(x,[.5,99.5]); return np.clip((x-lo)/(hi-lo),0,1)
def stones(n,count,seed,k=2):
    r=np.random.default_rng(seed); p=r.random((count,2))*n; q=np.vstack([p+[a*n,b*n] for a in(-1,0,1) for b in(-1,0,1)])
    g=np.stack(np.meshgrid(np.arange(n)+.5,np.arange(n)+.5),-1).reshape(-1,2); d,i=cKDTree(q).query(g,k=k,workers=-1)
    return d.reshape(n,n,k),i[:,0].reshape(n,n)%count,r
def normal(h,s):
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*s; l=np.sqrt(gx*gx+gy*gy+1); return -gx/l,gy/l
def save(name,chs,q=88):
    Image.fromarray((np.clip(np.stack(chs,-1),0,1)*255+.5).astype('uint8')).save(name,quality=q,method=6)
n=1024 # 1.6 m of asphalt
d,i,r=stones(n,15000,1); size=r.random(15000)[i]; keep=(r.random(15000)>.22)[i]; top=r.random(15000)[i]
edge=(d[...,1]-d[...,0])
h=np.clip(edge/4.2,0,1)**.6*(.55+.45*size)*keep
h=gf(h,.8,mode='wrap')+.10*u(fbm(n,.6,60,500,3))+.35*u(fbm(n,2.2,2,40,4))
nx,ny=normal(h,3.2)
tone=.5+.28*(top-.5)*keep-.22*(h<.35)
save('asphalt.webp',[nx*.5+.5,ny*.5+.5,u(h)],86); save('asphalt-tone.webp',[gf(tone,.6,mode='wrap')]*3,80)
# Macro: puddle height, stains, cracks (tile 24 m)
m=1024; pud=u(fbm(m,3.0,2,60,7)); st=u(fbm(m,2.0,3,200,8))
wx,wy=fbm(m,3,2,50,11)*10,fbm(m,3,2,50,12)*10
d2,_,_=stones(m,38,5); e=d2[...,1]-d2[...,0]
yy,xx=np.mgrid[0:m,0:m]; e=e[(yy+wy).astype(int)%m,(xx+wx).astype(int)%m]
cr=np.exp(-(e/1.6)**2)*(u(fbm(m,2.4,2,30,13))>.52); cr=gf(cr.astype(float),.6,mode='wrap')
save('street.webp',[pud,st,np.clip(cr*1.3,0,1)],84)
# Water beads on paint, 0.5 m
b=512; p=[];hh=np.zeros((b,b))
for k in range(1500):
    rad=np.clip(R.lognormal(1.05,.42),1.4,9); cx,cy=R.random(2)*b; ax=R.uniform(.85,1.2)
    y0=np.arange(int(-rad*1.4)-1,int(rad*1.4)+2); X,Y=np.meshgrid(y0,y0); q=1-(X/ax)**2/rad**2-(Y*ax)**2/rad**2
    z=np.sqrt(np.clip(q,0,1))*rad*.55; iy=(int(cy)+y0)%b; ix=(int(cx)+y0)%b
    s=hh[np.ix_(iy,ix)]; 
    if s.max()>0: continue
    hh[np.ix_(iy,ix)]=z
nx,ny=normal(gf(hh,.5,mode='wrap'),.5); save('beads.webp',[nx*.5+.5,ny*.5+.5,np.clip(hh*2,0,1)],88)
# Spray puff
s=256; Y,X=np.mgrid[-1:1:s*1j,-1:1:s*1j]; rr=np.hypot(X,Y); f=u(fbm(s,2.6,2,60,21)); a=np.clip(1-rr,0,1)**1.4*np.clip(f*1.7-.35+(1-rr)*.35,0,1); save('puff.webp',[a]*3,80)
