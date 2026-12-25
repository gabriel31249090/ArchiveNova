'use client'
import {useEffect,useRef,useState,type ChangeEvent} from 'react'
import {prepareWallpaper,readWallpaper,writeWallpaper,hasLegacyWallpaper,claimLegacyWallpaper,WALLPAPER_SIGNAL,type Wallpaper} from '@/lib/nova-wallpaper'
import {isAppearanceAccount,type AppearanceAccount} from '@/lib/nova-appearance'
import {useAppearanceMediaAccount} from '@/hooks/use-appearance-media-account'
type Props={selected:boolean;onSelect:()=>void;onRemove:()=>void}
export function WallpaperSettings(props:Props){
 const scope=useAppearanceMediaAccount()
 if(!scope)return <section className="nova-appearance-panel nova-wallpaper-settings"><h2>Meu próprio fundo</h2><p role="status">Preparando suas preferências locais…</p></section>
 return <WallpaperSession key={scope.generation} scope={scope} {...props}/>
}
function WallpaperSession({scope,selected,onSelect,onRemove}:Props&{scope:AppearanceAccount}){
 const [record,setRecord]=useState<Wallpaper|null>(null),[preview,setPreview]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[opacity,setOpacity]=useState(.25),[fit,setFit]=useState<'cover'|'contain'>('cover')
 const [legacy,setLegacy]=useState(false),[confirm,setConfirm]=useState(false)
 const generation=useRef(0),lock=useRef(false)
 const valid=(token:number)=>token===generation.current&&isAppearanceAccount(scope)
 useEffect(()=>{
  let alive=true,request=0
  const reload=()=>{const n=++request,startedGeneration=generation.current;void Promise.all([readWallpaper(scope),hasLegacyWallpaper(scope)]).then(([value,old])=>{
   if(alive&&request===n&&generation.current===startedGeneration&&isAppearanceAccount(scope)){setRecord(value);setLegacy(old);if(value){setOpacity(value.opacity);setFit(value.fit)}}
  }).catch(()=>{if(alive&&request===n&&generation.current===startedGeneration&&isAppearanceAccount(scope))setStatus('O navegador não permite armazenamento local. O tema original continua disponível.')})}
  const storage=(event:StorageEvent)=>{if(event.key===WALLPAPER_SIGNAL)reload()}
  reload();window.addEventListener('storage',storage);return()=>{alive=false;generation.current++;window.removeEventListener('storage',storage)}
 },[scope])
 useEffect(()=>{if(!record){setPreview('');return}const url=URL.createObjectURL(record.poster);setPreview(url);return()=>URL.revokeObjectURL(url)},[record])
 function begin(){if(lock.current||!isAppearanceAccount(scope))return null;lock.current=true;setBusy(true);return ++generation.current}
 function finish(token:number){lock.current=false;if(valid(token))setBusy(false)}
 async function upload(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file)return
  const token=begin();if(token===null)return;setStatus('Preparando uma prévia leve…')
  try{const next=await prepareWallpaper(file);if(!valid(token))return;await writeWallpaper(next,scope);if(!valid(token))return;setRecord(next);setOpacity(next.opacity);setFit(next.fit);onSelect();setStatus('Fundo salvo neste navegador. Nenhum arquivo foi enviado.')}catch(error){if(valid(token))setStatus(error instanceof Error?error.message:'Não foi possível usar o arquivo.')}finally{finish(token)}
 }
 async function apply(){
  if(!record)return;const token=begin();if(token===null)return
  try{const next={...record,opacity,fit};await writeWallpaper(next,scope);if(!valid(token))return;setRecord(next);onSelect();setStatus('Enquadramento salvo localmente.')}catch(error){if(valid(token))setStatus(error instanceof Error?error.message:'Não foi possível salvar.')}finally{finish(token)}
 }
 async function remove(){
  const token=begin();if(token===null)return
  try{await writeWallpaper(null,scope);if(!valid(token))return;setRecord(null);setPreview('');onRemove();setStatus('Mídia excluída deste navegador.')}catch(error){if(valid(token))setStatus(error instanceof Error?error.message:'Não foi possível excluir.')}finally{finish(token)}
 }
 async function recover(){
  if(!confirm||!legacy||record)return;const token=begin();if(token===null)return
  try{const next=await claimLegacyWallpaper(scope);if(!valid(token))return;setRecord(next);setOpacity(next.opacity);setFit(next.fit);setLegacy(false);setConfirm(false);onSelect();setStatus('Fundo antigo vinculado localmente. Nenhum arquivo foi enviado.')}catch(error){if(valid(token))setStatus(error instanceof Error?error.message:'Não foi possível recuperar.')}finally{finish(token)}
 }
 if(!isAppearanceAccount(scope))return null
 return <section className="nova-appearance-panel nova-wallpaper-settings" aria-labelledby="nova-wallpaper-heading"><h2 id="nova-wallpaper-heading">Meu próprio fundo</h2><p>Imagem ou vídeo curto em loop, guardado somente neste navegador e separado por conta. O acesso direto ao dispositivo ainda pode acessar arquivos locais. Leitor, editor e biblioteca imersiva mantêm seus temas.</p>
  <label>Escolher imagem ou vídeo<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={busy} onChange={e=>void upload(e)}/></label><p className="muted-copy">Até 8 MB. Vídeos: até 15 segundos, 1080p, sem som. A prévia comprimida aparece primeiro; use um arquivo de vídeo já compacto.</p>
  {legacy&&!record?<div className="nova-wallpaper-legacy"><p>Existe uma mídia antiga sem vínculo com conta. Ela não será exibida ou recuperada automaticamente.</p>{confirm?<><p role="status">Confirme que a mídia antiga pertence a você. Ela ficará vinculada somente a esta seleção neste navegador.</p><div className="nova-wallpaper-actions"><button type="button" className="secondary-button" onClick={()=>setConfirm(false)}>Cancelar</button><button type="button" className="primary-button" disabled={busy} onClick={()=>void recover()}>{scope.id?'Vincular a esta conta':'Vincular ao modo visitante'}</button></div></>:<button type="button" className="secondary-button" disabled={busy} onClick={()=>setConfirm(true)}>Recuperar fundo antigo</button>}</div>:null}
  {preview?<><div className="nova-wallpaper-preview"><img src={preview} alt="Prévia estática do fundo escolhido" style={{objectFit:fit,opacity}}/><strong>Seu arquivo</strong></div><p>{record?.kind==='video'?'Vídeo com prévia estática':'Imagem estática'} · {selected?'Fundo selecionado':'Fundo guardado, não aplicado'}</p>
   <label>Intensidade do fundo: {Math.round(opacity*100)}%<input type="range" min=".1" max=".45" step=".05" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label><label>Enquadramento<select value={fit} onChange={e=>setFit(e.target.value==='contain'?'contain':'cover')}><option value="cover">Preencher</option><option value="contain">Mostrar inteira</option></select></label><div className="nova-wallpaper-actions"><button type="button" className="primary-button" disabled={busy} onClick={()=>void apply()}>Aplicar meu fundo</button><button className="secondary-button" type="button" disabled={busy} onClick={()=>void remove()}>Excluir mídia local</button></div></>:null}
  <p role="status" aria-live="polite">{status}</p>
 </section>
}
