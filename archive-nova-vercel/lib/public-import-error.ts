import { IMPORT_FILE_LIMIT_MESSAGE } from './import-limits.ts'

// Exact messages owned by the import endpoint and the client application.
// Unexpected response text, parser errors and provider objects are never rendered.
const known = new Set([
  IMPORT_FILE_LIMIT_MESSAGE,
  'Origem da requisição inválida.',
  'Entre na sua conta para importar documentos.',
  'Muitas importações em pouco tempo. Tente novamente em alguns minutos.',
  'Não foi possível validar a importação agora.',
  'Envie exatamente um arquivo.',
  'Nenhum arquivo foi enviado.',
  'O arquivo está vazio.',
  'O arquivo não é um DOCX válido.',
  'O arquivo não é um PDF válido.',
  'O PDF contém mais de 400 páginas. Divida em partes menores.',
  'O formato .DOC antigo não pode ser convertido com segurança no navegador. Abra o arquivo no Word/LibreOffice e salve como .DOCX.',
  'Formato não suportado. Use DOCX, PDF, TXT, Markdown, HTML ou RTF.',
  'O documento convertido é muito grande. Divida em partes menores.',
  'Não foi possível processar esse documento.',
  'Envie um arquivo usando o formulário de importação.',
  'Requisição inválida.',
  'A requisição excede o limite permitido.',
  'Não foi possível receber o arquivo.',
  'O formulário de importação é inválido.',
  'O DOCX contém muitos arquivos internos.',
  'O DOCX contém uma estrutura inválida.',
  'O DOCX convertido excede o limite de segurança.',
  'O arquivo não contém um documento DOCX válido.',
  'O arquivo DOCX está inválido ou corrompido.',
  'Sua conta mudou.',
  'Sua conta mudou. Importe novamente.',
  'Entre na sua conta antes de guardar as imagens.',
  'Sua conta mudou. Nenhum texto foi aplicado.',
  'O editor mudou durante a importação. Nenhum texto foi substituído.',
])
export function publicImportMessage(value: unknown, applying=false): string {
  const message = value instanceof Error ? value.message : value
  if(typeof message==='string' && known.has(message))return message
  return applying?'Falha ao aplicar importação. Confira o texto atual antes de tentar novamente.':'Não foi possível importar esse arquivo. Tente novamente.'
}

// Translation is presentation-only: the exact public error filtering above is
// unchanged. Document titles and imported text are never translated.
const importEnglish:Readonly<Record<string,string>>={
 [IMPORT_FILE_LIMIT_MESSAGE]:'The file exceeds the 4 MB limit. Split the document into smaller parts.',
 'Origem da requisição inválida.':'Invalid request origin.',
 'Entre na sua conta para importar documentos.':'Sign in to import documents.',
 'Muitas importações em pouco tempo. Tente novamente em alguns minutos.':'Too many imports in a short period. Try again in a few minutes.',
 'Não foi possível validar a importação agora.':'Could not validate the import right now.',
 'Envie exatamente um arquivo.':'Send exactly one file.',
 'Nenhum arquivo foi enviado.':'No file was sent.',
 'O arquivo está vazio.':'The file is empty.',
 'O arquivo não é um DOCX válido.':'This is not a valid DOCX file.',
 'O arquivo não é um PDF válido.':'This is not a valid PDF file.',
 'O PDF contém mais de 400 páginas. Divida em partes menores.':'The PDF has more than 400 pages. Split it into smaller parts.',
 'O formato .DOC antigo não pode ser convertido com segurança no navegador. Abra o arquivo no Word/LibreOffice e salve como .DOCX.':'The older .DOC format cannot be converted safely in the browser. Open it in Word or LibreOffice and save as .DOCX.',
 'Formato não suportado. Use DOCX, PDF, TXT, Markdown, HTML ou RTF.':'Unsupported format. Use DOCX, PDF, TXT, Markdown, HTML or RTF.',
 'O documento convertido é muito grande. Divida em partes menores.':'The converted document is too large. Split it into smaller parts.',
 'Não foi possível processar esse documento.':'Could not process this document.',
 'Envie um arquivo usando o formulário de importação.':'Send a file using the import form.',
 'Requisição inválida.':'Invalid request.',
 'A requisição excede o limite permitido.':'The request exceeds the allowed limit.',
 'Não foi possível receber o arquivo.':'Could not receive the file.',
 'O formulário de importação é inválido.':'The import form is invalid.',
 'O DOCX contém muitos arquivos internos.':'The DOCX contains too many internal files.',
 'O DOCX contém uma estrutura inválida.':'The DOCX has an invalid structure.',
 'O DOCX convertido excede o limite de segurança.':'The converted DOCX exceeds the safety limit.',
 'O arquivo não contém um documento DOCX válido.':'The file does not contain a valid DOCX document.',
 'O arquivo DOCX está inválido ou corrompido.':'The DOCX file is invalid or corrupted.',
 'Sua conta mudou.':'Your account changed.',
 'Sua conta mudou. Importe novamente.':'Your account changed. Import again.',
 'Entre na sua conta antes de guardar as imagens.':'Sign in before saving images.',
 'Sua conta mudou. Nenhum texto foi aplicado.':'Your account changed. No text was applied.',
 'O editor mudou durante a importação. Nenhum texto foi substituído.':'The editor changed during import. No text was replaced.',
 'Falha ao aplicar importação. Confira o texto atual antes de tentar novamente.':'Could not apply the import. Check the current text before trying again.',
 'Não foi possível importar esse arquivo. Tente novamente.':'Could not import this file. Try again.',
 'Algumas imagens foram ignoradas por formato, limite ou referência externa.':'Some images were skipped because of format, limits or external references.',
 'As imagens deste DOCX não puderam ser preparadas com segurança. O texto será importado normalmente.':'The images in this DOCX could not be prepared safely. The text will still be imported.',
 'Parte da formatação do DOCX pode ter sido simplificada. Revise a prévia antes de importar.':'Some DOCX formatting may have been simplified. Review the preview before importing.',
 'PDFs são importados principalmente como texto; formatações visuais complexas podem não ser preservadas.':'PDFs are imported mainly as text; complex visual formatting may not be preserved.',
 'RTF é importado como texto limpo; parte da formatação pode ser simplificada.':'RTF is imported as clean text; some formatting may be simplified.',
}
export function localizeImportMessage(message:string,locale:'en'|'pt-BR'){
 return locale==='en'&&Object.hasOwn(importEnglish,message)?importEnglish[message]:message
}
export function importCompletionMessage(name:string,uploaded:number,skipped:number,locale:'en'|'pt-BR'){
 const n=(value:number)=>value.toLocaleString(locale)
 if(locale==='en')return [name+' imported.',uploaded? n(uploaded)+(uploaded===1?' image added.':' images added.'):'',skipped?n(skipped)+(skipped===1?' image could not be saved.':' images could not be saved.'):''].filter(Boolean).join(' ')
 return [name+' importado.',uploaded?n(uploaded)+(uploaded===1?' imagem adicionada.':' imagens adicionadas.'):'',skipped?n(skipped)+(skipped===1?' imagem não pôde ser salva.':' imagens não puderam ser salvas.'):''].filter(Boolean).join(' ')
}
