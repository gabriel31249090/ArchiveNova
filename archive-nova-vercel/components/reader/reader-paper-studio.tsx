'use client'
import type {CSSProperties} from 'react'
import {useUiLocale} from '@/components/shared/ui-locale'
import {PAPER_PALETTES,PAPER_TEXTURES,PAPER_FONTS,DEFAULT_READER_PAPER,resolveReaderPaper,type ReaderPaperPreferences,type BaseReaderTheme,type PaperPalette,type PaperTexture,type PaperFont} from '@/lib/reader-paper-preferences'

const paletteLabels:Record<PaperPalette,[string,string]>={archive:['Archive','Archive'],ivory:['Marfim','Ivory'],parchment:['Pergaminho','Parchment'],sage:['Sálvia','Sage'],mist:['Névoa','Mist'],midnight:['Meia-noite','Midnight'],custom:['Personalizado','Custom']}
const textureLabels:Record<PaperTexture,[string,string]>={smooth:['Liso','Smooth'],grain:['Grão de papel','Paper grain'],linen:['Linho','Linen'],fibers:['Fibras','Fibers']}
const fontLabels:Record<PaperFont,[string,string]>={default:['Fonte selecionada','Selected font'],classic:['Clássica · Georgia','Classic · Georgia'],bookish:['Literária · Palatino','Literary · Palatino'],humanist:['Ampla · Verdana','Wide · Verdana'],clean:['Moderna · Arial','Modern · Arial'],mono:['Monoespaçada','Monospaced']}
export function readerPaperStyle(prefs:ReaderPaperPreferences,theme:BaseReaderTheme):CSSProperties{
 const resolved=resolveReaderPaper(prefs,theme)
 return {'--nova-paper-bg':resolved.background,'--nova-paper-ink':resolved.ink,'--nova-paper-opacity':String(resolved.strength===2?0.042:resolved.strength===1?0.018:0)} as CSSProperties
}
export function readerPaperData(prefs:ReaderPaperPreferences,theme:BaseReaderTheme){
 const resolved=resolveReaderPaper(prefs,theme)
 return {'data-reader-paper':prefs.palette,'data-reader-texture':resolved.strength?prefs.texture:'smooth','data-reader-typeface':prefs.font,'data-reader-override':prefs.overrideAuthor?'true':'false'}
}
export function ReaderPaperStudio({value,theme,baseFont,onChange,stored}:{value:ReaderPaperPreferences;theme:BaseReaderTheme;baseFont:string;onChange:(value:ReaderPaperPreferences)=>void;stored:boolean}){
 const {locale}=useUiLocale(),en=locale==='en',tr=(pt:string,english:string)=>en?english:pt
 const change=(patch:Partial<ReaderPaperPreferences>)=>onChange({...value,...patch})
 const resolved=resolveReaderPaper(value,theme)
 return <details className="nova-reader-paper-studio">
  <summary><span><strong>{tr('Meu papel e tipografia','My paper & typography')}</strong><small>{tr('Aparência neste dispositivo','Appearance on this device')}</small></span><span className="nova-paper-sample-dot" aria-hidden="true" style={{backgroundColor:resolved.background,borderColor:resolved.ink}}/></summary>
  <div className="nova-paper-studio-body">
   <p>{tr('Personalize a página sem mudar a obra publicada. As preferências deste painel são guardadas somente neste navegador.','Personalize the page without changing the published story. These preferences are saved only in this browser.')}</p>
   <fieldset className="nova-paper-palettes"><legend>{tr('Cor do papel','Paper color')}</legend>
    {Object.keys(PAPER_PALETTES).map(key=>{const palette=key as PaperPalette,pair=resolveReaderPaper({...value,palette},theme);return <button type="button" key={key} aria-pressed={value.palette===palette} onClick={()=>change({palette})}><span aria-hidden="true" className="nova-paper-swatch" style={{backgroundColor:pair.background,color:pair.ink,borderColor:pair.ink}}>Aa</span><span>{paletteLabels[palette][en?1:0]}</span></button>})}
   </fieldset>
   {value.palette==='custom'?<div className="nova-paper-custom"><label>{tr('Cor do fundo','Background color')}<input type="color" aria-label={tr('Cor do fundo','Background color')} value={value.customBackground} onChange={e=>change({customBackground:e.target.value})}/><code>{value.customBackground}</code></label><label>{tr('Cor do texto','Text color')}<input type="color" aria-label={tr('Cor do texto','Text color')} value={value.customInk} onChange={e=>change({customInk:e.target.value})}/><code>{value.customInk}</code></label><p className="nova-paper-contrast" role="status">{tr('Contraste efetivo','Effective contrast')}: {resolved.ratio.toFixed(1)}:1. {resolved.adjusted?tr('O texto foi ajustado para manter a leitura legível.','Text was adjusted for readability.'):tr('Cor do texto preservada.','Text color retained.')}</p></div>:null}
   <div className="nova-paper-options">
    <label>{tr('Textura','Texture')}<select aria-label={tr('Textura','Texture')} value={value.texture} onChange={e=>change({texture:e.target.value as PaperTexture})}>{PAPER_TEXTURES.map(x=><option value={x} key={x}>{textureLabels[x][en?1:0]}</option>)}</select></label>
    <label>{tr('Intensidade','Intensity')}<select aria-label={tr('Intensidade','Intensity')} value={value.strength} disabled={value.texture==='smooth'} onChange={e=>change({strength:Number(e.target.value) as 0|1|2})}><option value={0}>{tr('Desligada','Off')}</option><option value={1}>{tr('Suave','Subtle')}</option><option value={2}>{tr('Visível','Visible')}</option></select></label>
    <label>{tr('Tipo de letra','Typeface')}<select aria-label={tr('Tipo de letra','Typeface')} value={value.font} onChange={e=>change({font:e.target.value as PaperFont})}>{PAPER_FONTS.map(x=><option key={x} value={x}>{fontLabels[x][en?1:0]}</option>)}</select></label>
   </div>
   {value.texture!=='smooth'&&value.strength>0&&resolved.strength===0?<p className="nova-paper-contrast">{tr('Textura pausada nesta combinação de cores para preservar a legibilidade.','Texture is paused for this color combination to keep text readable.')}</p>:null}
   <label className="nova-paper-check"><input type="checkbox" checked={value.overrideAuthor} onChange={e=>change({overrideAuthor:e.target.checked})}/><span><strong>{tr('Usar minhas cores e tipografia no texto','Use my colors and typeface in the text')}</strong><small>{tr('Substitui cores e fontes inseridas pelo autor, mantendo negrito, itálico e a estrutura.','Overrides author colors and fonts, keeping emphasis and structure.')}</small></span></label>
   <div className={'nova-paper-preview reader-font-'+baseFont.toLowerCase()} {...readerPaperData(value,theme)} style={readerPaperStyle(value,theme)}>
    <span className="nova-paper-preview-label">{tr('PRÉVIA DE LEITURA','READING PREVIEW')}</span><h3>{tr('Um jardim de palavras','A garden of words')}</h3><p>{tr('A tinta seguia pelo papel, como pequenas estrelas encontrando um caminho na noite.','Ink traveled across the paper, like small stars finding their way through the night.')}</p>
   </div>
   <div className="nova-paper-footer"><span role="status">{stored?tr('Preferência local; não altera a história.','Local preference; the story stays unchanged.'):tr('Não foi possível salvar no navegador; a prévia continua disponível nesta sessão.','Could not save in this browser; the preview is still available for this session.')}</span><button type="button" className="secondary-button" onClick={()=>onChange({...DEFAULT_READER_PAPER})}>{tr('Restaurar papel Archive','Restore Archive paper')}</button></div>
  </div>
 </details>
}
