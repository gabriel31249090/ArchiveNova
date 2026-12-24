'use client'
import {useEffect,useRef,useState,type ChangeEvent} from 'react'
import {prepareWallpaper,readWallpaper,writeWallpaper,WALLPAPER_SIGNAL,type Wallpaper} from '@/lib/nova-wallpaper'
export function WallpaperSettings({selected,onSelect,onRemove}:{selected:boolean;onSelect:()=>void;onRemove:()=>void}){
 const [record,setRecord]=useState<Wallpaper|null>(null),[preview,setPreview]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[opacity,setOpacity]=useState(.25),[fit,setFit]=useState<'cover'|'contain'>('cover')
 const generation=useRef(0)
 useEffect(()=>{let alive=true;const reload=()=>{void readWallpaper().then(value=>{if(alive){setRecord(value);if(value){setOpacity(value.opacity);setFit(value.fit)}}}).catch(()=>{if(alive)setStatus('O navegador não permite armazenamento local. O tema original continua disponível.')})};const storage=(event:StorageEvent)=>{if(event.key===WALLPAPER_SIGNAL)reload()};reload();window.addEventListener('storage',storage);return()=>{alive=false;generation.current++;window.removeEventListener('storage',storage)}},[])
 useEffect(()=>{if(!record){setPreview('');return}const url=URL.createObjectURL(record.poster);setPreview(url);return()=>URL.revokeObjectURL(url)},[record])
 async function upload(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file)return
  const token=++generation.current;setBusy(true);setStatus('Preparando uma prévia leve…')
  try{const next=await prepareWallpaper(file);if(token!==generation.current)return;await writeWallpaper(next);if(token!==generation.current)return;setRecord(next);setOpacity(next.opacity);setFit(next.fit);onSelect();setStatus('Fundo salvo neste navegador. Nenhum arquivo foi enviado.')}catch(error){if(token===generation.current)setStatus(error instanceof Error?error.message:'Não foi possível usar o arquivo.')}finally{if(token===generation.current)setBusy(false)}
 }
 async function apply(){if(!record||busy)return;setBusy(true);try{const next={...record,opacity,fit};await writeWallpaper(next);setRecord(next);onSelect();setStatus('Enquadramento salvo localmente.')}catch(error){setStatus(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
 async function remove(){if(busy)return;setBusy(true);generation.current++;try{await writeWallpaper(null);setRecord(null);setPreview('');onRemove();setStatus('Mídia excluída deste navegador.')}catch(error){setStatus(error instanceof Error?error.message:'Não foi possível excluir.')}finally{setBusy(false)}}
 return <section className="nova-appearance-panel nova-wallpaper-settings" aria-labelledby="nova-wallpaper-heading"><h2 id="nova-wallpaper-heading">Meu próprio fundo</h2><p>Imagem ou vídeo curto em loop, visível apenas neste navegador nas áreas de navegação. Em dispositivos compartilhados, outras pessoas podem ver o fundo. Leitor, editor e biblioteca imersiva mantêm seus temas.</p>
  <label>Escolher imagem ou vídeo<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={busy} onChange={e=>void upload(e)}/></label><p className="muted-copy">Até 8 MB. Vídeos: até 15 segundos, 1080p, sem som. A prévia comprimida aparece primeiro; use um arquivo de vídeo já compacto.</p>
  {preview?<><div className="nova-wallpaper-preview"><img src={preview} alt="Prévia estática do fundo escolhido" style={{objectFit:fit,opacity}}/><strong>Seu arquivo</strong></div><p>{record?.kind==='video'?'Vídeo com prévia estática':'Imagem estática'} · {selected?'Fundo selecionado':'Fundo guardado, não aplicado'}</p>
   <label>Intensidade do fundo: {Math.round(opacity*100)}%<input type="range" min=".1" max=".45" step=".05" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label><label>Enquadramento<select value={fit} onChange={e=>setFit(e.target.value==='contain'?'contain':'cover')}><option value="cover">Preencher</option><option value="contain">Mostrar inteira</option></select></label><div className="nova-wallpaper-actions"><button type="button" className="primary-button" disabled={busy} onClick={()=>void apply()}>Aplicar meu fundo</button><button className="secondary-button" type="button" disabled={busy} onClick={()=>void remove()}>Excluir mídia local</button></div></>:null}
  <p role="status" aria-live="polite">{status}</p>
 </section>
}
