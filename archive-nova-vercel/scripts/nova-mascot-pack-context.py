"""Encode bounded one-shot clips and a static representative pose (no audio)."""
import sys
from PIL import Image
from pathlib import Path
from hashlib import sha256
source,dest=map(Path,sys.argv[1:3]);dest.mkdir(exist_ok=True,parents=True)
for folder in sorted(source.iterdir()):
 if not folder.is_dir():continue
 name=folder.name
 if len(sys.argv)>3 and name not in sys.argv[3:]:continue
 sticker=name.startswith('sticker-')
 count=24 if sticker else 40
 size=160 if sticker else 224
 files=sorted(folder.glob('[0-9][0-9][0-9].png'))
 assert len(files)==count,(name,len(files))
 images=[Image.open(f).convert('RGBA') for f in files]
 assert all(im.size==(size,size) for im in images)
 # Do not silently pack blank or cropped renders.
 for im in images:
  bb=im.getchannel('A').getbbox()
  assert bb and min(bb[0],bb[1],size-bb[2],size-bb[3])>=2,(name,bb)
 target=dest/(name+'.webp')
 poster=dest/(name+'-poster.webp')
 images[count//2].save(poster,quality=90,method=6)
 images[0].save(target,save_all=True,append_images=images[1:],duration=[62,63]*(count//2),
  loop=1,quality=71 if sticker else 66,method=6,minimize_size=True)
 with Image.open(target) as im:
  assert (im.n_frames==count if sticker else .75*count<=im.n_frames<=count) and im.info['loop']==1
  hashes=set();dur=0
  for i in range(im.n_frames):
   im.seek(i);im.load();hashes.add(sha256(im.tobytes()).hexdigest());dur+=im.info['duration']
  assert len(hashes)==im.n_frames and dur==count*62.5,(name,len(hashes),dur)
 assert target.stat().st_size<(150_000 if sticker else 250_000),(name,target.stat().st_size)
 print(name, target.stat().st_size,poster.stat().st_size, count, 'renders;',len(hashes),'encoded distinct frames')
