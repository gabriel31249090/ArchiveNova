"""Validate two stationery clips independently in reopened connected .blend."""
import bpy,sys,json
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sc=bpy.context.scene;O=bpy.data.objects
rig=O['NOVA v8 skeleton'];skin=O['NOVA_v8 — continuous plush skin'];paper=O['Nova note pivot'];pen=O['Nova writing pen pivot']
note=[o for o in sc.objects if o.parent==paper and not o.name.startswith('Nova ink stroke')]
pen_parts=[o for o in sc.objects if o.parent==pen]
ink=sorted([o for o in sc.objects if o.parent==paper and o.name.startswith('Nova ink stroke')],key=lambda o:int(o.name.split()[-1]))
board=O['Nova note board'];sheet=O['Nova note sheet'];nib=O['Nova pen nib']
hood=[O[n] for n in ['Cabeça sem rosto humano','Capuz volumétrico — casca e forro','Estrela facial']]
cape=O['Manto — tecido dobrado, aberto e forrado']
excluded={g.index for g in skin.vertex_groups if g.name.startswith(('upper_arm','forearm','hand','tail'))}
torso={v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in excluded)<.15}
hands={g.index for g in skin.vertex_groups if g.name.startswith(('hand.','forearm.'))}
hand_vertices={v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if g.group in hands)>.65}
hand_mask={tag:{v.index for v in skin.data.vertices if sum(g.weight for g in v.groups if skin.vertex_groups[g.group].name=='hand.'+tag)>.5} for tag in ('L','R')}
def geom(o,dg,mask=None):
 ev=o.evaluated_get(dg);mesh=ev.to_mesh()
 try:return BVHTree.FromPolygons([ev.matrix_world@v.co for v in mesh.vertices],[tuple(p.vertices) for p in mesh.polygons if mask is None or all(v in mask for v in p.vertices)])
 finally:ev.to_mesh_clear()
data=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())['sampled']
contacts=[];tip_gaps=[];visibility=0;collision=0;hand_head=0;ink_checks=0;pose_checks=0;non_note=0;barrel_sheet=0
for marker in sorted(sc.timeline_markers,key=lambda m:m.frame):
 mode=marker.name.removesuffix(' 30 FPS');writing=mode=='writing-note';active=mode in ('writing-note','paper-note')
 for i,expected in enumerate(data[mode]):
  sc.frame_set(marker.frame+i);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
  for name,point in expected.items():
   assert (rig.pose.bones[name].head-Vector(point)).length<=.002,(mode,i,name);pose_checks+=1
  for obj in note:
   assert obj.hide_render!=active,(mode,i,obj.name);visibility+=1
  for obj in pen_parts:
   assert obj.hide_render!=writing,(mode,i,obj.name);visibility+=1
  for j,obj in enumerate(ink):
   expected_visible=writing and j<int(i/47*len(ink))
   assert obj.hide_render!=expected_visible,(mode,i,obj.name);ink_checks+=1
  if not active:
   assert paper.scale.length<1e-5 and pen.scale.length<1e-5,(mode,i,'prop visible in viewport');non_note+=1;continue
  assert all(abs(v-1)<1e-5 for v in paper.scale)
  assert (all(abs(v-1)<1e-5 for v in pen.scale) if writing else pen.scale.length<1e-5)
  left=paper.matrix_world@Vector((-.33,.065,-.005))
  if writing:
   axis=(pen.matrix_world.to_3x3()@Vector((0,0,1))).normalized();normal=(Vector((1,0,0))-axis*axis.x).normalized()
   right=pen.matrix_world@Vector((0,0,-.015))+normal*.026
   # Use the actual evaluated nib tip vertices, not only the mathematical target.
   ev=nib.evaluated_get(dg);mesh=ev.to_mesh()
   try:
    z=max(v.co.z for v in mesh.vertices)
    actual_tip=sum((ev.matrix_world@v.co for v in mesh.vertices if abs(v.co.z-z)<1e-6),Vector())/sum(abs(v.co.z-z)<1e-6 for v in mesh.vertices)
   finally:ev.to_mesh_clear()
   near=geom(sheet,dg).find_nearest(actual_tip);gap=(actual_tip-near[0]).dot(near[1]);tip_gaps.append(gap)
   assert -.001<=gap<=.005,(i,'nib-to-page gap',gap)
   for obj in pen_parts:
    if obj==nib:continue
    assert not geom(obj,dg).overlap(geom(sheet,dg)),(i,obj.name,'barrel crosses page');barrel_sheet+=1
  else:right=paper.matrix_world@Vector((.33,.065,-.005))
  for tag,contact in [('L',left),('R',right)]:
   nearest=geom(skin,dg,hand_mask[tag]).find_nearest(contact);signed=(contact-nearest[0]).dot(nearest[1]);contacts.append(signed)
   assert -.025<=signed<=.01,(mode,i,tag,'actual palm contact',signed)
  targets=[geom(skin,dg,torso),geom(cape,dg),*[geom(h,dg) for h in hood]]
  for obj in [board,sheet,O['Nova note clip']]+(pen_parts if writing else []):
   g=geom(obj,dg)
   for j,h in enumerate(targets):
    assert not g.overlap(h),(mode,i,obj.name,j,'rigid overlap')
    collision+=1
  g=geom(skin,dg,hand_vertices)
  for h in targets[2:]:
   assert not g.overlap(h),(mode,i,'hand intersects head')
   hand_head+=1
print('NOVA_STATIONERY_REOPEN',json.dumps({'pose_checks':pose_checks,'contacts':len(contacts),'max_gap':max(contacts),'max_penetration':-min(contacts),'nib_contacts':len(tip_gaps),'nib_gap_min':min(tip_gaps),'nib_gap_max':max(tip_gaps),'rigid_collision_checks':collision,'hand_head_checks':hand_head,'barrel_sheet_checks':barrel_sheet,'visibility_checks':visibility,'ink_checks':ink_checks,'hidden_viewport_frames':non_note}),flush=True)
