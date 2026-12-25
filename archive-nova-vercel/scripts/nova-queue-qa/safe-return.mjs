import assert from 'node:assert/strict'
import {safeSameOriginPath} from '../../lib/safe-return-path.ts'
const origin='https://qa.invalid'
let checks=0
for(const [input,expected] of [
 ['/','/'],['/explore?auth=login&return=%2Fhome','/explore?auth=login&return=%2Fhome'],
 ['/works/123#chapter','/works/123#chapter'],['/user/Jo%C3%A3o','/user/Jo%C3%A3o'],
 ['/foo/../home','/home'],['/search?q=https%3A%2F%2Fexample.invalid','/search?q=https%3A%2F%2Fexample.invalid'],
 [null,null],['',null],['https://qa.invalid/home',null],['https://external.invalid',null],
 ['//external.invalid',null],['/\\external.invalid',null],['/%2e%2e//external.invalid',null],
 ['/a/..//external.invalid',null],['/%2f%2fexternal.invalid',null],['/%5cexternal.invalid',null],
 ['/foo%0d%0aevil',null],['/\t/external.invalid',null],['javascript:alert(1)',null],[' /home',null],
]){
 assert.equal(safeSameOriginPath(input,origin),expected,JSON.stringify(input)); checks++
}
console.log('Redirect normalization assertions:',checks)
