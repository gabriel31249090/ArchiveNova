"""Nova v8 connected plush rig from the approved v7 source.
Run in Blender: blender -b v7.blend --python this.py -- OUT [preview]
Keeps the original source intact. Generates a real skin, skeleton, gait and
secondary cloth/tail motion; no third-party geometry is embedded.
"""
import bpy, math, sys, json
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
from math import sin, cos, pi, sqrt
from mathutils.bvhtree import BVHTree
out=Path(sys.argv[sys.argv.index('--')+1]);out.mkdir(parents=True,exist_ok=True)
preview='preview' in sys.argv
body_modes=['walk','sit','idle-free','wave','bow','jump','delight','run-circle']
prop_modes=['read-context','recommend']
emotion_modes=['sleepy','lost']
retrieve_modes=['retrieve']
book_modes=prop_modes+retrieve_modes
stationery_modes=['writing-note','paper-note']
all_modes=body_modes+prop_modes+emotion_modes+retrieve_modes+stationery_modes
render_only=next((x.split('=',1)[1].split(',') for x in sys.argv if x.startswith('render-only=')),all_modes)
requested=[x.split('=',1)[1] for x in sys.argv if x.startswith('only=')]
modes=requested or (all_modes if 'all' in sys.argv else ['walk','sit'])
assert all(m in all_modes for m in modes)
clip_names={m:'visit-'+('sit-perch' if m=='sit' else m) for m in all_modes}
timeline=[(m,1+60*i) for i,m in enumerate(modes)]
sc=bpy.context.scene; O=bpy.data.objects
sc.frame_set(33);bpy.context.view_layer.update()
# Freeze approved pose in world coordinates before detaching any original nodes.
world={o.name:o.matrix_world.copy() for o in sc.objects}
dg=bpy.context.evaluated_depsgraph_get()
cloth=O['Corpo'].data.materials[0]
def copy_eval(name,transform=Matrix.Identity(4)):
 old=O[name];ev=old.evaluated_get(dg);data=bpy.data.meshes.new_from_object(ev,depsgraph=dg)
 o=O.new('Skin source '+name,data);sc.collection.objects.link(o)
 data.transform(transform@ev.matrix_world)
 o.data.materials.clear();o.data.materials.append(cloth)
 return o
def ellipsoid(name,a,b,rx,ry=None,extra=.05):
 a,b=Vector(a),Vector(b);axis=b-a;c=(a+b)*.5
 bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=1,location=c)
 o=bpy.context.object;o.name=name;o.rotation_euler=axis.to_track_quat('Z','Y').to_euler()
 o.scale=(rx,ry or rx,axis.length*.5+extra)
 bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
 o.data.materials.append(cloth);return o
def capsule(name,a,b,r,extra=.055):return ellipsoid(name,a,b,r,r,extra)
# Shortened torso leaves room for visible knees; retain unchanged upper
# silhouette and handmade material. Sculpted organic union eliminates seams.
body_xf=Matrix.Translation(Vector((0,0,1.78)))@Matrix.Diagonal((1,1,.88,1))@Matrix.Translation(Vector((0,0,-1.78)))
parts=[copy_eval('Corpo',body_xf),copy_eval('Bota esquerda'),copy_eval('Bota direita')]
bones={}
def spec(name,a,b,parent=None,deform=True):
 bones[name]=(Vector(a),Vector(b),parent,deform)
spec('root',(0,0,.02),(0,0,.25),None,False)
spec('pelvis',(0,.03,.70),(0,.03,.99),'root')
spec('spine',(0,.03,.99),(0,.03,1.49),'pelvis')
spec('head',(0,.03,1.49),(0,.03,1.90),'spine',False)
for side,tag in [(-1,'L'),(1,'R')]:
 hip=(side*.235,.035,.68);knee=(side*.255,-.045,.43);ankle=(side*.255,.025,.215);toe=(side*.255,-.35,.16)
 shoulder=(side*.335,.005,1.43);elbow=(side*.655,-.02,1.17);wrist=(side*.735,-.22,.94);palm=(side*.75,-.28,.82)
 spec('thigh.'+tag,hip,knee,'pelvis');spec('shin.'+tag,knee,ankle,'thigh.'+tag);spec('foot.'+tag,ankle,toe,'shin.'+tag)
 spec('upper_arm.'+tag,shoulder,elbow,'spine');spec('forearm.'+tag,elbow,wrist,'upper_arm.'+tag);spec('hand.'+tag,wrist,palm,'forearm.'+tag)
 parts += [capsule('Hip '+tag,(side*.19,.035,.80),knee,.175,.08),
           capsule('Shin '+tag,knee,ankle,.159,.07),
           capsule('Shoulder '+tag,(side*.22,.025,1.43),elbow,.140,.070),
           capsule('Forearm '+tag,elbow,wrist,.121,.055),
           ellipsoid('Hand '+tag,wrist,palm,.132,.112,.065)]
# Move the existing tail BEHIND the body; it is now a continuous part of
# the remeshed skin, with five real deform bones and a separate sewn star.
tail_arm=O['NOVA_Rig_Cauda'];tail_old=tail_arm.matrix_world.translation
tail_xf=Matrix.Translation(Vector((0,.26,.48)))@Matrix.Rotation(math.radians(78),4,'Z')@Matrix.Translation(-tail_old)
tail_points=[]
for j,b in enumerate(tail_arm.pose.bones):
 a=tail_xf@(tail_arm.matrix_world@b.head);z=tail_xf@(tail_arm.matrix_world@b.tail)
 spec('tail.'+str(j),a,z,'pelvis' if j==0 else 'tail.'+str(j-1))
 tail_points.append((a,z))
parts += [copy_eval('Cauda curva',tail_xf),capsule('Tail root sewn in body',(0,.10,.56),tail_points[0][1],.105,.075)]
decor=[copy_eval('Estrela da cauda — núcleo',tail_xf),copy_eval('Borda luminosa da cauda',tail_xf)]
# restore star original materials and smooth shading.
for o,old in zip(decor,['Estrela da cauda — núcleo','Borda luminosa da cauda']):
 o.data.materials.clear()
 for mat in O[old].data.materials:o.data.materials.append(mat)
# Join AND voxel-union the geometry into a single skinned, connected mesh.
bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join()
skin=bpy.context.object;skin.name='NOVA_v8 — continuous plush skin';skin.data.remesh_voxel_size=.021
bpy.ops.object.voxel_remesh()
smooth=skin.modifiers.new('Seamless plush smoothing','SMOOTH');smooth.factor=.65;smooth.iterations=4;bpy.ops.object.modifier_apply(modifier=smooth.name)
for p in skin.data.polygons:p.use_smooth=True
# Remove negligible voxel debris only if any; disconnected main geometry
# is a failure, not patched by manipulating two independent boot objects.
adj=[[] for _ in skin.data.vertices]
for e in skin.data.edges:
 a,b=e.vertices;adj[a].append(b);adj[b].append(a)
seen=set();sizes=[]
for i in range(len(adj)):
 if i in seen:continue
 stack=[i];seen.add(i);n=0
 while stack:
  v=stack.pop();n+=1
  for k in adj[v]:
   if k not in seen:seen.add(k);stack.append(k)
 sizes.append(n)
if len(sizes)!=1:raise RuntimeError('Disconnected voxel skin: '+str(sorted(sizes,reverse=True)))
print('CONTINUOUS_SKIN',len(skin.data.vertices),len(skin.data.polygons),sizes,flush=True)
# New independent armature, with knee, elbow, ankle, wrist and tail joints.
rig_data=bpy.data.armatures.new('Nova continuous rig');rig=O.new('NOVA v8 skeleton',rig_data);sc.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for n,(a,b,parent,deform) in bones.items():
 eb=rig_data.edit_bones.new(n);eb.head=a;eb.tail=b;eb.use_deform=deform
 if parent:
  eb.parent=rig_data.edit_bones[parent]
  eb.use_connect=(eb.head-eb.parent.tail).length<1e-5
bpy.ops.object.mode_set(mode='OBJECT')
def dist_seg(p,a,b):
 ab=b-a;u=max(0,min(1,(p-a).dot(ab)/ab.length_squared));return (p-a-u*ab).length
def smoothstep(lo,hi,x):
 x=max(0,min(1,(x-lo)/(hi-lo)));return x*x*(3-2*x)
def near_weights(p,names,width=.13):
 vals=[(n,dist_seg(p,*bones[n][:2])) for n in names];m=min(t[1] for t in vals)
 out={n:math.exp(-((d-m)/width)**2) for n,d in vals}
 return {n:v/sum(out.values()) for n,v in out.items() if v>1e-6}
def mix(a,b,t):
 q={k:v*(1-t) for k,v in a.items()}
 for k,v in b.items():q[k]=q.get(k,0)+v*t
 return q
# Smooth region-aware skinning avoids cross-leg/arm weights and preserves
# torso volume. Every vertex normalizes to a sum of exactly 1.
groups={n:skin.vertex_groups.new(name=n) for n,(_,_,_,d) in bones.items() if d}
for v in skin.data.vertices:
 p=skin.matrix_world@v.co;x,y,z=p;tag='L' if x<0 else 'R'
 w=near_weights(p,['pelvis','spine'],.22)
 leg=1-smoothstep(.48,.80,z)
 if leg>0:w=mix(w,near_weights(p,['thigh.'+tag,'shin.'+tag,'foot.'+tag],.105),leg)
 # In A-pose the distal arm is outside the torso. Never leave
 # its lower wrist/palm weighted to the pelvis just because it is low in Z.
 arm_names=['upper_arm.'+tag,'forearm.'+tag,'hand.'+tag]
 arm_distance=min(dist_seg(p,*bones[n][:2]) for n in arm_names)
 # Outboard arm/palm vertices are not part of the body. Ensure exactly
 # full arm weights there, even for the low relaxed fingertip in A-pose.
 # This prevents ghost hand-shaped lumps left on the pelvis when waving.
 distal=smoothstep(.475,.54,abs(x))*smoothstep(.52,.61,z)*(1-smoothstep(.19,.26,arm_distance))
 shoulder_blend=smoothstep(.335,.60,abs(x))*smoothstep(.98,1.26,z)
 arm=max(distal,shoulder_blend)*(1-smoothstep(1.47,1.75,z))
 if arm>0:
  hand_name='hand.'+tag
  aw=near_weights(p,['upper_arm.'+tag,'forearm.'+tag,hand_name],.092)
  a,b=bones[hand_name][:2];along=(p-a).dot((b-a).normalized())
  if dist_seg(p,a,b)<.16:aw=mix(aw,{hand_name:1},.90*smoothstep(.025,.105,along))
  w=mix(w,aw,arm)
 td=min(dist_seg(p,a,b) for a,b in tail_points)
 tail=smoothstep(.19,.43,y)*(1-smoothstep(.13,.26,td))
 if tail>0:w=mix(w,near_weights(p,['tail.'+str(i) for i in range(5)],.14),tail)
 ranked=sorted(w.items(),key=lambda q:q[1],reverse=True)[:4];total=sum(v for n,v in ranked)
 for n,q in ranked:
  if q>1e-6:groups[n].add([v.index],q/total,'REPLACE')
skin.parent=rig;mod=skin.modifiers.new('Continuous anatomical deformation','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=True
# Reattach approved hood/face and cape as real clothing/accessories,
# without keeping the old animated detached arm/boot nodes visible.
def parent_bone(obj,bone,mat=None):
 m=mat.copy() if mat is not None else obj.matrix_world.copy()
 obj.parent=rig;obj.parent_type='BONE';obj.parent_bone=bone
 obj.matrix_world=m
def descendants(obj):
 return [o for o in sc.objects if obj in list(iter_parents(o))]
def iter_parents(o):
 while o.parent:
  o=o.parent;yield o
keep=set([skin,rig,*decor])
head=O['NOVA_Capuz'];cloak=O['NOVA_Manto']
head_children=descendants(head);cape_children=descendants(cloak)
for o in [head,*head_children,cloak,*cape_children]:
 if o.animation_data:o.animation_data_clear()
 keep.add(o)
parent_bone(head,'head',world[head.name]);parent_bone(cloak,'spine',world[cloak.name])
for o in list(O):
 if o.name.startswith('Insígnia'):
  if o.animation_data:o.animation_data_clear()
  parent_bone(o,'spine',world[o.name]);keep.add(o)
  # Keep the stitched chest emblem on the new fabric surface as arms bend.
  if o.type=='MESH':
   sw=o.modifiers.new('Emblem follows plush fabric','SHRINKWRAP');sw.target=skin;sw.wrap_method='NEAREST_SURFACEPOINT';sw.wrap_mode='ABOVE_SURFACE';sw.offset=.018
for o in decor:parent_bone(o,'tail.4');keep.add(o)
# Expressivity remains in the single star, not an added face. A centered
# morph retains the same shape and depth, with no displacement off the hood.
eye=O['Estrela facial']
if not eye.data.shape_keys:eye.shape_key_add(name='Basis')
star_emotion=eye.shape_key_add(name='Star excitement')
c=sum((v.co for v in eye.data.vertices),Vector())/len(eye.data.vertices)
for i,v in enumerate(eye.data.vertices):
 d=v.co-c;star_emotion.data[i].co=c+Vector((d.x*1.16,d.y,d.z*1.16))
star_emotion.slider_min=0;star_emotion.slider_max=1
# The single facial star itself squints during a sleepy nod. No second eye.
star_sleep=eye.shape_key_add(name='Star sleepy squint')
for i,v in enumerate(eye.data.vertices):
 d=v.co-c;star_sleep.data[i].co=c+Vector((d.x*1.06,d.y,d.z*.40))
star_sleep.slider_min=0;star_sleep.slider_max=1
# Deform all cape panels AND seam ornaments together with one lattice.
ld=bpy.data.lattices.new('Nova cape secondary drape');ld.points_u=4;ld.points_v=3;ld.points_w=5
lat=O.new('NOVA cape drape lattice',ld);sc.collection.objects.link(lat);lat.location=(0,.23,1.12);lat.scale=(2.42,1.65,1.99)
bpy.context.view_layer.update();parent_bone(lat,'spine');lat.hide_render=True;keep.add(lat)
for o in cape_children:
 if o.type in {'MESH','CURVE'}:
  mod=o.modifiers.new('Unified secondary fabric drape','LATTICE');mod.object=lat
lattice_rest=[p.co_deform.copy() for p in ld.points]
# Preserve the approved book's actual two cover/page assemblies and hinge.
# Only the connected v8 hands control it, never the original detached hands.
book=O['Pivô do livro'];hinge=O['Dobradiça da capa e folhas dianteiras']
book_children=descendants(book)
for o in [book,*book_children]:
 if o.animation_data:o.animation_data_clear()
 keep.add(o)
book.parent=None;book.matrix_world=world[book.name]
book.rotation_mode='XYZ';hinge.rotation_mode='XYZ'
def set_book_visibility(visible):
 for part in book_children:
  part.hide_render=not visible;part.hide_set(not visible)
set_book_visibility(False)
# Small, deliberately separate visual emotion symbols, not body pieces.
# They use curved hand-drawn strokes and match the existing warm star accent.
symbol_mat=bpy.data.materials.new('Nova expression symbols');symbol_mat.diffuse_color=(.95,.35,.48,1);symbol_mat.use_nodes=True
bsdf=symbol_mat.node_tree.nodes.get('Principled BSDF');bsdf.inputs['Base Color'].default_value=(.95,.35,.48,1);bsdf.inputs['Roughness'].default_value=.42
def stroke(name,points,radius=.018):
 data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=radius;data.bevel_resolution=3
 q=data.splines.new('POLY');q.points.add(len(points)-1)
 for p,co in zip(q.points,points):p.co=(*co,1)
 obj=O.new(name,data);sc.collection.objects.link(obj);obj.data.materials.append(symbol_mat);keep.add(obj)
 return obj
sleep_a=stroke('NOVA sleep glyph small',[(-.08,0,.07),(.08,0,.07),(-.08,0,-.07),(.08,0,-.07)],.018)
sleep_b=stroke('NOVA sleep glyph large',[(-.10,0,.09),(.10,0,.09),(-.10,0,-.09),(.10,0,-.09)],.020)
lost_q=stroke('NOVA lost question stroke',[(.0,0,.18),(.025,0,.225),(.08,0,.245),(.14,0,.225),(.17,0,.18),(.168,0,.13),(.13,0,.083),(.075,0,.046),(.065,0,.0)],.026)
lost_dot=stroke('NOVA lost question dot',[(.065,0,-.07),(.065,0,-.075)],.037)
symbols=[sleep_a,sleep_b,lost_q,lost_dot]
def hide_symbols():
 for obj in symbols:
  obj.hide_render=True;obj.hide_set(True);obj.scale=(0,0,0)
hide_symbols()
def show_symbol(obj,location,scale):
 obj.hide_render=False;obj.hide_set(False);obj.location=location;obj.scale=(scale,)*3
# Reuse the original notation palette and board design with physically resolved contacts.
paper_root=O.new('Nova note pivot',None);pen_root=O.new('Nova writing pen pivot',None)
for ob in (paper_root,pen_root):sc.collection.objects.link(ob);keep.add(ob);ob.rotation_mode='XYZ'
def stationery_mat(name,c):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*c,1);bs.inputs['Roughness'].default_value=.45;return m
paper_mat=stationery_mat('Ivory paper',(.88,.81,.65));board_mat=stationery_mat('Plum board',(.12,.055,.11));ink_mat=stationery_mat('Warm graphite',(.34,.20,.23));pen_mat=stationery_mat('Rose fountain pen',(.52,.12,.22));gold=stationery_mat('Brass clip',(.80,.51,.24))
note_parts=[];pen_parts=[];ink_segments=[]
def note_cube(name,parent,location,dimensions,material,bevel=.008):
 bpy.ops.mesh.primitive_cube_add(size=1);ob=bpy.context.object;ob.name=name;ob.parent=parent;ob.location=location;ob.scale=dimensions
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bevel:
  mod=ob.modifiers.new('Rounded stationery edges','BEVEL');mod.width=bevel;mod.segments=3
 ob.data.materials.append(material);keep.add(ob);return ob
note_parts.append(note_cube('Nova note board',paper_root,(0,0,0),(.66,.48,.026),board_mat))
note_parts.append(note_cube('Nova note sheet',paper_root,(0,0,.017),(.625,.447,.012),paper_mat,.003))
for i in range(4):note_parts.append(note_cube('Nova note rule '+str(i),paper_root,(0,.13-i*.075,.024),(.47,.005,.001),ink_mat,0))
note_parts.append(note_cube('Nova note clip',paper_root,(0,.205,.034),(.19,.035,.025),gold,.005))
def pen_path(t):return Vector((-.08+.30*t,-.035+.014*sin(12*pi*t),.025))
for i in range(24):
 a,b=pen_path(i/24),pen_path((i+1)/24);mid=(a+b)/2
 ob=note_cube('Nova ink stroke '+str(i),paper_root,(mid.x,mid.y,.0265),((b-a).length,.010,.002),ink_mat,0)
 ob.rotation_euler.z=math.atan2(b.y-a.y,b.x-a.x);ink_segments.append(ob)
def pen_cylinder(name,z,radius,length,material,cone=False):
 if cone:bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=radius,radius2=.002,depth=length)
 else:bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=radius,depth=length)
 ob=bpy.context.object;ob.name=name;ob.parent=pen_root;ob.location=(0,0,z);ob.data.materials.append(material);pen_parts.append(ob);keep.add(ob)
pen_cylinder('Nova pen barrel',-.035,.026,.31,pen_mat)
pen_cylinder('Nova pen nib',.16,.022,.08,gold,True)
pen_cylinder('Nova pen ring',.12,.028,.025,gold)
pen_cylinder('Nova pen cap',-.205,.029,.04,gold)
note_all=note_parts+ink_segments+pen_parts
def hide_stationery():
 for obj in note_all:obj.hide_render=True;obj.hide_set(True)
 paper_root.scale=(0,0,0);pen_root.scale=(0,0,0)
def show_stationery(mode,t):
 paper_root.scale=(1,1,1)
 for obj in note_parts:obj.hide_render=False;obj.hide_set(False)
 visible=mode=='writing-note'
 pen_root.scale=(1,1,1) if visible else (0,0,0)
 for obj in pen_parts:obj.hide_render=not visible;obj.hide_set(not visible)
 for i,obj in enumerate(ink_segments):
  show=visible and i<int(t*len(ink_segments));obj.hide_render=not show;obj.hide_set(not show)
hide_stationery()
# Hide original unused objects, including detached limbs and props.
for o in list(sc.objects):
 if o not in keep:
  o.hide_render=True;o.hide_set(True)
# Clean stage camera and lighting, equal to prior mascot assets.
def area(name,pos,energy,color,size):
 d=bpy.data.lights.new(name,'AREA');d.energy=energy;d.color=color;d.shape='DISK';d.size=size
 o=O.new(name,d);sc.collection.objects.link(o);o.location=pos;o.rotation_euler=(Vector((0,0,1.45))-o.location).to_track_quat('-Z','Y').to_euler()
sc.world=bpy.data.worlds.new('V8 quiet studio');sc.world.use_nodes=True;bg=sc.world.node_tree.nodes['Background'];bg.inputs[0].default_value=(.12,.12,.15,1);bg.inputs[1].default_value=.7
area('V8 softbox',(-4,-4,6),650,(1,.98,.97),4);area('V8 fill',(4,-3,4),340,(.89,.92,1),4);area('V8 rim',(0,4,5),350,(1,.93,.96),3)
d=bpy.data.cameras.new('V8 camera');cam=O.new('V8 camera',d);sc.collection.objects.link(cam);sc.camera=cam;d.type='ORTHO'
sc.render.engine='CYCLES';sc.cycles.samples=40 if preview else 32;sc.cycles.use_denoising=False;sc.render.threads_mode='FIXED';sc.render.threads=8;sc.render.film_transparent=True;sc.render.image_settings.color_mode='RGBA';sc.render.image_settings.file_format='PNG';sc.view_settings.view_transform='AgX'
sc.render.resolution_percentage=100;sc.render.resolution_x=sc.render.resolution_y=320 if preview else 224;sc.render.fps=30
# Real two-segment analytic IK with constant thigh/shin and humerus/forearm
# lengths. World-angle targets get converted by Blender into bone locals.
rig_orientation=Quaternion((1,0,0,0))
def orient(name,head_pos,direction,roll=0):
 b=rig.pose.bones[name];r=rig_orientation@b.bone.matrix_local.to_quaternion();base=rig_orientation@(b.bone.tail_local-b.bone.head_local).normalized()
 target=Vector(direction).normalized();q=base.rotation_difference(target)@r
 if roll:q=Quaternion(target,roll)@q
 b.matrix=Matrix.Translation(head_pos)@q.to_matrix().to_4x4();bpy.context.view_layer.update()
def solve_pair(first,second,target,pole,roll=0):
 a=rig.pose.bones[first];b=rig.pose.bones[second];start=a.head.copy();target=Vector(target);delta=target-start
 l1=a.bone.length;l2=b.bone.length;dist=max(abs(l1-l2)+.002,min(l1+l2-.003,delta.length));direction=delta.normalized()
 bend=Vector(pole)-direction*Vector(pole).dot(direction)
 if bend.length<1e-6:bend=Vector((0,-1,0))
 bend.normalize();along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=sqrt(max(0,l1*l1-along*along))
 knee=start+direction*along+bend*height;end=start+direction*dist
 orient(first,start,knee-start,roll);orient(second,rig.pose.bones[second].head.copy(),end-knee,roll*.5)
 return end
def reset():
 for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
 for p,v in zip(ld.points,lattice_rest):p.co_deform=v.copy()
 star_emotion.value=0;star_sleep.value=0
 hide_symbols();set_book_visibility(False);hide_stationery()
 # A hidden prop is also zero-scale in the editable viewport; hide_render
 # alone is not a viewport animation channel.
 book.scale=(0,0,0)
 bpy.context.view_layer.update()
def rot(name,x=0,y=0,z=0):
 b=rig.pose.bones[name];b.rotation_mode='XYZ';b.rotation_euler=(x,y,z)
def stage_pose_original(mode,t):
 global rig_orientation
 rig_orientation=Quaternion((1,0,0,0))
 reset();cycle_t=2*t if mode=='walk' else t;phase=2*pi*cycle_t;q=sin(phase)
 pelvis=rig.pose.bones['pelvis']
 pelvis.location=(.029*q,-.035+.020*(1-cos(2*phase)),0) if mode=='walk' else (0,-.22,.025)
 # Bone local Y points upward: seated drop along local Y, not world Z.
 if mode=='sit':pelvis.location=(0,-.26,.055)
 rot('pelvis',.03*q,0,.025*q);rot('spine',.035 if mode=='walk' else -.035,0,-.055*q)
 rot('head',-.025+.03*q,.018*sin(phase+.6),.035*q)
 bpy.context.view_layer.update()
 for side,tag in [(-1,'L'),(1,'R')]:
  offset=0 if side<0 else .5
  cycle=(cycle_t+offset)%1
  if mode=='walk':
   # Foot spends 60% in stance with a flat sole; lift only on swing.
   stance=cycle<.60
   if stance:
    y=-.16+.32*cycle/.60;lift=0;toe_pitch=0
   else:
    u=(cycle-.60)/.40;y=.16-.32*smoothstep(0,1,u);lift=.095*sin(pi*u);toe_pitch=.19*sin(2*pi*u)
   target=(side*.255,y+.025,.215+lift)
  else:
   y=-.205+.035*q*side;lift=.02*q*side;toe_pitch=-.19+.10*q*side
   target=(side*.255,y,.24+lift)
  end=solve_pair('thigh.'+tag,'shin.'+tag,target,(0,-1,.05))
  foot=rig.pose.bones['foot.'+tag];rd=foot.bone.tail_local-foot.bone.head_local
  direction=Matrix.Rotation(toe_pitch,3,'X')@rd
  orient('foot.'+tag,foot.head.copy(),direction)
  shoulder=rig.pose.bones['upper_arm.'+tag].head.copy()
  if mode=='walk':
   swing=sin(phase+offset*2*pi+.7)
   # Different elbows and wrist roll; opposite arm/leg timing.
   target=shoulder+Vector((side*.245,-.12-.20*swing,-.46+.065*cos(phase+offset*2*pi)))
   wrist_roll=side*(.10+.14*sin(phase+offset*2*pi+.8))
  else:
   target=shoulder+Vector((side*.20,-.25+.035*q*side,-.36))
   wrist_roll=side*(.09+.07*q)
  solve_pair('upper_arm.'+tag,'forearm.'+tag,target,(side*.7,.35,-.2),wrist_roll*.35)
  hand=rig.pose.bones['hand.'+tag]
  orient('hand.'+tag,hand.head.copy(),Vector((side*.03,-.11,-.12)),wrist_roll)
 # Tail is behind body, sweeps around rear centerline with follow-through;
 # its base remains part of the single continuous weighted mesh.
 for i in range(5):
  p=(2*pi*t*1.25 if mode=='walk' else phase)-i*.48;amp=(.20 if mode=='walk' else .12)*(1+i*.12)
  rot('tail.'+str(i),amp*.65*sin(p),amp*.45*cos(p+.35),(amp*1.55 if i==0 else amp*.8)*cos(p))
 # Cape catches up with the hips and tail rather than acting as a plank.
 for pt,rest in zip(ld.points,lattice_rest):
  x,y,z=rest;w=1-smoothstep(-.50,.20,z)
  pt.co_deform=rest+Vector((.070*w*sin(phase-.45+z*1.5),.095*w*(.50+.50*cos(phase-.5+x*1.8)),.045*w*(.35+.65*sin(phase-.7+x*2.1))))
 bpy.context.view_layer.update()
 # A continuous skin topologically stays a single mesh; evaluate shape
 # and ensure all verts finite, no armature runaway or singular lengths.
 for name in ['thigh.L','shin.L','thigh.R','shin.R','upper_arm.L','forearm.L','upper_arm.R','forearm.R']:
  b=rig.pose.bones[name]
  if abs((b.tail-b.head).length-b.bone.length)>.004:raise RuntimeError('Bone length changed '+name)
 ev=skin.evaluated_get(bpy.context.evaluated_depsgraph_get());bb=[ev.matrix_world@Vector(c) for c in ev.bound_box]
 if not all(math.isfinite(v) for p in bb for v in p) or max((p.length for p in bb))>5:raise RuntimeError('Invalid deformed bound')
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}
def stage_gesture(mode,t):
 global rig_orientation
 reset()
 phase=2*pi*t;q=sin(phase);p=sin(pi*t)**2
 run=mode=='run-circle';jump=mode in ('jump','delight')
 yaw=2*pi*t+pi/2 if run else 0
 xy=Vector((.39*sin(phase),.39*(1-cos(phase))-.24,0)) if run else Vector((0,0,0))
 air=0;crouch=0
 if mode=='jump':
  if t<.18:crouch=sin(pi*t/.36)**2;air=0
  elif t<.72:air=sin(pi*(t-.18)/.54);crouch=0
  else:crouch=sin(pi*(t-.72)/.28)**2*.55
  xy.z=air*.45
 elif mode=='delight':
  # Two distinct little celebratory hops, not the normal jump clip.
  beat=(t*2)%1;air=sin(pi*beat);crouch=(1-air)*.18;xy.z=air*.235
 xf=Matrix.Translation(xy)@Matrix.Rotation(yaw,4,'Z');rot3=xf.to_3x3();rig_orientation=rot3.to_quaternion()
 root=rig.pose.bones['root'];root.rotation_mode='QUATERNION';root.matrix=xf@root.bone.matrix_local
 cycle_t=3*t if run else t;cycle_phase=2*pi*cycle_t
 pelvis=rig.pose.bones['pelvis'];pelvis.location=(.025*sin(cycle_phase),-.05+.025*(1-cos(2*cycle_phase)),0) if run else (.017*q,-.13*crouch+.006*p,0)
 if mode=='bow':pelvis.location=(0,-.065*p,0)
 rot('pelvis',.06*sin(cycle_phase) if run else .025*q,0,.025*q)
 spine_tilt=.20*p if mode=='bow' else .09 if run else -.07*air if jump else .018*q
 rot('spine',spine_tilt,0,-.055*sin(cycle_phase) if run else -.022*q)
 rot('head',.18*p if mode=='bow' else -.08*air if jump else -.025+.025*q,.035*cos(phase),.06*q if mode=='wave' else .025*q)
 bpy.context.view_layer.update()
 for side,tag in [(-1,'L'),(1,'R')]:
  offset=0 if side<0 else .5;cycle=(cycle_t+offset)%1
  if run:
   if cycle<.49:y=-.205+.41*cycle/.49;lift=0;toe_pitch=0
   else:u=(cycle-.49)/.51;y=.205-.41*smoothstep(0,1,u);lift=.115*sin(pi*u);toe_pitch=.24*sin(2*pi*u)
   ft=(side*.255,y+.025,.215+lift)
  elif jump:
   ft=(side*.255,.02-.05*air,.215+.045*air);toe_pitch=.16*air-.05*crouch
  else:
   ft=(side*.255,.025,.215);toe_pitch=0
  solve_pair('thigh.'+tag,'shin.'+tag,xf@Vector(ft),rot3@Vector((0,-1,.05)))
  foot=rig.pose.bones['foot.'+tag];rd=foot.bone.tail_local-foot.bone.head_local
  orient('foot.'+tag,foot.head.copy(),rot3@(Matrix.Rotation(toe_pitch,3,'X')@rd))
  shoulder=rig.pose.bones['upper_arm.'+tag].head.copy()
  wrist_roll=side*.04;hand_dir=Vector((side*.03,-.08,-.14))
  if run:
   swing=sin(cycle_phase+offset*2*pi+.7);arm=(side*.235,-.13-.24*swing,-.39+.085*cos(cycle_phase+offset*2*pi));wrist_roll=side*(.13+.16*swing)
  elif mode=='wave' and side==1:
   raise_weight=smoothstep(.02,.22,t)*(1-smoothstep(.79,.99,t));wiggle=sin(7*pi*t)
   neutral=Vector((.24,-.07,-.47));greet=Vector((.54+.035*wiggle,-.22,.20+.035*wiggle))
   arm=neutral.lerp(greet,raise_weight);wrist_roll=.65*wiggle*raise_weight
   hand_dir=Vector((.03,-.08,-.14)).lerp(Vector((.15,-.12,.12)),raise_weight)
  elif mode=='bow':
   arm=(side*(.235-.045*p),-.07-.16*p,-.47+.12*p);wrist_roll=side*.15*p
  elif mode=='jump':
   arm=(side*(.235+.16*air),-.10+.10*air,-.47+.22*air);wrist_roll=side*.14*air
   hand_dir=Vector((side*.03,-.08,-.14))
  elif mode=='delight':
   cheer=smoothstep(.02,.14,t)*(1-smoothstep(.86,.99,t))
   arm=(side*(.235+.30*cheer),-.08-.14*cheer,-.47+.65*cheer);wrist_roll=side*(.22+.20*q)*cheer
   hand_dir=Vector((side*.03,-.08,-.14)).lerp(Vector((side*.15,-.10,.10)),cheer)
  else:
   arm=(side*.235,-.07-.025*sin(phase+side*.7),-.47+.016*q*side);wrist_roll=side*.045*q
  target=shoulder+rot3@Vector(arm)
  solve_pair('upper_arm.'+tag,'forearm.'+tag,target,rot3@Vector((side*.70,.35,-.2)),wrist_roll*.35)
  hand=rig.pose.bones['hand.'+tag];orient('hand.'+tag,hand.head.copy(),rot3@hand_dir,wrist_roll)
 if mode=='delight':star_emotion.value=.75+.24*air
 elif mode=='wave':star_emotion.value=.35*p
 # Mode-specific caudal follow-through and cloth. No manual detached nodes.
 speed=1.8 if run else 1.35 if jump or mode=='wave' else .75
 amp0=.18 if run or jump else .12
 for i in range(5):
  p2=2*pi*t*speed-i*.48;amp=amp0*(1+i*.12)
  rot('tail.'+str(i),amp*.65*sin(p2),amp*.45*cos(p2+.35),(amp*1.55 if i==0 else amp*.8)*cos(p2))
 for pt,rest in zip(ld.points,lattice_rest):
  x,y,z=rest;w=1-smoothstep(-.50,.20,z);cloth_amp=1.25 if run or jump else .70
  pt.co_deform=rest+Vector((cloth_amp*.070*w*sin(phase-.45+z*1.5),cloth_amp*.095*w*(.50+.50*cos(phase-.5+x*1.8))+.04*w*air,cloth_amp*.045*w*(.35+.65*sin(phase-.7+x*2.1))+.045*w*air))
 bpy.context.view_layer.update()
 for name in ['thigh.L','shin.L','thigh.R','shin.R','upper_arm.L','forearm.L','upper_arm.R','forearm.R']:
  b=rig.pose.bones[name]
  if abs((b.tail-b.head).length-b.bone.length)>.004:raise RuntimeError('Bone length changed '+name)
 ev=skin.evaluated_get(bpy.context.evaluated_depsgraph_get());bb=[ev.matrix_world@Vector(c) for c in ev.bound_box]
 if not all(math.isfinite(v) for p in bb for v in p) or max(p.length for p in bb)>5:raise RuntimeError('Invalid gesture bound')
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}

def book_grip_target(side):
 obj=hinge if side<0 else book
 outer=Vector((0,-1 if side<0 else 1,0))
 contact=obj.matrix_world@Vector((.37,(-.105 if side<0 else .105),-.045))
 normal=(obj.matrix_world.to_3x3()@outer).normalized()
 return contact+normal*.105
def book_grip_errors():
 result={}
 for side,tag in [(-1,'L'),(1,'R')]:
  hand=rig.pose.bones['hand.'+tag];palm=hand.head+(hand.tail-hand.head)*.56
  result[tag]=(palm-book_grip_target(side)).length
 return result

def stage_book(mode,t):
 # The lower body uses the same planted, connected idle skeleton. Solve
 # wrist endpoints against actual cover-surface contacts in world space.
 stage_gesture('idle-free',t)
 p=2*pi*t
 read=mode=='read-context'
 weight=sin(pi*t)**2
 present=smoothstep(.06,.33,t)*(1-smoothstep(.74,.98,t))
 angle=math.radians(-101+4*sin(p)) if read else math.radians(-96+64*present+2*sin(p))
 hinge.rotation_euler=(0,0,-2.58+.055*sin(p+.4))
 book.location=(.015*sin(p),-.525-.015*weight-(0 if read else .025*present),1.205+.025*sin(p+.2)+(0 if read else .055*present))
 book.rotation_euler=(angle,.03*sin(p),.025*sin(p+.6))
 book.scale=(.76,)*3
 set_book_visibility(True)
 rot('head',.21+.065*sin(2*p) if read else .18-.22*present,.025*sin(p),.035*sin(p+.7))
 star_emotion.value=.15 if read else .22+.33*weight
 bpy.context.view_layer.update()
 for side,tag in [(-1,'L'),(1,'R')]:
  # Right palm supports the back cover; left tracks the moving front
  # cover. Local contact is the physical outer bottom area of each.
  palm_target=book_grip_target(side)
  hand_dir=Vector((-side*.65,-.55,.34)).normalized()
  hand=rig.pose.bones['hand.'+tag]
  wrist=palm_target-hand_dir*(hand.bone.length*.56)
  solve_pair('upper_arm.'+tag,'forearm.'+tag,wrist,(side*.85,.15,-.65),side*.05)
  orient('hand.'+tag,hand.head.copy(),hand_dir,side*.17)
  palm=hand.head+(hand.tail-hand.head)*.56
  error=(palm-palm_target).length
  if error>.035:raise RuntimeError(f'Book grip unreachable {mode} {t} {tag}: {error}')
 bpy.context.view_layer.update()
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}

def stage_emotion(mode,t):
 q=sin(2*pi*t)
 if mode=='sleepy':
  stage_pose_original('sit',t)
  dip=smoothstep(.04,.55,t)*(1-smoothstep(.72,.98,t))
  rot('spine',.035+.07*dip,0,.014*q)
  rot('head',.10+.27*dip,.035*q,.08*dip)
  star_sleep.value=.18+.52*dip
  for side,tag in [(-1,'L'),(1,'R')]:
   bpy.context.view_layer.update()
   # Let each forearm rest on its own lap; no book at all in a doze.
   target=Vector((side*.29,-.245+.018*q*side,.70+.014*q*side))
   solve_pair('upper_arm.'+tag,'forearm.'+tag,target,(side*.8,.25,-.3),side*.08)
   hand=rig.pose.bones['hand.'+tag]
   orient('hand.'+tag,hand.head.copy(),Vector((-side*.08,-.14,-.035)),side*.08)
  for i in range(5):
   phase=2*pi*t*.55-i*.40;rot('tail.'+str(i),.045*sin(phase),.032*cos(phase),.075*cos(phase))
  if dip>.02:
   show_symbol(sleep_a,(.64,-.34,2.34+.09*dip),.45+.48*dip)
   show_symbol(sleep_b,(.86,-.32,2.58+.07*dip),.30+.70*dip)
 else:
  stage_gesture('idle-free',t)
  # Search left, pause, look right, and shrug. The two wrists move
  # differently and the head yaw is around its vertical bone axis.
  shrug=smoothstep(.10,.36,t)*(1-smoothstep(.78,.98,t))
  rot('spine',.015,.07*q,.04*q)
  rot('head',.045+.06*shrug,.56*q,.10*cos(2*pi*t))
  bpy.context.view_layer.update()
  for side,tag in [(-1,'L'),(1,'R')]:
   shoulder=rig.pose.bones['upper_arm.'+tag].head.copy()
   amount=shrug*((.92+.08*q) if side>0 else (.44-.22*q))
   offset=Vector((side*.235,-.09,-.46)).lerp(Vector((side*(.43 if side>0 else .33),-.30 if side>0 else -.16,.095 if side>0 else -.22)),amount)
   solve_pair('upper_arm.'+tag,'forearm.'+tag,shoulder+offset,(side*.8,.15,-.62),side*.10*amount)
   hand=rig.pose.bones['hand.'+tag]
   direction=Vector((side*.025,-.08,-.14)).lerp(Vector((side*.16,-.12,.12 if side>0 else -.06)),amount)
   orient('hand.'+tag,hand.head.copy(),direction,side*.5*amount)
  star_emotion.value=.22+.30*shrug
  if shrug>.02:
   loc=(.98,-.50,2.53+.06*q)
   show_symbol(lost_q,loc,.50+.50*shrug);show_symbol(lost_dot,loc,.50+.50*shrug)
 bpy.context.view_layer.update()
 for name in ['thigh.L','shin.L','thigh.R','shin.R','upper_arm.L','forearm.L','upper_arm.R','forearm.R']:
  b=rig.pose.bones[name]
  if abs((b.tail-b.head).length-b.bone.length)>.004:raise RuntimeError('Emotion bone length changed '+name)
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}

def stage_retrieve(t):
 # The book is physically present and closed beside the rear hip from the
 # first frame, already grasped inside the cape. Draw around the right side, then
 # bring it forward. No visibility switch or teleport at the grasp.
 stage_gesture('idle-free',t)
 reach=smoothstep(.04,.30,t)
 draw=smoothstep(.30,.57,t)
 present=smoothstep(.53,.90,t)
 start=Vector((.66,.18,.98));outside=Vector((.76,-.02,1.04));front=Vector((.16,-.56,1.18))
 position=start.lerp(outside,draw).lerp(front,present)
 yaw=math.radians(-90+20*draw+70*present)
 book.location=position;book.rotation_euler=(.02*(1-present),-.03*(1-present),yaw);book.scale=(.60,)*3
 hinge.rotation_euler=(0,0,0)
 set_book_visibility(True)
 look=reach*(1-present)
 rot('head',.07+.18*look,.32*look,-.07*look)
 star_emotion.value=.13+.50*present
 # The right lower cape panel shifts outward during the draw, catching up
 # and settling after the book has cleared it. Upper shoulder stays pinned.
 tug=1-smoothstep(.55,.93,t)
 for pt,rest in zip(ld.points,lattice_rest):
  x,y,z=rest
  w=smoothstep(.02,.43,x)*(1-smoothstep(-.12,.25,z))
  pt.co_deform+=Vector((.22*w*tug,.18*w*tug,.025*w*tug))
 bpy.context.view_layer.update()
 hand=rig.pose.bones['hand.R'];shoulder=rig.pose.bones['upper_arm.R'].head.copy()
 palm_target=book_grip_target(1)+(book.matrix_world.to_3x3()@Vector((0,1,0))).normalized()*(.043-.035*present)
 target_dir=(palm_target-shoulder).normalized()
 target_wrist=palm_target-target_dir*(hand.bone.length*.56)
 wrist=target_wrist;direction=target_dir
 solve_pair('upper_arm.R','forearm.R',wrist,(.80,.24,-.55),.14)
 orient('hand.R',hand.head.copy(),direction,.11)
 bpy.context.view_layer.update()
 error=(hand.head+(hand.tail-hand.head)*.56-palm_target).length
 if error>.040:raise RuntimeError(f'Retrieve grip unreachable {t}: {error}')
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}

def stage_stationery(mode,t):
 stage_gesture('idle-free',t)
 q=sin(2*pi*t);writing=mode=='writing-note'
 lift=sin(pi*t)**2
 paper_root.location=(.015*q,-.59-.012*q-(0 if writing else .025*lift),1.02+.015*q+(0 if writing else .085*lift))
 paper_root.rotation_euler=(.15 if writing else .28+.13*lift+.06*q, .035*q, .025*q if writing else .085*q)
 show_stationery(mode,t)
 rot('head',.18+.08*lift if writing else .20+.13*lift,.035*q if writing else .095*q,.03*q if writing else -.045*q)
 star_emotion.value=.12+.17*sin(pi*t)**2
 bpy.context.view_layer.update()
 # Both hands use the actual solid board edge in reading. In writing the
 # left hand holds the board and the right hand follows the pen barrel.
 for side,tag in [(-1,'L'),(1,'R')]:
  if writing and side>0:continue
  contact=paper_root.matrix_world@Vector((side*.33,.065,-.005))
  normal=(paper_root.matrix_world.to_3x3()@Vector((side,0,0))).normalized()
  palm=contact+normal*.112
  hand=rig.pose.bones['hand.'+tag];direction=Vector((-side*.46,-.60,.30)).normalized()
  wrist=palm-direction*(hand.bone.length*.56)
  solve_pair('upper_arm.'+tag,'forearm.'+tag,wrist,(side*.80,.18,-.64),side*.08)
  orient('hand.'+tag,hand.head.copy(),direction,side*.13)
 if writing:
  target=paper_root.matrix_world@pen_path(t)
  axis=(paper_root.matrix_world.to_3x3()@Vector((-.30,.12,-.95))).normalized()
  pen_root.location=target-axis*.20;pen_root.rotation_euler=axis.to_track_quat('Z','Y').to_euler()
  bpy.context.view_layer.update()
  # The midpoint of the hand is offset from the pen barrel exterior,
  # so the pen is held rather than floating or passing through the palm.
  normal=(Vector((1,0,0))-axis*axis.x).normalized()
  contact=pen_root.matrix_world@Vector((0,0,-.015))+normal*.026
  palm=contact+normal*.127
  hand=rig.pose.bones['hand.R'];direction=Vector((-.48,-.47,.12)).normalized()
  wrist=palm-direction*(hand.bone.length*.56)
  solve_pair('upper_arm.R','forearm.R',wrist,(.8,.18,-.55),.08)
  orient('hand.R',hand.head.copy(),direction,.12)
 bpy.context.view_layer.update()
 return {n:tuple(round(v,4) for v in rig.pose.bones[n].head) for n in ['foot.L','foot.R','hand.L','hand.R','tail.4']}

def stage_pose(mode,t):
 if mode in stationery_modes:return stage_stationery(mode,t)
 if mode=='retrieve':return stage_retrieve(t)
 if mode in emotion_modes:return stage_emotion(mode,t)
 if mode in prop_modes:return stage_book(mode,t)
 return stage_pose_original(mode,t) if mode in ('walk','sit') else stage_gesture(mode,t)
def set_cam(mode,angle='front'):
 if angle=='rear':cam.location=(3.5,7.4,3.4)
 elif angle=='side':cam.location=(-8.0,-.7,2.8)
 elif angle=='right':cam.location=(8,-.7,2.8)
 elif mode in stationery_modes:cam.location=(-3.2,-7.4,5.6)
 elif mode=='walk':cam.location=(-4.6,-8.0,3.35)
 else:cam.location=(-.7,-8.5,3.25)
 target=Vector((.0,.10,1.43));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
 d.ortho_scale=4.9 if mode in ('jump','delight','run-circle') else 4.1
def frame_render(mode,t,path,angle='front'):
 coords=stage_pose(mode,t);set_cam(mode,angle)
 sc.render.filepath=str(path);bpy.ops.render.render(write_still=True);return coords
if 'check-props' in sys.argv:
 dist=[]
 for mode in modes:
  if mode not in prop_modes:continue
  for i in range(48):
   stage_pose(mode,i/47)
   ev=skin.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh()
   try:
    tree=BVHTree.FromPolygons([ev.matrix_world@v.co for v in mesh.vertices],[tuple(p.vertices) for p in mesh.polygons])
    for side in (-1,1):
     obj=hinge if side<0 else book
     contact=obj.matrix_world@Vector((.37,(-.105 if side<0 else .105),-.045))
     nearest=tree.find_nearest(contact)
     signed=(contact-nearest[0]).dot(nearest[1]);dist.append((signed,mode,i,side))
   finally:ev.to_mesh_clear()
 print('SURFACE_RANGE',min(dist),max(dist),flush=True)
elif preview:
 for mode in modes:
  for angle,t in [('front',.06),('front',.31),('front',.56),('front',.81),('rear',.31),('right',.06)]:
   frame_render(mode,t,out/f'{mode}-{angle}-{t:.2f}.png',angle)
else:
 evidence={}
 # First calculate each pose and bake the key BEFORE rendering. Inserting
 # after render can accidentally read the old fcurve-evaluated pose.
 for mode,first in timeline:
  evidence[mode]=[]
  for i in range(48):
   sc.frame_set(first+i);coords=stage_pose(mode,i/47);evidence[mode].append(coords)
   for b in rig.pose.bones:
    b.keyframe_insert(data_path='location',frame=first+i)
    b.keyframe_insert(data_path='rotation_euler' if b.rotation_mode=='XYZ' else 'rotation_quaternion',frame=first+i)
    b.keyframe_insert(data_path='scale',frame=first+i)
   for idx,p in enumerate(ld.points):ld.keyframe_insert(data_path=f'points[{idx}].co_deform',frame=first+i)
   star_emotion.keyframe_insert(data_path='value',frame=first+i);star_sleep.keyframe_insert(data_path='value',frame=first+i)
   for obj in symbols:
    obj.keyframe_insert(data_path='location',frame=first+i);obj.keyframe_insert(data_path='scale',frame=first+i);obj.keyframe_insert(data_path='hide_render',frame=first+i)
   for obj in (book,hinge,paper_root,pen_root):
    obj.keyframe_insert(data_path='location',frame=first+i)
    obj.keyframe_insert(data_path='rotation_euler',frame=first+i)
    obj.keyframe_insert(data_path='scale',frame=first+i)
   for obj in book_children+note_all:obj.keyframe_insert(data_path='hide_render',frame=first+i)
 # Independently evaluate the actual editable timeline and verify agreement.
 maxerr=0;checks=0;grip_max=0;grip_checks=0;visibility_checks=0
 for mode,first in timeline:
  folder=out/clip_names[mode]
  if mode in render_only:folder.mkdir(exist_ok=True)
  for i in range(48):
   sc.frame_set(first+i);bpy.context.view_layer.update()
   for name,expected in evidence[mode][i].items():
    err=(rig.pose.bones[name].head-Vector(expected)).length;maxerr=max(maxerr,err);checks+=1
    if err>.002:raise RuntimeError(f'Baked pose mismatch {mode} {i} {name}: {err}')
   for obj in book_children:
    if obj.hide_render!=(mode not in book_modes):raise RuntimeError('Incorrect baked book visibility')
    visibility_checks+=1
   if mode in prop_modes:
    for tag,err in book_grip_errors().items():
     grip_max=max(grip_max,err);grip_checks+=1
     if err>.035:raise RuntimeError(f'Baked book grip mismatch {mode} {i} {tag}: {err}')
   elif mode not in book_modes and book.scale.length>1e-5:raise RuntimeError('Hidden book visible in viewport')
   if mode in render_only:
    set_cam(mode);sc.render.filepath=str(folder/f'{i:03}.png')
    bpy.ops.render.render(write_still=True)
 sc.frame_start=1;sc.frame_end=timeline[-1][1]+47
 for mode,first in timeline:sc.timeline_markers.new(mode+' 30 FPS',frame=first)
 (out/'rig-evidence.json').write_text(json.dumps({'mesh_vertices':len(skin.data.vertices),'mesh_components':sizes,'bones':len(bones),'baked_pose_checks':checks,'max_baked_pose_error':maxerr,'grip_checks':grip_checks,'max_grip_error':grip_max,'visibility_checks':visibility_checks,'sampled':evidence},indent=2))
 for obj in symbols+note_all:obj.hide_set(False)
 sc.frame_set(1);set_cam(modes[0])
 bpy.ops.wm.save_as_mainfile(filepath=str(out/'ArchiveNova-Mascote-v8-Connected.blend'))
