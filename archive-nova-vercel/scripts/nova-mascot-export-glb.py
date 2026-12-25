"""Export a separate preview GLB with connected skin and compressed morph drape.
Never overwrite the canonical .blend. Reconstruct actual sampled cloth meshes
via PCA before removing modifiers, then export independent named NLA clips.
"""
import bpy,sys,math,json,numpy as np
from pathlib import Path
out=Path(sys.argv[sys.argv.index('--')+1]);out.mkdir(parents=True,exist_ok=True)
sc=bpy.context.scene;O=bpy.data.objects
markers=sorted(sc.timeline_markers,key=lambda m:m.frame)
only=next((x.split('=',1)[1] for x in sys.argv if x.startswith('only=')),None)
modes=[(m.name.removesuffix(' 30 FPS'),m.frame) for m in markers if not only or m.name.removesuffix(' 30 FPS')==only]
frames=[first+i for mode,first in modes for i in range(48)]
sc.frame_set(frames[0]);bpy.context.view_layer.update()
rig=O['NOVA v8 skeleton'];book=O['Pivô do livro'];paper=O['Nova note pivot'];pen=O['Nova writing pen pivot']
def ancestry(o,target):
 while o.parent:
  if o.parent==target:return True
  o=o.parent
 return False
# Include all retained, visible rig geometry and explicitly hidden prop meshes.
selected=set(o for o in sc.objects if not o.hide_get() and o.type not in ('CAMERA','LIGHT','LATTICE'))
for o in sc.objects:
 if o in (book,paper,pen) or any(ancestry(o,a) for a in (book,paper,pen)):selected.add(o)
for o in tuple(selected):
 while o.parent:
  o=o.parent
  if o.type!='LATTICE':selected.add(o)
# Cloth and sewn emblem need actual moving surfaces in glTF, not a static
# modifier that browsers cannot evaluate. Sample the evaluated meshes.
deform=[o for o in selected if any(m.type in ('LATTICE','SHRINKWRAP') for m in o.modifiers)]
samples={o.name:[] for o in deform};templates={}
for j,frame in enumerate(frames):
 sc.frame_set(frame);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
 for o in deform:
  ev=o.evaluated_get(dg);me=ev.to_mesh()
  try:
   xyz=np.empty(len(me.vertices)*3,dtype=np.float32);me.vertices.foreach_get('co',xyz)
   if j==0:templates[o.name]=bpy.data.meshes.new_from_object(ev,depsgraph=dg)
   else:assert xyz.size==samples[o.name][0].size,(o.name,'changing topology')
   samples[o.name].append(xyz)
  finally:ev.to_mesh_clear()
 if j%120==0:print('SAMPLED_CLOTH',j,len(frames),flush=True)
# Merge small curve pieces into the same parent space? Keep original material
# and parenting per part; the sampled shape bases are each independently verified.
records=[]
for old in deform:
 name=old.name;mesh=templates[name];a=np.array(samples[name],dtype=np.float32);mean=a.mean(axis=0);x=a-mean
 # SVD on every third frame; verify the reconstruction on ALL frames.
 _,_,basis=np.linalg.svd(x[::3],full_matrices=False)
 rank=0;err=0;coords=None
 for k in range(0,min(12,len(basis))+1):
  coords=x@basis[:k].T if k else np.empty((len(x),0))
  pred=coords@basis[:k] if k else np.zeros_like(x)
  err=float(np.max(np.linalg.norm((x-pred).reshape(len(x),-1,3),axis=2)))
  if err<.006:rank=k;break
 else:raise RuntimeError(f'Cloth reconstruction too large {name} {err}')
 # Convert evaluated curve/bevel/shrinkwrap topology to an actual mesh.
 if old.type!='MESH':
  ob=O.new(name+' GLB baked',mesh);sc.collection.objects.link(ob)
  ob.parent=old.parent;ob.parent_type=old.parent_type;ob.parent_bone=old.parent_bone;ob.matrix_parent_inverse=old.matrix_parent_inverse.copy();ob.matrix_basis=old.matrix_basis.copy()
  selected.remove(old);selected.add(ob);old.hide_set(True)
 else:
  ob=old;ob.data=mesh;ob.modifiers.clear()
 mesh.vertices.foreach_set('co',mean);mesh.update()
 if rank:
  ob.shape_key_add(name='Basis')
  for k in range(rank):
   amp=float(np.max(np.abs(coords[:,k])))
   if amp<1e-8:amp=1e-8
   key=ob.shape_key_add(name='Drape '+str(k+1));key.slider_min=-1;key.slider_max=1
   key.data.foreach_set('co',mean+basis[k]*amp)
   for frame,weight in zip(frames,coords[:,k]/amp):
    key.value=float(weight);key.keyframe_insert(data_path='value',frame=frame)
  for fcurve in ob.data.shape_keys.animation_data.action.fcurves:
   for pt in fcurve.keyframe_points:pt.interpolation='LINEAR'
 records.append({'part':name,'vertices':len(mesh.vertices),'rank':rank,'max_local_error':err})
 print('MORPH',name,rank,err,flush=True)
# Model viewers support TRS, not Blender hide_render. Bake ink scale as well.
for ob in selected:
 if ob.name.startswith('Nova ink stroke'):
  for mode,first in modes:
   j=int(ob.name.split()[-1])
   for i in range(48):
    ob.scale=(1,1,1) if mode=='writing-note' and j<int(i/47*24) else (0.00001,)*3
    ob.keyframe_insert(data_path='scale',frame=first+i)
# Avoid singular zero scales at invisible prop roots. Preserve all other
# transforms and use actual original armature bone keyframes.
for ob in selected:
 if ob.animation_data and ob.animation_data.action:
  for fc in ob.animation_data.action.fcurves:
   if fc.data_path=='scale':
    for pt in fc.keyframe_points:
     if abs(pt.co.y)<1e-8:pt.co.y=0.00001
# Build matching NLA tracks for separate named clips. glTF exporter merges
# tracks of the same name across the rig, the objects and shape keys.
animated=[]
for ob in selected:
 for datablock in [ob,getattr(getattr(ob,'data',None),'shape_keys',None)]:
  if datablock is None or not datablock.animation_data or not datablock.animation_data.action:continue
  ad=datablock.animation_data;action=ad.action
  if not action.fcurves:continue
  ad.action=None
  for tr in list(ad.nla_tracks):ad.nla_tracks.remove(tr)
  for mode,first in modes:
   tr=ad.nla_tracks.new();tr.name=mode
   strip=tr.strips.new(mode,1,action);strip.action_frame_start=first;strip.action_frame_end=first+47;strip.frame_start=1;strip.frame_end=48
   strip.blend_type='REPLACE';strip.extrapolation='NOTHING';tr.mute=True
  # Unmute first for a valid initial pose; exporter toggles tracks itself.
  ad.nla_tracks[0].mute=False
  animated.append(datablock.name)
# Include all selected objects while ignoring the original hidden V7 pieces.
bpy.ops.object.select_all(action='DESELECT')
for ob in selected:
 ob.hide_set(False);ob.hide_render=False;ob.select_set(True)
bpy.context.view_layer.objects.active=rig;sc.frame_start=1;sc.frame_end=48;sc.frame_set(1);bpy.context.view_layer.update()
print('EXPORT_SELECTED',len(selected),'ANIMATED',len(animated),'CLIPS',len(modes),flush=True)
bpy.ops.export_scene.gltf(filepath=str(out/'mascot-preview.glb'),export_format='GLB',use_selection=True,export_apply=False,export_animations=True,export_animation_mode='NLA_TRACKS',export_frame_range=False,export_force_sampling=True,export_frame_step=1,export_anim_slide_to_zero=True,export_skins=True,export_morph=True,export_morph_animation=True,export_optimize_animation_size=True,export_optimize_animation_keep_anim_object=True,export_yup=True,export_cameras=False,export_lights=False)
(out/'glb-export-evidence.json').write_text(json.dumps({'clips':[m for m,_ in modes],'sampled_frames':len(frames),'deforms':records,'animated':animated},indent=2))
