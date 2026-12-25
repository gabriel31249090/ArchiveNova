import { NextResponse, type NextRequest } from 'next/server'
import { Document, HeadingLevel, Packer, Paragraph, TextRun, ImageRun, AlignmentType } from 'docx'
import JSZip from 'jszip'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { createClient } from '@/lib/supabase/server'
import { markPrivate } from '@/lib/session-cache'
import {manuscriptBlocks,imageLabel,imageAlignment,fittedDimensions,loadExportImages} from '@/lib/writer-image-export'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function privateExport(body: BodyInit | null, headers: Record<string,string>) {
  const response=new NextResponse(body,{headers})
  markPrivate(response.headers)
  return response
}
function privateError(error:string,status:number){
  const response=NextResponse.json({error},{status})
  markPrivate(response.headers)
  return response
}

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function safeName(value:string){
  return (value||'archive-nova').normalize('NFKD').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-').slice(0,80)||'archive-nova'
}

function wrap(text:string,max=88){
  const out:string[]=[]
  for(const paragraph of text.split(/\n/)){
    if(!paragraph.trim()){out.push('');continue}
    let line=''
    for(const word of paragraph.split(/\s+/)){
      const next=line?line+' '+word:word
      if(next.length>max&&line){out.push(line);line=word}else line=next
    }
    if(line)out.push(line)
  }
  return out
}

export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
  const {id}=await params
  if(!UUID_RE.test(id))return privateError('invalid_work_id',400)
  const format=(request.nextUrl.searchParams.get('format')||'txt').toLowerCase()
  if(!['txt','docx','pdf','epub'].includes(format))return privateError('unsupported_format',400)

  const supabase=await createClient()
  const user=(await supabase.auth.getUser()).data.user
  if(!user)return privateError('auth_required',401)

  const {data:work,error:workError}=await supabase.from('works').select('id,title,summary,language,creator_id').eq('id',id).maybeSingle()
  if(workError||!work||work.creator_id!==user.id)return privateError('not_owner',403)
  const {data:chapters,error:chapterError}=await supabase.from('chapters').select('chapter_number,title,content,notes_before,notes_after').eq('work_id',id).order('chapter_number')
  if(chapterError)return privateError('load_failed',500)

  let exportImages=0
  const chapterList=(chapters||[]).map(ch=>({
    number:Number(ch.chapter_number),
    title:String(ch.title||('Capítulo '+ch.chapter_number)),
    blocks:manuscriptBlocks(String(ch.content||'')).map(block=>block.kind==='image'&&++exportImages>60?{kind:'text' as const,text:imageLabel(block)}:block),
    before:String(ch.notes_before||''),
    after:String(ch.notes_after||''),
  }))
  const file=safeName(String(work.title))

  if(format==='txt'){
    const body=[
      String(work.title),'','Resumo',String(work.summary||''),'',
      ...chapterList.flatMap(ch=>['='.repeat(72),'Capítulo '+ch.number+' — '+ch.title,'',ch.before?('Nota do autor: '+ch.before):'',ch.blocks.map(b=>b.kind==='text'?b.text:imageLabel(b)).join('\n'),ch.after?('Nota final: '+ch.after):'',''])
    ].join('\n')
    return privateExport(body,{'content-type':'text/plain; charset=utf-8','content-disposition':'attachment; filename="'+file+'.txt"'})
  }

  const images=await loadExportImages(chapterList.flatMap(ch=>ch.blocks),user.id,async key=>{
    const {data,error}=await supabase.storage.from('writer-media-private').download(key)
    return error?null:data
  })

  if(format==='docx'){
    const children:Paragraph[]=[
      new Paragraph({text:String(work.title),heading:HeadingLevel.TITLE}),
      new Paragraph({text:String(work.summary||'')}),
    ]
    for(const ch of chapterList){
      children.push(new Paragraph({text:'Capítulo '+ch.number+' — '+ch.title,heading:HeadingLevel.HEADING_1}))
      if(ch.before)children.push(new Paragraph({children:[new TextRun({text:'Nota do autor: '+ch.before,italics:true})]}))
      for(const block of ch.blocks){
        if(block.kind==='text'){for(const p of block.text.split(/\n+/).filter(Boolean))children.push(new Paragraph({text:p}));continue}
        const img=images.get(block.src),alignment=AlignmentType[imageAlignment(block.layout).toUpperCase() as 'LEFT'|'RIGHT'|'CENTER']
        if(!img){children.push(new Paragraph({text:imageLabel(block)}));continue}
        children.push(new Paragraph({alignment,children:[new ImageRun({type:'png',data:img.bytes,transformation:fittedDimensions(img,600*block.width/100,700),altText:{title:block.alt,description:block.alt,name:'Ilustração'}})]}))
        if(block.caption)children.push(new Paragraph({alignment,text:block.caption}))
      }
      if(ch.after)children.push(new Paragraph({children:[new TextRun({text:'Nota final: '+ch.after,italics:true})]}))
    }
    const doc=new Document({sections:[{properties:{},children}]})
    const bytes=await Packer.toBuffer(doc)
    return privateExport(toArrayBuffer(new Uint8Array(bytes)),{'content-type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','content-disposition':'attachment; filename="'+file+'.docx"'})
  }

  if(format==='pdf'){
    const pdf=await PDFDocument.create()
    const font=await pdf.embedFont(StandardFonts.TimesRoman)
    const bold=await pdf.embedFont(StandardFonts.TimesRomanBold)
    const margin=54
    let page=pdf.addPage([595.28,841.89]);let y=787
    const embeddedImages=new Map<string,Awaited<ReturnType<typeof pdf.embedPng>>>()
    const addLine=(line:string,size=11,isBold=false)=>{
      if(y<60){page=pdf.addPage([595.28,841.89]);y=787}
      const selectedFont=isBold?bold:font
      const safeLine=Array.from(line,char=>{try{selectedFont.encodeText(char);return char}catch{return '?'}}).join('')
      page.drawText(safeLine,{x:margin,y,size,font:selectedFont,maxWidth:487})
      y-=size*1.55
    }
    addLine(String(work.title),22,true);y-=8
    for(const line of wrap(String(work.summary||''),76))addLine(line,11)
    for(const ch of chapterList){
      y-=18;addLine('Capítulo '+ch.number+' — '+ch.title,16,true);y-=4
      if(ch.before)for(const line of wrap('Nota do autor: '+ch.before,80))addLine(line,10)
      for(const block of ch.blocks){
        if(block.kind==='text'){for(const line of wrap(block.text,86))addLine(line,11);continue}
        const img=images.get(block.src)
        if(!img){for(const line of wrap(imageLabel(block),86))addLine(line,10);continue}
        let embedded=embeddedImages.get(block.src);if(!embedded){embedded=await pdf.embedPng(img.bytes);embeddedImages.set(block.src,embedded)}
        const size=fittedDimensions(img,487*block.width/100,570),alignment=imageAlignment(block.layout)
        if(y-size.height<85){page=pdf.addPage([595.28,841.89]);y=787}
        const x=alignment==='left'?margin:alignment==='right'?595.28-margin-size.width:(595.28-size.width)/2
        page.drawImage(embedded,{x,y:y-size.height,...size});y-=size.height+14
        if(block.caption)for(const line of wrap(block.caption,80))addLine(line,10)
      }
      if(ch.after){y-=5;for(const line of wrap('Nota final: '+ch.after,80))addLine(line,10)}
    }
    const bytes=await pdf.save()
    return privateExport(toArrayBuffer(bytes),{'content-type':'application/pdf','content-disposition':'attachment; filename="'+file+'.pdf"'})
  }

  const zip=new JSZip()
  zip.file('mimetype','application/epub+zip',{compression:'STORE'})
  zip.file('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
  const esc=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  const imageNames=new Map<string,string>();let mediaId=0
  for(const [src,img] of images){const name='images/illustration-'+(++mediaId)+'.png';zip.file('OEBPS/'+name,img.bytes);imageNames.set(src,name)}
  const imageManifest=[...imageNames.values()].map((name,i)=>'<item id="img'+(i+1)+'" href="'+name+'" media-type="image/png"/>').join('')
  const manifest=imageManifest+chapterList.map((_,i)=>'<item id="c'+(i+1)+'" href="chapter-'+(i+1)+'.xhtml" media-type="application/xhtml+xml"/>').join('')
  const spine=chapterList.map((_,i)=>'<itemref idref="c'+(i+1)+'"/>').join('')
  zip.file('OEBPS/content.opf','<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">'+id+'</dc:identifier><dc:title>'+esc(String(work.title))+'</dc:title><dc:language>'+esc(String(work.language||'pt-BR'))+'</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
  const navItems=chapterList.map((ch,i)=>'<li><a href="chapter-'+(i+1)+'.xhtml">'+esc('Capítulo '+ch.number+' — '+ch.title)+'</a></li>').join('')
  zip.file('OEBPS/nav.xhtml','<!doctype html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Sumário</title></head><body><nav epub:type="toc" xmlns:epub="http://www.idpf.org/2007/ops"><h1>Sumário</h1><ol>'+navItems+'</ol></nav></body></html>')
  chapterList.forEach((ch,i)=>zip.file('OEBPS/chapter-'+(i+1)+'.xhtml','<!doctype html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>'+esc(ch.title)+'</title></head><body><h1>'+esc('Capítulo '+ch.number+' — '+ch.title)+'</h1>'+ch.blocks.map(b=>{
    if(b.kind==='text')return b.text.split(/\n+/).filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join('')
    const name=imageNames.get(b.src);if(!name)return '<p>'+esc(imageLabel(b))+'</p>'
    return '<figure style="width:'+b.width+'%;max-width:100%;margin:1em '+(imageAlignment(b.layout)==='left'?'auto 1em 0':imageAlignment(b.layout)==='right'?'0 1em auto':'auto')+';text-align:center"><img src="'+name+'" alt="'+esc(b.alt)+'" style="width:100%;height:auto"/>'+(b.caption?'<figcaption>'+esc(b.caption)+'</figcaption>':'')+'</figure>'
  }).join('')+'</body></html>'))
  const bytes=await zip.generateAsync({type:'uint8array',compression:'DEFLATE'})
  return privateExport(toArrayBuffer(bytes),{'content-type':'application/epub+zip','content-disposition':'attachment; filename="'+file+'.epub"'})
}
