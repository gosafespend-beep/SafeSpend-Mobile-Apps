"""Cuts the still mascot into puppet parts. Coordinates are the 1254 px original."""
import sys,os,json,math
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
SRC='C:/safespend/Mascots/'; OUT=sys.argv[1]; PREV=sys.argv[2]; os.makedirs(OUT,exist_ok=True)
N=1254; CX=627
def load(n): return np.asarray(Image.open(SRC+n+'.png').convert('RGBA')).astype(np.float32)/255
def shape(fn,ss=3,blur=0.6):
    im=Image.new('L',(N*ss,N*ss),0); fn(ImageDraw.Draw(im),ss); im=im.resize((N,N),Image.LANCZOS)
    if blur: im=im.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(im).astype(np.float32)/255
def poly(pts): return shape(lambda d,s:d.polygon([(x*s,y*s) for x,y in pts],fill=255))
def ell(cx,cy,rx,ry,rot=0,blur=0.6):
    pts=[]
    for i in range(180):
        t=i*math.pi/90; x,y=rx*math.cos(t),ry*math.sin(t); a=math.radians(rot)
        pts.append((cx+x*math.cos(a)-y*math.sin(a),cy+x*math.sin(a)+y*math.cos(a)))
    return shape(lambda d,s:d.polygon([(x*s,y*s) for x,y in pts],fill=255),blur=blur)
def spline(p,n=14):
    p=[p[0]]+p+[p[-1]]; o=[]
    for i in range(1,len(p)-2):
        a,b,c,d=map(np.array,p[i-1:i+3])
        for k in range(n):
            t=k/n; o.append(tuple(0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3)))
    return o+[p[-1]]
def fill(rgb,known,it=250):
    """Push-pull fill of unknown pixels, then smoothing: right for soft gradients."""
    lv=[(rgb*known[...,None],known.astype(np.float32))]
    while min(lv[-1][1].shape)>2:
        c,w=lv[-1]; h,k=[(x+1)//2 for x in w.shape]; C=np.zeros((h*2,k*2,3),np.float32); W=np.zeros((h*2,k*2),np.float32)
        C[:c.shape[0],:c.shape[1]]=c; W[:w.shape[0],:w.shape[1]]=w
        C=C.reshape(h,2,k,2,3).sum((1,3)); W=W.reshape(h,2,k,2).sum((1,3)); s=np.maximum(W,1e-6); m=np.minimum(W,1)
        lv.append((C/s[...,None]*m[...,None],m))
    c,w=lv[-1]; mean=c.sum((0,1))/max(w.sum(),1e-6); up=c+mean*(1-np.minimum(w,1))[...,None]
    for c,w in reversed(lv[:-1]):
        im=np.stack([np.asarray(Image.fromarray(up[...,i]).resize((w.shape[1],w.shape[0]),Image.BILINEAR)) for i in range(3)],-1)
        up=c+im*(1-w)[...,None]
    o=up; u=known<0.5
    for _ in range(it):
        p=np.pad(o,((1,1),(1,1),(0,0)),'edge'); a=(p[:-2,1:-1]+p[2:,1:-1]+p[1:-1,:-2]+p[1:-1,2:])/4; o=np.where(u[...,None],a,o)
    return o
base=load('base'); RGB,A=base[...,:3],base[...,3]
# ---- silhouettes
low=[(262,580),(279,620),(297,660),(318,700),(340,733),(362,762),(400,806),(450,851),(495,884),(565,926),(600,944),(627,951)]
left=spline(low); right=[(2*CX-x,y) for x,y in left][::-1]
bodyM=np.minimum(poly([(0,0),(0,560),(240,560)]+left+right+[(2*CX-240,560),(N,560),(N,0)]),A)
bodyM[:8]=0
# ---- face features, found by how much darker they are than the skin around them
eyeL=(469,447,82,106); eyeR=(785.5,447,82,106)
EY=np.maximum(ell(*eyeL),ell(*eyeR))
def grow(m,k): return np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(k))).astype(np.float32)/255
hideEye=np.maximum(ell(469,447,100,124,blur=0),ell(785.5,447,100,124,blur=0))
browL=poly([(395,335),(385,300),(420,262),(470,245),(520,255),(525,300),(470,315),(425,340)]); browR=browL[:,::-1]; browR=np.roll(browR,2*CX-N+1,axis=1)
mouth=poly([(530,530),(565,525),(600,560),(660,560),(690,525),(722,530),(715,570),(660,615),(590,615),(540,575)])
hidden=np.maximum.reduce([hideEye,(browL>0.02)*1.0,(browR>0.02)*1.0,(mouth>0.02)*1.0])
box=(slice(200,660),slice(340,920)); skin=RGB.copy(); skin[box]=fill(RGB[box],(hidden[box]<0.02).astype(np.float32),900)
L=lambda a:a@np.array([.299,.587,.114],np.float32)
def feature(region,rgb=RGB,ref=skin):
    d=np.clip((L(ref)-L(rgb))/np.maximum(L(ref),.05),0,1)*(region>0.5); m=Image.fromarray(((d>0.45)*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.1))
    a=np.clip((np.asarray(m)/255.-.25)/.6,0,1).astype(np.float32); return a
parts={}
def put(name,rgb,a): parts[name]=np.dstack([np.clip(rgb,0,1),np.clip(a,0,1)])
# ---- limbs, continued in under the body so that they can swing
def limb(region,ext):
    a=np.clip((A-.10)/.9,0,1)*(region>0.5)*(1-bodyM); solid=(a>0.97)&(bodyM<0.02); full=np.maximum(a,ext*(1-(a>0.5))); full=np.maximum(full,np.minimum(ext,1)*(bodyM>0))
    op=np.asarray(Image.fromarray(((full>.3)*255).astype(np.uint8)).filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(11)))/255.; full=full*op
    ys,xs=np.where(full>0); b=(slice(max(ys.min()-4,0),ys.max()+4),slice(max(xs.min()-4,0),xs.max()+4)); o=RGB.copy()
    shrink=lambda m:np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))).astype(np.float32)/255.
    inside=(A>.985)&(bodyM<.02)&(region>.5); sleeve=inside&(L(RGB)>.36)&(RGB[...,1]-RGB[...,0]>.25)&(RGB[...,1]>RGB[...,2]*.98)
    edge=fill(RGB[b],shrink(inside)[b],60); cap=fill(RGB[b],shrink(sleeve)[b],400); hid=(bodyM[b]>.02)[...,None]
    o[b]=np.where(inside[b][...,None],RGB[b],np.where(hid,cap,edge)); return o,full
side=lambda x0,x1,y0,y1:poly([(x0,y0),(x1,y0),(x1,y1),(x0,y1)])
SH=(334,692)  # shoulder
o,a=limb(side(0,400,600,985),np.maximum(ell(SH[0],SH[1],47,47),poly([(299,658),(334,645),(372,720),(341,735)]))); put('armL',o,a)
flip=lambda m:np.roll(m[:,::-1],2*CX-N+1,axis=1)
o,a=limb(side(854,N,600,985),flip(np.maximum(ell(SH[0],SH[1],47,47),poly([(299,658),(334,645),(372,720),(341,735)])))); put('armR',o,a)
hip=poly([(494,888),(512,830),(584,830),(560,938)])
o,a=limb(np.minimum(side(300,627,860,1230),np.minimum(1-side(300,414,860,1000),1-side(566,630,860,990))),hip); put('legL',o,a)
o,a=limb(np.minimum(side(627,960,860,1230),np.minimum(1-side(840,960,860,1000),1-side(620,690,860,990))),flip(hip)); put('legR',o,a)
# ---- body with holes for the eyes
holes=np.maximum(ell(469,447,80.5,104.5),ell(785.5,447,80.5,104.5))
put('body',skin,bodyM*(1-holes)); put('_whole',skin,bodyM)
# ---- eyelids: skin that slides behind the holes. At rest (closed) they match the face exactly.
lash=lambda c,dy=0:shape(lambda d,s:d.line([((c+x)*s,(478+34*(1-(x/84)**2)+dy)*s) for x in range(-84,85,3)],fill=255,width=int(11*s),joint='curve'),blur=0.8)
def lidparts(sk):
    up=np.zeros((N,N),np.float32); y,x=np.mgrid[0:N,0:N]
    for c in(469,785.5): up=np.maximum(up,((abs(x-c)<92)&(y>330)&(y<484+34*(1-((x-c)/84.)**2))).astype(np.float32))
    ln=np.maximum(lash(469),lash(785.5)); ink=np.array([.055,.075,.15],np.float32)
    U=(sk*(1-ln[...,None])+ink*ln[...,None],np.maximum(up,ln))
    lo=np.zeros((N,N),np.float32)
    for c in(469,785.5): lo=np.maximum(lo,((abs(x-c)<92)&(y>470+34*(1-((x-c)/84.)**2))&(y<566)).astype(np.float32))
    in_=np.maximum(ell(469,447,93,122),ell(785.5,447,93,122)); return (U[0],U[1]*in_),(sk,lo*in_)
# ---- eyeballs
def grad(top,bot,y0,y1): t=np.clip((np.mgrid[0:N,0:N][0]-y0)/(y1-y0),0,1)[...,None]; return np.array(top)*(1-t)+np.array(bot)*t
W=np.maximum(ell(469,447,84,108),ell(785.5,447,84,108)); edge=np.asarray(Image.fromarray(((1-holes)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)))/255.
put('white',np.ones((N,N,3))*np.array([.985,.98,.985])*(1-.16*np.clip(edge,0,1))[...,None],W)
def iris(tone):
    rgb=np.zeros((N,N,3)); a=np.zeros((N,N))
    def over(c,m):
        nonlocal rgb,a; rgb=rgb*(1-m[...,None])+c*m[...,None]; a=np.maximum(a,m)
    tint={'teal':([.05,.13,.24],[.07,.78,.68]),'amber':([.30,.14,.03],[1,.72,.10])}[tone]
    for cx,px,h in((478,483,1),(776.5,771.5,1)):
        over(np.array([.03,.10,.18]),ell(cx,455,66,84)); over(grad(*tint,380,520),ell(cx,455,62.5,80.5)); over(grad([.05,.06,.12],[.005,.01,.05],385,510),ell(px,449,51,65))
        hx=506 if cx<600 else 781
        over(np.array([1,1,1.]),ell(hx,407,17,18.5)); over(np.array([1,1,1.]),ell(hx+19,436,8,9))
    return rgb,a
for t in('teal','amber'): put('iris_'+t,*iris(t))
rim=np.zeros((N,N),np.float32)
for c in(469,785.5): rim=np.maximum(rim,np.clip(ell(c,447,84,108)-ell(c,451,77.5,102.5),0,1))
put('rim',np.ones((N,N,3))*np.array([.03,.045,.09]),rim)
for n,m in(('browL',browL),('browR',browR),('smile',mouth)): put(n,RGB,feature(m))
# ---- other mouths
M=np.zeros((N,N,3)); a0=0
def mshape(g): return shape(lambda d,s:d.polygon([(x*s,y*s) for x,y in spline(g)],fill=255),blur=.8)
g=[(548,548),(590,561),(627,565),(664,561),(706,548),(700,590),(672,626),(627,641),(582,626),(554,590),(548,548)]
out=mshape(g); inn=mshape([(627+(x-627)*.885,(y-595)*.80+597) for x,y in g]); ton=np.minimum(ell(627,640,45,33),inn)
c=np.ones((N,N,3))*np.array([.045,.06,.13]); c=c*(1-inn[...,None])+np.array([.23,.03,.07])*inn[...,None]; c=c*(1-ton[...,None])+grad([.96,.38,.36],[.86,.20,.22],605,645)*ton[...,None]
put('open',c,out)
fl=shape(lambda d,s:(d.line([(584*s,573*s),(670*s,573*s)],fill=255,width=15*s),d.ellipse([576*s,565.5*s,591*s,580.5*s],fill=255),d.ellipse([663*s,565.5*s,678*s,580.5*s],fill=255)))
put('flat',np.ones((N,N,3))*np.array([.06,.08,.15]),fl)
# ---- happy eyes, taken from the smiling picture
safe=load('state-safe')[...,:3]; reg=np.maximum(ell(482,436,96,62,blur=0),ell(802,447,96,62,blur=0)); ref=safe.copy(); b=(slice(330,540),slice(360,930)); ref[b]=fill(safe[b],(reg[b]<.02).astype(np.float32),300)
ja=feature(reg,safe,ref)
def shift(m,dx,dy): return np.roll(np.roll(m,dy,0),dx,1)
half=np.mgrid[0:N,0:N][1]<642
jL=(shift(safe*half[...,None],-13,18),shift(ja*half,-13,18)); jR=(shift(safe*(~half)[...,None],-17,7),shift(ja*(~half),-17,7))
def joy(sk,j,c):
    m=ell(c,447,97,121); return sk*(1-j[1][...,None])+j[0]*j[1][...,None],np.maximum(m,j[1])
# ---- moods: same puppet, colours taken from the matching picture
def ramp(name):
    p=load(name); r=(slice(60,900),slice(250,1010)); m=(p[...,3]>.98)[r]; px=p[...,:3][r][m]; h=px.max(1)-px.min(1); l=L(px)
    if name=='state-steady': k=(px[:,2]>px[:,0]*1.05)&(l>.10)
    else: k=(px[:,0]>px[:,2]*1.6)&(l>.12)
    px=px[k]; l=l[k]; o=np.argsort(l); px=px[o]; q=np.array_split(px,64); return np.array([x.mean(0) for x in q])
bl=np.sort(L(skin)[(bodyM>.99)]); qs=np.linspace(0,1,64)
check=((RGB[...,0]>RGB[...,2]*1.25)&(RGB[...,0]>.35)).astype(np.float32); check[:560]=0; check=np.asarray(Image.fromarray((check*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)))/255.
check=np.clip((check-.45)/.5,0,1)
def tint(rgb,r,keep):
    l=L(rgb); q=np.interp(l,bl[np.linspace(0,len(bl)-1,400).astype(int)],np.linspace(0,1,400)); n=np.stack([np.interp(q,qs,r[:,i]) for i in range(3)],-1)
    hi=np.clip((l-.86)/.14,0,1)[...,None]; n=n*(1-hi)+hi; return n*(1-keep[...,None])+rgb*keep[...,None]
def nonteal(rgb): return 1-np.clip((np.minimum(rgb[...,1],rgb[...,2])-rgb[...,0]-.02)/.06,0,1)*np.clip((rgb[...,1]*1.12-rgb[...,2])/.06,0,1)
MOODS={'safe':None,'caution':ramp('state-caution'),'steady':ramp('state-steady')}
SC=0.5; meta={}
def save(name,p):
    a=p[...,3]; ys,xs=np.where(a>.004); x0,y0,x1,y1=[int(v) for v in(xs.min()//2*2,ys.min()//2*2,-(-(xs.max()+1)//2)*2,-(-(ys.max()+1)//2)*2)]
    c=p[y0:y1,x0:x1]; pm=np.dstack([c[...,:3]*c[...,3:],c[...,3:]]); h,w=pm.shape[:2]; pm=pm.reshape(h//2,2,w//2,2,4).mean((1,3)); al=pm[...,3:]; rgb=np.where(al>0,pm[...,:3]/np.maximum(al,1e-6),0)
    Image.fromarray((np.clip(np.dstack([rgb,al]),0,1)*255+.5).astype(np.uint8)).save(f'{OUT}/{name}.png',optimize=True); meta[name]=[x0,y0,x1-x0,y1-y0]
for n in('white','iris_teal','iris_amber','rim','browL','browR','smile','open','flat'): save(n,parts[n])
res={}
for mood,r in MOODS.items():
    t=(lambda rgb,k:rgb) if r is None else (lambda rgb,k,r=r:tint(rgb,r,k)); sk=t(skin,check); sk0=sk
    d={'body':(sk,parts['body'][...,3])}
    for n in('armL','armR','legL','legR'): rgb=parts[n][...,:3]; d[n]=(t(rgb,nonteal(rgb)),parts[n][...,3])
    (d['lidU'],d['lidD'])=lidparts(sk); 
    if mood=='safe': d['joyL']=joy(sk,jL,469); d['joyR']=joy(sk,jR,785.5)
    for n,(rgb,a) in d.items(): p=np.dstack([rgb,a]); save(f'{mood}_{n}',p); res[mood,n]=p
json.dump(meta,open(OUT+'/meta.json','w'))
# ---- preview
def comp(mood,layers,bg=(.07,.09,.13)):
    o=np.ones((N,N,3))*np.array(bg)
    for n,(dx,dy) in layers:
        p=res.get((mood,n),parts.get(n)); q=np.roll(np.roll(p,dy,0),dx,1); o=o*(1-q[...,3:])+q[...,:3]*q[...,3:]
    return Image.fromarray((np.clip(o,0,1)*255).astype(np.uint8)).resize((600,600),Image.LANCZOS)
z=(0,0); limbs=[(n,z) for n in('armL','armR','legL','legR')]
def look(m,ir,g,up,dn,mth,extra=()): return comp(m,limbs+[('white',z),(ir,g),('rim',z),('lidD',(0,dn)),('lidU',(0,up)),('body',z),('browL',z),('browR',z)]+[(e,z) for e in extra]+[(mth,z)])
F=[look('safe','iris_teal',z,-182,90,'smile'),look('safe','iris_teal',(12,-8),0,0,'smile'),look('safe','iris_teal',z,-182,90,'open',('joyL','joyR')),look('caution','iris_amber',(-12,6),-190,90,'flat'),look('steady','iris_amber',z,-170,90,'flat'),look('steady','iris_amber',z,0,0,'flat')]
o=Image.new('RGB',(1800,1200))
for i,f in enumerate(F): o.paste(f,(i%3*600,i//3*600))
o.save(PREV+'/parts.png'); o=Image.new('RGB',(1800,600),(120,60,160))
for i,n in enumerate(('armL','legR','body')):
    im=Image.fromarray((res['safe',n]*255).astype(np.uint8)).resize((600,600),Image.LANCZOS); o.paste(im,(i*600,0),im)
o.save(PREV+'/limbs.png')
