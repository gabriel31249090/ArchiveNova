"""Independent external-parser verification of synthetic, local export files."""
import json,re,subprocess,sys,zipfile
from pathlib import Path
from lxml import etree,html
from pypdf import PdfReader
import fitz
out=Path(sys.argv[1])
checks=0
results=[]
def check(condition,detail):
    global checks
    assert condition,detail
    checks+=1
def norm(s):return re.sub(r'\s+',' ',s).strip()
def pars(data):return [norm(p.text_content()) for p in html.fromstring('<div>'+data+'</div>').xpath('./p')]
nx={'h':'http://www.w3.org/1999/xhtml','opf':'http://www.idpf.org/2007/opf','dc':'http://purl.org/dc/elements/1.1/'}
for f in sorted(out.glob('expected-*.json')):
    expected=json.loads(f.read_text());n=expected['n'];language=expected['language']; pt=language.startswith('pt')
    chapter_label='Capítulo' if pt else 'Chapter'
    overview='Sobre a obra' if pt else 'About the work'
    book='Jardim de papel — romance sintético QA'
    chapters=expected['chapters']; count=0
    ep=out/f'romance-{n}.epub'
    with zipfile.ZipFile(ep) as z:
        info=z.infolist()
        check(z.testzip() is None,'EPUB zip CRC')
        check(info[0].filename=='mimetype' and info[0].compress_type==zipfile.ZIP_STORED,'mimetype placement')
        check(z.read('mimetype')==b'application/epub+zip','mimetype')
        manifest=etree.fromstring(z.read('OEBPS/content.opf'))
        check(manifest.xpath('string(//dc:title)',namespaces=nx)==book,'EPUB title')
        check(manifest.xpath('string(//dc:language)',namespaces=nx)==language,'EPUB language')
        items=manifest.xpath('//opf:manifest/opf:item',namespaces=nx)
        item_ids={i.get('id'):i.get('href') for i in items}
        check(len(item_ids)==len(items) and all('OEBPS/'+i.get('href') in z.namelist() for i in items),'EPUB manifest integrity')
        spine=manifest.xpath('//opf:spine/opf:itemref/@idref',namespaces=nx)
        check([item_ids[i] for i in spine]==['overview.xhtml']+[f'chapter-{i}.xhtml' for i in range(1,n+1)],'EPUB spine order')
        nav=etree.fromstring(z.read('OEBPS/nav.xhtml'))
        check(nav.xpath('//h:nav//h:a/@href',namespaces=nx)==['overview.xhtml']+[f'chapter-{i}.xhtml' for i in range(1,n+1)],'EPUB navigation destinations')
        for i,ch in enumerate(chapters,1):
            doc=etree.fromstring(z.read(f'OEBPS/chapter-{i}.xhtml'))
            check(doc.get('{http://www.w3.org/XML/1998/namespace}lang')==language,'chapter language')
            p=doc.xpath('/h:html/h:body/h:p',namespaces=nx)
            actual=[norm(''.join(x.itertext())) for x in p]
            wanted=pars(ch['content'])
            check(actual==wanted,f'chapter {i}: all text in sequence')
            count+=len(actual)
            check(doc.xpath('//h:aside/h:p/text()',namespaces=nx)==[ch['notes_before'],ch['notes_after']],f'EPUB notes {i}')
        check(len([x for x in z.namelist() if x.endswith('.png')])==1,'EPUB 1 image')
    pdfpath=out/f'romance-{n}.pdf'
    reader=PdfReader(pdfpath)
    check(reader.metadata.title==book,'PDF title')
    check(reader.metadata.creator=='Archive Nova','PDF creator')
    check(reader.trailer['/Root']['/Lang']==language,'PDF language')
    check(len(reader.outline)==n+1,'PDF native bookmarks')
    check(len(reader.attachments)==0,'PDF no fallback attachment for supported text')
    full=norm(subprocess.check_output(['pdftotext',str(pdfpath),'-'],text=True))
    doc=fitz.open(pdfpath);toc=doc.get_toc(simple=False)
    check(len(toc)==n+1,'PyMuPDF reads every bookmark')
    check(toc[0][1]==overview and toc[0][2]==1,'PDF overview target')
    cursor=0
    for i,ch in enumerate(chapters,1):
        label=chapter_label+' '+str(i)+' — '+ch['title']
        ref=reader.outline[i]
        check(ref.title==label,'pypdf bookmark title')
        pnum=reader.get_destination_page_number(ref)
        check(pnum>=0 and pnum<len(reader.pages),'pypdf target valid')
        level,title,page,dest=toc[i]
        check(level==1 and title==label and page==pnum+1,'independent reader matching target')
        check(label in norm(doc[page-1].get_text()),'bookmark lands on actual chapter header')
        for para in [ch['notes_before']]+pars(ch['content'])+[ch['notes_after']]:
            position=full.find(norm(para),cursor)
            check(position>=cursor,f'PDF complete ordered chapter {i} content: {para[:35]}')
            cursor=position+len(norm(para))
    check('�' not in full,'no unexpected replacement')
    check('Legenda sintética' in full,'PDF illustration caption')
    check(sum(len(page.get_images())>0 for page in doc)==1,'PDF illustration present')
    if n==30:
        for name,pnum in [('first',0),('middle',toc[15][2]-1),('last',len(doc)-1)]:
            doc[pnum].get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False).save(out/f'large-pdf-{name}.png')
    words=sum(len(p.split()) for ch in chapters for p in pars(ch['content']))
    results.append({'chapters':n,'paragraphs':count,'words':words,'pages':len(doc),'pdfBookmarks':len(toc),'language':language})
    doc.close()
report={'checks':checks,'results':results,'epubScope':'Independent ZIP/XML and manifest/spine/navigation/text validation; not EPUBCheck or physical reader','pdfScope':'Poppler, pypdf, PyMuPDF; not physical e-reader'}
(out/'verification.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
print(json.dumps(report,ensure_ascii=False))
