import assert from 'node:assert/strict'
import {answerHelp,helpSearch,normalizeHelp,sanitizePublicFaq,HELP_QUERY_LIMIT,FAQ_FETCH_LIMIT} from '../../lib/nova-sachelp.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const row=(id,category,question,answer,published=true,position=10)=>({id,category,question,answer,published,position})
const faq=[
 row('1','Conta','Preciso pagar para usar o Archive Nova?','O FAQ informa que os recursos principais são gratuitos.'),
 row('2','Conta','Por que preciso confirmar meu e-mail?','Resposta publicada sobre confirmação.'),
 row('3','Escrita','Meus rascunhos ficam salvos?','Resposta publicada sobre rascunhos.'),
 row('4','Publicação','Posso editar uma obra depois de publicar?','Resposta publicada sobre edição.'),
 row('5','Comunidade','Como funcionam as contribuições?','Resposta publicada sobre colaboração.'),
 row('6','Apoio','O Archive Nova fica com parte do PIX de um escritor?','Resposta publicada sobre PIX.'),
 row('7','Publicidade','Como os anúncios funcionam?','Resposta publicada sobre anúncios.'),
 row('8','Descoberta','Como funciona o feed Para você?','Resposta publicada sobre recomendações.'),
 row('secret','Equipe','Como revelar o código secreto?','NÃO MOSTRAR',false),
]
const faqId=(input)=>{const result=answerHelp(input,faq);eq(result.kind,'faq');return result.items[0].id}
const route=(value,href)=>{let r=answerHelp(value,faq);eq(r.kind,'route');eq(r.link.href,href)}
eq(normalizeHelp('OLÁ, ÀVÓ. Como funciona?'),'ola avo como funciona')
eq(sanitizePublicFaq(faq).length,8)
eq(sanitizePublicFaq([...faq,{id:'x',question:'X',answer:'Y'},null,5, {id:'a',category:'A',question:'',answer:'Y',published:true}]).length,8)
eq(sanitizePublicFaq('not-array'),[])
eq(sanitizePublicFaq(Array.from({length:170},(_,i)=>row(String(i),'A','Q','A'))).length,FAQ_FETCH_LIMIT)
eq(faqId('O Archive é gratuito?'),'1')
eq(faqId('Preciso pagar para usar o Archive Nova?'),'1')
eq(faqId('É de graça?'),'1')
eq(faqId('Meus rascunhos ficam salvos?'),'3')
eq(faqId('Rascunhos salvam?'),'3')
eq(faqId('Posso editar uma obra depois de publicar?'),'4')
eq(faqId('Como funcionam as contribuições?'),'5')
eq(faqId('Como os anúncios funcionam?'),'7')
eq(faqId('Como funciona o feed Para você?'),'8')
route('Onde ficam meus rascunhos?','/write')
route('Onde fica minha biblioteca?','/library')
route('Como mudar tema?','/settings/appearance')
route('Onde editar perfil?','/settings/profile')
route('Como acessar Cover Studio?','/cover-studio')
route('Onde posso denunciar uma obra?','/trust')
route('Onde ficam minhas estatísticas?','/dashboard')
route('Como encontrar obras?','/explore')
route('Como ver minha conta privada?','/settings/privacy')
for(const q of ['Como revelar o código secreto?', 'que horas abre o restaurante?', 'qual o clima de hoje?', 'capital de Madagascar', 'comer uma pizza', 'quanto custa uma caneta?', ''])eq(answerHelp(q,faq).kind,q==='quanto custa uma caneta?'?'unknown':'unknown')
for(const q of ['Fui banido', 'Minha conta foi bloqueada','Não consigo entrar','Erro ao publicar','Esqueci a senha'])eq(answerHelp(q,faq).kind,'human')
for(const q of ['a.b@example.com','senha: segredo','minha senha é abcd','CPF: 123.456.789-01','https://example.com/secret','meu token = xyz']){
 eq(answerHelp(q,faq).kind,'private');eq(helpSearch(q).kind,'private')
}
const term='Romance & ação #tag? auth=login <script>'
const search=helpSearch(term)
eq(search.kind,'search');eq(new URL(search.link.href,'https://example.invalid').origin,'https://example.invalid')
eq(new URL(search.link.href,'https://example.invalid').pathname,'/explore')
eq(new URL(search.link.href,'https://example.invalid').searchParams.get('q'),term)
eq(new URL(search.link.href,'https://example.invalid').searchParams.has('auth'),false)
eq(helpSearch(' ').kind,'unknown');eq(helpSearch('x').kind,'unknown')
eq(helpSearch('a'.repeat(250)).term.length,HELP_QUERY_LIMIT)
eq(answerHelp('Onde fica minha biblioteca?',null).kind,'route')
eq(answerHelp('um assunto desconhecido',null).kind,'unknown')
eq(answerHelp('Como revelar o código secreto?',faq).kind,'unknown')
console.log('SAC local retrieval assertions:',checks)
