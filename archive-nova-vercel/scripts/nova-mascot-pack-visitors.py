"""Pack the 40 transparent frames per clip into one-shot WebP assets.
Usage: python scripts/nova-mascot-pack-visitors.py ./visitor-frames ./public/nova-mascot
Requires Pillow with animation-capable libwebp.
"""
import sys
from pathlib import Path
from hashlib import sha256
from PIL import Image
source, dest = map(Path, sys.argv[1:3])
dest.mkdir(parents=True, exist_ok=True)
for clip in ('wave', 'read', 'jump'):
    files = sorted((source / clip).glob('*.png'))
    assert len(files) == 40, clip
    with_images = [Image.open(p).convert('RGBA') for p in files]
    target = dest / f'visit-{clip}.webp'
    with_images[0].save(target, save_all=True, append_images=with_images[1:], duration=[62,63]*20,
                        loop=1, quality=66, method=6, minimize_size=True)
    with Image.open(target) as image:
        durations, hashes = [], set()
        assert image.n_frames == 40 and image.size == (224,224) and image.info['loop']==1
        for idx in range(image.n_frames):
            image.seek(idx)
            image.load()
            durations.append(image.info['duration'])
            hashes.add(sha256(image.tobytes()).hexdigest())
        assert sum(durations)==2500 and len(hashes)==40, clip
    assert target.stat().st_size < 220_000, clip
    print(target.name, target.stat().st_size, 'bytes, 40 unique frames, 2.5 seconds, one play')
