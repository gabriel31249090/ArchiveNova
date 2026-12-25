export const BLOCK_MANAGEMENT_ENABLED=process.env.NEXT_PUBLIC_NOVA_BLOCK_MANAGEMENT_ENABLED==='true'
export type BlockedProfile={id:string;username:string|null;display_name:string|null}
export type BlockList={items:BlockedProfile[];has_more:boolean;offset:number}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function parseBlockList(value:unknown,offset:number):BlockList|null{
 if(!value||typeof value!=='object')return null
 const p=value as Record<string,unknown>
 if(!Array.isArray(p.items)||p.items.length>50||typeof p.has_more!=='boolean'||p.offset!==offset)return null
 const items:BlockedProfile[]=[]
 for(const item of p.items){
  if(!item||typeof item!=='object'||typeof item.id!=='string'||!uuid.test(item.id)
   ||!(item.username===null||typeof item.username==='string'&&/^[A-Za-z0-9_]{3,40}$/.test(item.username))
   ||!(item.display_name===null||typeof item.display_name==='string'&&item.display_name.length<=160))return null
  items.push({id:item.id,username:item.username,display_name:item.display_name})
 }
 return {items,has_more:p.has_more,offset}
}
