# 好運姐 128 定案參考圖：從 Meta 矩陣 A 取 A1（左上第 1 個），去洋紅、縮到 116 高、降彩度＋暗部偏藍灰、限 40 色、1 px 外框。
# 原圖 meta_matrix_A.png 在專案檔案 game/lucky-128/（不進 git），放到 art/meta/raw/lucky01/ 再跑。
import numpy as np, colorsys
from PIL import Image
from scipy import ndimage
full=np.asarray(Image.open('art/meta/raw/lucky01/meta_matrix_A.png').convert('RGB')).astype(int)
a=full[:1152//2+40, :1024]  # top-left quadrant region holds A1 & A2
r,g,b=a[...,0],a[...,1],a[...,2]
fg=~((r-g>60)&(b-g>50))
lab,n=ndimage.label(ndimage.binary_dilation(fg,iterations=6))
objs=sorted([s for s in ndimage.find_objects(lab) if s[0].stop-s[0].start>200],key=lambda s:s[1].start)
s=objs[0]
crop=a[s].astype(np.uint8); m=ndimage.binary_erosion(fg[s],iterations=1)
H=116; sc=H/crop.shape[0]; W=round(crop.shape[1]*sc)
im=Image.fromarray(np.dstack([crop,(m*255).astype(np.uint8)]),'RGBA')
# premultiplied box resize
pm=np.asarray(im).astype(float); pm[...,:3]*=pm[...,3:]/255
sm=np.asarray(Image.fromarray(pm.astype(np.uint8),'RGBA').resize((W,H),Image.BOX)).astype(float)
al=sm[...,3]; rgb=np.where(al[...,None]>0, sm[...,:3]*255/np.maximum(al[...,None],1),0)
mask=al>120
# mute: desaturate 18%, cool shadows
out=rgb.copy()
for y in range(H):
  for x in range(W):
    if not mask[y,x]: continue
    h,l,sat=colorsys.rgb_to_hls(*(rgb[y,x]/255))
    sat*=0.82
    rr,gg,bb=colorsys.hls_to_rgb(h,l,sat)
    t=max(0,0.45-l)/0.45*0.35
    rr,gg,bb=rr*(1-t)+0.18*t, gg*(1-t)+0.22*t, bb*(1-t)+0.32*t
    out[y,x]=[rr*255,gg*255,bb*255]
img=Image.fromarray(np.dstack([out.clip(0,255).astype(np.uint8),(mask*255).astype(np.uint8)]),'RGBA')
q=img.convert('RGB').quantize(40,method=Image.MEDIANCUT).convert('RGB')
q=np.dstack([np.asarray(q),(mask*255).astype(np.uint8)])
# 1px selout outline
pad=np.zeros((H+2,W+2,4),np.uint8); pad[1:-1,1:-1]=q
mk=pad[...,3]>0
ring=ndimage.binary_dilation(mk)&~mk
pad[ring]=[22,20,30,255]
frame=Image.new('RGBA',(128,128),(0,0,0,0))
fi=Image.fromarray(pad,'RGBA')
frame.alpha_composite(fi,((128-fi.width)//2,126-fi.height+1))
frame.save('art/lucky/lucky_ref_128.png'); print(fi.size)
