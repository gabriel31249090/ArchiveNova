"""Losslessly intern identical glTF buffer views and accessors for the Nova preview.
No quantization, geometry reduction, texture re-encoding or animation sampling.
Refuses external buffers, sparse data or unknown extensions until explicitly reviewed.
Usage: python scripts/nova-mascot-deduplicate-glb.py input.glb output.glb
"""
import copy, hashlib, json, struct, sys
from pathlib import Path

def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()

def read_glb(path):
    raw=path.read_bytes(); magic,version,size=struct.unpack_from('<4sII',raw)
    assert (magic,version,size)==(b'glTF',2,len(raw))
    ln,typ=struct.unpack_from('<II',raw,12); assert typ==0x4e4f534a
    data=json.loads(raw[20:20+ln]);bl,bt=struct.unpack_from('<II',raw,20+ln)
    assert bt==0x004e4942 and 28+ln+bl==len(raw)
    binary=raw[28+ln:]; assert len(data['buffers'])==1 and 'uri' not in data['buffers'][0]
    assert data['buffers'][0]['byteLength']<=len(binary)<=data['buffers'][0]['byteLength']+3
    assert set(data.get('extensionsUsed',[]))<={'KHR_materials_sheen','KHR_texture_transform'},'unknown buffer-reference extension'
    for v in data['bufferViews']:
        assert v['buffer']==0 and 'extensions' not in v
        p=v.get('byteOffset',0);assert p>=0 and p+v['byteLength']<=data['buffers'][0]['byteLength']
    for a in data['accessors']:assert 'sparse' not in a and 'extensions' not in a and 'bufferView' in a
    return data,binary

def view_payload(data,binary,i):
    v=data['bufferViews'][i];p=v.get('byteOffset',0)
    return {k:x for k,x in v.items() if k!='byteOffset'},binary[p:p+v['byteLength']]

def signature_view(data,binary,i):
    meta,payload=view_payload(data,binary,i)
    return hashlib.sha256(canonical(meta)+b'\0'+payload).hexdigest()

def signature_accessor(data,binary,i):
    a=copy.deepcopy(data['accessors'][i]);a['bufferView']=signature_view(data,binary,a['bufferView'])
    return hashlib.sha256(canonical(a)).hexdigest()

def rewrite_references(g, accession, view):
    for mesh in g.get('meshes',[]):
        for primitive in mesh['primitives']:
            primitive['attributes']={k:accession(i) for k,i in primitive['attributes'].items()}
            if 'indices' in primitive:primitive['indices']=accession(primitive['indices'])
            for morph in primitive.get('targets',[]):
                for k,i in morph.items():morph[k]=accession(i)
    for skin in g.get('skins',[]):
        if 'inverseBindMatrices' in skin:skin['inverseBindMatrices']=accession(skin['inverseBindMatrices'])
    for animation in g.get('animations',[]):
        for sampler in animation['samplers']:
            sampler['input']=accession(sampler['input']);sampler['output']=accession(sampler['output'])
    for image in g.get('images',[]):
        if 'bufferView' in image:image['bufferView']=view(image['bufferView'])

def structural_signature(data,binary):
    g=copy.deepcopy(data)
    rewrite_references(g,lambda i:signature_accessor(data,binary,i),lambda i:signature_view(data,binary,i))
    del g['bufferViews'];del g['accessors'];g['buffers'][0].pop('byteLength')
    return hashlib.sha256(canonical(g)).hexdigest()

def optimize(data,binary):
    g=copy.deepcopy(data);newbuf=bytearray();views=[];viewmap=[];seen={}
    for i in range(len(data['bufferViews'])):
        meta,payload=view_payload(data,binary,i);key=(canonical(meta),payload)
        if key not in seen:
            newbuf.extend(b'\0'*((-len(newbuf))%4));seen[key]=len(views)
            views.append({**meta,'byteOffset':len(newbuf)});newbuf.extend(payload)
        viewmap.append(seen[key])
    accessors=[];accessormap=[];seen={}
    for original in data['accessors']:
        a=copy.deepcopy(original);a['bufferView']=viewmap[a['bufferView']];key=canonical(a)
        if key not in seen:seen[key]=len(accessors);accessors.append(a)
        accessormap.append(seen[key])
    rewrite_references(g,accessormap.__getitem__,viewmap.__getitem__)
    g['bufferViews']=views;g['accessors']=accessors;g['buffers'][0]['byteLength']=len(newbuf)
    assert structural_signature(data,binary)==structural_signature(g,newbuf),'changed model references'
    for old,new in enumerate(viewmap):assert view_payload(data,binary,old)==view_payload(g,newbuf,new)
    for old,new in enumerate(accessormap):assert signature_accessor(data,binary,old)==signature_accessor(g,newbuf,new)
    return g,bytes(newbuf),len(viewmap)+len(accessormap)+1

def write_glb(path,g,binary):
    raw=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();raw+=b' '*((-len(raw))%4)
    binary+=b'\0'*((-len(binary))%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(raw)+len(binary))+struct.pack('<II',len(raw),0x4e4f534a)+raw+struct.pack('<II',len(binary),0x004e4942)+binary)

def main():
    source,dest=map(Path,sys.argv[1:3]);assert source.resolve()!=dest.resolve(),'preserve input'
    data,binary=read_glb(source);g,newbuf,checks=optimize(data,binary);write_glb(dest,g,newbuf)
    rebuilt,rb=read_glb(dest);assert structural_signature(data,binary)==structural_signature(rebuilt,rb)
    print(json.dumps({'sourceBytes':source.stat().st_size,'optimizedBytes':dest.stat().st_size,'viewsBefore':len(data['bufferViews']),'viewsAfter':len(g['bufferViews']),'accessorsBefore':len(data['accessors']),'accessorsAfter':len(g['accessors']),'animations':len(g['animations']),'joints':len(g['skins'][0]['joints']),'semanticChecks':checks+1,'structuralSha256':structural_signature(g,newbuf)},indent=2))
if __name__=='__main__':main()
