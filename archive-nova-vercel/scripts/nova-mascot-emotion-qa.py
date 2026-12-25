"""Independent emotion-clip QA after reopening the saved connected Blender rig."""
import bpy,sys,json,math
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
data=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())
sc=bpy.context.scene;O=bpy.data.objects
rig=O['NOVA v8 skeleton'];skin=O['NOVA_v8 — continuous plush skin'];eye=O['Estrela facial']
symbols={n:O[n] for n in ['NOVA sleep glyph small','NOVA sleep glyph large','NOVA lost question stroke','NOVA lost question dot']}
hands={g.index for g in skin.vertex_groups if g.name.startswith(('hand.','forearm.'))}
hand_vertices={v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in hands)>.65}
hood=[O[n] for n in ['Cabeça sem rosto humano','Capuz volumétrico — casca e forro','Estrela facial']]
def world_bvh(o,dg,hand_mask=False):
 ev=o.evaluated_get(dg);mesh=ev.to_mesh()
 try:
  verts=[ev.matrix_world@v.co for v in mesh.vertices]
  polys=[tuple(p.vertices) for p in mesh.polygons if not hand_mask or all(i in hand_vertices for i in p.vertices)]
  return BVHTree.FromPolygons(verts,polys)
 finally:ev.to_mesh_clear()
pose_checks=bone_checks=symbol_checks=face_checks=collision_checks=0
max_pose=0;tail_positions={};star_values={};hands_by_mode={}
for marker in sorted(sc.timeline_markers,key=lambda m:m.frame):
 mode=marker.name.removesuffix(' 30 FPS')
 if mode not in data['sampled']:continue
 for i,expected in enumerate(data['sampled'][mode]):
  sc.frame_set(marker.frame+i);bpy.context.view_layer.update()
  for name,point in expected.items():
   err=(rig.pose.bones[name].head-Vector(point)).length;max_pose=max(max_pose,err);pose_checks+=1
   assert err<=.002,(mode,i,name,err)
  for name in ['thigh.L','shin.L','thigh.R','shin.R','upper_arm.L','forearm.L','upper_arm.R','forearm.R']:
   b=rig.pose.bones[name];assert abs((b.tail-b.head).length-b.bone.length)<=.004,(mode,i,name);bone_checks+=1
  value=eye.data.shape_keys.key_blocks['Star sleepy squint'].value
  if mode!='sleepy':assert abs(value)<1e-5,(mode,i,'sleep shape leaked')
  else:assert .17<=value<=.71,(mode,i,value)
  face_checks+=1
  for name,obj in symbols.items():
   allowed=mode=='sleepy' and 'sleep' in name or mode=='lost' and 'lost' in name
   if not allowed:assert obj.hide_render and obj.scale.length<1e-5,(mode,i,name)
   elif not obj.hide_render:assert obj.scale.length>.1,(mode,i,name)
   symbol_checks+=1
  if mode not in ('sleepy','lost'):continue
  tail_positions.setdefault(mode,[]).append(rig.pose.bones['tail.4'].tail.copy())
  star_values.setdefault(mode,[]).append(value)
  hands_by_mode.setdefault(mode,[]).append([rig.pose.bones['hand.L'].head.copy(),rig.pose.bones['hand.R'].head.copy()])
  dg=bpy.context.evaluated_depsgraph_get();geom=world_bvh(skin,dg,True)
  for h in hood:
   intersections=geom.overlap(world_bvh(h,dg))
   assert not intersections,(mode,i,h.name,'hand/forearm intersects head/hood',len(intersections))
   collision_checks+=1
result={'pose_checks':pose_checks,'max_pose_error':max_pose,'bone_length_checks':bone_checks,'symbol_checks':symbol_checks,'face_checks':face_checks,'hand_head_collision_checks':collision_checks,'tail_excursion':{n:max((p-q).length for p in ps for q in ps) for n,ps in tail_positions.items()},'sleep_eye_range':[min(star_values['sleepy']),max(star_values['sleepy'])],'lost_wrist_excursion':[max((p[j]-q[j]).length for p in hands_by_mode['lost'] for q in hands_by_mode['lost']) for j in (0,1)]}
print('NOVA_EMOTION_REOPEN',json.dumps(result),flush=True)
