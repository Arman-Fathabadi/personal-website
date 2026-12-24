"""Original coupe, built from section curves. Blender axes: +Y nose, +Z up, metres."""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

WB=1.32; WR=0.345

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def pchip(xs,ys):
    xs=np.array(xs,float); ys=np.array(ys,float)
    o=np.argsort(xs); xs,ys=xs[o],ys[o]
    h=np.diff(xs); d=np.diff(ys)/h; m=np.zeros_like(ys)
    for i in range(1,len(xs)-1):
        if d[i-1]*d[i]>0:
            w1=2*h[i]+h[i-1]; w2=h[i]+2*h[i-1]; m[i]=(w1+w2)/(w1/d[i-1]+w2/d[i])
    m[0],m[-1]=d[0],d[-1]
    def f(x):
        x=min(max(x,xs[0]),xs[-1]); i=min(max(np.searchsorted(xs,x)-1,0),len(xs)-2)
        t=(x-xs[i])/h[i]
        return float((1+2*t)*(1-t)**2*ys[i]+t*(1-t)**2*h[i]*m[i]+t*t*(3-2*t)*ys[i+1]+t*t*(t-1)*h[i]*m[i+1])
    return f

def curves(p):
    return {k:pchip(*zip(*v)) for k,v in p.items() if k in ('W','S','F','C','R','G','E','floor')}

COUPE=dict(
  # half width of the body at its widest
  W=[(-2.2,.80),(-1.95,.915),(-1.32,.985),(-.75,.955),(0,.915),(.7,.925),(1.32,.955),(1.85,.89),(2.12,.76)],
  # shoulder line height and how far it sits in from W
  S=[(-2.2,.80),(-1.95,.845),(-1.32,.875),(-.6,.82),(.1,.775),(.8,.745),(1.32,.735),(1.85,.62),(2.12,.51)],
  # top of the fender, just inside the shoulder
  F=[(-2.2,.86),(-1.95,.905),(-1.32,.945),(-.6,.875),(.1,.825),(.8,.80),(1.32,.80),(1.85,.675),(2.12,.55)],
  # centre line without cabin (bonnet, engine cover)
  C=[(-2.2,.89),(-1.95,.925),(-1.32,.96),(-.6,.92),(.1,.88),(.8,.82),(1.32,.765),(1.85,.655),(2.12,.555)],
  # roof line
  R=[(-1.95,.93),(-1.5,1.03),(-1.0,1.135),(-.4,1.215),(0,1.225),(.35,1.17),(.75,.985),(1.02,.81)],
  # half width of glass base, and of the roof edge
  G=[(-1.95,.42),(-1.5,.60),(-1.0,.715),(-.4,.765),(.2,.775),(.75,.755),(1.02,.72),(2.12,.5)],
  E=[(-1.95,.36),(-1.5,.47),(-1.0,.535),(-.4,.575),(0,.575),(.35,.565),(.75,.60),(1.02,.63),(2.12,.44)],
  floor=[(-2.2,.33),(-1.95,.23),(-1.2,.135),(1.6,.125),(2.12,.15)],
  cab=(-1.95,1.02),
  stations=[2.13,2.06,1.9,1.66,1.46,1.32,1.18,1.02,.88,.62,.36,.1,-.2,-.5,-.78,-1.0,-1.18,-1.32,-1.46,-1.7,-1.95,-2.1,-2.19],
  plan=(.33,.27), lean=.09, windscreen=(.36,.88), rear=(-1.7,-.78), side=(-1.18,.62),
)
SEDAN=dict(
  W=[(-2.4,.80),(-2.1,.90),(-1.42,.935),(-.7,.935),(0,.93),(.7,.93),(1.42,.93),(2.0,.88),(2.3,.78)],
  S=[(-2.4,.86),(-2.1,.90),(-1.42,.915),(-.6,.905),(.1,.885),(.8,.865),(1.42,.835),(2.0,.755),(2.3,.665)],
  F=[(-2.4,.93),(-2.1,.97),(-1.42,.98),(-.6,.955),(.1,.935),(.8,.92),(1.42,.895),(2.0,.81),(2.3,.70)],
  C=[(-2.4,.97),(-2.1,1.03),(-1.42,1.04),(-.6,1.0),(.1,.99),(.8,.975),(1.42,.93),(2.0,.845),(2.3,.72)],
  R=[(-1.75,1.045),(-1.4,1.20),(-1.0,1.365),(-.5,1.445),(0,1.46),(.35,1.42),(.75,1.23),(1.16,.955)],
  G=[(-1.75,.60),(-1.4,.68),(-1.0,.745),(-.4,.77),(.2,.77),(.75,.76),(1.16,.72),(2.3,.55)],
  E=[(-1.75,.52),(-1.4,.55),(-1.0,.575),(-.4,.60),(0,.605),(.35,.60),(.75,.63),(1.16,.64),(2.3,.48)],
  floor=[(-2.4,.33),(-2.1,.24),(-1.3,.18),(1.7,.17),(2.3,.2)],
  cab=(-1.75,1.16),
  stations=[2.31,2.24,2.05,1.78,1.56,1.42,1.28,1.16,1.0,.7,.38,.1,-.2,-.5,-.78,-1.0,-1.2,-1.42,-1.6,-1.75,-2.08,-2.28,-2.39],
  plan=(.34,.2), lean=.03, windscreen=(.38,1.0), rear=(-1.6,-1.0), side=(-1.2,.7),
)

def bump(v,at,s): return math.exp(-((v-at)/s)**2)

def section(c,p,y,wb):
    W=c['W'](y); S=c['S'](y); F=c['F'](y); C=c['C'](y); G=c['G'](y); E=c['E'](y); fl=c['floor'](y)
    a,b=p['cab']; inside=a<=y<=b
    tuck=.055*bump(y,-.1,.75); low=.03*bump(y,0,1.0)
    gz=lambda x: C+(F-C)*min(1,(x/(W-.13)))**2          # surface without cabin
    pts=[(0,fl),(W*.62,fl),(W-.07,fl+.005),(W-.022+low*.6,fl+.075),(W-tuck,fl+(S-fl)*.42),(W-.004-tuck*.25,fl+(S-fl)*.74),
         (W-.03,S),(W-.13,F)]
    zg=gz(G)+.004; pts.append((G+.012,zg))
    if inside:
        R=c['R'](y); R=max(R,gz(E)+.012)
        drop=.05*min(1,(R-zg)/.2)
        pts+=[(E,max(R-drop,gz(E)+.01)),(E*.55,max(R-drop*.22,gz(E*.55)+.012)),(0,max(R,C+.012))]
    else: pts+=[(E,gz(E)),(E*.55,gz(E*.55)),(0,C)]
    return pts

def cage(p,wb):
    c=curves(p); st=p['stations']; bm=bmesh.new(); rows=[]
    y0,y1=st[0],st[-1]
    for y in st:
        r=[]
        for x,z in section(c,p,y,wb):
            f,k=p['plan']; yy=y
            u=x/.9
            if y>1.0:
                q=min(1,((y-1.0)/(y0-1.0))**2); yy-=q*(f*u**2.6+p['lean']*max(0,(z-.3)/.25)**2)
            if y<-1.3: yy+=k*u**3*min(1,((-1.3-y)/(-1.3-y1))**2)
            r.append(bm.verts.new((x,yy,z)))
        rows.append(r)
    n=len(rows[0]); mats={'paint':0,'glass':1,'under':2}
    ws,rr,sd=p['windscreen'],p['rear'],p['side']
    for i in range(len(rows)-1):
        ya,yb=st[i],st[i+1]; mid=(ya+yb)/2
        for j in range(n-1):
            f=bm.faces.new((rows[i][j],rows[i][j+1],rows[i+1][j+1],rows[i+1][j]))
            f.smooth=True
            if j<2: f.material_index=2
            elif j==8 and sd[0]<mid<sd[1]: f.material_index=1
            elif j>=9 and (ws[0]<mid<ws[1] or rr[0]<mid<rr[1]): f.material_index=1
    # front and rear faces: join the lower half of the end section to the upper half
    for r,front in ((rows[0],1),(rows[-1],0)):
        lo,hi=0,n-1
        bulge=[]
        while hi-lo>2:
            q=[r[lo],r[lo+1],r[hi-1],r[hi]]
            if not front: q.reverse()
            f=bm.faces.new(q); f.smooth=True; lo+=1; hi-=1
        q=[r[lo],r[lo+1],r[hi]]
        if hi-lo==2:
            if not front:q.reverse()
            f=bm.faces.new(q); f.smooth=True
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    cr=bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    for i in range(len(rows)-1):
        for j,v in ((2,.6),(3,.35),(6,.45),(8,.75),(9,.35)):
            e=bm.edges.get((rows[i][j],rows[i+1][j]))
            if e: e[cr]=v
    for r in (rows[0],rows[-1]):
        for j in range(n-1):
            e=bm.edges.get((r[j],r[j+1])); e[cr]=.35 if j not in(0,1) else .6
    me=bpy.data.meshes.new('body'); bm.to_mesh(me); bm.free()
    return me

def material(name,color,rough=.4,metal=0,coat=0,emit=None,alpha=1,trans=0):
    m=bpy.data.materials.get(name)
    if m: return m
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.03
    b.inputs['Transmission Weight'].default_value=trans; b.inputs['Alpha'].default_value=alpha
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); b.inputs['Emission Strength'].default_value=emit[1]
    return m

def obj(name,me,mats=()):
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o

def apply(o,**mods):
    pass

def bake(o):
    dg=bpy.context.evaluated_depsgraph_get(); dg.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
    o.modifiers.clear(); o.data=me; return o

def boolean(o,cutter,op='DIFFERENCE',keep=False):
    m=o.modifiers.new('b','BOOLEAN'); m.object=cutter; m.operation=op; m.solver='MANIFOLD'
    bpy.context.view_layer.update(); bake(o)
    if not keep: bpy.data.objects.remove(cutter)
    return o

def build_shell(p,wb,levels=3):
    me=cage(p,wb)
    o=obj('shell',me,[material('paint',(.8,.81,.83),.35,.1,1),material('glass',(.01,.012,.015),.03,0,0),material('under',(.01,.01,.012),.8)])
    mm=o.modifiers.new('m','MIRROR'); mm.use_clip=True; mm.merge_threshold=.0005
    s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=levels
    return bake(o)

def render(path,cam,look,fov=35,size=(960,540),samples=24,world=None):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.device='CPU'
    c=bpy.data.cameras.new('c'); c.angle=math.radians(fov); co=bpy.data.objects.new('c',c); sc.collection.objects.link(co)
    co.location=cam; co.rotation_euler=(Vector(look)-Vector(cam)).to_track_quat('-Z','Y').to_euler(); sc.camera=co
    sc.render.resolution_x,sc.render.resolution_y=size; sc.render.filepath=path; sc.render.image_settings.file_format='JPEG'
    sc.view_settings.view_transform='AgX'
    bpy.ops.render.render(write_still=True); bpy.data.objects.remove(co)

def studio():
    sc=bpy.context.scene; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.4,.5,1); w.node_tree.nodes['Background'].inputs[1].default_value=.35
    for loc,rot,sz,pw in (((0,0,5),(0,0,0),(1.2,6),500),((-5,1,3),(0,math.radians(-60),0),(1,6),350),((4,4,2.5),(math.radians(-55),0,math.radians(-45)),(1,4),250)):
        l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=sz; l.energy=pw; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=rot; sc.collection.objects.link(o)
    bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=1,y_segments=1,size=30); me=bpy.data.meshes.new('floor'); bm.to_mesh(me); obj('floor',me,[material('floor',(.12,.12,.13),.35)])
VIEWS={'f':((-3.4,5.0,1.1),(0,.2,.5)),'r':((3.6,-5.0,1.5),(0,-.2,.55)),'s':((-7.5,0,.9),(0,0,.6)),'t':((-2.6,3.4,3.6),(0,.1,.4))}
