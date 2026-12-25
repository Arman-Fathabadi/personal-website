"""Packs the pictures from rooms.py into one sheet: eight shops in two columns, then a row of eight flats.
python sheet.py rooms_dir out.webp [width]"""
import sys, numpy as np
from PIL import Image
src,out=sys.argv[1:3]; W=int(sys.argv[3]) if len(sys.argv)>3 else 2048
SHOPS='noodles pharmacy laundry cafe books pizza market records'.split()
sw,sh,fw,fh=W//2,W*65//256,W//8,W*3//16
sheet=Image.new('RGB',(W,sh*4+fh))
def even(im,goal):
    """Brings rooms to a similar brightness, as a camera exposing for the street would show them."""
    a=np.asarray(im.convert('RGB')).astype(float)/255; l=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); y=(l@[.2126,.7152,.0722]).mean()
    l=l*(goal/y)**.75; l=l*(1+l/1.6)/(1+l); a=np.where(l<=.0031308,l*12.92,1.055*np.clip(l,0,1)**(1/2.4)-.055); return Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8'))
for i,n in enumerate(SHOPS): sheet.paste(even(Image.open(f'{src}/{n}.png'),.17).resize((sw,sh),Image.LANCZOS),(i%2*sw,i//2*sh))
for i in range(8): sheet.paste(even(Image.open(f'{src}/flat{i}.png'),.10).resize((fw,fh),Image.LANCZOS),(i*fw,4*sh))
sheet.save(out,quality=80,method=6); print(sheet.size)
