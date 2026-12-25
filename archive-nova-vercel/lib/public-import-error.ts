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
