"""Prepares the hero car: Khronos' "Car Concept" (CC BY 4.0, by Eric Chadwick, Darmstadt Graphics Group GmbH).
python concept.py CarConcept.glb out.glb
Takes off the logos, adds a plate, names the materials the way src/film/real/cars.ts expects, moves one wheel and one brake to
the origin, and stores in the vertex colours how much open air every point sees."""
import bpy, sys, math, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
src,out=sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); bpy.context.view_layer.update()
# Nose towards +Y, axles the same distance from the middle, and a little smaller: the original is 2.2 m wide.
FIT=Matrix.Scale(.95,4)@Matrix.Translation((0,-.086,0))@Matrix.Rotation(math.pi,4,'Z')
NAMES={'Paint 1 Carmine':'paint','Paint 2 Carmine':'gloss','Glass':'glass','Mechanical':'under','Hardware':'chrome','Interior 1':'cabin','Interior 2':'cabin','Panel Sides':'cabin',
 'Interior 3 Carmine':'leather','Floormat':'under','Dashboard':'cabin','Signallight':'amber','Brakelight':'taillamp','Headlight':'headlamp','Mirror':'mirrorglass','Brake':'caliper','Disc':'disc',
 'Tireside':'rubber','Tiretread':'rubber','Rim2':'chrome','Rim1':'rim'}
mats={}
def mat(n):
    if n not in mats:
        # A colour of its own for each, or the file shrinker takes them for the same material.
        mats[n]=bpy.data.materials.new('m_'+n); mats[n].use_nodes=True; mats[n].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(len(mats)/32,.5,.5,1)
    return mats[n]
DROP=('Engine','Axles','InteriorPedal','InteriorFloormats','BodyUnderside','InteriorSteeringEmblem')
parts=[]; tyre=None
def up(o,p):
    while o:
        if o.name.startswith(p): return True
        o=o.parent
    return False
for o in list(bpy.data.objects):
    if o.type!='MESH': continue
    if o.name.startswith(DROP): continue
    if o.name.startswith('License'):
        c=[FIT@o.matrix_world@Vector(b) for b in o.bound_box]; plate=(Vector([min(v[k] for v in c) for k in range(3)]),Vector([max(v[k] for v in c) for k in range(3)])); continue
    wheel=next((w for w in('WheelFrontL','WheelFrontR','WheelRearL','WheelRearR') if up(o,w)),None)
    me=o.data.copy(); n=[Vector(x.vector) for x in me.corner_normals]; M=FIT@o.matrix_world; R=M.to_3x3().inverted().transposed(); me.transform(M); me.normals_split_custom_set([(R@v).normalized() for v in n])
    for i,m in enumerate(me.materials): me.materials[i]=mat(NAMES.get(m.name,'trim') if m else 'trim')
    # The file comes in several colours, and the exporter would put the original paint names back.
    for k in ('gltf2_variant_mesh_data','gltf2_variant_default_materials'):
        if hasattr(me,k): getattr(me,k).clear()
    q=bpy.data.objects.new(o.name,me); q['wheel']=wheel or ''; parts.append(q)
hubs={}
for q in parts:
    if q['wheel'] and any(m.name=='m_rubber' for m in q.data.materials):
        co=np.array([v.co[:] for v in q.data.vertices]); hubs[q['wheel']]=(co.min(0)+co.max(0))/2; rad=(co[:,2].max()-co[:,2].min())/2
print('hubs',{k:v.round(3).tolist() for k,v in hubs.items()},'radius',round(rad,4))
keep=max((k for k in hubs if 'Rear' in k),key=lambda k:hubs[k][0]); h=Vector(hubs[keep]); final=[]
for q in parts:
    if q['wheel'] and q['wheel']!=keep: continue
    if q['wheel']:
        q.data.transform(Matrix.Translation(-h)); q.name=('brake_' if 'Brake' in q.name else 'wheel_')+q.name
    final.append(q)
for o in list(bpy.data.objects):
    if o.name in bpy.context.scene.collection.all_objects: bpy.data.objects.remove(o)
for q in final: bpy.context.scene.collection.objects.link(q)
# Plate
lo,hi=plate; print('plate',lo,hi); mid=(lo+hi)/2; w=.42; ht=.105; tilt=math.atan2(hi.y-lo.y-.03,hi.z-lo.z)
def add(name,me,m): me.materials.clear(); me.materials.append(mat(m)); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); final.append(o); return o
T=Matrix.Translation((mid.x,lo.y-.012,mid.z))@Matrix.Rotation(math.pi/2,4,'X') if mid.y<0 else Matrix.Translation((mid.x,hi.y+.012,mid.z))@Matrix.Rotation(math.pi,4,'Z')@Matrix.Rotation(math.pi/2,4,'X')
me=bpy.data.meshes.new('plate'); me.from_pydata([(-w/2,-ht/2,0),(w/2,-ht/2,0),(w/2,ht/2,0),(-w/2,ht/2,0)],[],[(0,1,2,3)]); me.transform(T); add('plate',me,'plate')
f=bpy.data.curves.new('t','FONT'); f.body='ARMAN'; f.size=.095; f.align_x='CENTER'; f.space_character=1.12; f.offset=.002; t=bpy.data.objects.new('t',f); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update()
me=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); me.transform(T@Matrix.Translation((0,-.033,.004))); add('platetext',me,'platetext')
# Lighter copies of what nobody sees up close
def thin(o,r): m=o.modifiers.new('d','DECIMATE'); m.ratio=r; dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg); o.modifiers.clear(); o.data=me
bpy.context.view_layer.update()
for o in final:
    n=len(o.data.polygons)
    if 'Wipers' in o.name and n>5000: thin(o,.08)
    elif o.name.startswith('Interior') and n>600: thin(o,.3)
    elif o.name.startswith('brake') and n>2000: thin(o,.25)
    elif 'Rim' in o.name: thin(o,.45)
# Open air
V=[];F=[]
for o in final:
    if o.name.startswith(('wheel','brake')) or o.data.materials[0].name=='m_glass': continue
    b=len(V); V+=[v.co.copy() for v in o.data.vertices]; F+=[[b+i for i in p.vertices] for p in o.data.polygons]
tree=BVHTree.FromPolygons(V,F); rnd=random.Random(3); dirs=[]
for i in range(40): z=1-2*(i+.5)/40; a=i*2.39996; r=math.sqrt(1-z*z); dirs.append(Vector((r*math.cos(a),r*math.sin(a),z)))
total=0
for o in final:
    me=o.data; total+=sum(len(p.vertices)-2 for p in me.polygons); a=me.color_attributes.new('Col','FLOAT_COLOR','POINT'); me.color_attributes.active_color=a
    own=o.name.startswith(('wheel','brake')); nn=[Vector((0,0,0)) for _ in me.vertices]
    cn=me.corner_normals
    for l in me.loops: nn[l.vertex_index]+=Vector(cn[l.index].vector)
    for i,v in enumerate(me.vertices):
        n=nn[i].normalized() if nn[i].length else Vector((0,0,1)); s=k=0
        if own: s=k=1
        else:
            at=v.co+n*.012
            for d in dirs:
                c=d.dot(n)
                if c<=.05: continue
                k+=c; hit=tree.ray_cast(at,d,1.4); s+=c*(1 if hit[0] is None else min(1,hit[3]/1.4)**2*.8)
        g=s/k if k else 1; a.data[i].color=(g,g,g,1)
print('triangles',total)
for m in mats.values(): m.name=m.name[2:]
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_yup=True,export_materials='EXPORT',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_texcoords=False,export_image_format='NONE',export_animations=False)
