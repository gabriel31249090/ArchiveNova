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
