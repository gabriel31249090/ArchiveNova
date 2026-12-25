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
 shoulder=(side*.335,.005,1.43);elbow=(side*.515,-.02,1.14);wrist=(side*.545,-.22,.94);palm=(side*.55,-.28,.85)
 spec('thigh.'+tag,hip,knee,'pelvis');spec('shin.'+tag,knee,ankle,'thigh.'+tag);spec('foot.'+tag,ankle,toe,'shin.'+tag)
 spec('upper_arm.'+tag,shoulder,elbow,'spine');spec('forearm.'+tag,elbow,wrist,'upper_arm.'+tag);spec('hand.'+tag,wrist,palm,'forearm.'+tag)
 parts += [capsule('Hip '+tag,(side*.19,.035,.80),knee,.175,.08),
           capsule('Shin '+tag,knee,ankle,.159,.07),
           capsule('Shoulder '+tag,(side*.22,.025,1.43),elbow,.155,.085),
           capsule('Forearm '+tag,elbow,wrist,.135,.065),
           ellipsoid('Hand '+tag,wrist,palm,.137,.115,.08)]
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
 arm=smoothstep(.29,.52,abs(x))*smoothstep(.70,.96,z)*(1-smoothstep(1.47,1.72,z))
 if arm>0:w=mix(w,near_weights(p,['upper_arm.'+tag,'forearm.'+tag,'hand.'+tag],.115),arm)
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
for o in decor:parent_bone(o,'tail.4');keep.add(o)
# Deform all cape panels AND seam ornaments together with one lattice.
ld=bpy.data.lattices.new('Nova cape secondary drape');ld.points_u=4;ld.points_v=3;ld.points_w=5
lat=O.new('NOVA cape drape lattice',ld);sc.collection.objects.link(lat);lat.location=(0,.23,1.12);lat.scale=(2.42,1.65,1.99)
bpy.context.view_layer.update();parent_bone(lat,'spine');lat.hide_render=True;keep.add(lat)
for o in cape_children:
 if o.type in {'MESH','CURVE'}:
  mod=o.modifiers.new('Unified secondary fabric drape','LATTICE');mod.object=lat
lattice_rest=[p.co_deform.copy() for p in ld.points]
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
def orient(name,head_pos,direction,roll=0):
 b=rig.pose.bones[name];r=b.bone.matrix_local.to_quaternion();base=(b.bone.tail_local-b.bone.head_local).normalized()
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
 bpy.context.view_layer.update()
def rot(name,x=0,y=0,z=0):
 b=rig.pose.bones[name];b.rotation_mode='XYZ';b.rotation_euler=(x,y,z)
def stage_pose(mode,t):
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
   target=shoulder+Vector((side*.19,-.12-.20*swing,-.405+.065*cos(phase+offset*2*pi)))
   wrist_roll=side*(.10+.14*sin(phase+offset*2*pi+.8))
  else:
   target=shoulder+Vector((side*.14,-.25+.035*q*side,-.32))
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
def set_cam(mode,angle='front'):
 if angle=='rear':cam.location=(3.5,7.4,3.4)
 elif angle=='side':cam.location=(-8.0,-.7,2.8)
 elif mode=='walk':cam.location=(-4.6,-8.0,3.35)
 else:cam.location=(-.7,-8.5,3.25)
 target=Vector((.0,.10,1.43));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
 d.ortho_scale=4.1
def frame_render(mode,t,path,angle='front'):
 coords=stage_pose(mode,t);set_cam(mode,angle)
 sc.render.filepath=str(path);bpy.ops.render.render(write_still=True);return coords
if preview:
 for mode in ('walk','sit'):
  for angle,t in [('front',.06),('front',.31),('front',.56),('front',.81),('rear',.31),('rear',.81),('side',.31)]:
   frame_render(mode,t,out/f'{mode}-{angle}-{t:.2f}.png',angle)
else:
 evidence={}
 # First calculate each pose and bake the key BEFORE rendering. Inserting
 # after render can accidentally read the old fcurve-evaluated pose.
 for mode,first in [('walk',1),('sit',61)]:
  evidence[mode]=[]
  for i in range(48):
   sc.frame_set(first+i);coords=stage_pose(mode,i/47);evidence[mode].append(coords)
   for b in rig.pose.bones:
    b.keyframe_insert(data_path='location',frame=first+i)
    b.keyframe_insert(data_path='rotation_euler' if b.rotation_mode=='XYZ' else 'rotation_quaternion',frame=first+i)
    b.keyframe_insert(data_path='scale',frame=first+i)
   for idx,p in enumerate(ld.points):ld.keyframe_insert(data_path=f'points[{idx}].co_deform',frame=first+i)
 # Independently evaluate the actual editable timeline and verify agreement.
 maxerr=0;checks=0
 for mode,first in [('walk',1),('sit',61)]:
  folder=out/('visit-walk' if mode=='walk' else 'visit-sit-perch');folder.mkdir(exist_ok=True)
  for i in range(48):
   sc.frame_set(first+i);bpy.context.view_layer.update()
   for name,expected in evidence[mode][i].items():
    err=(rig.pose.bones[name].head-Vector(expected)).length;maxerr=max(maxerr,err);checks+=1
    if err>.002:raise RuntimeError(f'Baked pose mismatch {mode} {i} {name}: {err}')
   set_cam(mode);sc.render.filepath=str(folder/f'{i:03}.png')
   bpy.ops.render.render(write_still=True)
 sc.frame_start=1;sc.frame_end=108
 sc.timeline_markers.new('Walking 30 FPS',frame=1);sc.timeline_markers.new('Seated 30 FPS',frame=61)
 (out/'rig-evidence.json').write_text(json.dumps({'mesh_vertices':len(skin.data.vertices),'mesh_components':sizes,'bones':len(bones),'baked_pose_checks':checks,'max_baked_pose_error':maxerr,'sampled':evidence},indent=2))
 sc.frame_set(1);set_cam('walk')
 bpy.ops.wm.save_as_mainfile(filepath=str(out/'ArchiveNova-Mascote-v8-Connected.blend'))
