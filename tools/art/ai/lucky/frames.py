"""frames.py <dir> <outname> [height=116]: stitch q??.png -> full, split figures L->R, shared scale, mute, shared palette, outline -> 128 strip"""
import sys, numpy as np, colorsys
from PIL import Image
from scipy import ndimage
d,name=sys.argv[1],sys.argv[2]; TH=int(sys.argv[3]) if len(sys.argv)>3 else 116
q=[[Image.open(f'{d}/q{x}{y}.png').convert('RGB') for x in (0,1)] for y in (0,1)]
W,H=q[0][0].size; full=Image.new('RGB',(W*2,H*2))
for y in (0,1):
  for x in (0,1): full.paste(q[y][x],(x*W,y*H))
full.save(f'{d}/full.png')
a=np.asarray(full).astype(int); r,g,b=a[...,0],a[...,1],a[...,2]
fg=~((r-g>60)&(b-g>50)); fg=ndimage.binary_opening(fg,iterations=1)
lab,n=ndimage.label(ndimage.binary_dilation(fg,iterations=4))
objs=[(s,i+1) for i,s in enumerate(ndimage.find_objects(lab)) if (s[0].stop-s[0].start)*(s[1].stop-s[1].start)>60000]
objs.sort(key=lambda t:(t[0][0].start//400,t[0][1].start))
maxh=max(s[0].stop-s[0].start for s,_ in objs); sc=float(sys.argv[4]) if len(sys.argv)>4 else TH/maxh
print('scale',sc)
figs=[]
for s,li in objs:
  crop=a[s].astype(np.uint8); m=ndimage.binary_erosion(fg[s]&(lab[s]==li),iterations=1)
  w=max(1,round(crop.shape[1]*sc)); h=max(1,round(crop.shape[0]*sc))
  pm=np.dstack([crop,(m*255).astype(np.uint8)]).astype(float); pm[...,:3]*=pm[...,3:]/255
  sm=np.asarray(Image.fromarray(pm.astype(np.uint8),'RGBA').resize((w,h),Image.BOX)).astype(float)
  al=sm[...,3]; rgb=np.where(al[...,None]>0,sm[...,:3]*255/np.maximum(al[...,None],1),0)
  mask=al>120
  out=rgb.copy()
  for yy,xx in zip(*np.nonzero(mask)):
    hh,l,sat=colorsys.rgb_to_hls(*(rgb[yy,xx]/255)); sat*=0.82
    rr,gg,bb=colorsys.hls_to_rgb(hh,l,sat); t=max(0,0.45-l)/0.45*0.35
    out[yy,xx]=[(rr*(1-t)+0.18*t)*255,(gg*(1-t)+0.22*t)*255,(bb*(1-t)+0.32*t)*255]
  # anchor x: centroid of top 45% (head+torso)
  top=mask[:int(h*0.45)]; ys,xs=np.nonzero(top); cx=xs.mean()
  figs.append((out.clip(0,255).astype(np.uint8),mask,cx,s))
# shared palette
allpx=np.concatenate([f[0][f[1]] for f in figs])[None]
pal=Image.fromarray(allpx.astype(np.uint8),'RGB').quantize(40,method=Image.MEDIANCUT)
strip=Image.new('RGBA',(128*len(figs),128),(0,0,0,0))
for i,(rgb,mask,cx,s) in enumerate(figs):
  qi=np.asarray(Image.fromarray(rgb,'RGB').quantize(palette=pal,dither=Image.NONE).convert('RGB'))
  h,w=mask.shape; pad=np.zeros((h+2,w+2,4),np.uint8); pad[1:-1,1:-1,:3]=qi; pad[1:-1,1:-1,3]=mask*255
  mk=pad[...,3]>0; ring=ndimage.binary_dilation(mk)&~mk; pad[ring]=[22,20,30,255]
  fi=Image.fromarray(pad,'RGBA'); fi.save(f'{d}/f{i:02d}.png'); open(f'{d}/f{i:02d}.cx','w').write(str(cx+1))
  x=round(64-(cx+1)); y=127-fi.height
  strip.alpha_composite(fi,(i*128+x,max(0,y))) if 0<=x and x+fi.width<=128 else strip.paste(fi.crop((max(0,-x),0,min(fi.width,128-x),fi.height)),(i*128+max(0,x),max(0,y)),fi.crop((max(0,-x),0,min(fi.width,128-x),fi.height)))
strip.save(f'{d}/{name}.png'); print(len(figs),[ (f[1].shape) for f in figs])
