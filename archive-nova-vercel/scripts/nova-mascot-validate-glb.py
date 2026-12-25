"""Validate exported glTF animation data against actual Blender bake targets.
Patch the default node state to the idle-free first frame so no prop flashes
before the model viewer initializes. No mesh or animation data is reconstructed.
"""
import sys,json,struct,math
from pathlib import Path
import numpy as np
src,ev,dest=map(Path,sys.argv[1:4])
b=src.read_bytes();magic,version,total=struct.unpack_from('<4sII',b,0);assert magic==b'glTF' and version==2 and total==len(b)
n,typ=struct.unpack_from('<II',b,12);assert typ==0x4e4f534a
g=json.loads(b[20:20+n]);binlen,bintype=struct.unpack_from('<II',b,20+n);assert bintype==0x004e4942
binary=b[28+n:28+n+binlen]
nodes=g['nodes'];names={v['name']:i for i,v in enumerate(nodes)}
parent={child:i for i,node in enumerate(nodes) for child in node.get('children',[])}
types={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def arr(i):
 a=g['accessors'][i];assert a['componentType']==5126,(i,a['componentType'])
 v=g['bufferViews'][a['bufferView']];offset=v.get('byteOffset',0)+a.get('byteOffset',0);nc=types[a['type']]
 assert v.get('byteStride',nc*4)==nc*4
 return np.frombuffer(binary,dtype='<f4',count=a['count']*nc,offset=offset).reshape(-1,nc).copy()
def interp(t,ts,ys,rotation=False,step=False):
 j=int(np.searchsorted(ts,t+1e-7,side='right')-1)
 if j<0:return ys[0]
 if j>=len(ts)-1:return ys[-1]
 if step:return ys[j]
 f=float((t-ts[j])/(ts[j+1]-ts[j]))
 a,c=ys[j],ys[j+1]
 if rotation:
  d=float(np.dot(a,c))
  if d<0:c=-c;d=-d
  if d>.9995:
   v=a+(c-a)*f;return v/np.linalg.norm(v)
  angle=math.acos(max(-1,min(1,d)));return (math.sin((1-f)*angle)*a+math.sin(f*angle)*c)/math.sin(angle)
 return a+(c-a)*f
def quatmat(q):
 x,y,z,w=q
 return np.array([[1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w],[2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w],[2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y]])
def local(node,pose):
 if 'matrix' in node and not pose:return np.array(node['matrix']).reshape((4,4),order='F')
 t=pose.get('translation',node.get('translation',[0,0,0]));r=pose.get('rotation',node.get('rotation',[0,0,0,1]));s=pose.get('scale',node.get('scale',[1,1,1]))
 m=np.eye(4);m[:3,:3]=quatmat(r)@np.diag(s);m[:3,3]=t;return m
def parse(a):
 channels={}
 for c in a['channels']:
  target=c['target'];idx=target['node'];kind=target['path'];s=a['samplers'][c['sampler']]
  ts=arr(s['input']).ravel();ys=arr(s['output'])
  if kind=='weights':ys=ys.reshape(len(ts),-1)
  assert len(ys)==len(ts) and np.isfinite(ys).all()
  assert s.get('interpolation','LINEAR') in ('STEP','LINEAR')
  channels[idx,kind]=(ts,ys,s.get('interpolation')=='STEP')
 return channels
def state(ch,t):
 pose={}
 for (idx,kind),(ts,ys,step) in ch.items():pose.setdefault(idx,{})[kind]=interp(t,ts,ys,kind=='rotation',step)
 return pose
data=json.loads(ev.read_text())['sampled'];animations={a['name']:a for a in g['animations']}
assert set(animations)==set(data) and len(g['skins'])==1 and len(g['skins'][0]['joints'])==21
max_joint=0;checks=0;prop_checks=0;morph_checks=0;duration=[]
for mode,a in animations.items():
 ch=parse(a);duration.append(max(float(ts[-1]) for ts,_,_ in ch.values()))
 for i,expected in enumerate(data[mode]):
  pose=state(ch,i/30)
  cache={}
  def world(n):
   if n not in cache:cache[n]=(world(parent[n]) if n in parent else np.eye(4))@local(nodes[n],pose.get(n,{}))
   return cache[n]
  for name,point in expected.items():
   # Armature in Blender Z-up, glTF Y-up and negative Z-forward.
   target=np.array([point[0],point[2],-point[1]])
   error=float(np.linalg.norm(world(names[name])[:3,3]-target));max_joint=max(max_joint,error);checks+=1
   assert error<.012,(mode,i,name,error)
  for name,visible in [('Pivô do livro',mode in ('read-context','recommend','retrieve')),('Nova note pivot',mode in ('writing-note','paper-note')),('Nova writing pen pivot',mode=='writing-note')]:
   values=pose.get(names[name],{}).get('scale',nodes[names[name]].get('scale',[1,1,1]))
   assert (min(values)>.5 if visible else max(values)<.001),(mode,i,name,values);prop_checks+=1
  for j in range(24):
   name='Nova ink stroke '+str(j);visible=mode=='writing-note' and j<int(i/47*24)
   vals=pose.get(names[name],{}).get('scale',nodes[names[name]].get('scale',[1,1,1]))
   assert (min(vals)>.9 if visible else max(vals)<.001),(mode,i,name,vals);prop_checks+=1
  for name,allowed in [('NOVA sleep glyph small',mode=='sleepy'),('NOVA sleep glyph large',mode=='sleepy'),('NOVA lost question stroke',mode=='lost'),('NOVA lost question dot',mode=='lost')]:
   vals=pose.get(names[name],{}).get('scale',nodes[names[name]].get('scale',[1,1,1]))
   if not allowed:assert max(vals)<.001,(mode,i,name,vals)
   prop_checks+=1
  # Each cloth mesh retains finite morph weights for the clip.
  assert (names['Manto — tecido dobrado, aberto e forrado'],'weights') in ch
  morph_checks+=1
 print('GLB_CLIP',mode,flush=True)
# Idle state is present even before model-viewer plays its first clip; this
# also removes rest-pose props from the static view. Keep all animated data.
idle=state(parse(animations['idle-free']),0)
for idx,transforms in idle.items():
 for kind,values in transforms.items():
  nodes[idx][kind]=list(map(float,values))
 if any(k in transforms for k in ('translation','rotation','scale')):nodes[idx].pop('matrix',None)
# Blender sheen weight is not retained in its exported WHITE sheen color.
# Tint/limit the browser-only sheen to match the approved plush instead of
# turning charcoal fabric silver under the viewer's neutral environment.
for material in g.get('materials',[]):
 sheen=material.get('extensions',{}).get('KHR_materials_sheen')
 if sheen:
  base=material['pbrMetallicRoughness']['baseColorFactor'][:3]
  sheen['sheenColorFactor']=[min(.25,.18*math.sqrt(max(0,v))) for v in base]
  sheen['sheenRoughnessFactor']=.80
raw=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();raw+=b' ' *((4-len(raw)%4)%4)
binary+=b'\0'*((4-len(binary)%4)%4)
total=12+8+len(raw)+8+len(binary)
dest.write_bytes(struct.pack('<4sII',b'glTF',2,total)+struct.pack('<II',len(raw),0x4e4f534a)+raw+struct.pack('<II',len(binary),0x004e4942)+binary)
print('GLB_VERIFIED',json.dumps({'clips':len(animations),'joints':21,'joint_checks':checks,'max_joint_error':max_joint,'prop_checks':prop_checks,'morph_checks':morph_checks,'duration_min':min(duration),'duration_max':max(duration),'bytes':total}),flush=True)
