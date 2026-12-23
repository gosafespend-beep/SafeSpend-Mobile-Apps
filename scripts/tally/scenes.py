import sys,json,math
sys.argv=[sys.argv[0]]+sys.argv[1:]
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
src=open(sys.argv[1]+'/cut.py').read(); ns={}
exec("import numpy as np\nfrom PIL import Image\n"+src[src.index('def fill('):src.index("base=load('base')")],ns); fill=ns['fill']
A='assets/mascot/'; OUT=sys.argv[1]+'/out/'
E={'receipt':[(228,142,33,38,8),(330,168,35,40,10)],'calendar':[(144.5,233,37,42,3),(275,221,37,43,3)],'jar':[(316,157,33,39,8),(416.5,188.5,38,40,10)],'card':[(239,145.5,32.5,35.5,-5),(331.5,162,25,31,8)],
'categories':[(209.5,256.5,29,33,0),(310,278,33,34.5,5)],'globe':[(131,184.5,39.5,45,3),(275,187.5,40,46,-2)],'payslip':[(255,173,31,35.5,15),(353,199,39,44,10)]}
TILT={'receipt':12,'calendar':-4,'jar':16,'card':9,'categories':12,'globe':0,'payslip':14}
def ell(sz,e,g=0,blur=0):
    s=4; im=Image.new('L',(sz[0]*s,sz[1]*s)); cx,cy,rx,ry,ro=e; a=math.radians(ro); P=[]
    for i in range(120):
        t=i*math.pi/60; x,y=(rx+g)*math.cos(t),(ry+g)*math.sin(t); P.append(((cx+x*math.cos(a)-y*math.sin(a))*s,(cy+x*math.sin(a)+y*math.cos(a))*s))
    ImageDraw.Draw(im).polygon(P,fill=255); im=im.resize(sz,Image.LANCZOS)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur)) if blur else im).astype(np.float32)/255
meta={}; prev=[]
for n,es in E.items():
    im=Image.open(f'{A}scene-{n}.png').convert('RGBA'); p=np.asarray(im).astype(np.float32)/255; sz=im.size; rgb=p[...,:3]
    hide=np.maximum(*[ell(sz,e,8) for e in es]); lum=rgb@np.array([.299,.587,.114],np.float32)
    teal=(rgb[...,1]-rgb[...,0]>.22)&(lum>.3)  # leave brows and mouths out of the fill
    ys,xs=np.where(hide>0); b=(slice(max(ys.min()-14,0),ys.max()+14),slice(max(xs.min()-14,0),xs.max()+14))
    sk=fill(rgb[b],((hide[b]<.02)&teal[b]&(p[...,3][b]>.9)).astype(np.float32),500); h,w=sk.shape[:2]; o=np.zeros((h,w,4),np.float32)
    m=np.maximum(*[ell(sz,e,3,.8) for e in es])[b]; s=4; ln=Image.new('L',(w*s,h*s)); d=ImageDraw.Draw(ln); ta=math.radians(TILT[n])
    for cx,cy,rx,ry,_ in es:
        P=[]
        for k in range(-20,21):
            u=k/20; x=u*rx*.98; y=ry*(.24+.34*(1-u*u)); P.append(((cx+x*math.cos(ta)-y*math.sin(ta)-b[1].start)*s,(cy+x*math.sin(ta)+y*math.cos(ta)-b[0].start)*s))
        d.line(P,fill=255,width=20,joint='curve')
    ln=np.asarray(ln.resize((w,h),Image.LANCZOS)).astype(np.float32)/255
    c=sk*(1-ln[...,None])+np.array([.055,.075,.15])*ln[...,None]; o[...,:3]=c; o[...,3]=np.maximum(m,ln*m)
    q=Image.fromarray((np.clip(o,0,1)*255+.5).astype(np.uint8)); q.save(f'{OUT}blink_{n}.png',optimize=True); meta[n]={'size':sz,'blink':[int(b[1].start),int(b[0].start),w,h]}
    v=Image.new('RGBA',(600,600),(17,22,31,255)); v.alpha_composite(im); v.alpha_composite(q,(int(b[1].start),int(b[0].start))); prev.append(v)
im=Image.open(A+'scene-categories.png').convert('RGBA'); a=np.asarray(im).copy(); yy,xx=np.mgrid[0:a.shape[0],0:a.shape[1]]
seen=a[...,3]>40; balls={'red':(155,57),'yellow':(363,48),'blue':(54,194),'purple':(487,193)}; mb={}
for k,(cx,cy) in balls.items():
    r=((xx-cx)**2+(yy-cy)**2<58**2)&seen; 
    if k in('blue','purple'): r&=(a[...,2]>a[...,0]*.6)&(yy<cy+52)
    Y,X=np.where(r&((xx-cx)**2+(yy-cy)**2<50**2)); x0,x1,y0,y1=X.min(),X.max()+1,Y.min(),Y.max()+1; mb[k]=[int(x0),int(y0),int(x1-x0),int(y1-y0)]
    c=a[y0:y1,x0:x1].copy(); m=Image.new('L',((x1-x0)*4,(y1-y0)*4)); ImageDraw.Draw(m).ellipse([3,3,(x1-x0)*4-4,(y1-y0)*4-4],fill=255); c[...,3]=np.minimum(255,np.asarray(m.resize((x1-x0,y1-y0),Image.LANCZOS)))
    Image.fromarray(c).save(f'{OUT}ball_{k}.png',optimize=True)
top=(yy<128)|((yy<244)&((xx<106)|(xx>434))&~((yy>236)))
for cx,cy in(balls['blue'],balls['purple']): top|=((xx-cx)**2+(yy-cy)**2<53**2)&(yy<247)
b=a.copy(); b[top,3]=0; Image.fromarray(b).save(OUT+'juggler.png',optimize=True); v=Image.new('RGBA',(600,600),(120,60,160,255)); v.alpha_composite(Image.fromarray(b)); prev.append(v)
v=Image.new('RGBA',(600,600),(120,60,160,255)); [v.alpha_composite(Image.open(f'{OUT}ball_{k}.png'),tuple(mb[k][:2])) for k in mb]; prev.append(v)
meta['categories']['balls']=mb; json.dump(meta,open(OUT+'scenes.json','w'))
O=Image.new('RGB',(3*400,3*400)); [O.paste(v.convert('RGB').resize((400,400)),(i%3*400,i//3*400)) for i,v in enumerate(prev)]; O.save(sys.argv[1]+'/scenes.png'); print(mb)
