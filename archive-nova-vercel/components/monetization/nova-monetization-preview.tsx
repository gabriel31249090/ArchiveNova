'use client'

import Link from 'next/link'
import {useState} from 'react'
import {NovaIcon} from '@/components/ui/nova-icon'

type Tab='patron'|'partners'|'vitrine'
type DemoBook={id:string;title:string;author:string;kind:string;tone:string;price:number|null;summary:string;chapter:string;excerpt:string}
const books:DemoBook[]=[
 {id:'aurora',title:'Cartas para a Aurora',author:'A. Nova (fictício)',kind:'Romance · 3 capítulos',tone:'gold',price:null,summary:'Uma jovem arquivista descobre cartas de uma cidade que só existe ao amanhecer.',chapter:'1. Uma carta sem selo',excerpt:'A primeira carta chegou antes do sol. A arquivista encontrou o envelope repousando sobre a madeira da mesa, sem selo, sem endereço e sem assinatura. Dentro, uma única frase: quando a aurora nascer, olhe para a janela. Ela esperou pela luz.'},
 {id:'jardim',title:'O Jardim da Meia-noite',author:'L. Estelar (fictício)',kind:'Fantasia · 8 capítulos',tone:'violet',price:1200,summary:'Em uma cidade silenciosa, um jardim muda seus caminhos a cada lua cheia.',chapter:'1. O primeiro portão',excerpt:'As folhas brilhavam como vidro lavado pela chuva. No caminho que ela jurava conhecer, havia uma porta nova. Nenhum muro a cercava; ainda assim, atravessá-la parecia uma escolha irreversível. Ela tocou a maçaneta, e o jardim respirou.'},
 {id:'atlas',title:'Atlas dos Sonhos',author:'M. Cometa (fictício)',kind:'Ficção · 5 capítulos',tone:'blue',price:1800,summary:'Um cartógrafo desenha mapas de lugares que as pessoas só visitam quando dormem.',chapter:'1. O mapa impossível',excerpt:'Havia uma estrada no papel que ele nunca desenhara. O traço atravessava o mar, virava uma esquina e terminava em um pequeno ponto de tinta. Na margem, uma nota escrita por outra mão: aqui, o tempo não passa como antes.'},
]
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100)
/** Decimal parser accepts at most two cents digits, never coercing exponent
 * notation or silent rounding. Values are demonstration-only and not persisted. */
export function demoAmount(value:string){
 const text=value.trim()
 if(!/^\d{1,4}(?:[.,]\d{1,2})?$/.test(text))return null
 const [whole,frac='']=text.replace(',','.').split('.')
 const cents=Number(whole)*100+Number(frac.padEnd(2,'0'))
 return Number.isSafeInteger(cents)&&cents>=100&&cents<=100000?cents:null
}
function PreviewBook({book}:{book:DemoBook}){
 return <div className={'nova-demo-book '+book.tone} aria-hidden="true"><div className="nova-demo-book-spine"/><div className="nova-demo-book-pages"/><div className="nova-demo-book-cover"><span>✦</span><strong>{book.title}</strong><small>{book.author}</small><span>ARCHIVE NOVA</span></div></div>
}
function Patron(){
 const [target,setTarget]=useState<'project'|'author'>('project'),[amount,setAmount]=useState('5,00'),[recognition,setRecognition]=useState(false),[complete,setComplete]=useState(false)
 const parsed=demoAmount(amount)
 function reset(){setComplete(false)}
 return <div className="nova-money-grid">
  <section className="nova-money-card">
   <p className="eyebrow">01 · CONTRIBUIÇÃO VOLUNTÁRIA</p><h2>Um café para manter histórias vivas.</h2><p>O apoio é opcional. Nenhuma história gratuita, ferramenta de escrita ou personalização básica depende de contribuição.</p>
   <fieldset><legend>Quem recebe o apoio simulado?</legend><div className="nova-money-choices">
    <button type="button" aria-pressed={target==='project'} onClick={()=>{setTarget('project');reset()}}>Archive Nova</button><button type="button" aria-pressed={target==='author'} onClick={()=>{setTarget('author');reset()}}>Autor fictício</button>
   </div></fieldset>
   <fieldset><legend>Valor de exemplo</legend><div className="nova-money-presets">{[300,500,1000,2000].map(cents=><button type="button" key={cents} aria-pressed={parsed===cents} onClick={()=>{setAmount((cents/100).toFixed(2).replace('.',','));reset()}}>{money(cents)}</button>)}</div><label className="nova-money-input">Outro valor (R$)<input value={amount} inputMode="decimal" maxLength={7} aria-invalid={parsed===null} onChange={e=>{setAmount(e.target.value);reset()}} placeholder="5,00"/></label>{parsed===null?<p className="nova-money-error" role="status">Informe um valor de exemplo entre R$ 1,00 e R$ 1.000,00, com até dois centavos.</p>:null}</fieldset>
   <label className="nova-money-check"><input type="checkbox" checked={recognition} onChange={e=>{setRecognition(e.target.checked);reset()}}/><span>Simular distintivo de agradecimento no perfil<small>Opcional; não libera vantagens ou ranking.</small></span></label>
  </section>
  <aside className="nova-money-card nova-money-summary">
   <div className="nova-money-emblem" aria-hidden="true"><NovaIcon name="heart" size={33}/></div><p className="eyebrow">RESUMO DA SIMULAÇÃO</p><h2>{parsed===null?'—':money(parsed)}</h2><p>Destino: {target==='project'?'Archive Nova':'autor fictício'}</p>
   {recognition?<span className="nova-money-badge">✦ Apoiador · demonstração</span>:<span>Sem reconhecimento público.</span>}
   <div className="nova-money-divider"/>
   <p>Não há taxa definida, cobrança, cartão, PIX, dados bancários ou envio de informações nesta prévia.</p>
   <button className="primary-button" type="button" disabled={parsed===null||complete} onClick={()=>setComplete(true)}>{complete?'Simulação concluída':'Simular apoio'}</button>
   {complete?<p role="status" className="nova-money-success">Obrigado! Nenhum valor foi cobrado e nenhum distintivo real foi criado.</p>:null}
  </aside>
 </div>
}
function Partners(){
 const [placement,setPlacement]=useState<'home'|'feed'|'reading'>('home')
 const description={home:'Bloco entre seções de descoberta, sem prioridade no ranking.',feed:'Cartão identificado entre publicações, sem imitar um post de usuário.',reading:'Somente fora do texto de leitura, sem pop-up ou interrupção.'}[placement]
 return <div className="nova-money-grid">
  <section className="nova-money-card">
   <p className="eyebrow">02 · NOVA PARTNERS</p><h2>Parcerias que respeitam a comunidade.</h2><p>Editoras, livrarias e eventos podem futuramente apoiar o arquivo, sem comprar recomendações, visibilidade orgânica ou vantagens de moderação.</p>
   <fieldset><legend>Contexto de exibição fictício</legend><div className="nova-money-choices">{([['home','Início'],['feed','Feed'],['reading','Fora do texto']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={placement===value} onClick={()=>setPlacement(value)}>{label}</button>)}</div></fieldset>
   <p>{description}</p>
   <ul className="nova-money-principles"><li>Rótulo de patrocínio sempre visível.</li><li>Sem rastreamento publicitário ou anúncios personalizados nesta prévia.</li><li>Sem anúncios no editor ou dentro de capítulos.</li><li>Revisão editorial, segurança e condições comerciais antes de qualquer lançamento.</li></ul>
   <p className="nova-money-note">Nenhum parceiro real foi contratado. Um banner de exemplo não é uma campanha ativa.</p>
  </section>
  <aside className="nova-money-card nova-money-sponsor">
   <span className="nova-money-badge">PUBLICIDADE · EXEMPLO FICTÍCIO</span><div className="nova-money-sponsor-art" aria-hidden="true"><div>✦</div><span>✧</span><span>✦</span></div><h2>Uma noite de histórias</h2><p>Exemplo de evento literário comunitário. Sem patrocinador real, link de compra ou rastreador.</p><span className="nova-money-context">Posição ilustrativa: {placement==='home'?'Início':placement==='feed'?'Feed':'Fora do texto'}</span>
  </aside>
 </div>
}
function Vitrine(){
 const [chosen,setChosen]=useState(books[0]),[preview,setPreview]=useState(false),[access,setAccess]=useState<'free'|'paid'>('free'),[rights,setRights]=useState(false),[price,setPrice]=useState('12,00'),[example,setExample]=useState(false),[purchase,setPurchase]=useState(false)
 function switchBook(book:DemoBook){setChosen(book);setPreview(false);setPurchase(false)}
 const valid=access==='free'||rights&&demoAmount(price)!==null
 return <div>
  <section className="nova-money-card nova-money-store">
   <p className="eyebrow">03 · VITRINE LITERÁRIA</p><h2>Histórias gratuitas primeiro.</h2><p>Exemplos inteiramente fictícios. Uma obra original ou licenciada pode oferecer venda opcional no futuro, com sinopse e primeiro capítulo gratuitos.</p>
   <div className="nova-money-books">{books.map(book=><button type="button" className="nova-money-book-card" key={book.id} aria-pressed={chosen.id===book.id} onClick={()=>switchBook(book)}><PreviewBook book={book}/><span className="nova-money-badge">{book.price===null?'Gratuito':'Preço ilustrativo: '+money(book.price)}</span><strong>{book.title}</strong><small>{book.kind}</small></button>)}</div>
   <div className="nova-money-book-detail">
    <div><p className="eyebrow">EXEMPLO FICTÍCIO</p><h3>{chosen.title}</h3><p>{chosen.summary}</p><p>{chosen.price===null?'A obra está apresentada como gratuita.':'Preço ilustrativo '+money(chosen.price)+'. Primeiro capítulo grátis.'}</p></div>
    <div className="nova-money-detail-actions"><button type="button" className="primary-button" aria-expanded={preview} onClick={()=>setPreview(v=>!v)}>{preview?'Fechar capítulo de exemplo':'Ler primeiro capítulo grátis'}</button>{chosen.price!==null?<button type="button" className="secondary-button" aria-expanded={purchase} onClick={()=>setPurchase(v=>!v)}>{purchase?'Fechar detalhes':'Como seria uma compra?'}</button>:null}</div>
   </div>
   {preview?<article className="nova-money-excerpt"><p className="eyebrow">TEXTO FICTÍCIO · PRÉVIA GRATUITA</p><h3>{chosen.chapter}</h3><p>{chosen.excerpt}</p></article>:null}
   {purchase?<div className="nova-money-note" role="status"><strong>Compra indisponível nesta prévia.</strong><p>O acesso futuro exigirá autorização no servidor após confirmação de pagamento, condições de reembolso e verificação dos direitos. Nenhuma compra, desbloqueio ou cobrança acontece aqui.</p></div>:null}
  </section>
  <section className="nova-money-card nova-money-author">
   <p className="eyebrow">SIMULADOR DE ESCOLHA DO AUTOR</p><h2>Você decide como publicar.</h2><p>Nada muda em obras existentes. O modo gratuito é o padrão; publicar e escrever continuam grátis.</p>
   <div className="nova-money-choices"><button type="button" aria-pressed={access==='free'} onClick={()=>{setAccess('free');setExample(false)}}>Obra gratuita</button><button type="button" aria-pressed={access==='paid'} onClick={()=>{setAccess('paid');setExample(false)}}>Venda opcional · beta</button></div>
   {access==='paid'?<><label className="nova-money-check"><input type="checkbox" checked={rights} onChange={e=>{setRights(e.target.checked);setExample(false)}}/><span>Neste exemplo, tenho os direitos necessários.<small>Fanfics de terceiros não devem ser monetizadas sem autorização.</small></span></label><label className="nova-money-input">Preço ilustrativo (R$)<input inputMode="decimal" value={price} onChange={e=>{setPrice(e.target.value);setExample(false)}} maxLength={7}/></label><p>O primeiro capítulo permanece aberto; a comissão e as regras reais ainda não foram definidas.</p></>:<p>Todos os capítulos são acessíveis sem comprar esta obra.</p>}
   <button className="primary-button" type="button" disabled={!valid} onClick={()=>setExample(true)}>Prévia da escolha</button>
   {example?<p className="nova-money-success" role="status">{access==='free'?'Exemplo: obra gratuita.':'Exemplo: preço '+money(demoAmount(price)!)+', primeiro capítulo grátis.'} Nenhuma publicação real foi realizada.</p>:null}
  </section>
 </div>
}
export function NovaMonetizationPreview(){
 const [tab,setTab]=useState<Tab>('patron')
 return <main className="nova-money-page">
  <header className="nova-money-hero">
   <div><div className="nova-money-badge">✦ LABORATÓRIO BETA · SEM DINHEIRO REAL</div><h1>Histórias livres.<br/>Apoio por escolha.</h1><p>Conheça as ideias para sustentar o Archive Nova sem tornar a criação, a leitura gratuita ou a expressão pessoal dependentes de pagamento.</p></div>
   <div className="nova-money-hero-art" aria-hidden="true"><div className="nova-money-halo"/><div className="nova-money-orbit"/><div className="nova-money-star">✦</div><span>✧</span><span>✦</span></div>
  </header>
  <nav className="nova-money-nav" aria-label="Áreas da prévia">
   {([['patron','Nova Patron','Apoio voluntário','heart'],['partners','Nova Partners','Patrocínio contextual','archive'],['vitrine','Vitrine','Obras gratuitas e originais','book']] as const).map(([value,label,sub,icon])=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>setTab(value)}><NovaIcon name={icon} size={23}/><span><strong>{label}</strong><small>{sub}</small></span></button>)}
  </nav>
  {tab==='patron'?<Patron/>:tab==='partners'?<Partners/>:<Vitrine/>}
  <footer className="nova-money-footer"><span>✦</span><div><strong>O acesso básico continua gratuito.</strong><p>Prévia local: sem contratos, taxas, transações, dados financeiros ou coleta de informações. A ativação real exige testes, definição da responsabilidade legal e aprovação.</p></div><Link className="secondary-button" href="/support">Voltar à área de apoio</Link></footer>
 </main>
}
