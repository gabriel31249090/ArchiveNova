"""Reopen a baked connected-rig .blend and independently inspect book contacts.
Run Blender background with the generated .blend and evidence JSON as argument.
No edits or new media from this check.
"""
import bpy,sys,json,math
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
data=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())
sc=bpy.context.scene;O=bpy.data.objects
skin=O['NOVA_v8 — continuous plush skin'];rig=O['NOVA v8 skeleton'];book=O['Pivô do livro'];hinge=O['Dobradiça da capa e folhas dianteiras']
book_parts=[o for o in sc.objects if o.name.startswith('Livro |')]
hood=[O[n] for n in ['Cabeça sem rosto humano','Capuz volumétrico — casca e forro','Estrela facial']]
covers=[O[n] for n in ['Livro | capa dianteira','Livro | capa traseira','Livro | folhas dianteiras','Livro | folhas traseiras','Livro | lombada']]
def world_bvh(o,dg):
 ev=o.evaluated_get(dg);mesh=ev.to_mesh()
 try:
  verts=[ev.matrix_world@v.co for v in mesh.vertices]
  polys=[tuple(p.vertices) for p in mesh.polygons]
  return BVHTree.FromPolygons(verts,polys)
 finally:ev.to_mesh_clear()
pose_checks=grip_checks=visibility_checks=collision_checks=surface_checks=0;max_pose=max_grip=max_surface=max_penetration=0
for marker in sorted(sc.timeline_markers,key=lambda m:m.frame):
 mode=marker.name.removesuffix(' 30 FPS')
 if mode not in data['sampled']:continue
 prop=mode in ('read-context','recommend')
 visible=prop or mode=='retrieve'
 for i,expected in enumerate(data['sampled'][mode]):
  sc.frame_set(marker.frame+i);bpy.context.view_layer.update()
  for name,point in expected.items():
   err=(rig.pose.bones[name].head-Vector(point)).length
   max_pose=max(max_pose,err);pose_checks+=1
   assert err<=.002,(mode,i,name,err)
  for o in book_parts:
   assert o.hide_render!=visible,(mode,i,o.name)
   visibility_checks+=1
  if not prop:
   if not visible:assert book.scale.length<1e-5,(mode,i,'hidden viewport scale')
   continue
  dg=bpy.context.evaluated_depsgraph_get();skin_geom=world_bvh(skin,dg)
  for side,tag in [(-1,'L'),(1,'R')]:
   obj=hinge if side<0 else book
   contact=obj.matrix_world@Vector((.37,-.105 if side<0 else .105,-.045))
   normal=(obj.matrix_world.to_3x3()@Vector((0,-1 if side<0 else 1,0))).normalized()
   target=contact+normal*.105
   # The actual deformed plush surface should meet the cover, not just
   # the mathematical wrist: a few hundredths of the 2.6-unit mascot.
   nearest=skin_geom.find_nearest(contact)
   signed=(contact-nearest[0]).dot(nearest[1]);surface_checks+=1
   max_surface=max(max_surface,signed);max_penetration=max(max_penetration,-signed)
   assert -.025<=signed<=.01,(mode,i,tag,'visible hand/cover gap or penetration',signed)
   hand=rig.pose.bones['hand.'+tag];palm=hand.head+(hand.tail-hand.head)*.56
   error=(palm-target).length;max_grip=max(max_grip,error);grip_checks+=1
   assert error<.035,(mode,i,tag,error)
  # Real evaluated meshes, in world coordinates. Check all rigid book
  # parts against the head, hood and single facial star at every frame.
  # Contact with hands is intentional, not a blanket self-collision claim.
  dg=bpy.context.evaluated_depsgraph_get()
  head_meshes=[(o.name,world_bvh(o,dg)) for o in hood]
  for o in covers:
   geom=world_bvh(o,dg)
   for name,h in head_meshes:
    assert not geom.overlap(h),(mode,i,o.name,name,'intersection')
    collision_checks+=1
result={'pose_checks':pose_checks,'max_pose_error':max_pose,'grip_checks':grip_checks,'max_grip_error':max_grip,'visibility_checks':visibility_checks,'book_head_collision_checks':collision_checks,'surface_contact_checks':surface_checks,'max_surface_gap':max_surface,'max_soft_grip_penetration':max_penetration}
print('NOVA_BOOK_REOPEN',json.dumps(result),flush=True)
