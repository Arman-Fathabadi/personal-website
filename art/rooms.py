"""Rooms behind the windows of the chase street, rendered with Cycles.
python rooms.py out_dir name [name...]   Every picture is taken from in front of the opening, as far away as the room is deep,
so the back wall shows at half size. The shader relies on that to rebuild the room's depth.
Blender axes: +X right, +Z up, the opening lies in the plane y=0 and the room goes back to y=D."""
import bpy, math, sys, random
from mathutils import Vector, Matrix

def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
MATS={}
def mat(name,color,rough=.6,metal=0,emit=0,noise=0,scale=8,trans=0,stretch=(1,1,1)):
    if name in MATS: return MATS[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Transmission Weight'].default_value=trans
    if emit: b.inputs['Emission Color'].default_value=(*color,1); b.inputs['Emission Strength'].default_value=emit
    if noise:
        t=nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=6
        g=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch
        r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(*[c*(1-noise) for c in color],1); r.color_ramp.elements[1].color=(*[min(1,c*(1+noise)) for c in color],1)
        r.color_ramp.elements[0].position=.3; r.color_ramp.elements[1].position=.7
        nt.links.new(g.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],t.inputs['Vector']); nt.links.new(t.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color'])
    MATS[name]=m; return m
def tiles(name,a,b,scale,kind='CHECKER',mortar=(.3,.3,.3),rough=.25):
    if name in MATS: return MATS[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; p=nt.nodes['Principled BSDF']; p.inputs['Roughness'].default_value=rough
    g=nt.nodes.new('ShaderNodeTexCoord'); t=nt.nodes.new('ShaderNodeTexChecker' if kind=='CHECKER' else 'ShaderNodeTexBrick'); t.inputs['Scale'].default_value=scale
    t.inputs['Color1'].default_value=(*a,1); t.inputs['Color2'].default_value=(*b,1)
    if kind!='CHECKER':
        t.inputs['Mortar'].default_value=(*mortar,1); t.inputs['Mortar Size'].default_value=.012
        mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(math.radians(90),0,0); nt.links.new(g.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],t.inputs['Vector'])
    else: nt.links.new(g.outputs['Object'],t.inputs['Vector'])
    nt.links.new(t.outputs['Color'],p.inputs['Base Color']); MATS[name]=m; return m

def link(o): bpy.context.scene.collection.objects.link(o); return o
CUBE=None
def box(x,y,z,w,d,h,m,rot=0,bevel=.008):
    """x,y centre, z bottom."""
    me=bpy.data.meshes.new('b'); v=[(sx*w/2,sy*d/2,sz*h) for sz in(0,1) for sy in(-1,1) for sx in(-1,1)]
    me.from_pydata(v,[],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)]); me.materials.append(m)
    o=link(bpy.data.objects.new('b',me)); o.location=(x,y,z); o.rotation_euler[2]=rot
    if bevel and min(w,d,h)>bevel*3: q=o.modifiers.new('b','BEVEL'); q.width=bevel; q.segments=2
    return o
def round_(x,y,z,prof,m,seg=24,rot=None):
    me=bpy.data.meshes.new('l'); n=len(prof); v=[(r*math.cos(2*math.pi*i/seg),r*math.sin(2*math.pi*i/seg),h) for i in range(seg) for r,h in prof]
    f=[(i*n+j,((i+1)%seg)*n+j,((i+1)%seg)*n+j+1,i*n+j+1) for i in range(seg) for j in range(n-1)]; me.from_pydata(v,[],f); me.materials.append(m)
    for p in me.polygons:p.use_smooth=True
    o=link(bpy.data.objects.new('l',me)); o.location=(x,y,z)
    if rot:o.rotation_euler=rot
    return o
def lamp(x,y,z,w,d,power,color=(1,.86,.68)):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=w,d; l.energy=power; l.color=color; o=link(bpy.data.objects.new('a',l)); o.location=(x,y,z); o.visible_camera=False; return o
def pendant(x,y,z,top,shade,power=28,color=(1,.72,.42),r=.17):
    round_(x,y,z,[(.02,r*.95),(r*.45,r*.85),(r,0),(r*.97,0),(r*.42,r*.8)],shade); round_(x,y,z+.02,[(0,-.05),(.045,-.02),(.05,.02),(.03,.06)],mat('bulb%s'%(color,),color,emit=60))
    box(x,y,z+r*.95,.008,.008,top-z-r*.95,mat('cord',(.02,.02,.02)),bevel=0)
    l=bpy.data.lights.new('p','POINT'); l.energy=power; l.color=color; l.shadow_soft_size=.05; o=link(bpy.data.objects.new('p',l)); o.location=(x,y,z-.06)
def person(x,y,h,face,coat,seed=0,sit=False):
    """A plain figure from tubes; good enough for the size it is seen at."""
    R=random.Random(seed); s=h/1.75; skin=mat('skin%d'%(seed%3),((.45,.27,.18),(.2,.11,.07),(.6,.4,.3))[seed%3],.6); hair=mat('hair',(.02,.014,.01),.7); legs=mat('legs%d'%(seed%4),((.02,.025,.05),(.02,.02,.02),(.1,.08,.06),(.05,.06,.09))[seed%4],.8)
    M=Matrix.Translation((x,y,-.42*s if sit else 0))@Matrix.Rotation(face,4,'Z')
    def tube(pts,m):
        c=bpy.data.curves.new('c','CURVE'); c.dimensions='3D'; c.bevel_depth=1; c.bevel_resolution=4; c.use_fill_caps=True; q=c.splines.new('NURBS'); q.points.add(len(pts)-1); q.use_endpoint_u=True; q.order_u=3
        for p,(a,b,cc,r) in zip(q.points,pts): p.co=(a*s,b*s,cc*s,1); p.radius=r*s
        c.materials.append(m); o=link(bpy.data.objects.new('c',c)); o.matrix_world=M
    st=R.uniform(.02,.09)
    for k in(-1,1):
        if sit: tube([(k*.09,0,.92,.085),(k*.1,-.42,.93,.075),(k*.1,-.45,.5,.05),(k*.1,-.45,.44,.05)],legs)
        else: tube([(k*.09,0,.95,.095),(k*.10,k*st,.5,.07),(k*.10,k*st*1.6,.08,.05),(k*.10,k*st*1.6-.1,.04,.045)],legs)
        a=R.uniform(-.3,.12); tube([(k*.17,0,1.42,.06),(k*.25,.02,1.18,.05),(k*.22,a-.05,1.0,.04),(k*.18,a-.12,.95,.035)],coat)
    tube([(0,0,.86,.15),(0,0,1.05,.15),(0,0,1.3,.18),(0,0,1.46,.12),(0,0,1.52,.05)],coat)
    tube([(0,0,1.5,.05),(0,-.01,1.6,.075),(0,-.01,1.7,.09),(0,0,1.78,.05)],skin); tube([(0,.03,1.62,.07),(0,.03,1.72,.1),(0,.02,1.8,.06)],hair)
COAT=lambda i:mat('coat%d'%i,((.02,.02,.025),(.3,.05,.04),(.08,.1,.16),(.35,.28,.18),(.5,.5,.48),(.05,.12,.08))[i%6],.8)

def goods(x0,x1,y,z,d,R,palette,hmin=.12,hmax=.3,wmin=.05,wmax=.12,axis='x',fill=.95,rough=.35):
    """A shelf filled with packets, bottles or books. axis y runs along a side wall."""
    x=x0
    while x<x1-wmax:
        w=R.uniform(wmin,wmax); c=R.choice(palette); n=R.randint(1,4)
        for _ in range(n):
            if x+w>x1: break
            h=R.uniform(hmin,hmax) if _==0 else h
            if R.random()<fill:
                m=mat('g%.2f%.2f%.2f'%c,c,rough)
                (box(x+w/2,y,z,w*.92,d,h,m,bevel=0) if axis=='x' else box(y,x+w/2,z,d,w*.92,h,m,bevel=0))
            x+=w
BRIGHT=[(.6,.05,.04),(.7,.55,.08),(.05,.2,.5),(.75,.75,.72),(.08,.35,.15),(.8,.35,.05),(.55,.6,.65),(.3,.05,.2)]
BOOKS=[(.25,.05,.04),(.05,.09,.18),(.35,.3,.22),(.06,.14,.09),(.5,.45,.36),(.03,.03,.035),(.4,.2,.06),(.16,.05,.1)]
CLINIC=[(.8,.82,.83),(.1,.35,.6),(.75,.78,.8),(.1,.5,.35),(.85,.6,.2),(.7,.15,.15),(.8,.8,.8)]

def shell(W,H,D,wall,floor,ceil,back=None):
    box(W/2,D+.05,0,W+.4,.1,H,back or wall,bevel=0); box(-.05,D/2,0,.1,D,H,wall,bevel=0); box(W+.05,D/2,0,.1,D,H,wall,bevel=0)
    box(W/2,D/2,-.1,W,D,.1,floor,bevel=0); box(W/2,D/2,H,W,D,.1,ceil,bevel=0)
def shelves(x0,x1,D,z0,z1,step,R,pal,frame,depth=.36,**k):
    n=int((z1-z0)/step); box((x0+x1)/2,D-.02,z0,x1-x0,.02,z1-z0,frame,bevel=0)
    for i in range(n+1): box((x0+x1)/2,D-depth/2,z0+i*step-.025,x1-x0,depth,.025,frame,bevel=0)
    for i in range(int((x1-x0)/1.1)+1): box(x0+i*(x1-x0)/max(1,int((x1-x0)/1.1)),D-depth/2,z0,.03,depth,z1-z0,frame,bevel=0)
    for i in range(n): goods(x0+.04,x1-.04,D-depth/2-.03,z0+i*step,depth*.6,R,pal,hmax=min(step*.85,k.pop('hmax',9)) if 'hmax' in k else step*.82,hmin=step*.45,**k)
def sideshelves(x,sgn,y0,y1,z0,z1,step,R,pal,frame,depth=.36,**k):
    n=int((z1-z0)/step); cx=x+sgn*depth/2
    for i in range(n+1): box(cx,(y0+y1)/2,z0+i*step-.025,depth,y1-y0,.025,frame,bevel=0)
    for i in range(3): box(cx,y0+i*(y1-y0)/2,z0,depth,.03,z1-z0,frame,bevel=0)
    for i in range(n): goods(y0+.04,y1-.04,cx,z0+i*step,depth*.6,R,pal,hmin=step*.45,hmax=step*.82,axis='y',**k)

W,H,D=8.4,4.26,6.5
def sidewalls(R,frame,hues,light=None,z=1.5):
    """Pictures and wall lamps on the side walls, which are what you see when looking along the street."""
    for s in(0,1):
        x=.03 if s==0 else W-.03; k=1 if s==0 else -1
        for i in range(4):
            y=.75+i*1.45; w,h=R.uniform(.6,.95),R.uniform(.7,1.1); c=R.choice(hues); box(x,y,z,.05,w,h,frame); box(x+k*.03,y,z+.05,.02,w-.1,h-.1,mat('sp%.2f%.2f%.2f'%c,c,.5,noise=.8,scale=4),bevel=0)
            if light: box(x+k*.08,y+.72,2.2,.12,.12,.3,mat('sc',light,emit=9)); l=lamp(x+k*.3,y+.72,2.3,.15,.15,16,light)
def text(s,x,y,z,size,m,rot=0):
    f=bpy.data.curves.new('t','FONT'); f.body=s; f.size=size; f.extrude=.01; f.align_x='CENTER'; f.materials.append(m); o=link(bpy.data.objects.new('t',f)); o.location=(x,y,z); o.rotation_euler=(math.radians(90),0,rot)
WOOD=lambda:mat('wood',(.28,.15,.075),.45,noise=.45,scale=3,stretch=(1,8,8)); DARKWOOD=lambda:mat('dwood',(.09,.045,.025),.4,noise=.4,scale=3,stretch=(1,8,8))
STEEL=lambda:mat('steel',(.55,.56,.57),.25,1); BLACK=lambda:mat('black',(.015,.015,.017),.4); WHITE=lambda:mat('white',(.75,.74,.71),.5)

def noodles(R):
    shell(W,H,D,mat('redwall',(.32,.035,.025),.7,noise=.2),tiles('fl',(.05,.045,.04),(.07,.06,.055),2),mat('ceil',(.05,.03,.025),.8),DARKWOOD())
    box(4.6,4.2,0,6.6,.7,1.08,DARKWOOD()); box(4.6,4.05,1.08,6.9,1.0,.06,WOOD())
    for i in range(8): x=1.7+i*.8; round_(x,3.2,0,[(.2,0),(.2,.02),(.03,.04),(.03,.72),(.18,.74),(.18,.8),(0,.8)],BLACK())
    for i,x in enumerate((2.5,3.3,5.7)): person(x,3.15,1.7,math.pi,COAT(i+1),i+3,True)
    person(4.4,5.2,1.75,0,WHITE(),2); person(6.6,5.3,1.68,.4,WHITE(),4)
    shelves(1.2,7.6,D,1.5,2.7,.4,R,[(.7,.68,.6),(.5,.1,.06),(.1,.12,.2),(.65,.6,.5)],WOOD(),.3,rough=.2)
    for i in range(7): x=1.0+i*1.05; round_(x,3.6,2.55,[(.06,0),(.19,.07),(.23,.2),(.19,.33),(.06,.4)],mat('lantern',(1,.16,.05),emit=5)); lamp(x,3.6,2.5,.2,.2,14,(1,.35,.15))
    for i in range(5): box(1.6+i*1.3,D-.33,3.0,1.0,.04,.6,mat('menu%d'%i,(.9,.75,.5),emit=1.6))
    for y in(1.3,): 
        for x in(1.4,3.9,6.6): box(x,y,.7,1.1,.75,.05,WOOD()); box(x,y,0,.08,.08,.7,BLACK()); [box(x+k*.35,y+q*.62,0,.38,.36,.45,DARKWOOD()) for k in(-1,1) for q in(-1,1)]
    person(3.5,.7,1.7,math.pi,COAT(0),9,True); person(4.2,1.95,1.7,0,COAT(3),11,True)
    sidewalls(R,BLACK(),[(.7,.55,.35),(.5,.08,.05),(.1,.12,.18)],(1,.5,.22)); lamp(4.2,2,4.1,6,2,60,(1,.6,.35)); lamp(4.4,5.4,3.9,6,1,90,(1,.75,.5))
def pharmacy(R):
    shell(W,H,D,WHITE(),mat('lino',(.55,.57,.56),.2),WHITE())
    shelves(.3,8.1,D,.3,2.7,.4,R,CLINIC,WHITE()); sideshelves(0,1,.6,5.6,.2,2.6,.4,R,CLINIC,WHITE()); sideshelves(W,-1,.6,5.6,.2,2.6,.4,R,CLINIC,WHITE())
    for x in(2.7,5.7):
        for s in(-1,1):
            for z in(.25,.65,1.05): box(x+s*.2,2.7,z-.02,.36,3,.02,WHITE(),bevel=0); goods(1.3,4.1,x+s*.2,z,.24,R,CLINIC,.15,.3,axis='y')
        box(x,2.7,0,.04,3,1.5,WHITE())
        goods(x-.36,x+.36,1.18,.25,.1,R,CLINIC,.15,.33); goods(x-.36,x+.36,1.18,.65,.1,R,CLINIC,.15,.33); goods(x-.36,x+.36,1.18,1.05,.1,R,CLINIC,.15,.33)
    box(4.2,5.3,0,2.6,.6,1.05,WHITE()); person(4.4,5.8,1.7,0,mat('labcoat',(.8,.8,.8)),1); person(4.2,3.9,1.75,math.pi,COAT(2),5); person(7.0,2.6,1.65,1.2,COAT(1),8)
    g=mat('cross',(.05,.9,.35),emit=9); box(4.2,D-.45,3.05,.7,.05,.22,g); box(4.2,D-.46,2.81,.22,.05,.7,g)
    for y in(1.2,3.2,5.2):
        for x in(2.1,6.3): box(x,y,H-.04,1.8,.35,.03,mat('panel',(.92,.97,1),emit=9)); lamp(x,y,H-.08,1.8,.35,110,(.92,.97,1))
def laundry(R):
    shell(W,H,D,tiles('wt',(.62,.68,.7),(.58,.65,.68),4,'BRICK',(.4,.45,.47)),tiles('lf',(.6,.62,.62),(.12,.16,.2),2.2),WHITE())
    glass=mat('drum',(.02,.03,.04),.05); ring=mat('ring',(.7,.71,.72),.15,1)
    for row in(0,1):
        for i in range(9):
            x=.55+i*.92; z=.1+row*1.0; box(x,D-.42,z,.86,.8,.97,WHITE() if row==0 else STEEL(),bevel=.02); round_(x,D-.83,z+.45,[(0,.01),(.24,.0),(.25,.03),(.31,.03),(.32,0)],ring,28,(math.radians(90),0,0)); round_(x,D-.86,z+.45,[(0,.02),(.24,.0)],glass,28,(math.radians(90),0,0))
            box(x,D-.84,z+.82,.7,.02,.1,BLACK()); box(x+.2,D-.855,z+.85,.12,.01,.04,mat('led%d'%(R.randint(0,1)),((.1,1,.4),(1,.4,.1))[R.randint(0,1)],emit=6))
    for y0 in(1.2,):
        for i in range(4): x=.42; y=1+i*.95; box(x,y,.1,.8,.86,1.0,WHITE(),bevel=.02); round_(x+.42,y,.55,[(0,.01),(.24,0),(.25,.03),(.31,.03),(.32,0)],ring,28,(0,math.radians(90),0))
    box(4.6,2.8,.45,3.6,.42,.05,WOOD()); [box(x,2.8,0,.06,.36,.45,STEEL()) for x in(3,4.6,6.2)]
    person(4.2,2.75,1.7,0,COAT(1),4,True); person(6.4,5.1,1.7,math.pi,COAT(3),7); box(5.2,2.8,.5,.5,.35,.3,mat('basket',(.1,.35,.6)))
    box(8.0,2.2,0,.7,.7,1.85,mat('vend',(.5,.04,.04),.3)); box(7.64,2.2,.6,.02,.55,1.0,mat('vendl',(.8,.95,1),emit=5))
    for i in range(3): box(8.0,3.5+i*.95,.1,.8,.86,1.0,WHITE(),bevel=.02); box(8.0,3.5+i*.95,1.12,.8,.86,1.0,STEEL(),bevel=.02); [round_(7.58,3.5+i*.95,q,[(0,.01),(.24,0),(.25,.03),(.31,.03),(.32,0)],ring,28,(0,math.radians(-90),0)) for q in(.55,1.57)]
    sidewalls(R,STEEL(),[(.05,.25,.6),(.8,.8,.78),(.75,.3,.05)],None,2.3)
    text('OPEN 24 HOURS',4.2,D-.06,2.75,.5,mat('blue',(.03,.2,.55),.4))
    for y in(1.2,3.1,5.0):
        for x in(2.1,6.3): box(x,y,H-.05,2.2,.14,.05,mat('tube',(.85,.95,1),emit=22)); lamp(x,y,H-.1,2.2,.14,105,(.85,.95,1))
def cafe(R):
    shell(W,H,D,mat('plaster',(.5,.43,.34),.9,noise=.12,scale=2),mat('oak',(.3,.18,.1),.35,noise=.35,scale=2.5,stretch=(1,7,1)),mat('cc',(.03,.03,.03),.9),tiles('br',(.3,.11,.07),(.36,.15,.09),4,'BRICK',(.35,.32,.28),.8))
    box(5.4,4.6,0,5.2,.75,1.05,DARKWOOD()); box(5.4,4.55,1.05,5.4,.9,.05,mat('marble',(.7,.68,.65),.15,noise=.15)); box(6.6,4.75,1.1,.95,.5,.5,STEEL(),bevel=.04); box(6.6,4.75,1.6,.8,.4,.08,mat('cups',(.8,.8,.78)))
    box(4.0,4.55,1.1,1.7,.55,.42,mat('case',(.95,.8,.55),emit=1.5)); goods(3.25,4.75,4.25,1.15,.1,R,[(.5,.25,.08),(.6,.35,.12),(.35,.15,.06)],.06,.12,.1,.18)
    for z in(1.65,2.1,2.55): box(5.4,D-.16,z,5,.28,.04,WOOD()); goods(3,7.8,D-.16,z+.04,.16,R,[(.75,.73,.7),(.2,.1,.05),(.1,.2,.18),(.6,.4,.2)],.1,.3,.07,.14,fill=.7)
    box(1.6,D-.05,1.6,1.9,.05,1.5,BLACK()); [box(1.6-R.uniform(0,.3),D-.09,1.8+i*.19,1.0+R.uniform(-.2,.3),.01,.035,WHITE(),bevel=0) for i in range(6)]
    for x,y in((1.3,3.9),(1.4,1.5),(3.9,1.8),(6.7,1.6),(3.4,3.2)): round_(x,y,0,[(.22,0),(.22,.02),(.03,.04),(.03,.72),(.38,.73),(.38,.76),(0,.76)],WOOD()); round_(x+.1,y,.76,[(0,0),(.04,.01),(.045,.09)],WHITE()); [box(x+k*.62,y,0,.4,.42,.45,DARKWOOD()) or box(x+k*.82,y,.45,.05,.42,.45,DARKWOOD()) for k in(-1,1)]
    person(5.6,5.4,1.7,0,COAT(0),2); person(2.0,1.5,1.7,-math.pi/2,COAT(3),4,True); person(3.3,1.8,1.7,math.pi/2,COAT(1),7,True); person(7.3,1.6,1.7,-math.pi/2,COAT(2),8,True); person(4.6,3.8,1.72,math.pi,COAT(5),10)
    for x,y in((1.3,1.6),(2.9,1.6),(4.5,1.6),(6.1,1.6),(7.6,1.6),(3.6,4.3),(4.9,4.3),(6.2,4.3),(7.5,4.3)): pendant(x,y,2.5,H,BLACK(),32)
    sidewalls(R,BLACK(),[(.6,.3,.12),(.12,.25,.25),(.65,.6,.5),(.3,.08,.06)],(1,.7,.4)); lamp(4.2,3,4.1,6,4,50,(1,.75,.5)); lamp(5.4,6,3.3,5,.3,40,(1,.7,.4))
def books(R):
    w=WOOD(); shell(W,H,D,mat('gw',(.05,.11,.09),.8),mat('oak2',(.24,.13,.07),.4,noise=.35,scale=2.5,stretch=(1,7,1)),mat('cream',(.5,.45,.36),.9))
    k=dict(wmin=.022,wmax=.055,rough=.6)
    shelves(.1,8.3,D,.1,3.3,.36,R,BOOKS,w,.32,**k); sideshelves(0,1,.5,5.9,.1,3.3,.36,R,BOOKS,w,.32,**k); sideshelves(W,-1,.5,5.9,.1,3.3,.36,R,BOOKS,w,.32,**k)
    for x,y in((2.6,1.6),(5.8,1.6),(4.2,3.7)):
        box(x,y,.72,1.7,.95,.05,w); [box(x+a*.75,y+b*.38,0,.07,.07,.72,w) for a in(-1,1) for b in(-1,1)]
        for i in range(12): c=R.choice(BOOKS+BRIGHT); box(x-.66+(i%6)*.265,y-.2+(i//6)*.4,.77,.17,.24,R.uniform(.03,.22),mat('g%.2f%.2f%.2f'%c,c,.5),R.uniform(-.1,.1),0)
    person(3.4,2.6,1.72,.3,COAT(2),5); person(7.2,4.6,1.66,-1.4,COAT(1),7); person(1.2,4.4,1.75,1.5,COAT(3),3)
    for x in(1.6,4.2,6.8):
        for y in(1.7,4.3): pendant(x,y,2.8,H,mat('brass',(.6,.38,.12),.25,1),45,(1,.78,.5),.24)
    lamp(4.2,3.2,4.1,7,5,130,(1,.8,.58))
def pizza(R):
    shell(W,H,D,mat('pw',(.55,.42,.27),.9,noise=.1,scale=2),tiles('pc',(.55,.5,.42),(.28,.03,.025),2),mat('pcl',(.4,.36,.3),.9),tiles('pt',(.6,.57,.5),(.55,.52,.45),4,'BRICK',(.35,.3,.25)))
    o=box(6.3,5.8,1.0,2.2,1.3,1.5,tiles('ob',(.28,.09,.05),(.35,.13,.07),6,'BRICK',(.3,.27,.23),.8)); box(6.3,5.12,1.25,.95,.05,.42,mat('fire',(1,.3,.05),emit=14)); lamp(6.3,4.9,1.4,.8,.3,40,(1,.4,.12)).rotation_euler=(math.radians(-90),0,0); box(6.3,5.8,0,2.2,1.3,1.0,WHITE())
    box(3.6,4.5,0,6.0,.7,1.05,mat('cr',(.35,.04,.03),.35)); box(3.6,4.45,1.05,6.2,.85,.05,STEEL()); box(2.4,4.4,1.1,2.6,.5,.35,mat('pcase',(1,.8,.5),emit=1.8)); [round_(1.4+i*.55,4.12,1.2,[(0,.02),(.2,.02),(.23,.05),(.24,.0)],mat('pz',(.65,.3,.08),.6,noise=.5,scale=14),24,(math.radians(35),0,0)) for i in range(4)]
    for i in range(4): box(1.2+i*1.15,D-.1,2.35,1.05,.05,.8,mat('pm%d'%i,(.95,.85,.65),emit=1.7)); [box(1.2+i*1.15,D-.14,2.5+q*.12,.7,.01,.03,BLACK(),bevel=0) for q in range(4)]
    for x,y in((1.4,2.3),(4.2,2.3),(6.9,2.3),(2.8,.9),(5.6,.9)): box(x,y,.72,.95,.7,.05,mat('cloth',(.6,.05,.04),.7)); box(x,y,0,.08,.08,.72,BLACK()); [box(x+k*.72,y,0,.4,.42,.46,WOOD()) for k in(-1,1)]
    person(3.5,5.4,1.75,0,WHITE(),1); person(5.0,5.5,1.7,.6,WHITE(),5); person(.7,2.3,1.7,math.pi/2,COAT(2),6,True); person(4.9,2.3,1.7,-math.pi/2,COAT(1),7,True); person(3.5,2.3,1.7,math.pi/2,COAT(4),9,True); person(2.6,3.8,1.74,math.pi,COAT(0),12)
    for x in(1.4,2.8,4.2,5.6,6.9): pendant(x,1.9,2.45,H,mat('ps',(.4,.04,.03),.3),42,(1,.74,.44),.22)
    sidewalls(R,DARKWOOD(),[(.6,.12,.06),(.15,.3,.12),(.7,.6,.4)],(1,.75,.45)); lamp(4.2,2.4,4.1,7,4,90,(1,.8,.55)); lamp(3.5,5.6,4.0,5,1,90,(1,.85,.65))
def market(R):
    shell(W,H,D,WHITE(),mat('mf',(.4,.38,.35),.25,noise=.1),WHITE()); FR=[(.75,.1,.04),(.85,.5,.05),(.25,.5,.06),(.85,.7,.08),(.35,.04,.12),(.1,.3,.05)]
    for i in range(6):
        x=.2+i*1.35; box(x+.65,D-.4,0,1.3,.75,2.5,BLACK()); box(x+.65,D-.72,.2,1.18,.04,2.2,mat('fr',(.85,.95,1),emit=1.1))
        for z in(.3,.68,1.06,1.44,1.82): goods(x+.1,x+1.2,D-.84,z,.07,R,BRIGHT+CLINIC,.2,.3,.06,.09,rough=.15)
    for x0 in(.3,3.0,5.7):
        for row in range(3):
            for i in range(4):
                c=R.choice(FR); x=x0+.3+i*.56; y=1.0+row*.5; z=.35+row*.22; box(x,y,z,.54,.48,.2,WOOD()); f=mat('f%.2f%.2f%.2f'%c,c,.35)
                for q in range(22): r=.055; round_(x+R.uniform(-.2,.2),y+R.uniform(-.17,.17),z+.17+R.uniform(0,.06),[(0,-r),(r*.7,-r*.7),(r,0),(r*.7,r*.7),(0,r)],f,8)
    sideshelves(0,1,2.8,5.6,.2,2.4,.44,R,BRIGHT,STEEL()); sideshelves(W,-1,2.8,5.6,.2,2.4,.44,R,BRIGHT,STEEL())
    for z in(.2,.6,1.0): box(4.2,3.7,z-.02,3.6,.7,.02,STEEL(),bevel=0); goods(2.45,5.95,3.45,z,.2,R,BRIGHT,.2,.34)
    person(2.6,2.6,1.7,.5,COAT(1),3); person(6.6,2.7,1.74,math.pi,COAT(0),6); person(7.0,4.6,1.66,2.2,COAT(4),8)
    for i in range(3): box(1.5+i*2.7,3.2,2.9,1.6,.03,.5,mat('ms',(.85,.3,.03),.5))
    sidewalls(R,WHITE(),[(.8,.3,.03),(.1,.4,.08),(.75,.08,.04)],None,2.6)
    for y in(1.0,2.9,4.8):
        for x in(2.1,6.3): box(x,y,H-.05,2.4,.16,.05,mat('mt',(1,.96,.88),emit=20)); lamp(x,y,H-.1,2.4,.16,115,(1,.95,.86))
def records(R):
    shell(W,H,D,mat('rw',(.09,.035,.1),.8),mat('rf',(.08,.07,.07),.3,noise=.2),BLACK()); P=BRIGHT+BOOKS
    for z in(.95,1.32,1.69,2.06,2.43,2.8):
        for i in range(21): c=R.choice(P); box(.35+i*.385,D-.04,z,.32,.02,.32,mat('g%.2f%.2f%.2f'%c,c,.4,),0,0); d=R.choice(P); box(.35+i*.385,D-.055,z+.09,.15,.01,.14,mat('g%.2f%.2f%.2f'%d,d,.4),R.choice((0,0,0)),0)
    for y in(1.3,3.0,4.7):
        for x in(1.7,4.2,6.7):
            box(x,y,0,1.9,1.0,.75,WOOD()); 
            for i in range(5):
                for q in range(9): c=R.choice(P); b=box(x-.76+i*.38,y-.4+q*.1,.72,.32,.012,.3,mat('g%.2f%.2f%.2f'%c,c,.4),0,0); b.rotation_euler[0]=-.25
    person(3.0,3.85,1.75,math.pi,COAT(0),2); person(5.5,2.2,1.7,math.pi,COAT(1),5); person(7.6,3.9,1.7,1.3,COAT(4),6); person(1.0,2.2,1.68,.2,COAT(2),10)
    sidewalls(R,BLACK(),BRIGHT,(1,.3,.6),1.3)
    text('VINYL',4.2,D-.12,3.25,.75,mat('neon',(1,.08,.4),emit=22)); lamp(4.2,D-.4,3.5,3,.4,45,(1,.15,.45))
    for x in(1.7,4.2,6.7):
        for y in(1.3,3.0,4.7): pendant(x,y,2.7,H,BLACK(),38,(1,.8,.6),.16)
    lamp(4.2,3,4.1,7,5,60,(1,.72,.6))
SHOPS=[noodles,pharmacy,laundry,cafe,books,pizza,market,records]
# Flats: 2.4 m wide, 3.4 m high, 3.6 m deep; window from 0.85 to 2.9 m
def flat(i):
    def f(R):
        global W,H,D; w,h,d=2.4,3.4,3.6; walls=[(.55,.48,.36),(.32,.38,.36),(.5,.3,.22),(.45,.45,.47),(.2,.24,.32),(.55,.5,.42),(.36,.16,.13),(.42,.4,.3)][i]
        shell(w,h,d,mat('w',walls,.9,noise=.06),WOOD(),WHITE()); warm=[(1,.66,.36),(1,.75,.5),(1,.6,.3),(.8,.9,1),(1,.7,.42),(1,.82,.62),(1,.58,.3),(.55,.7,1)][i]
        cl=mat('cu',[(.5,.42,.32),(.25,.1,.08),(.6,.57,.5),(.12,.16,.22),(.55,.35,.15),(.4,.42,.4),(.6,.55,.5),(.1,.1,.13)][i],.9)
        for s in(0,1):
            wide=[.34,.5,.25,.42,.6,.3,.38,.7][i]
            for q in range(int(wide/.055)): x=q*.055+.03; round_(x if s==0 else w-x,.12,.5,[(.034,0),(.03,2.55)],cl,8)
        if i in(0,2,4,5): box(1.2,d-.55,.1,1.7,.85,.4,mat('sofa',(.1,.13,.18),.9),bevel=.06); box(1.2,d-.2,.4,1.7,.25,.55,mat('sofa',(.1,.13,.18),.9),bevel=.08); box(1.2,d-.03,1.65,1.0,.04,.7,BLACK()); box(1.2,d-.06,1.7,.9,.03,.6,mat('art',[(.6,.25,.1),(.1,.3,.4),(.5,.45,.2)][i%3],.6,noise=.8,scale=3))
        if i in(1,3,6): sideshelves(0,1,1,3.4,.9,2.7,.42,R,BOOKS,WOOD(),.26,wmin=.025,wmax=.06); box(1.3,d-.35,0,1.6,.6,.9,WHITE()); box(1.3,d-.2,1.6,1.6,.34,.75,WOOD()); box(1.9,d-.05,1.1,.4,.04,.3,STEEL())
        if i in(0,1,4,6): round_(.5,2.6,0,[(.14,0),(.14,.02),(.012,.04),(.012,1.45)],BLACK()); round_(.5,2.6,1.4,[(.2,0),(.13,.3)],mat('shade',warm,emit=5)); l=lamp(.5,2.6,1.75,.2,.2,30,warm)
        if i in(2,3,5): pendant(1.2,1.9,2.35,h,WHITE(),50,warm,.24)
        if i==7: box(1.2,d-.1,.8,1.25,.05,.72,mat('tv',(.35,.6,1),emit=7)); lamp(1.2,d-.4,1.2,1.1,.6,30,(.4,.62,1)).rotation_euler=(math.radians(-90),0,0)
        if i in(1,4,7): person(1.45,1.5,1.72,[.4,2.6,3.1][i%3],COAT(i),i)
        if i in(2,5): round_(1.95,.5,.75,[(.0,0),(.11,0),(.14,.22),(0,.22)],mat('pot',(.4,.15,.08))); [round_(1.95+R.uniform(-.12,.12),.5+R.uniform(-.1,.1),.95+R.uniform(0,.35),[(0,-.07),(.06,0),(0,.09)],mat('leaf',(.04,.14,.04),.5),6) for _ in range(26)]
        lamp(1.2,1.8,h-.05,1.6,2,26,warm)
        return w,h,d
    return f

def shoot(fn,path,size,samples):
    MATS.clear(); reset(); R=random.Random(7); dims=fn(R) or (W,H,D); w,h,d=dims
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.max_bounces=6
    wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(0,0,0,1)
    c=bpy.data.cameras.new('c'); c.sensor_fit='HORIZONTAL'; c.sensor_width=36; c.lens=36*d/w; c.clip_start=.01; o=link(bpy.data.objects.new('c',c)); o.location=(w/2,-d,h/2); o.rotation_euler=(math.radians(90),0,0); sc.camera=o
    sc.render.resolution_x,sc.render.resolution_y=size; sc.render.pixel_aspect_x=(w/size[0])/(w/size[0]); sc.render.pixel_aspect_y=(h/size[1])/(w/size[0])
    if sc.render.pixel_aspect_y<1: sc.render.pixel_aspect_x=1/sc.render.pixel_aspect_y; sc.render.pixel_aspect_y=1
    sc.view_settings.view_transform='Standard'; sc.view_settings.exposure=-1.0; sc.render.image_settings.file_format='PNG'; sc.render.filepath=path; sc.render.threads_mode='AUTO'; bpy.ops.render.render(write_still=True)

if __name__=='__main__':
    out=sys.argv[1]; samples=int(sys.argv[2])
    for n in sys.argv[3:]:
        if n.startswith('flat'): shoot(flat(int(n[4:])),f'{out}/{n}.png',(256,384),samples)
        else: shoot(globals()[n],f'{out}/{n}.png',(1024,520),samples)
