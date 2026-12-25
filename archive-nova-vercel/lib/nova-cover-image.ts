export const MAX_COVER_BYTES=12*1024*1024
/** Strict static-image container checks; raw file is never embedded or served. */
export function validateStaticCoverImage(bytes:Uint8Array,mime:string){
 if(bytes.length<16||bytes.length>MAX_COVER_BYTES)throw Error('Imagem vazia ou acima de 12 MB.')
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const ascii=(at:number,n:number)=>String.fromCharCode(...bytes.slice(at,at+n))
 if(mime==='image/png'){
  if([137,80,78,71,13,10,26,10].some((b,i)=>bytes[i]!==b))throw Error('O conteúdo do arquivo não corresponde ao formato informado.')
  let pos=8,first=true,sawData=false,sawEnd=false
  while(pos+12<=bytes.length){
   const size=view.getUint32(pos),tag=ascii(pos+4,4),next=pos+12+size
   if(next>bytes.length)throw Error('PNG inválido.')
   if(first&&(tag!=='IHDR'||size!==13))throw Error('PNG inválido.')
   first=false
   if(['acTL','fcTL','fdAT'].includes(tag))throw Error('Capas animadas não são permitidas (APNG).')
   if(tag==='IDAT')sawData=true
   if(tag==='IEND'){if(size!==0||next!==bytes.length)throw Error('PNG com dados excedentes não é permitido.');sawEnd=true;break}
   pos=next
  }
  if(!sawData||!sawEnd)throw Error('PNG inválido.')
 }else if(mime==='image/webp'){
  if(ascii(0,4)!=='RIFF'||ascii(8,4)!=='WEBP'||view.getUint32(4,true)+8!==bytes.length)throw Error('O conteúdo do arquivo não corresponde ao formato informado.')
  let pos=12,sawImage=false
  while(pos+8<=bytes.length){
   const tag=ascii(pos,4),size=view.getUint32(pos+4,true),next=pos+8+size+(size%2)
   if(next>bytes.length)throw Error('WebP inválido.')
   if(tag==='ANIM'||tag==='ANMF'||tag==='VP8X'&&size>=1&&(bytes[pos+8]&2)!==0)throw Error('Capas animadas não são permitidas (WebP).')
   if(tag==='VP8 '||tag==='VP8L')sawImage=true
   pos=next
  }
  if(!sawImage||pos!==bytes.length)throw Error('WebP inválido.')
 }else if(mime==='image/jpeg'){
  if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error('O conteúdo do arquivo não corresponde ao formato informado.')
 }else throw Error('Use somente JPG, PNG ou WebP estáticos; vídeos e GIFs não são aceitos.')
}

/** Check compressed image dimensions before a browser allocates decoded pixels.
 * Call only after validateStaticCoverImage. The real decoder must still validate
 * the image, orientation and dimensions after decode; metadata is not proof
 * of a valid image. This function allocates no pixel buffer. */
export function assertStaticImageDimensions(bytes:Uint8Array,mime:string,maxSide=6000,maxPixels=24_000_000){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const ascii=(at:number,n:number)=>String.fromCharCode(...bytes.subarray(at,at+n))
 const fail=()=>{throw Error('Dimensão da imagem acima do limite ou cabeçalho inválido.')}
 const dimensions:{width:number;height:number}[]=[]
 const add=(width:number,height:number)=>{
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width>maxSide||height>maxSide||width*height>maxPixels)fail()
  dimensions.push({width,height})
 }
 if(mime==='image/png'){
  if(bytes.length<33||ascii(12,4)!=='IHDR')fail()
  add(view.getUint32(16),view.getUint32(20))
 }else if(mime==='image/webp'){
  let pos=12
  while(pos+8<=bytes.length){
   const tag=ascii(pos,4),size=view.getUint32(pos+4,true),p=pos+8,next=p+size+(size%2)
   if(next>bytes.length)fail()
   if(tag==='VP8X'){
    if(size<10)fail()
    add(1+bytes[p+4]+256*bytes[p+5]+65536*bytes[p+6],1+bytes[p+7]+256*bytes[p+8]+65536*bytes[p+9])
   }else if(tag==='VP8L'){
    if(size<5||bytes[p]!==0x2f)fail()
    const bits=view.getUint32(p+1,true);add((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1)
   }else if(tag==='VP8 '){
    if(size<10||bytes[p+3]!==0x9d||bytes[p+4]!==1||bytes[p+5]!==0x2a)fail()
    add(view.getUint16(p+6,true)&0x3fff,view.getUint16(p+8,true)&0x3fff)
   }
   pos=next
  }
 }else if(mime==='image/jpeg'){
  const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf])
  let pos=2
  while(pos<bytes.length){
   if(bytes[pos]!==0xff)fail()
   while(bytes[pos]===0xff)pos++
   if(pos>=bytes.length)fail()
   const tag=bytes[pos++]
   if(tag===0xda||tag===0xd9)break
   if(tag===1||(tag>=0xd0&&tag<=0xd7))continue
   if(pos+2>bytes.length)fail()
   const size=view.getUint16(pos)
   if(size<2||pos+size>bytes.length)fail()
   if(sof.has(tag)){
    if(size<8)fail()
    add(view.getUint16(pos+5),view.getUint16(pos+3))
    break
   }
   pos+=size
  }
 }else fail()
 if(!dimensions.length)fail()
 return dimensions[0]
}
