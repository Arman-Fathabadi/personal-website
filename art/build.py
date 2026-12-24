import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from parts import *

def wheel(R=.345,width=.255,rim=.262,spokes=10,dark=False):
    """Outer face towards +X."""
    rubber=material('rubber',(.018,.018,.02),.82); metal=material('rim',(.09,.095,.105),.28,.9) if dark else material('rim',(.30,.31,.33),.24,.95)
    disc=material('disc',(.42,.40,.38),.32,.95); cal=material('caliper',(.75,.09,.02),.35,0,.6); dk=material('under',(.01,.01,.012),.8)
    w=width/2
    tyre=lathe('tyre',[(-w+.03,rim-.004),(-w+.008,rim+.012),(-w,rim+.035),(-w+.006,R-.022),(-w+.026,R-.006),(-w+.05,R),
        (-.062,R),(-.060,R-.008),(-.050,R-.008),(-.048,R),(-.018,R),(-.016,R-.008),(-.006,R-.008),(-.004,R),(.028,R),(.030,R-.008),(.040,R-.008),(.042,R),
        (w-.05,R),(w-.026,R-.006),(w-.006,R-.022),(w,rim+.035),(w-.004,rim+.024),(w-.008,rim+.012),(w-.03,rim-.004)],72,rubber)
    barrel=lathe('barrel',[(w-.028,rim+.004),(w-.014,rim+.002),(w-.012,rim-.012),(w-.03,rim-.022),(w-.06,rim-.026),(-w+.03,rim-.03),(-w+.012,rim)],72,metal)
    ob=[tyre,barrel]
    # Split spokes: narrow, dished towards the hub
    for i in range(spokes):
        for s in (-1,1):
            a=2*math.pi*i/spokes; bm=bmesh.new(); pr=[]
            for r,wd,x0,x1,off in ((.045,.016,w-.085,w-.045,.010),(.12,.011,w-.075,w-.038,.013),(.19,.010,w-.066,w-.026,.022),(rim-.012,.012,w-.055,w-.016,.036)):
                y=s*off; pr.append([bm.verts.new(c) for c in ((x0,y-wd/2*1.5,r),(x0,y+wd/2*1.5,r),(x1,y+wd/2*.8,r),(x1,y-wd/2*.8,r))])
            for p,q in zip(pr,pr[1:]):
                for k in range(4): bm.faces.new((p[k],p[(k+1)%4],q[(k+1)%4],q[k]))
            bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
            ed=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z)>.01 and e.verts[0].co.x>w-.06]
            bmesh.ops.bevel(bm,geom=ed,offset=.0028,segments=2,profile=.5,affect='EDGES')
            for f in bm.faces:f.smooth=True
            me=bpy.data.meshes.new('sp'); bm.to_mesh(me); bm.free(); me.transform(Matrix.Rotation(a,4,'X')); o=obj('sp',me,[metal]); weighted(o); ob.append(o)
    ob.append(lathe('hub',[(w-.09,.062),(w-.05,.060),(w-.044,.055),(w-.043,.034),(w-.034,.031),(w-.032,.0)],32,metal))
    for i in range(5):
        a=2*math.pi*i/5; o=lathe('nut',[(w-.045,.0085),(w-.034,.0085),(w-.033,.0)],6,dk); o.data.transform(Matrix.Translation((0,.045*math.cos(a),.045*math.sin(a)))); ob.append(o)
    W=join('wheel',ob)
    d=lathe('brakedisc',[(.012,.05),(.012,.10),(.022,.102),(.022,.205),(.004,.205),(.004,.10)],64,disc)
    # caliper, behind the axle
    bm=bmesh.new(); pts=[]
    for a in np.linspace(-.55,.55,9):
        pts.append([(x,-r*math.cos(a),r*math.sin(a)) for x,r in ((-.03,.135),(.05,.135),(.058,.15),(.058,.205),(.045,.222),(-.03,.222))])
    vs=[[bm.verts.new(c) for c in p] for p in pts]
    for p,q in zip(vs,vs[1:]):
        for k in range(6): bm.faces.new((p[k],p[(k+1)%6],q[(k+1)%6],q[k]))
    bm.faces.new(vs[0]); bm.faces.new(vs[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bmesh.ops.bevel(bm,geom=bm.edges[:],offset=.003,segments=1,affect='EDGES')
    me=bpy.data.meshes.new('cal'); bm.to_mesh(me); bm.free(); c=obj('caliper',me,[cal])
    return W,join('brake',[d,c])

def interior(p,seatz,wheelx,dash_y):
    m=material('cabin',(.02,.02,.022),.75); o=[]
    o.append(box('tub',(1.3,2.1,.1),(0,-.1,.3),m,.02))
    o.append(box('dash',(1.36,.34,.2),(0,dash_y,seatz+.36),m,.06))
    for x in(-.36,.36):
        o.append(box('seat',(.46,.5,.16),(x,-.12,seatz),m,.05)); o.append(box('back',(.46,.13,.62),(x,-.42,seatz+.32),m,.05,(math.radians(14),0,0)))
        o.append(box('head',(.25,.09,.17),(x,-.52,seatz+.70),m,.035,(math.radians(10),0,0)))
    t=lathe('sw',[(math.cos(a)*.014,.17+math.sin(a)*.014) for a in np.linspace(0,2*math.pi,9)],32,m); t.data.transform(Matrix.Translation((wheelx,dash_y-.3,seatz+.42))@Matrix.Rotation(math.radians(90),4,'Z')@Matrix.Rotation(math.radians(22),4,'Y')); o.append(t)
    return join('interior',o)

def coupe():
    dark=material('housing',(.012,.012,.014),.45); trim=material('trim',(.012,.012,.013),.35); carbon=material('carbon',(.02,.021,.023),.3,.2,1)
    lens=material('lens',(.9,.93,1),.02,0,0,None,.18); led=material('headlamp',(1,1,1),.3,0,0,((1,.94,.86),14)); tail=material('taillamp',(.5,.0,.01),.25,0,.8,((1,.03,.02),5))
    tl=material('taillens',(.25,.005,.01),.05,0,1,None,.55); chrome=material('chrome',(.7,.7,.72),.12,1); mirror=material('mirrorglass',(.6,.62,.65),.02,1)
    sh=build_shell(COUPE,WB); ref=sh.copy(); ref.data=sh.data.copy(); ref.name='ref'
    top=lambda x,y,t=BVHTree.FromPolygons([v.co.copy() for v in ref.data.vertices],[p.vertices[:] for p in ref.data.polygons]): t.ray_cast(Vector((x,y,3)),Vector((0,0,-1)))[0].z
    lamps=[]
    for side in(1,-1):
        flip=(lambda o:o) if side==1 else (lambda o:(lambda c:(bpy.data.objects.remove(o),c)[1])(mirrored(o)))
        for y in(-WB,WB):
            arch=[(y+.4*math.cos(a),WR+.012+.4*math.sin(a)) for a in np.linspace(0,2*math.pi,72,endpoint=False)]
            boolean(sh,flip(solid('arch',arch,'x',.58,1.2,dark)))
        # Door, rear quarter flap
        door=smooth_loop([(.70,.71),(.76,.5),(.72,.28),(.6,.225),(.6,.225),(-.42,.225),(-.42,.225),(-.56,.32),(-.72,.55),(-.80,.79),(-.80,.79)],8)
        boolean(sh,flip(gap(door+[(-.79,.90)] if 0 else door,.006,'x',.80,1.2,dark)))
        # Intake behind the door
        boolean(sh,flip(solid('intake',smooth_loop([(-.70,.60),(-.86,.70),(-1.0,.70),(-.97,.60),(-.84,.44),(-.72,.36)],8),'x',.80,1.2,dark)))
        # Flush handle
        boolean(sh,flip(solid('handle',smooth_loop([(-.44,.700),(-.60,.708),(-.62,.690),(-.60,.672),(-.44,.664),(-.42,.682)],6),'x',.90,1.2,dark)))
        # Headlamp, seen from above
        lampshape=smooth_loop([(.44,2.03),(.44,2.03),(.60,2.0),(.78,1.86),(.862,1.66),(.862,1.66),(.76,1.72),(.62,1.86)],8)
        cut=flip(solid('lampcut',lampshape,'z',.52,.95,dark))
        g=sh.copy(); g.data=sh.data.copy(); bpy.context.scene.collection.objects.link(g); boolean(g,cut,'INTERSECT',True)
        boolean(sh,cut); keep_normals(g,ref); q=take(g,('paint','under'),'lens'); bpy.data.objects.remove(g); q.data.materials.clear(); q.data.materials.append(lens)
        for f in q.data.polygons: f.material_index=0
        lamps.append(q)
    # Bonnet and boot shut lines
    boolean(sh,gap(smooth_loop([(-.62,1.06),(-.67,1.4),(-.52,1.84),(0,1.93),(.52,1.84),(.67,1.4),(.62,1.06)],10,False),.006,'z',.62,1.1,dark,False))
    boolean(sh,gap(smooth_loop([(-.52,-1.55),(-.60,-1.8),(-.60,-2.05),(0,-2.1),(.60,-2.05),(.60,-1.8),(.52,-1.55)],10,False),.006,'z',.8,1.2,dark,False))
    # Front openings
    boolean(sh,solid('grille',smooth_loop([(-.46,.40),(0,.415),(.46,.40),(.55,.33),(.50,.215),(.50,.215),(0,.205),(-.50,.215),(-.50,.215),(-.55,.33)],8),'y',1.72,2.6,dark))
    for s in(1,-1): boolean(sh,solid('duct',[(s*a,b) for a,b in smooth_loop([(.62,.41),(.80,.45),(.86,.40),(.82,.24),(.62,.225),(.60,.32)],8)],'y',1.80,2.6,dark))
    # Rear: light bar, plate, lower valance
    bar=solid('bar',smooth_loop([(-.80,.735),(-.80,.735),(0,.765),(.80,.735),(.80,.735),(.80,.675),(.80,.675),(0,.70),(-.80,.675),(-.80,.675)],10),'y',-2.6,-1.9,dark)
    g=sh.copy(); g.data=sh.data.copy(); bpy.context.scene.collection.objects.link(g); boolean(g,bar,'INTERSECT',True); boolean(sh,bar); keep_normals(g,ref); q=take(g,('paint','under'),'tl'); bpy.data.objects.remove(g)
    q.data.materials.clear(); q.data.materials.append(tl); [setattr(f,'material_index',0) for f in q.data.polygons]; lamps.append(q)
    boolean(sh,solid('valance',smooth_loop([(-.66,.45),(-.66,.45),(.66,.45),(.66,.45),(.56,.24),(.56,.24),(-.56,.24),(-.56,.24)],6),'y',-2.6,-1.95,dark))
    boolean(sh,solid('plate',smooth_loop([(-.27,.625),(-.27,.625),(.27,.625),(.27,.625),(.27,.49),(.27,.49),(-.27,.49),(-.27,.49)],2),'y',-2.6,-2.14,dark))
    bpy.context.view_layer.update(); keep_normals(sh,ref); bpy.data.objects.remove(ref)
    glass=take(sh,('glass',),'glass'); seal=tube_along_boundary(glass,.0065,trim,'seal'); sh.name='body'
    P=[]
    # Arch lips
    tree=BVHTree.FromObject(ref if ref.name in bpy.context.view_layer.objects else sh,bpy.context.evaluated_depsgraph_get()) if 0 else None
    # Lamps
    for s in(1,-1):
        for k,(x,y) in enumerate(((.57,1.955),(.66,1.875),(.745,1.775))):
            z=top(x,y)-.034
            o=lathe('proj',[(0,.0),(.004,.030),(.012,.034),(-.03,.036)],24,chrome); o.data.transform(Matrix.Translation((s*x,y-.02,z))@Matrix.Rotation(math.radians(90),4,'Z')); P.append(o)
            o=lathe('bulb',[(.008,.0),(.004,.026)],20,led); o.data.transform(Matrix.Translation((s*x,y-.012,z))@Matrix.Rotation(math.radians(90),4,'Z')); P.append(o)
        path=[(s*a,b,top(a,b)-.012) for a,b in ((.48,1.965),(.60,1.90),(.72,1.785),(.835,1.685))]
        P.append(strip('drl',path,.005,led))
    P.append(strip('tail',[(-.785,-2.0,.704),(-.6,-2.12,.712),(-.3,-2.165,.722),(0,-2.175,.728),(.3,-2.165,.722),(.6,-2.12,.712),(.785,-2.0,.704)],.011,tail))
    # Grille slats, splitter, blades
    for z in (.245,.285,.325,.365): P.append(box('slat',(1.06,.03,.007),(0,1.86,z),dark,.002))
    for s in(1,-1):
        for x in(.68,.75): P.append(box('fin',(.007,.10,.24),(s*x,1.87,.33),dark,.002,(0,0,s*.25)))
    P.append(solid('splitter',smooth_loop([(-.93,1.72),(-.80,1.95),(-.5,2.14),(0,2.20),(.5,2.14),(.80,1.95),(.93,1.72),(.80,1.70),(-.80,1.70)],6),'z',.105,.122,carbon))
    for s in(1,-1): P.append(solid('skirt',[(s*x,y) for x,y in smooth_loop([(.90,.84),(.90,.84),(.945,0),(.965,-.84),(.965,-.84),(.80,-.84),(.80,-.84),(.80,.84),(.80,.84)],6)],'z',.115,.135,carbon))
    for x in(-.42,-.21,0,.21,.42): P.append(box('diff',(.012,.36,.17),(x,-2.02,.255),carbon,.003,(math.radians(-12),0,0)))
    P.append(box('diffp',(1.16,.42,.012),(0,-2.0,.225),carbon,.004,(math.radians(-14),0,0)))
    for s in(1,-1):
        o=lathe('tip',[(-.12,.040),(.03,.047),(.034,.044),(.03,.040),(-.1,.034),(-.1,0)],36,chrome); o.data.transform(Matrix.Translation((s*.33,-2.13,.37))@Matrix.Rotation(math.radians(-90),4,'Z')); P.append(o)
    # Plate
    P.append(box('plate',(.50,.012,.115),(0,-2.172,.557),material('plate',(.75,.77,.8),.4),.003))
    f=bpy.data.curves.new('t','FONT'); f.body='ARMAN'; f.size=.098; f.align_x='CENTER'; f.extrude=.0015; f.space_character=1.12; t=bpy.data.objects.new('t',f); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); me.transform(Matrix.Translation((0,-2.180,.523))@Matrix.Rotation(math.radians(90),4,'X')); P.append(obj('txt',me,[material('platetext',(.02,.03,.12),.5)]))
    # Mirrors
    for s in(1,-1):
        c=[(s*x,y,z) for x,y,z in ((.86,.49,.885),(1.10,.46,.885),(1.10,.46,1.025),(.86,.49,1.025),(.87,.67,.90),(1.07,.62,.90),(1.07,.62,1.01),(.87,.67,1.01))]; m=[sum(q[k] for q in c)/8 for k in range(3)]; c=[tuple(m[k]+(q[k]-m[k])*e for k,e in enumerate((1.12,1.0,1.3))) for q in c]
        P.append(blob('mir',c,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)] if s==1 else [(3,2,1,0),(4,5,6,7),(1,5,4,0),(2,6,5,1),(3,7,6,2),(0,4,7,3)],material('paint',(0,0,0)),2))
        P.append(box('mg',(.15,.006,.085),(s*.975,.492,.955),mirror,.002,(0,0,s*-.14))); P.append(strip('arm',[(s*.74,.60,.85),(s*.83,.585,.885),(s*.92,.57,.925)],.026,trim))
    # Wing
    prof=[(-.13,.0),(-.09,.017),(0,.024),(.09,.014),(.13,-.002),(.05,-.002),(-.06,-.004)]
    P.append(wing('wing',prof,.79,(-1.98,1.14),carbon))
    for s in(1,-1): P.append(solid('stand',[(-2.02,.86),(-1.86,.88),(-1.90,1.02),(-1.93,1.135),(-2.03,1.135),(-2.02,1.02)],'x',s*.42-.006,s*.42+.006,carbon)); P.append(solid('endp',[(-2.13,1.07),(-1.85,1.10),(-1.84,1.19),(-2.13,1.19)],'x',s*.79-.005,s*.79+.005,carbon))
    # Wiper, antenna
    P.append(strip('wiper',[(.45,.90,.872),(0,.915,.90),(-.28,.80,.965)],.006,trim))
    # Arch liners
    for s in(1,-1):
        for y in(-WB,WB):
            pr=box('hubcarrier',(.2,.12,.12),(s*.62,y,WR),dark,.02); P.append(pr)
    det=join('details',P)
    lampo=join('lenses',lamps); inn=interior(COUPE,.36,-.36,.56)
    return [sh,glass,seal,det,lampo,inn]

def strip(name,pts,r,mat):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=2; s=c.splines.new('NURBS'); s.points.add(len(pts)-1); s.use_endpoint_u=True; s.order_u=min(4,len(pts)); s.resolution_u=6; c.use_fill_caps=True
    for q,p in zip(s.points,pts):q.co=(*p,1)
    t=bpy.data.objects.new(name,c); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update(); me=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); me.materials.clear()
    for p in me.polygons:p.use_smooth=True
    return obj(name,me,[mat])

def wing(name,prof,half,at,mat):
    pr=smooth_loop(prof,5); bm=bmesh.new(); rows=[]
    for u in np.linspace(-1,1,17): rows.append([bm.verts.new((u*half,at[0]-y+.03*u*u*0,at[1]+z-.018*u*u)) for y,z in pr])
    n=len(pr)
    for a,b in zip(rows,rows[1:]):
        for k in range(n): f=bm.faces.new((a[k],a[(k+1)%n],b[(k+1)%n],b[k])); f.smooth=True
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.set_sharp_from_angle(angle=.9); return obj(name,me,[mat])

def dress(wb,track=(.845,.85),**kw):
    W,B=wheel(**kw); out=[]
    for s in(1,-1):
        for y,t in((wb,track[0]),(-wb,track[1])):
            for src in(W,B):
                o=src.copy(); bpy.context.scene.collection.objects.link(o); o.matrix_world=Matrix.Translation((s*t,y,WR))@(Matrix.Identity(4) if s==1 else Matrix.Rotation(math.pi,4,'Z')); out.append(o)
    return W,B,out

def police(plain=False):
    dark=material('housing',(.012,.012,.014),.45); trim=material('trim',(.012,.012,.013),.35); lens=material('lens',(.9,.93,1),.02,0,0,None,.18)
    led=material('headlamp',(1,1,1),.3,0,0,((1,.94,.86),14)); tail=material('taillamp',(.5,.0,.01),.25,0,.8,((1,.03,.02),5)); tl=material('taillens',(.25,.005,.01),.05,0,1,None,.55)
    chrome=material('chrome',(.7,.7,.72),.12,1); white=material('panel',(.86,.87,.88),.35,0,1); red=material('sirenred',(.5,0,.01),.2,0,1,((1,.02,.05),6)); blue=material('sirenblue',(0,.03,.6),.2,0,1,((.04,.12,1),6))
    material('paint',(.012,.013,.016),.3,.1,1); wb=1.42
    sh=build_shell(SEDAN,wb); ref=sh.copy(); ref.data=sh.data.copy()
    t=BVHTree.FromPolygons([v.co.copy() for v in ref.data.vertices],[p.vertices[:] for p in ref.data.polygons])
    top=lambda x,y:t.ray_cast(Vector((x,y,3)),Vector((0,0,-1)))[0].z
    nose=lambda x,z:t.ray_cast(Vector((x,4,z)),Vector((0,-1,0)))[0].y
    back=lambda x,z:t.ray_cast(Vector((x,-4,z)),Vector((0,1,0)))[0].y
    lamps=[]
    for side in(1,-1):
        flip=(lambda o:o) if side==1 else (lambda o:(lambda c:(bpy.data.objects.remove(o),c)[1])(mirrored(o)))
        for y in(-wb,wb): boolean(sh,flip(solid('arch',[(y+.395*math.cos(a),WR+.015+.395*math.sin(a)) for a in np.linspace(0,2*math.pi,64,endpoint=False)],'x',.58,1.2,dark)))
        for d in ([(.80,.87),(.88,.6),(.84,.33),(.75,.27),(.75,.27),(-.08,.27),(-.08,.27),(-.08,.86),(-.08,.86)],[(-.10,.86),(-.10,.86),(-.10,.27),(-.10,.27),(-.92,.27),(-1.02,.42),(-1.02,.62),(-1.10,.84),(-1.10,.84)]):
            boolean(sh,flip(gap(smooth_loop(d,6),.006,'x',.78,1.2,dark)))
        for y in(.08,-.88): boolean(sh,flip(solid('h',smooth_loop([(y,.80),(y+.16,.795),(y+.175,.78),(y+.16,.765),(y,.77),(y-.015,.785)],5),'x',.905,1.2,dark)))
        for shape,ax,a,b,mm in ((smooth_loop([(.50,.60),(.50,.60),(.74,.625),(.88,.69),(.88,.69),(.88,.755),(.88,.755),(.70,.735),(.50,.685),(.50,.685)],6),'y',1.80,2.8,lens),(smooth_loop([(.48,.72),(.48,.72),(.9,.70),(.9,.70),(.9,.88),(.9,.88),(.48,.85),(.48,.85)],6),'y',-2.9,-2.08,tl)):
            cut=flip(solid('c',shape,ax,a,b,dark)); g=sh.copy(); g.data=sh.data.copy(); bpy.context.scene.collection.objects.link(g); boolean(g,cut,'INTERSECT',True); boolean(sh,cut); keep_normals(g,ref); q=take(g,('paint','under'),'l'); bpy.data.objects.remove(g)
            q.data.materials.clear(); q.data.materials.append(mm); [setattr(f,'material_index',0) for f in q.data.polygons]; lamps.append(q)
    boolean(sh,gap(smooth_loop([(-.70,1.2),(-.72,1.6),(-.60,2.05),(0,2.14),(.60,2.05),(.72,1.6),(.70,1.2)],8,False),.006,'z',.7,1.2,dark,False))
    boolean(sh,gap(smooth_loop([(-.62,-1.72),(-.66,-2.0),(-.64,-2.18),(0,-2.22),(.64,-2.18),(.66,-2.0),(.62,-1.72)],8,False),.006,'z',.9,1.3,dark,False))
    boolean(sh,solid('g',smooth_loop([(-.44,.68),(-.44,.68),(.44,.68),(.44,.68),(.40,.52),(-.40,.52)],6),'y',1.95,2.8,dark))
    boolean(sh,solid('g',smooth_loop([(-.70,.44),(.70,.44),(.76,.34),(.62,.27),(-.62,.27),(-.76,.34)],6),'y',1.90,2.8,dark))
    boolean(sh,solid('p',smooth_loop([(-.27,.76),(-.27,.76),(.27,.76),(.27,.76),(.27,.63),(.27,.63),(-.27,.63),(-.27,.63)],2),'y',-2.8,-2.33,dark))
    bpy.context.view_layer.update(); keep_normals(sh,ref); bpy.data.objects.remove(ref)
    # White doors
    sh.data.materials.append(white); wi=len(sh.data.materials)-1; pi=[m.name for m in sh.data.materials].index('paint')
    for f in sh.data.polygons:
        c=f.center
        if not plain and f.material_index==pi and -1.05<c.y<.83 and abs(c.x)>.6 and c.z<(.985 if c.y<.42 else .872): f.material_index=wi
    glass=take(sh,('glass',),'glass'); seal=tube_along_boundary(glass,.007,trim,'seal'); P=[]
    for s in(1,-1):
        for x,z in((.60,.655),(.72,.68)):
            y=nose(x,z)-.05
            for n,pf,m in(('proj',[(0,0),(.004,.034),(.012,.038),(-.03,.04)],chrome),('bulb',[(.008,0),(.004,.03)],led)):
                o=lathe(n,pf,22,m); o.data.transform(Matrix.Translation((s*x,y,z))@Matrix.Rotation(math.radians(90),4,'Z')); P.append(o)
        P.append(strip('t',[(s*x,back(x,z)+.03,z) for x,z in((.52,.79),(.65,.79),(.8,.79))],.018,tail))
    for z in(.54,.57,.60,.63,.66): P.append(box('sl',(.84,.02,.008),(0,2.12,z),chrome if z in(.54,.66) else dark,.002))
    if not plain:
        # Push bar
        for x in(-.34,.34): P.append(solid('pb',[(2.18,.28),(2.42,.30),(2.46,.42),(2.44,.74),(2.36,.78),(2.38,.44),(2.18,.38)],'x',x-.02,x+.02,trim))
        for z in(.38,.58,.73): P.append(strip('pt',[(-.62 if z<.5 else -.34,2.41,z),(0,2.45,z),(.62 if z<.5 else .34,2.41,z)],.022,trim))
        # Light bar
        R=top(0,-.06)
        for s in(1,-1): P.append(box('foot',(.05,.16,.06),(s*.50,-.06,top(.50,-.06)+.012),dark,.008))
        P.append(box('base',(1.16,.28,.03),(0,-.06,R+.022),dark,.01))
        for s,m in((1,red),(-1,blue)): P.append(box('siren',(.46,.25,.075),(s*.31,-.06,R+.07),m,.025,(0,0,0),3))
        P.append(box('mid',(.13,.25,.07),(0,-.06,R+.068),lens,.02))
        for x,z,sz,txt,rot in((.945,.52,.21,'POLICE',90),(-.945,.52,.21,'POLICE',-90)):
            f=bpy.data.curves.new('t','FONT'); f.body=txt; f.size=sz; f.align_x='CENTER'; f.space_character=1.1; f.offset=.006; tt=bpy.data.objects.new('t',f); bpy.context.scene.collection.objects.link(tt); bpy.context.view_layer.update()
            me=bpy.data.meshes.new_from_object(tt.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(tt)
            bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.subdivide_edges(bm,edges=[e for e in bm.edges if e.calc_length()>.05],cuts=2,use_grid_fill=False); bm.to_mesh(me); bm.free()
            me.transform(Matrix.Translation((0,-.1,z))@Matrix.Rotation(math.radians(rot),4,'Z')@Matrix.Rotation(math.radians(90),4,'X'))
            for v in me.vertices:
                s=1 if x>0 else -1; h=t.ray_cast(Vector((s*2,v.co.y,v.co.z)),Vector((-s,0,0)))[0]; v.co.x=h.x+s*.0025
            P.append(obj('txt',me,[material('paint',(0,0,0))]))
    for s in(1,-1):
        c=[(s*x,y,z) for x,y,z in ((.90,.60,.96),(1.13,.57,.96),(1.13,.57,1.11),(.90,.60,1.11),(.91,.76,.975),(1.10,.71,.975),(1.10,.71,1.095),(.91,.76,1.095))]; m=[sum(q[k] for q in c)/8 for k in range(3)]; c=[tuple(m[k]+(q[k]-m[k])*e for k,e in enumerate((1.12,1.0,1.3))) for q in c]
        P.append(blob('mir',c,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)] if s==1 else [(3,2,1,0),(4,5,6,7),(1,5,4,0),(2,6,5,1),(3,7,6,2),(0,4,7,3)],material('paint',(0,0,0)),2))
        P.append(strip('arm',[(s*.80,.68,.96),(s*.92,.67,1.0)],.02,trim))
    P.append(box('plate',(.50,.012,.115),(0,-2.36,.695),material('plate',(.75,.77,.8),.4),.003))
    return [sh,glass,seal,join('details',P),join('lenses',lamps),interior(SEDAN,.55,-.36,.72)]

def save(path,parts):
    bpy.ops.object.select_all(action='DESELECT') if bpy.context.view_layer.objects.active else None
    for o in bpy.context.scene.objects: o.select_set(o in parts)
    bpy.ops.export_scene.gltf(filepath=path,use_selection=True,export_format='GLB',export_yup=True,export_apply=True,export_texcoords=False,export_animations=False)
if __name__=='__main__':
    which=sys.argv[1]; reset()
    if which=='coupe': parts=coupe(); W,B,o=dress(WB)
    else: parts=police(which=='sedan'); W,B,o=dress(1.42,(.81,.81),spokes=6,dark=True,rim=.222)
    W.hide_render=B.hide_render=True
    save(f'{which}.glb',parts+[W,B]); studio()
    for k in sys.argv[2]: render(f'{which}-{k}.jpg',*VIEWS[k],size=(960,540),samples=14)
