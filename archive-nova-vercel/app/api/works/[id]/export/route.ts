import { NextResponse, type NextRequest } from 'next/server'
import { Document, HeadingLevel, Packer, Paragraph, TextRun, ImageRun, AlignmentType } from 'docx'
import JSZip from 'jszip'
import { PDFDocument, PDFName, PDFHexString, PDFNull, type PDFFont, type PDFRef } from 'pdf-lib'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import { createClient } from '@/lib/supabase/server'
import { markPrivate } from '@/lib/session-cache'
import {manuscriptBlocks,imageLabel,imageAlignment,fittedDimensions,loadExportImages,type ManuscriptImage} from '@/lib/writer-image-export'
import {epubXmlEscape as esc,renderEpubManuscript} from '@/lib/writer-epub-export'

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
    ...(format==='epub'?{epubSource:String(ch.content||'')}:{}),
    blocks:manuscriptBlocks(String(ch.content||'')).map(block=>block.kind==='image'&&++exportImages>60?{kind:'text' as const,text:imageLabel(block)}:block),
    before:String(ch.notes_before||''),
    after:String(ch.notes_after||''),
  }))
  const file=safeName(String(work.title))

  const textCopy=()=>[
      String(work.title),'','Resumo',String(work.summary||''),'',
      ...chapterList.flatMap(ch=>['='.repeat(72),'Capítulo '+ch.number+' — '+ch.title,'',ch.before?('Nota do autor: '+ch.before):'',ch.blocks.map(b=>b.kind==='text'?b.text:imageLabel(b)).join('\n'),ch.after?('Nota final: '+ch.after):'',''])
    ].join('\n')
  if(format==='txt'){
    return privateExport(textCopy(),{'content-type':'text/plain; charset=utf-8','content-disposition':'attachment; filename="'+file+'.txt"'})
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
    let pdfLanguage='pt-BR'
    try{pdfLanguage=Intl.getCanonicalLocales(String(work.language||'pt-BR'))[0]||pdfLanguage}catch{/* preserve default for invalid metadata */}
    const pdfPt=pdfLanguage.toLowerCase().startsWith('pt')
    const pdfLabels=pdfPt?{overview:'Sobre a obra',chapter:'Capítulo',before:'Nota do autor',after:'Nota final'}:{overview:'About the work',chapter:'Chapter',before:'Author’s note',after:'End note'}
    const pdfHeading=(ch:typeof chapterList[number])=>pdfLabels.chapter+' '+ch.number+' — '+ch.title
    pdf.setTitle(String(work.title||'Archive Nova'))
    pdf.setCreator('Archive Nova')
    pdf.catalog.set(PDFName.of('Lang'),PDFHexString.fromText(pdfLanguage))
    // Upstream fontkit supports full TTF embedding; its newer subset API is
    // not compatible with pdf-lib 1.17's stream-based subset API.
    pdf.registerFontkit(require('fontkit'))
    const font=await pdf.embedFont(await readFile(join(process.cwd(),'assets/pdf-fonts/DejaVuSerif.ttf')),{subset:false})
    const bold=await pdf.embedFont(await readFile(join(process.cwd(),'assets/pdf-fonts/DejaVuSerif-Bold.ttf')),{subset:false})
    const charset=new Map<PDFFont,Set<number>>([[font,new Set(font.getCharacterSet())],[bold,new Set(bold.getCharacterSet())]])
    const supports=(f:PDFFont,text:string)=>{for(const c of text)if(!charset.get(f)!.has(c.codePointAt(0)!))return false;return true}
    const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
    function* segments(text:string){for(const item of segmenter.segment(text))yield item.segment}
    const texts=[{text:String(work.title),bold:true},{text:String(work.summary||''),bold:false},...chapterList.flatMap(ch=>[{text:pdfHeading(ch),bold:true},...([ch.before,ch.after,...ch.blocks.map(b=>b.kind==='text'?b.text:imageLabel(b))]).map(text=>({text,bold:false}))])]
    const hasMissing=(alternative:PDFFont|null)=>texts.some(item=>{const primary=item.bold?bold:font;for(const glyph of segments(item.text))if(!/^\s+$/u.test(glyph)&&!supports(primary,glyph)&&(!alternative||!supports(alternative,glyph)))return true;return false})
    const fallbackNeeded=hasMissing(null)
    const fallback=fallbackNeeded?await pdf.embedFont(await readFile(join(process.cwd(),'assets/pdf-fonts/DejaVuSans.ttf')),{subset:false}):null
    if(fallback)charset.set(fallback,new Set(fallback.getCharacterSet()))
    const margin=54,maxWidth=487
    let page=pdf.addPage([595.28,841.89]);let y=787
    const bookmarks:{title:string;page:PDFRef;top:number}[]=[]
    const bookmark=(title:string)=>bookmarks.push({title,page:page.ref,top:Math.min(page.getHeight(),y+24)})
    let replaced=false
    const embeddedImages=new Map<string,Awaited<ReturnType<typeof pdf.embedPng>>>()
    // Retain font runs where possible; if a grapheme cannot be rendered,
    // show a replacement mark and attach the original UTF-8 text.
    const runs=(text:string,isBold:boolean)=>{
      const primary=isBold?bold:font
      const out:{font:PDFFont;text:string}[]=[]
      for(const glyph of segments(text)){
        const selected=supports(primary,glyph)?primary:fallback&&supports(fallback,glyph)?fallback:null
        const chosen=selected||primary,shown=selected?glyph:'�'
        if(!selected)replaced=true
        if(out.at(-1)?.font===chosen)out.at(-1)!.text+=shown
        else out.push({font:chosen,text:shown})
      }
      return out
    }
    const width=(text:string,size:number,isBold:boolean)=>runs(text,isBold).reduce((sum,r)=>sum+r.font.widthOfTextAtSize(r.text,size),0)
    const lines=(text:string,size:number,isBold:boolean)=>{
      const out:string[]=[]
      for(const paragraph of text.split(/\r?\n/)){
        let line=''
        for(const word of paragraph.split(/\s+/).filter(Boolean)){
          const next=line?line+' '+word:word
          if(width(next,size,isBold)<=maxWidth){line=next;continue}
          if(line){out.push(line);line=''}
          if(width(word,size,isBold)<=maxWidth){line=word;continue}
          for(const glyph of segments(word)){
            if(line&&width(line+glyph,size,isBold)>maxWidth){out.push(line);line=''}
            line+=glyph
          }
        }
        out.push(line)
      }
      return out
    }
    const addLine=(line:string,size=11,isBold=false)=>{
      for(const part of lines(line,size,isBold)){
        if(y<60){page=pdf.addPage([595.28,841.89]);y=787}
        let x=margin
        for(const run of runs(part,isBold)){
          page.drawText(run.text,{x,y,size,font:run.font})
          x+=run.font.widthOfTextAtSize(run.text,size)
        }
        y-=size*1.55
      }
    }
    // Check grapheme coverage before laying out the first page; also check
    // as text is drawn because mixed font runs can expose unusual sequences.
    const needsTextCopy=hasMissing(fallback)
    bookmark(pdfLabels.overview);addLine(String(work.title),22,true);y-=8
    if(needsTextCopy){
      addLine(pdfPt?'Alguns caracteres não estão disponíveis nas fontes deste PDF. O texto original está anexado em TXT (UTF-8).':'Some characters are not available in this PDF’s fonts. The original text is attached as a UTF-8 TXT file.',10)
      y-=8
    }
    for(const line of wrap(String(work.summary||''),76))addLine(line,11)
    for(const ch of chapterList){
      y-=18;if(y<92){page=pdf.addPage([595.28,841.89]);y=787}
      const heading=pdfHeading(ch);bookmark(heading);addLine(heading,16,true);y-=4
      if(ch.before)for(const line of wrap(pdfLabels.before+': '+ch.before,80))addLine(line,10)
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
      if(ch.after){y-=5;for(const line of wrap(pdfLabels.after+': '+ch.after,80))addLine(line,10)}
    }
    // Native PDF sidebar navigation. The destinations point to the actual
    // page/position of each chapter, not an estimated page count.
    const outlineRef=pdf.context.nextRef()
    const entries=bookmarks.map(()=>pdf.context.nextRef())
    pdf.context.assign(outlineRef,pdf.context.obj({Type:PDFName.of('Outlines'),First:entries[0],Last:entries.at(-1)!,Count:entries.length}))
    bookmarks.forEach((item,i)=>{
      pdf.context.assign(entries[i],pdf.context.obj({
        Title:PDFHexString.fromText(item.title),Parent:outlineRef,
        ...(i>0?{Prev:entries[i-1]}:{}),...(i+1<entries.length?{Next:entries[i+1]}:{}),
        Dest:pdf.context.obj([item.page,PDFName.of('XYZ'),margin,item.top,PDFNull]),
      }))
    })
    pdf.catalog.set(PDFName.of('Outlines'),outlineRef)
    if(needsTextCopy||replaced)await pdf.attach(new TextEncoder().encode(textCopy()),file+'.txt',{mimeType:'text/plain',description:'Original UTF-8 manuscript text'})
    const bytes=await pdf.save()
    return privateExport(toArrayBuffer(bytes),{'content-type':'application/pdf','content-disposition':'attachment; filename="'+file+'.pdf"'})
  }

  const zip=new JSZip()
  zip.file('mimetype','application/epub+zip',{compression:'STORE'})
  zip.file('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
  let language='pt-BR'
  try{language=Intl.getCanonicalLocales(String(work.language||'pt-BR'))[0]||language}catch{/* Use the original default for invalid metadata. */}
  const pt=language.toLowerCase().startsWith('pt')
  const labels=pt?{overview:'Sobre a obra',summary:'Resumo',toc:'Sumário',chapter:'Capítulo',before:'Nota do autor',after:'Nota final'}:{overview:'About the work',summary:'Synopsis',toc:'Contents',chapter:'Chapter',before:'Author’s note',after:'End note'}
  const title=String(work.title||'Archive Nova'),summary=String(work.summary||'')
  const paragraphs=(text:string)=>text.split(/\r?\n/).map(line=>'<p>'+esc(line)+'</p>').join('')
  const xhtml=(heading:string,body:string)=>'<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="'+esc(language)+'" xml:lang="'+esc(language)+'"><head><title>'+esc(heading)+'</title></head><body>'+body+'</body></html>'
  const note=(label:string,text:string)=>text.trim()?'<aside epub:type="note"><h2>'+esc(label)+'</h2>'+paragraphs(text)+'</aside>':''
  const chapterHeading=(ch:typeof chapterList[number])=>labels.chapter+' '+ch.number+' — '+ch.title
  const imageNames=new Map<string,string>();let mediaId=0
  for(const [src,img] of images){const name='images/illustration-'+(++mediaId)+'.png';zip.file('OEBPS/'+name,img.bytes);imageNames.set(src,name)}
  const imageManifest=[...imageNames.values()].map((name,i)=>'<item id="img'+(i+1)+'" href="'+name+'" media-type="image/png"/>').join('')
  const manifest='<item id="overview" href="overview.xhtml" media-type="application/xhtml+xml"/>'+imageManifest+chapterList.map((_,i)=>'<item id="c'+(i+1)+'" href="chapter-'+(i+1)+'.xhtml" media-type="application/xhtml+xml"/>').join('')
  const spine='<itemref idref="overview"/>'+chapterList.map((_,i)=>'<itemref idref="c'+(i+1)+'"/>').join('')
  const modified=new Date().toISOString().replace(/\.\d{3}Z$/,'Z')
  zip.file('OEBPS/content.opf','<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0" xml:lang="'+esc(language)+'"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">'+id+'</dc:identifier><dc:title>'+esc(title)+'</dc:title><dc:language>'+esc(language)+'</dc:language><meta property="dcterms:modified">'+modified+'</meta>'+(summary.trim()?'<dc:description>'+esc(summary)+'</dc:description>':'')+'</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
  zip.file('OEBPS/overview.xhtml',xhtml(title,'<section epub:type="frontmatter"><h1>'+esc(title)+'</h1>'+(summary.trim()?'<section><h2>'+esc(labels.summary)+'</h2>'+paragraphs(summary)+'</section>':'')+'</section>'))
  const navItems='<li><a href="overview.xhtml">'+esc(labels.overview)+'</a></li>'+chapterList.map((ch,i)=>'<li><a href="chapter-'+(i+1)+'.xhtml">'+esc(chapterHeading(ch))+'</a></li>').join('')
  zip.file('OEBPS/nav.xhtml',xhtml(labels.toc,'<nav epub:type="toc"><h1>'+esc(labels.toc)+'</h1><ol>'+navItems+'</ol></nav>'))
  const budget={used:0}
  const renderImage=(b:ManuscriptImage)=>{
    const name=imageNames.get(b.src);if(!name)return '<p>'+esc(imageLabel(b))+'</p>'
    return '<figure style="width:'+b.width+'%;max-width:100%;margin:1em '+(imageAlignment(b.layout)==='left'?'auto 1em 0':imageAlignment(b.layout)==='right'?'0 1em auto':'auto')+';text-align:center"><img src="'+name+'" alt="'+esc(b.alt)+'" style="width:100%;height:auto"/>'+(b.caption?'<figcaption>'+esc(b.caption)+'</figcaption>':'')+'</figure>'
  }
  chapterList.forEach((ch,i)=>{
    const rich=renderEpubManuscript(ch.epubSource||'',budget,renderImage)
    const body=rich??ch.blocks.map(b=>{
      if(b.kind==='text')return b.text.split(/\n+/).filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join('')
      ++budget.used
      return renderImage(b)
    }).join('')
    zip.file('OEBPS/chapter-'+(i+1)+'.xhtml',xhtml(chapterHeading(ch),'<h1>'+esc(chapterHeading(ch))+'</h1>'+note(labels.before,ch.before)+body+note(labels.after,ch.after)))
  })
  const bytes=await zip.generateAsync({type:'uint8array',compression:'DEFLATE'})
  return privateExport(toArrayBuffer(bytes),{'content-type':'application/epub+zip','content-disposition':'attachment; filename="'+file+'.epub"'})
}
