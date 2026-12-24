/**
 * Local, deterministic help retrieval. No LLM, inference endpoint, training,
 * prompt execution, telemetry, or account-specific data.
 */
export const HELP_QUERY_LIMIT = 180
export const FAQ_FETCH_LIMIT = 120

export type PublicFaq = {
  id: string
  category: string
  question: string
  answer: string
  position: number
  published: true
}
export type HelpLink = { label: string; href: string }
export type HelpResult =
  | { kind: 'faq'; items: PublicFaq[] }
  | { kind: 'route'; message: string; link: HelpLink }
  | { kind: 'search'; term: string; link: HelpLink }
  | { kind: 'unknown' | 'private' | 'human' }

export function normalizeHelp(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim()
}

const STOP = new Set('a ao aos as o os e ou de do da dos das um uma uns umas em no na nos nas por para com sem que qual quais quem quando onde como quanto quanta quantos quantas porque pq pra pro posso pode preciso devo quero queria gostaria consigo tenho tem ser estar meu minha meus minhas voce voces eu me se isso isto aquilo site archive nova sobre funciona funcionam fazer faco acessar ir abrir encontrar achar ver saber mais'.split(' '))
const GROUPS = [
  ['pagamento', 'pagar', 'pago', 'paga', 'gratis', 'gratuito', 'gratuita', 'graca', 'custo', 'custa', 'cobrar', 'cobranca'],
  ['rascunho', 'rascunhos', 'draft', 'drafts'],
  ['salvar', 'salvo', 'salvos', 'salva', 'salvas', 'salvam', 'gravei', 'guardar', 'guardado', 'gravar', 'salvamento'],
  ['escrever', 'escrita', 'escritor', 'escritora'],
  ['publicar', 'publicacao', 'publicada', 'publicado', 'publicadas', 'publicados'],
  ['editar', 'edicao', 'alterar', 'mudar', 'modificar'],
  ['obra', 'obras', 'historia', 'historias', 'livro', 'livros', 'fanfic', 'fanfics'],
  ['contribuicao', 'contribuicoes', 'contribuir', 'colaborar', 'colaboracao'],
  ['recomendacao', 'recomendacoes', 'recomendar', 'recomendado', 'feed'],
  ['anuncio', 'anuncios', 'publicidade', 'patrocinado', 'propaganda'],
  ['email', 'e-mail'],
  ['autor', 'autores', 'autora', 'autoras'],
  ['capitulo', 'capitulos'],
]
const aliases = new Map(GROUPS.flatMap(group => group.map(word => [word, group[0]] as const)))
function terms(value: string) {
  return [...new Set(normalizeHelp(value.replace(/e[-–]mail/gi, 'email')).split(' ').filter(word => word.length > 2 && !STOP.has(word)).map(word => aliases.get(word) || word))]
}

/** Defense in depth: never use unpublished items, even for an authenticated admin. */
export function sanitizePublicFaq(rows: unknown): PublicFaq[] {
  if (!Array.isArray(rows)) return []
  return rows.slice(0, FAQ_FETCH_LIMIT).flatMap(row => {
    if (typeof row !== 'object' || row === null || row.published !== true) return []
    const { id, category, question, answer, position } = row
    if (typeof id !== 'string' || typeof category !== 'string' || typeof question !== 'string' || typeof answer !== 'string' ||
        !question.trim() || !answer.trim() || question.length > 300 || category.length > 80) return []
    return [{ id, category, question, answer, position: Number.isFinite(position) ? position : 0, published: true }]
  })
}

const ROUTES: ReadonlyArray<{words: RegExp; label: string; href: string; message: string}> = [
  {words:/\b(rascunhos?|writer cloud)\b/,label:'Abrir Writer Cloud',href:'/write',message:'Você pode abrir o Writer Cloud para encontrar seus rascunhos e continuar escrevendo.'},
  {words:/\b(biblioteca|favoritos?|marcadores?|historico de leitura|leituras? salvas?)\b/,label:'Abrir biblioteca',href:'/library',message:'A área Biblioteca reúne suas leituras e obras salvas.'},
  {words:/\b(creator studio|minhas obras|gerenciar obras?|gerenciar capitulos?|estatisticas?|metricas?)\b/,label:'Abrir Creator Studio',href:'/dashboard',message:'A área Creator Studio é o ponto de partida para gerenciar suas obras.'},
  {words:/\b(cover studio|criar capa|editor de capas?|capas de livros?)\b/,label:'Abrir Cover Studio',href:'/cover-studio',message:'O Cover Studio é a área de criação de capas do Archive Nova.'},
  {words:/\b(editar perfil|meu perfil|foto de perfil|avatar|banner do perfil|biografia)\b/,label:'Configurações de perfil',href:'/settings/profile',message:'Você pode consultar e editar as opções do seu perfil nesta área.'},
  {words:/\b(tema|temas|modo escuro|modo claro|aparencia|papel de parede|efeitos visuais)\b/,label:'Configurações de aparência',href:'/settings/appearance',message:'As opções de aparência e efeitos visuais ficam nas configurações.'},
  {words:/\b(notificacoes|notificacao|alertas)\b/,label:'Configurações de notificações',href:'/settings/notifications',message:'Confira as opções de notificações nas configurações.'},
  {words:/\b(privacidade|dados pessoais|conta privada)\b/,label:'Configurações de privacidade',href:'/settings/privacy',message:'Confira as opções de privacidade da sua conta. Para questões específicas, fale com a equipe do SAC.'},
  {words:/\b(denunciar|denuncia|moderacao|novashield|seguranca da comunidade)\b/,label:'Segurança e moderação',href:'/trust',message:'A página Trust & Safety explica as práticas de moderação. Se precisar de uma revisão, solicite atendimento humano.'},
  {words:/\b(apoiar|apoio|doacao|doacoes)\b/,label:'Apoiar o Archive Nova',href:'/support',message:'Consulte as formas de apoio apresentadas pelo Archive Nova.'},
  {words:/\b(publicidade|anuncios|anunciar)\b/,label:'Publicidade',href:'/advertise',message:'Consulte a página de publicidade para conhecer as opções disponíveis.'},
  {words:/\b(procurar|buscar|busca|explorar|descobrir|pesquisar|encontrar obras?|achar obras?)\b/,label:'Explorar obras',href:'/explore',message:'A busca do Archive Nova reúne obras, autores, fandoms e tags. Use a opção Encontrar obras se já tiver um termo em mente.'},
]

function sensitive(value: string) {
  // Catches common accidental secrets/identifiers; no detector is exhaustive.
  return /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i.test(value)
    || /\b(?:https?:\/\/|www\.)/i.test(value)
    || /(?:\d[\s.-]*){11,}/.test(value)
    || /(?:senha|password|token|api[ _-]?key|cpf|cart[aã]o)\s*[:=]/i.test(value)
    || /(?:minha senha|meu token|meu cpf)\s+(?:e|é)\s+\S+/i.test(value)
}
function privateIssue(normalized: string) {
  return /\b(?:fui banid[oa]|conta (?:foi )?(?:invadida|hackeada|bloqueada)|fui hackead[oa]|roubaram|nao consigo|nao funciona|erro ao|cobraram|fui cobrad[oa]|perdi acesso|esqueci (?:a |minha )?senha)\b/.test(normalized)
}

export function helpSearch(value: string): HelpResult {
  const term = value.trim().slice(0, HELP_QUERY_LIMIT)
  if (sensitive(term)) return {kind:'private'}
  if (term.length < 2) return {kind:'unknown'}
  return {kind:'search',term, link:{label:'Abrir busca no Archive',href:'/explore?'+new URLSearchParams({q:term}).toString()}}
}

export function answerHelp(value: string, rows: unknown): HelpResult {
  const question = value.trim().slice(0, HELP_QUERY_LIMIT)
  if (sensitive(question)) return {kind:'private'}
  const normalized = normalizeHelp(question)
  const words = terms(question)
  if (!words.length) return {kind:'unknown'}
  if (privateIssue(normalized)) return {kind:'human'}
  const navigation = ROUTES.filter(route=>route.words.test(normalized))
  if(navigation.length===1 && /\b(onde|abrir|acessar|ir|encontrar|achar|ver)\b/.test(normalized)){
    const {label,href,message}=navigation[0];return {kind:'route',message,link:{label,href}}
  }
  const weak = new Set(['editar','obra','autor','capitulo','escrita','publicacao'])
  const faq = sanitizePublicFaq(rows)
  const scored = faq.flatMap(item => {
    const title = terms(item.question)
    const match = words.filter(word => title.includes(word))
    const exact = normalized === normalizeHelp(item.question)
    const meaningful = match.length >= 2 || (match.length===1 && words.length===1 && !weak.has(match[0]))
    if (!exact && !meaningful) return []
    // Prefer titles, require at least half of meaningful query words when more
    // than two are present, rather than answer loosely related questions.
    if (!exact && match.length / words.length < .5) return []
    return [{item, score: (exact ? 100 : 0) + match.length * 4 + match.length / Math.max(1, title.length) * 2}]
  }).sort((a,b)=>b.score-a.score || a.item.position-b.item.position)
  if (scored.length) {
    const best = scored[0].score
    return {kind:'faq',items:scored.filter(result=>result.score>=best-1.5).slice(0,3).map(result=>result.item)}
  }
  // Navigation only when unambiguous and the query asks to find a site area.
  if (/\b(onde|como|abrir|acessar|ir|encontrar|achar|ver|procurar|pesquisar|buscar|explorar)\b/.test(normalized) || words.length<=2) {
    if (navigation.length===1) {
      const {label,href,message}=navigation[0]
      return {kind:'route',message,link:{label,href}}
    }
  }
  return {kind:'unknown'}
}
