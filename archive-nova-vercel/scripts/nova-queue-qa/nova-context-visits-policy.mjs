import assert from 'node:assert/strict'
import {chooseContextVisit,readerVisitorKey,readReaderVisitor,writeReaderVisitor,rectanglesOverlap,CONTEXT_CLIP} from '../../lib/nova-context-visits.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
for(const kind of ['logo','sponsor','reader']){
 for(const n of [-1,0,.02,.179,.36,.5,1,NaN,Infinity,-Infinity])eq(chooseContextVisit(kind,n),false)
}
for(const n of [.18,.20,.25999])eq(chooseContextVisit('logo',n),true)
eq(chooseContextVisit('logo',.26),false)
for(const n of [.26,.30,.33999])eq(chooseContextVisit('sponsor',n),true)
eq(chooseContextVisit('sponsor',.34),false)
for(const n of [.18,.22,.35])eq(chooseContextVisit('reader',n),true)
eq(chooseContextVisit('reader',.36),false)
eq(CONTEXT_CLIP.logo,'sit-perch');eq(CONTEXT_CLIP.sponsor,'sit-perch');eq(CONTEXT_CLIP.reader,'walk')
const data=new Map(),store={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
eq(readReaderVisitor(store,null),false);eq(readReaderVisitor(store,a),false);eq(readerVisitorKey('invalid'),null)
eq(writeReaderVisitor(store,a,true),true);eq(readReaderVisitor(store,a),true);eq(readReaderVisitor(store,b),false);eq(readReaderVisitor(store,null),false)
eq(writeReaderVisitor(store,null,true),true);eq(readReaderVisitor(store,b),false)
eq(writeReaderVisitor(store,a,false),true);eq(readReaderVisitor(store,a),false);eq(readReaderVisitor(store,null),true)
eq(writeReaderVisitor(store,'invalid',true),false);eq(readReaderVisitor(store,'invalid'),false)
data.set(readerVisitorKey(a),'TRUE');eq(readReaderVisitor(store,a),false)
const blocked={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}}
eq(readReaderVisitor(blocked,a),false);eq(writeReaderVisitor(blocked,a,true),false)
const rect=(left,top,right,bottom)=>({left,top,right,bottom})
eq(rectanglesOverlap(rect(0,0,10,10),rect(5,5,15,15)),true)
eq(rectanglesOverlap(rect(0,0,10,10),rect(10,5,15,15)),false)
eq(rectanglesOverlap(rect(0,0,10,10),rect(2,11,8,15)),false)
eq(rectanglesOverlap(rect(0,0,10,10),rect(1,1,3,3)),true)
console.log('Context visitor policy assertions:',checks)
