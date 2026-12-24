from body import *
from mathutils.geometry import barycentric_transform

def solid(name,poly,axis,a,b,mat,bevel=0):
    """Prism from a 2D polygon. axis 'x': poly is (y,z); 'y': (x,z); 'z': (x,y)."""
    bm=bmesh.new()
    P={'x':lambda u,v,w:(w,u,v),'y':lambda u,v,w:(u,w,v),'z':lambda u,v,w:(u,v,w)}[axis]
    lo=[bm.verts.new(P(u,v,a)) for u,v in poly]; hi=[bm.verts.new(P(u,v,b)) for u,v in poly]
    n=len(poly); bm.faces.new(lo); bm.faces.new(hi)
    for i in range(n): bm.faces.new((lo[i],lo[(i+1)%n],hi[(i+1)%n],hi[i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return obj(name,me,[mat])

def smooth_loop(pts,n=10,closed=True):
    """Catmull-Rom through points; corners are points given twice."""
    out=[]; N=len(pts)
    rng=range(N) if closed else range(N-1)
    g=(lambda i:np.array(pts[i%N])) if closed else (lambda i:np.array(pts[min(max(i,0),N-1)]))
    for i in rng:
        p0,p1,p2,p3=g(i-1),g(i),g(i+1),g(i+2)
        if np.allclose(p1,p2): continue
        for k in range(n):
            t=k/n; out.append(tuple(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t**3)))
    if not closed: out.append(tuple(pts[-1]))
    return out

def ribbon(path,width,closed):
    """Outline of constant width around a path."""
    P=np.array(path); n=len(P)
    prev=np.roll(P,1,0) if closed else np.vstack([P[:1],P[:-1]]); nxt=np.roll(P,-1,0) if closed else np.vstack([P[1:],P[-1:]])
    t=nxt-prev; t/=np.linalg.norm(t,axis=1)[:,None]+1e-9; nr=np.stack([-t[:,1],t[:,0]],1)*width/2
    return P+nr,P-nr

def gap(path,width,axis,a,b,mat,closed=True):
    L,R=ribbon(path,width,closed); n=len(L); bm=bmesh.new()
    P={'x':lambda p,w:(w,p[0],p[1]),'y':lambda p,w:(p[0],w,p[1]),'z':lambda p,w:(p[0],p[1],w)}[axis]
    v=[[bm.verts.new(P(p[i],w)) for i in range(n)] for p,w in ((L,a),(R,a),(R,b),(L,b))]
    for i in range(n if closed else n-1):
        j=(i+1)%n
        for k in range(4): bm.faces.new((v[k][i],v[k][j],v[(k+1)%4][j],v[(k+1)%4][i]))
    if not closed:
        bm.faces.new([v[k][0] for k in range(4)]); bm.faces.new([v[k][-1] for k in range(4)])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new('gap'); bm.to_mesh(me); bm.free(); return obj('gap',me,[mat])

def mirrored(o):
    c=o.copy(); c.data=o.data.copy(); bpy.context.scene.collection.objects.link(c)
    c.data.transform(Matrix.Scale(-1,4,(1,0,0))); c.data.flip_normals(); return c

def join(name,objs):
    bm=bmesh.new(); mats=[]
    for o in objs:
        me=o.data.copy(); me.transform(o.matrix_world); remap=[]
        for m in me.materials:
            if m not in mats: mats.append(m)
            remap.append(mats.index(m))
        idx=np.zeros(len(me.polygons),int); me.polygons.foreach_get('material_index',idx)
        if remap: me.polygons.foreach_set('material_index',np.array(remap)[np.clip(idx,0,len(remap)-1)].astype(np.int32))
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for o in objs: bpy.data.objects.remove(o)
    return obj(name,me,mats)

def keep_normals(o,ref):
    """Give cut surfaces the smooth shading of the uncut shell."""
    me=o.data; rm=ref.data; rm.calc_loop_triangles(); tree=BVHTree.FromPolygons([v.co for v in rm.vertices],[t.vertices[:] for t in rm.loop_triangles],epsilon=0)
    names=[m.name for m in me.materials]; skin={i for i,n in enumerate(names) if n in('paint','glass','under')}
    nor=[None]*len(me.loops); vn=[v.normal.copy() for v in rm.vertices]; vc=[v.co for v in rm.vertices]; lt=rm.loop_triangles
    fl=[p.normal.copy() for p in me.polygons]
    for p in me.polygons:
        p.use_smooth=True
        for li in p.loop_indices:
            if p.material_index in skin:
                co=me.vertices[me.loops[li].vertex_index].co; hit=tree.find_nearest(co)
                a,b,c=lt[hit[2]].vertices; n=barycentric_transform(hit[0],vc[a],vc[b],vc[c],vn[a],vn[b],vn[c]).normalized()
                nor[li]=n if n.dot(p.normal)>.2 else p.normal
            else: nor[li]=p.normal
    me.normals_split_custom_set(nor)

def take(o,names,new):
    """Move faces with these materials into their own object, keeping their normals."""
    c=o.copy(); c.data=o.data.copy(); c.name=new; bpy.context.scene.collection.objects.link(c)
    for ob,keep in ((c,True),(o,False)):
        idx={i for i,m in enumerate(ob.data.materials) if m.name in names}
        n=[l.normal.copy() for l in ob.data.corner_normals] if hasattr(ob.data.corner_normals[0],'normal') else [Vector(x.vector) for x in ob.data.corner_normals]
        bm=bmesh.new(); bm.from_mesh(ob.data); lay=bm.loops.layers.float_vector.new('n0'); bm.faces.ensure_lookup_table()
        i=0
        for f in bm.faces:
            for l in f.loops: l[lay]=n[l.index]
        bmesh.ops.delete(bm,geom=[f for f in bm.faces if (f.material_index in idx)!=keep],context='FACES')
        bm.to_mesh(ob.data); bm.free()
        a=ob.data.attributes['n0']; ob.data.normals_split_custom_set([a.data[i].vector for i in range(len(ob.data.loops))]); ob.data.attributes.remove(ob.data.attributes['n0'])
    return c

def tube_along_boundary(o,r,mat,name):
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.0004)
    edges=[e for e in bm.edges if len(e.link_faces)==1]; cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=1; used=set()
    adj={}
    for e in edges:
        for v in e.verts: adj.setdefault(v,[]).append(e)
    for e in edges:
        if e in used: continue
        used.add(e); chain=[e.verts[0],e.verts[1]]
        while True:
            nx=[x for x in adj[chain[-1]] if x not in used]
            if not nx: break
            used.add(nx[0]); chain.append(nx[0].other_vert(chain[-1]))
        s=cu.splines.new('POLY'); cl=chain[0]==chain[-1]; pts=chain[:-1] if cl else chain; s.points.add(len(pts)-1); s.use_cyclic_u=cl
        for q,v in zip(s.points,pts): q.co=(*v.co,1)
    bm.free(); t=bpy.data.objects.new(name,cu); bpy.context.scene.collection.objects.link(t); cu.materials.append(mat)
    me=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); q=obj(name,me); 
    for p in me.polygons:p.use_smooth=True
    return q

def box(name,size,loc,mat,bevel=.01,rot=(0,0,0),seg=2):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); 
    for v in bm.verts: v.co=Vector((v.co.x*size[0],v.co.y*size[1],v.co.z*size[2]))
    if bevel: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bevel,segments=seg,profile=.5,affect='EDGES')
    for f in bm.faces:f.smooth=True
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); from mathutils import Euler
    me.transform(Matrix.Translation(loc)@Euler(rot).to_matrix().to_4x4()); o=obj(name,me,[mat]); weighted(o); return o

def weighted(o,angle=40):
    m=o.modifiers.new('w','WEIGHTED_NORMAL'); m.keep_sharp=True; bake(o)

def lathe(name,prof,seg,mat,axis='x'):
    bm=bmesh.new(); rows=[]
    for i in range(seg):
        a=2*math.pi*i/seg; rows.append([bm.verts.new((x,r*math.cos(a),r*math.sin(a))) for x,r in prof])
    for i in range(seg):
        for j in range(len(prof)-1):
            f=bm.faces.new((rows[i][j],rows[(i+1)%seg][j],rows[(i+1)%seg][j+1],rows[i][j+1])); f.smooth=True
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o=obj(name,me,[mat]); me.set_sharp_from_angle(angle=math.radians(38)); return o

def blob(name,cagepts,faces,mat,level=2,crease=None):
    me=bpy.data.meshes.new(name); me.from_pydata(cagepts,[],faces); 
    for p in me.polygons:p.use_smooth=True
    o=obj(name,me,[mat]); s=o.modifiers.new('s','SUBSURF'); s.levels=level; return bake(o)
