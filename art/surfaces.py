"""Packs scanned surfaces from Poly Haven (CC0) for the street.
python -I surfaces.py folder_with_the_scans out_folder
walls.webp: one row per surface, colour on the left and normals on the right. walls-small.webp: colours only, for phones.
asphalt.webp: normals in red and green, height in blue. asphalt-tone.webp: how light the stones are."""
import sys, numpy as np
from PIL import Image
src,out=sys.argv[1:3]
WALLS='brick_wall_006 factory_brick brick_wall_10 brick_wall_13 concrete_wall_008 grey_plaster_02 concrete_pavement_02'.split()
def pic(n,k,s): return Image.open(f'{src}/{n}_{k}.jpg').convert('RGB').resize((s,s),Image.LANCZOS)
for name,s,normals in(('walls',512,True),('walls-small',256,False)):
    sheet=Image.new('RGB',(s*(2 if normals else 1),s*len(WALLS)))
    for i,n in enumerate(WALLS):
        sheet.paste(pic(n,'diff',s),(0,i*s))
        if normals: sheet.paste(pic(n,'nor',s),(s,i*s))
    sheet.save(f'{out}/{name}.webp',quality=74 if normals else 70,method=6)
n='asphalt_pit_lane'; s=1024
a=np.asarray(pic(n,'nor',s)).astype(float)/255*2-1; h=np.asarray(pic(n,'disp',s)).astype(float)[...,0]; t=np.asarray(pic(n,'diff',s)).astype(float).mean(-1)
def even(x,lo=.5,hi=99.5): lo,hi=np.percentile(x,[lo,hi]); return np.clip((x-lo)/(hi-lo),0,1)
tilt=a[...,:2]*(.32/a[...,:2].std()); tilt[...,1]*=-1
Image.fromarray((np.clip(np.dstack([tilt*.5+.5,even(h)]),0,1)*255+.5).astype('uint8')).save(f'{out}/asphalt.webp',quality=74,method=6)
Image.fromarray((even(t)*255+.5).astype('uint8')).resize((512,512),Image.LANCZOS).save(f'{out}/asphalt-tone.webp',quality=62,method=6)
