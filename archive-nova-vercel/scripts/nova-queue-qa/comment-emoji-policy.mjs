import assert from 'node:assert/strict'
import {MASCOT_STICKERS} from '../../lib/nova-mascot-stickers.ts'
import {
  MASCOT_EMOJI_LIMIT,COMMENT_LENGTH_LIMIT,COMMENT_EMOJIS,COMMENT_EMOJI_CATEGORIES,
  mascotEmojiToken,splitCommentEmojis,findCommentEmojis,insertCommentEmoji,
} from '../../lib/nova-comment-emojis.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const deep=(a,b)=>{assert.deepEqual(a,b);checks++}
const faces=COMMENT_EMOJIS.filter(item=>item.category==='faces')
eq(new Set(COMMENT_EMOJIS.map(item=>item.value)).size,COMMENT_EMOJIS.length)
eq(COMMENT_EMOJI_CATEGORIES.length,6)
eq(COMMENT_EMOJIS.filter(item=>item.kind==='nova').length,6)
eq(COMMENT_EMOJIS.filter(item=>item.kind==='unicode').length>=60,true)
for(const {id,label} of MASCOT_STICKERS){
 const token=mascotEmojiToken(id)
 eq(/^:nova_[a-z]{1,16}:$/.test(token),true)
 deep(splitCommentEmojis('Amei '+token+'!'),[{kind:'text',text:'Amei '},{kind:'nova',id,label:'Nova '+label,token},{kind:'text',text:'!'}])
 deep(splitCommentEmojis(token),[{kind:'nova',id,label:'Nova '+label,token}])
 deep(splitCommentEmojis(token.toUpperCase()),[{kind:'text',text:token.toUpperCase()}])
 const item=findCommentEmojis('nova',label,true).find(item=>item.kind==='nova'&&item.id===id)
 eq(item.value,token)
 deep(insertCommentEmoji('abc xyz',4,7,item),{value:'abc '+token,caret:4+token.length})
}
for(const body of ['😀 Amei! ❤️','<img src="https://external.invalid" onerror="alert(1)">','[[nova-sticker:v1:happy:animated]]',':nova___proto__:',':nova_construtor:',':nova_../happy:',':nova_feliz',':nova_feliz.png:',':nova_feliz%3A',':nova_💜:',':nova_FELIZ:',':nova_feliz :','https://site.invalid/nova-feliz','texto básico','']){
 deep(splitCommentEmojis(body),[{kind:'text',text:body}])
}
for(const id of [null,undefined,'../../escape','constructor','__proto__','happy.gif','NOVA_FELIZ'])eq(mascotEmojiToken(id),null)
const token=mascotEmojiToken('happy'),many=token.repeat(50)
eq(splitCommentEmojis(many).filter(part=>part.kind==='nova').length,MASCOT_EMOJI_LIMIT)
eq(splitCommentEmojis(many).map(part=>part.kind==='text'?part.text:part.token).join(''),many)
eq(splitCommentEmojis('bad :nova_fake: '+token+' good').map(part=>part.kind==='text'?part.text:part.token).join(''),'bad :nova_fake: '+token+' good')
eq(findCommentEmojis('nova','',true).length,6)
eq(findCommentEmojis('nova','',false).length,0)
eq(findCommentEmojis('faces','',true).length,faces.length)
eq(findCommentEmojis('faces','coracao',false).every(item=>item.kind==='unicode'),true)
eq(findCommentEmojis('faces','coracao',true).some(item=>item.value==='❤️'),true)
eq(findCommentEmojis('books','livro aberto',true)[0].value,'📖')
eq(findCommentEmojis('books','🌈',true)[0].value,'🌈')
eq(findCommentEmojis('faces','nada-vai-encontrar-isto',true).length,0)
const unicode=COMMENT_EMOJIS.find(item=>item.value==='❤️')
deep(insertCommentEmoji('Olá mundo',4,4,unicode),{value:'Olá ❤️mundo',caret:6})
deep(insertCommentEmoji('Olá mundo',4,9,unicode),{value:'Olá ❤️',caret:6})
deep(insertCommentEmoji('abc',100,200,unicode),{value:'abc❤️',caret:5})
eq(insertCommentEmoji('x'.repeat(COMMENT_LENGTH_LIMIT),0,0,unicode),null)
eq(insertCommentEmoji('x'.repeat(COMMENT_LENGTH_LIMIT),0,2,unicode).value.length,COMMENT_LENGTH_LIMIT)
eq(insertCommentEmoji('hello',0,0,{kind:'unicode',value:'<script>',label:'bad',category:'faces'}),null)
const head=COMMENT_EMOJIS.find(item=>item.kind==='nova')
eq(insertCommentEmoji(token.repeat(MASCOT_EMOJI_LIMIT),0,0,head),null)
eq(insertCommentEmoji(token.repeat(MASCOT_EMOJI_LIMIT),0,token.length,head).value,token.repeat(MASCOT_EMOJI_LIMIT))
const family=COMMENT_EMOJIS.find(item=>item.value==='👨‍👩‍👧‍👦')
const toned=COMMENT_EMOJIS.find(item=>item.value==='👍🏽')
eq(Boolean(family),true);eq(Boolean(toned),true)
deep(insertCommentEmoji('Olá ',4,4,family),{value:'Olá 👨‍👩‍👧‍👦',caret:4+family.value.length})
eq(insertCommentEmoji('x'.repeat(COMMENT_LENGTH_LIMIT-family.value.length+1),0,0,family),null)
deep(insertCommentEmoji('a'+family.value+'b',3,3,toned),{value:'a'+family.value+toned.value+'b',caret:1+family.value.length+toned.value.length})
deep(insertCommentEmoji('a'+toned.value+'b',2,3,head),{value:'a'+token+'b',caret:1+token.length})
deep(splitCommentEmojis(family.value+' '+token+' '+toned.value),[{kind:'text',text:family.value+' '},{kind:'nova',id:'happy',label:'Nova Feliz',token},{kind:'text',text:' '+toned.value}])
const previous=Object.getOwnPropertyDescriptor(Intl,'Segmenter')
try{
 Object.defineProperty(Intl,'Segmenter',{configurable:true,value:undefined})
 deep(insertCommentEmoji('a😀b',2,2,head),{value:'a😀'+token+'b',caret:3+token.length})
 eq(insertCommentEmoji(family.value,2,2,head),null)
 deep(insertCommentEmoji(family.value,family.value.length,family.value.length,toned),{value:family.value+toned.value,caret:family.value.length+toned.value.length})
}finally{Object.defineProperty(Intl,'Segmenter',previous)}
console.log('Comment emoji policy assertions:',checks)
