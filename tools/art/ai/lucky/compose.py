import numpy as np
from PIL import Image, ImageOps
def load(d,i,mirror=False,anchor='cx'):
  im=Image.open(f'/tmp/lucky/{d}/f{i:02d}.png'); cx=float(open(f'/tmp/lucky/{d}/f{i:02d}.cx').read())
  if mirror: im=ImageOps.mirror(im); cx=im.width-cx
  if anchor=='box': cx=im.width/2
  return im,cx
def strip(frames,name):
  out=Image.new('RGBA',(128*len(frames),128),(0,0,0,0))
  for k,(im,cx) in enumerate(frames):
    x=round(64-cx); x=min(max(x,0),128-im.width); y=127-im.height
    out.alpha_composite(im,(k*128+x,y))
  out.save(f'/tmp/lucky/out/{name}.png'); return out
W=[load('walk',i) for i in range(4)]
strip(W,'lucky_walk')
strip([load('crouch',i) for i in range(4)],'lucky_crouch_walk')
strip([load('hitdeath',1),load('hitdeath',3),load('hitdeath',2)],'lucky_hit')
strip([load('hitdeath',4),load('hitdeath',5,mirror=True,anchor='box'),load('hitdeath',6,anchor='box'),load('hitdeath',7,anchor='box')],'lucky_death')
# idle: standing frame + breath (shift upper 55% up by 0/1/2/1 px)
base,cx=load('hitdeath',0)
a=np.asarray(base); h=a.shape[0]; cut=int(h*0.55)
fr=[]
for dy in (0,1,2,1):
  b=np.zeros_like(a); b[cut:]=a[cut:]
  up=a[:cut]; b[0:cut-dy]=np.where(up[dy:cut,...,3:]>0, up[dy:cut], b[0:cut-dy]) if dy else up
  if dy: b[cut-dy:cut]=np.where(a[cut-dy:cut,...,3:]>0,a[cut-dy:cut],b[cut-dy:cut])
  fr.append((Image.fromarray(b,'RGBA'),cx))
strip(fr,'lucky_idle')
print('ok')
