"""Verify actual closed-book retrieval in a reopened baked .blend."""
import bpy,sys,json
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sc=bpy.context.scene;O=bpy.data.objects
rig=O['NOVA v8 skeleton'];skin=O['NOVA_v8 — continuous plush skin'];book=O['Pivô do livro'];hinge=O['Dobradiça da capa e folhas dianteiras']
parts=[o for o in sc.objects if o.name.startswith('Livro |')]
rigid=[O[n] for n in ['Livro | capa dianteira','Livro | capa traseira','Livro | folhas dianteiras','Livro | folhas traseiras','Livro | lombada']]
hood=[O[n] for n in ['Cabeça sem rosto humano','Capuz volumétrico — casca e forro','Estrela facial']]
cape=O['Manto — tecido dobrado, aberto e forrado']
excluded={g.index for g in skin.vertex_groups if g.name.startswith(('upper_arm','forearm','hand','tail'))}
torso={v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in excluded)<.15}
hands={g.index for g in skin.vertex_groups if g.name.startswith(('hand.','forearm.'))}
hand_vertices={v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in hands)>.65}
def geom(o,dg,mask=None):
 ev=o.evaluated_get(dg);mesh=ev.to_mesh()
 try:
  return BVHTree.FromPolygons([ev.matrix_world@v.co for v in mesh.vertices],[tuple(p.vertices) for p in mesh.polygons if mask is None or all(v in mask for v in p.vertices)])
 finally:ev.to_mesh_clear()
marker=sc.timeline_markers['retrieve 30 FPS'];samples=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())['sampled']['retrieve']
surface=[];checks=0;pose_checks=0;vis=0;positions=[];hand_head=0
for i,expected in enumerate(samples):
 sc.frame_set(marker.frame+i);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
 for name,point in expected.items():
  assert (rig.pose.bones[name].head-Vector(point)).length<=.002,(i,name);pose_checks+=1
 for o in parts:
  assert not o.hide_render,(i,o.name);vis+=1
 assert all(abs(v-.60)<.0001 for v in book.scale),(i,book.scale)
 assert Vector(hinge.rotation_euler).length<.0001,(i,'closed hinge')
 positions.append(book.location.copy())
 contact=book.matrix_world@Vector((.37,.105,-.045));near=geom(skin,dg).find_nearest(contact);signed=(contact-near[0]).dot(near[1]);surface.append(signed)
 assert -.025<=signed<=.01,(i,'grip surface',signed)
 targets=[geom(skin,dg,torso),geom(cape,dg),*[geom(h,dg) for h in hood]]
 for o in rigid:
  g=geom(o,dg)
  for j,h in enumerate(targets):
   assert not g.overlap(h),(i,o.name,j,'book intersection')
   checks+=1
 g=geom(skin,dg,hand_vertices)
 for h in targets[2:]:
  assert not g.overlap(h),(i,'hand intersects head')
  hand_head+=1
assert (positions[-1]-positions[0]).length>.5
assert max((a-b).length for a,b in zip(positions,positions[1:]))<.1
print('NOVA_RETRIEVE_REOPEN',json.dumps({'pose_checks':pose_checks,'surface_contacts':len(surface),'max_gap':max(surface),'max_penetration':-min(surface),'book_body_cape_head_collision_checks':checks,'hand_head_checks':hand_head,'visibility_checks':vis,'book_translation':(positions[-1]-positions[0]).length,'max_frame_translation':max((a-b).length for a,b in zip(positions,positions[1:]))}),flush=True)
