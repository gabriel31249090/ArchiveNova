"""New context animations and expression stickers from the approved v7 rig.
Usage: blender -b approved.blend --python this_file -- output_dir [preview]
The input .blend is never overwritten. Full poses preserve original meshes;
face stickers isolate the hood/head and use the existing star's vertices.
"""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector,Quaternion,Matrix
from math import sin, cos, pi
out=Path(sys.argv[sys.argv.index('--')+1]); preview='preview' in sys.argv
out.mkdir(parents=True,exist_ok=True)
scene=bpy.context.scene
objects=bpy.data.objects
def area(name,pos,energy,color,size):
 d=bpy.data.lights.new(name,'AREA'); d.energy=energy;d.color=color;d.shape='DISK';d.size=size
 o=objects.new(name,d);scene.collection.objects.link(o);o.location=pos;o.rotation_euler=(Vector((0,0,1.5))-o.location).to_track_quat('-Z','Y').to_euler()
for o in list(scene.objects):
 if o.type in ('LIGHT','CAMERA'):bpy.data.objects.remove(o,do_unlink=True)
scene.world=bpy.data.worlds.new('Context world');scene.world.use_nodes=True
bg=scene.world.node_tree.nodes['Background'];bg.inputs[0].default_value=(.12,.12,.15,1);bg.inputs[1].default_value=.7
area('Softbox',(-4,-4,6),650,(1,.98,.97),4);area('Fill',(4,-3,4),340,(.89,.92,1),4);area('Rim',(0,4,5),350,(1,.93,.96),3)
d=bpy.data.cameras.new('Context camera');camera=objects.new('Context camera',d);scene.collection.objects.link(camera);scene.camera=camera;d.type='ORTHO'
scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED';scene.render.threads=8
scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.color_mode='RGBA';scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
star=objects['Estrela facial'];base_verts=[v.co.copy() for v in star.data.vertices];center=Vector((0,-.605,2.08))
head=objects['NOVA_Capuz'];torso=objects['NOVA_Torso'];left=objects['NOVA_Braco_E'];right=objects['NOVA_Braco_D'];wrist=objects['NOVA_Pulso_E'];book=objects['Pivô do livro'];hinge=objects['Dobradiça da capa e folhas dianteiras'];tail=objects['NOVA_Cauda']
boot_rest={n:objects[n].location.copy() for n in ('Bota esquerda','Bota direita')}
mesh_visibility={o.name:o.hide_render for o in scene.objects if o.type in ('MESH','CURVE','FONT','SURFACE','META')}
def mat(name,c):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*c,1);bs.inputs['Roughness'].default_value=.5;bs.inputs['Emission Color'].default_value=(*c,1);bs.inputs['Emission Strength'].default_value=.35;return m
pink=mat('Expression rose',(.95,.21,.39));gold=mat('Expression gold',(.97,.68,.29));blue=mat('Expression tear',(.23,.64,.96))
def glyph(name,coords,material):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata([(x,-.715,z) for x,z in coords],[],[list(range(len(coords)))]);mesh.update()
 o=objects.new(name,mesh);scene.collection.objects.link(o);o.parent=star;o.matrix_parent_inverse.identity();o.data.materials.append(material);o.hide_render=True;return o
def diamond(x,z,w,h):return [(x,z+h),(x+w,z),(x,z-h),(x-w,z)]
def heartpoly(x,z,s):
 return [(x+s*16*sin(t)**3/18,z+s*(13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t))/18) for t in [i*2*pi/60 for i in range(60)]]
glyphs={
 'happy':[glyph('Happy sparkle L',diamond(-.39,2.28,.06,.09),gold),glyph('Happy sparkle R',diamond(.39,2.33,.05,.08),gold)],
 'angry':[glyph('Frown L',[(-.48,2.43),(-.20,2.31),(-.20,2.36),(-.48,2.48)],pink),glyph('Frown R',[(.48,2.43),(.20,2.31),(.20,2.36),(.48,2.48)],pink)],
 'surprised':[glyph('Surprise mark',[(.39,2.53),(.47,2.53),(.45,2.27),(.41,2.27)],gold),glyph('Surprise point',diamond(.43,2.19,.045,.045),gold)],
 'sad':[glyph('Tiny tear',[(.35,2.02),(.30,1.90),(.30,1.85),(.35,1.80),(.41,1.85),(.40,1.90)],blue)],
 'thinking':[glyph('Thinking dot 1',diamond(.36,2.34,.045,.045),pink),glyph('Thinking dot 2',diamond(.47,2.43,.034,.034),pink)],
 'heart':[glyph('Heart left',heartpoly(-.42,2.32,.095),pink),glyph('Heart right',heartpoly(.42,2.34,.115),pink)]
}
lost_mark=[glyph('Lost question stem',[(.47,2.55),(.50,2.62),(.60,2.64),(.67,2.60),(.70,2.53),(.67,2.47),(.60,2.42),(.58,2.35),(.53,2.35),(.54,2.44),(.62,2.51),(.63,2.55),(.58,2.58),(.53,2.57),(.52,2.53)],gold),glyph('Lost question point',diamond(.555,2.27,.045,.045),gold)]
sleep_mark=[glyph('Sleep Z',[(.48,2.59),(.70,2.59),(.70,2.55),(.55,2.43),(.70,2.43),(.70,2.39),(.48,2.39),(.48,2.43),(.63,2.55),(.48,2.55)],gold)]
def pose(track,f):
 for o in scene.objects:
  if o.animation_data:
   for tr in o.animation_data.nla_tracks:tr.mute=tr.name!=track
 scene.frame_set(int(f),subframe=f-int(f));bpy.context.view_layer.update()
 # Freeze evaluated original motion before applying animation-layer edits.
 animated=[o for o in scene.objects if o.animation_data and len(o.animation_data.nla_tracks)]
 matrices={o.name:o.matrix_basis.copy() for o in animated}
 bones={o.name:{b.name:b.matrix_basis.copy() for b in o.pose.bones} for o in animated if o.type=='ARMATURE'}
 for o in animated:
  for tr in o.animation_data.nla_tracks:tr.mute=True
 for o in animated:
  o.matrix_basis=matrices[o.name]
  if o.type=='ARMATURE':
   for b in o.pose.bones:b.matrix_basis=bones[o.name][b.name]
 bpy.context.view_layer.update()
def smooth(x):x=max(0,min(1,x));return x*x*(3-2*x)
def pulse(t):return sin(pi*t)**2
def alter_star(sx,sz,angle=0,shear=0):
 for v,b in zip(star.data.vertices,base_verts):
  p=b-center;x=p.x*sx;z=p.z*sz;v.co=(center.x+x*cos(angle)-z*sin(angle)+shear*z, b.y-.065*(1-min(sx,sz))-.025,center.z+x*sin(angle)+z*cos(angle))
 star.data.update()
# Purpose-made stationery, attached to the actual hand/torso rig only during
# the note-taking poses. Geometry stays off in every other clip.
paper_root=objects.new('Nova stationery pivot',None);scene.collection.objects.link(paper_root)
pen_root=objects.new('Nova pen grip',None);scene.collection.objects.link(pen_root)
paper_mat=mat('Stationery ivory',(.88,.81,.65));board_mat=mat('Stationery board',(.08,.045,.11));ink_mat=mat('Stationery ink',(.34,.20,.23));pen_mat=mat('Stationery pen',(.52,.12,.22))
props=[]
def cube_prop(name,parent,location,scale,material):
 bpy.ops.mesh.primitive_cube_add(size=1);o=bpy.context.object;o.name=name;o.parent=parent;o.location=location;o.scale=scale;o.data.materials.append(material);props.append(o);return o
cube_prop('Nova note board',paper_root,(0,0,0),(.76,.62,.025),board_mat)
cube_prop('Nova note sheet',paper_root,(0,0,.018),(.71,.57,.012),paper_mat)
for i in range(5):cube_prop('Nova note rule '+str(i),paper_root,(-.04,.16-i*.077,.027),(.48,.008,.002),ink_mat)
cube_prop('Nova note clip',paper_root,(0,.275,.037),(.25,.045,.022),gold)
ink_segments=[]
def pen_path(t):return Vector((-.23+.43*t,-.065+.020*sin(12*pi*t),.045))
for i in range(24):
 a,b=pen_path(i/24),pen_path((i+1)/24);mid=(a+b)/2
 stroke=cube_prop('Nova writing stroke '+str(i),paper_root,(mid.x,mid.y,.030),((b-a).length,.014,.002),ink_mat)
 stroke.rotation_euler.z=math.atan2(b.y-a.y,b.x-a.x);ink_segments.append(stroke)

def cylinder_prop(name,parent,z,radius,length,material,cone=False):
 if cone:bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=radius,radius2=.002,depth=length)
 else:bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=radius,depth=length)
 o=bpy.context.object;o.name=name;o.parent=parent;o.location=(0,0,z);o.data.materials.append(material);props.append(o);return o
cylinder_prop('Nova pen barrel',pen_root,-.035,.032,.39,pen_mat)
cylinder_prop('Nova pen nib',pen_root,.19,.026,.08,gold,True)
cylinder_prop('Nova pen ring',pen_root,.135,.033,.026,gold)
cylinder_prop('Nova pen cap',pen_root,-.23,.036,.05,gold)
def stationary(show=False,pen=False):
 for o in props:o.hide_render=not (show and ((o.parent==paper_root and o not in ink_segments) or pen))
def palm(name):
 o=objects[name];return sum((o.matrix_world@Vector(c) for c in o.bound_box),Vector())/8
def note_pose(t,writing):
 pose('Leitura',58);book_visible(False);stationary(True,writing)
 # Board is tilted toward the mascot; no book geometry or page facing viewer.
 p=pulse(t);q=sin(2*pi*t);left.rotation_euler.z+=.04*sin(8*pi*t) if writing else -.03*p
 head.rotation_euler.x+=.19+.06*p;head.rotation_euler.y+=.07*q
 if writing:left.rotation_euler.y+=.09;wrist.rotation_euler.x-=.06
 bpy.context.view_layer.update()
 paper_root.matrix_world=torso.matrix_world@Matrix.Translation(Vector((.02,-.76,.16)))@Matrix.Rotation(-.22 if writing else -.48+.12*q,4,'X')
 if writing:
  # Aim the nib toward a line, while the pen barrel passes through the palm.
  target=paper_root.matrix_world@pen_path(t)
  for i,stroke in enumerate(ink_segments):stroke.hide_render=i>=int(t*len(ink_segments))
  grip=palm('Mão acenando');direction=(target-grip).normalized()
  pen_root.location=target-direction*.23;pen_root.rotation_euler=direction.to_track_quat('Z','Y').to_euler()
 alter_star(.90+.08*p,.86+.10*p,.06*q)
def run_pose(t):
 pose('Em pe',1+90*t);book_visible(False);stationary(False)
 angle=2*pi*t;step=sin(8*pi*t);root=objects['NOVA_Root']
 root.location.x=.46*sin(angle);root.location.y=.46*(1-cos(angle))-.30;root.location.z+=.025+abs(step)*.07
 root.rotation_euler.z=pi/2+angle
 left.rotation_euler.x+=.15*step;right.rotation_euler.x-=.15*step;right.rotation_euler.y+=.23
 head.rotation_euler.y+=.07*step;head.rotation_euler.x-=.05;torso.rotation_euler.x+=.12
 for name,side in [('Bota esquerda',1),('Bota direita',-1)]:
  o=objects[name];o.location.y+=.13*step*side;o.location.z+=max(0,step*side)*.10
 alter_star(1+.07*abs(step),1+.08*abs(step),.07*step)
book_meshes=[o for o in scene.objects if o.name.startswith('Livro |')]
def book_visible(show):
 for o in book_meshes:o.hide_render=not show
def inward_book():
 # The pages face the mascot (+Y), tilted upward; viewer sees the cover.
 book.location.x=.02;book.location.y=-.72;book.location.z=.32
 book.rotation_euler=(-.93,0,pi-.04)
 hinge.rotation_euler.z=-2.58
def arm_toward(direction):
 # Shoulder pivot stays fixed; rotate the existing arm rather than detach it.
 base=Vector((.425,-.53,-.32))
 right.rotation_euler=base.rotation_difference(Vector(direction)).to_euler()
def body(name,t):
 # Choose poses by narrative, not a common repeated idle.
 p=pulse(t);q=sin(2*pi*t);book_visible(True);stationary(False)
 for n,loc in boot_rest.items():objects[n].location=loc
 if name=='writing-note':note_pose(t,True)
 elif name=='paper-note':note_pose(t,False)
 elif name=='run-circle':run_pose(t)
 elif name=='idle-free':
  pose('Em pe',1+90*t);book_visible(False)
  right.rotation_euler.y+=.28;right.rotation_euler.z+=.10
  head.rotation_euler.z+=.12*q;head.rotation_euler.y+=.09*sin(pi*t)
  alter_star(1+.04*p,1+.06*p,.05*q)
 elif name=='retrieve':
  pose('Em pe',1);r=smooth((t-.05)/.27);v=smooth((t-.32)/.50)
  # Right hand reaches to the hip under the cloak edge, then carries a
  # single closed book forward. Left hand stays relaxed.
  direction=Vector((.425,-.53,-.32)).lerp(Vector((.43,-.14,-.60)),r).lerp(Vector((.425,-.53,-.32)),v)
  arm_toward(direction);bpy.context.view_layer.update()
  hand=objects['Mão que segura livro'];world=sum((hand.matrix_world@Vector(c) for c in hand.bound_box),Vector())/8
  # Derive the book transform from the actual palm, not a loose trajectory.
  local=torso.matrix_world.inverted()@world
  book.rotation_euler=(.10*(1-v),-.12*(1-v),1.48*(1-v))
  grip=book.rotation_euler.to_matrix()@Vector((.35,.01,-.17))
  book.location=local-grip;hinge.rotation_euler.z=0
  book_visible(t>=.18)
  objects["NOVA_Manto"].rotation_euler.z+=.035*r*(1-v)
  head.rotation_euler.x+=.19*r*(1-v);head.rotation_euler.z+=.18*r*(1-v)
  alter_star(.90+.15*v,.86+.22*v,.12*r*(1-v))
 elif name=='read-context':
  pose('Leitura',35+65*t);inward_book()
  head.rotation_euler.x+=.23+.06*q;head.rotation_euler.z+=.07*q
  hinge.rotation_euler.z+=.12*sin(2*pi*t)
  alter_star(.93,1-.09*p,.05*q)
 elif name=='bow':
  pose('Em pe',1+72*t)
  torso.rotation_euler.x+=.24*p;head.rotation_euler.x+=.34*p
  left.rotation_euler.y-=.12*p;wrist.rotation_euler.z-=.16*p;alter_star(1+.06*p,.87+.13*(1-p),.08*q)
 elif name=='sleepy':
  pose('Leitura',50+20*t);inward_book()
  dip=smooth(t/.58)*(1-smooth((t-.66)/.34))
  head.rotation_euler.x+=.32*dip;head.rotation_euler.y-=.19*dip
  torso.rotation_euler.x+=.055*dip; tail.rotation_euler.z+=.075*q;alter_star(1,.9-.26*dip)
  for o in sleep_mark:o.hide_render=False;o.location.z=.025*q
 elif name=='recommend':
  pose('Leitura',58)
  head.rotation_euler.x-=.20*p;head.rotation_euler.y+=.16*p;head.rotation_euler.z+=.12*q
  book.rotation_euler.x+=.50*p;book.location.y-=.05*p;book.location.z+=.08*p
  hinge.rotation_euler.z+=.17*p;left.rotation_euler.z+=.08*p;left.rotation_euler.y+=.14*p;right.rotation_euler.z-=.09*p;right.rotation_euler.x-=.12*p;alter_star(1+.10*p,1+.08*p,.06*q)
 elif name=='lost':
  pose('Leitura',58);inward_book()
  head.rotation_euler.z+=.56*sin(2*pi*t);head.rotation_euler.y+=.23*cos(2*pi*t);head.rotation_euler.x+=.13*p
  torso.rotation_euler.z+=.10*q; book.rotation_euler.x-=.08*p;alter_star(.83+.10*p,.93,.17*q)
  for o in lost_mark:o.hide_render=False;o.location.z=.035*q
 elif name=='delight':
  pose('Pulo',1+47*t)
  head.rotation_euler.y+=.14*q;left.rotation_euler.y+=.14*p;wrist.rotation_euler.z+=.18*q
  alter_star(1+.10*p,1+.14*p,.10*q)

def sticker(name,t):
 stationary(False)
 # The floating glyphs are isolated to head stickers. No facial human anatomy.
 pose('Em pe',1)
 p=pulse(t);q=sin(2*pi*t)
 for n,group in glyphs.items():
  for i,o in enumerate(group):
   o.hide_render=(n!=name);o.location.z=.025*sin(2*pi*t+i*.8);o.location.x=0
 if name=='happy':head.rotation_euler.y+=.10*q;head.rotation_euler.x-=.08*p;alter_star(1.03+.14*p,.90+.18*p,.08*q)
 elif name=='angry':head.rotation_euler.x+=.12;head.rotation_euler.z+=.045*sin(6*pi*t);alter_star(1.12,.68+.06*q,0,-.12)
 elif name=='surprised':head.rotation_euler.x-=.16*p;alter_star(.76+.42*p,.80+.36*p,.01)
 elif name=='sad':head.rotation_euler.x+=.15+.10*p;head.rotation_euler.y-=.11;alter_star(.82,.83,-.08,-.10);glyphs['sad'][0].location.z=-.07*t
 elif name=='thinking':head.rotation_euler.y+=.20*p+.08;head.rotation_euler.z+=.11*q;alter_star(.94,.94,.24+.12*q)
 elif name=='heart':head.rotation_euler.y+=.13*q;alter_star(1+.15*p,1+.16*p,.07*q)
def render(name,t,folder,is_head=False):
 for o in scene.objects:
  if o.name in mesh_visibility:o.hide_render=(is_head and o.name not in ('Cabeça sem rosto humano','Capuz volumétrico — casca e forro','Estrela facial')) or mesh_visibility[o.name]
 for group in [*glyphs.values(),lost_mark,sleep_mark]:
  for o in group:o.hide_render=True
 if is_head:
  sticker(name,t);camera.location=(0,-8.2,2.7);target=Vector((0,0,2.18));d.ortho_scale=2.34;size=256 if preview else 160
 else:
  body(name,t);camera.location=((-4.1,-6.5,6.2) if name=='writing-note' else (-3.6,-6.6,6.0) if name=='paper-note' else (-3.6,-8.5,3.6) if name=='sleepy' else (2.3,-8.5,3.6) if name=='lost' else (-.6,-8.5,3.7) if name=='recommend' else (-2.2,-8.5,3.7));target=Vector((.09,0,1.56 if name!='delight' else 1.78));d.ortho_scale=4.8 if name=='run-circle' else 3.70 if name!='delight' else 4.18;size=320 if preview else 224
 camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();scene.render.resolution_x=scene.render.resolution_y=size
 bpy.context.view_layer.update()
 scene.render.filepath=str(folder);bpy.ops.render.render(write_still=True)
for name,is_head in [(n,False) for n in ('bow','sleepy','recommend','lost','delight','idle-free','retrieve','read-context','writing-note','paper-note','run-circle')]+[(n,True) for n in glyphs]:
 folder=out/('sticker-'+name if is_head else 'visit-'+name);folder.mkdir(exist_ok=True)
 if preview and name not in ('sleepy','lost','idle-free','retrieve','read-context','writing-note','paper-note','run-circle'):continue
 count=24 if is_head else 40
 if preview:
  render(name,.52,folder/'preview.png',is_head)
  if name=='read-context':
   # Looking down toward the open pages from the mascot's side.
   camera.location=(3.1,-2.8,6.6);camera.rotation_euler=(Vector((0,-.40,1.25))-camera.location).to_track_quat('-Z','Y').to_euler();d.ortho_scale=3.45
   scene.render.filepath=str(folder/'reading-side.png');bpy.ops.render.render(write_still=True)
  if name=='retrieve':
   for i,t in enumerate((0,.18,.30,.45,.65,.90)):render(name,t,folder/f'grip-{i}.png',is_head)
 else:
  for i in range(count):
   # Reproducible reruns can resume only completed nonempty PNG frames.
   path=folder/f'{i:03}.png'
   if not path.exists():render(name,i/(count-1),path,is_head)
