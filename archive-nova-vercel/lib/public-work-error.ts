// Work-manager errors originate in PostgREST and may contain DB internals or
// submitted data. Only exact, known application validation codes are translated.
const known = {
  AUTH_REQUIRED:'Sua sessão precisa ser confirmada. Entre novamente antes de tentar.',
  NOT_OWNER:'Esta obra ou capítulo não está disponível para edição na sua conta.',
  WORK_NOT_FOUND:'Esta obra ou capítulo não está disponível para edição na sua conta.',
  WORK_NOT_FOUND_OR_FORBIDDEN:'Esta obra ou capítulo não está disponível para edição na sua conta.',
  CHAPTER_NOT_FOUND:'Esta obra ou capítulo não está disponível para edição na sua conta.',
  CHAPTER_NOT_FOUND_OR_FORBIDDEN:'Esta obra ou capítulo não está disponível para edição na sua conta.',
  INVALID_TITLE:'Informe um título de 1 a 300 caracteres.',
  SUMMARY_TOO_LONG:'A sinopse excede o limite de 20.000 caracteres.',
  INVALID_RATING:'Escolha uma classificação válida.',
  INVALID_STATUS:'Escolha um status válido para a obra.',
  INVALID_VISIBILITY:'Escolha uma opção de visibilidade válida.',
  INVALID_EXPECTED_CHAPTERS:'O total previsto de capítulos deve ser maior que zero.',
  FANDOM_REQUIRED:'Adicione pelo menos um fandom à obra.',
  INVALID_CHAPTER_STATUS:'Escolha um status válido para o capítulo.',
  EMPTY_CHAPTER:'Escreva o conteúdo do capítulo antes de salvar.',
  CHAPTER_TITLE_TOO_LONG:'O título do capítulo deve ter até 300 caracteres.',
  INVALID_CHAPTER_ORDER:'A lista de capítulos mudou. Atualize a página e tente reordenar.',
  DUPLICATE_CHAPTER_ORDER:'A lista de capítulos mudou. Atualize a página e tente reordenar.',
  FOREIGN_CHAPTER_IN_ORDER:'A lista de capítulos mudou. Atualize a página e tente reordenar.',
  RATE_LIMITED:'Muitas alterações em pouco tempo. Aguarde e tente novamente.',
} as const
const fallback = {
  work_update:'Não foi possível salvar a obra. Revise os dados e tente novamente.',
  chapter_update:'Não foi possível salvar o capítulo. Seu editor continua aberto.',
  chapter_delete:'Não foi possível excluir o capítulo. Tente novamente.',
  chapter_reorder:'Não foi possível reordenar os capítulos. A lista será atualizada.',
  chapter_add:'Não foi possível adicionar o capítulo. Revise os dados e tente novamente.',
  work_delete:'Não foi possível excluir a obra. Tente novamente.',
} as const
export type WorkOperation = keyof typeof fallback
export function publicWorkError(error: {message?: string;code?:string} | null | undefined, operation: WorkOperation): string {
  const message=error?.message
  if(typeof message==='string' && Object.prototype.hasOwnProperty.call(known,message))return known[message as keyof typeof known]
  return Object.prototype.hasOwnProperty.call(fallback,operation)?fallback[operation]:'Não foi possível concluir a alteração. Tente novamente.'
}
