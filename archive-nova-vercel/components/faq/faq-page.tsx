'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NOVA_COMPANION_ENABLED, NovaCompanionPoster } from '@/components/shared/nova-static-companion'
import { RootCommunityLink } from '@/components/shared/root-community-link'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useNovaConfirm } from '@/components/ui/nova-confirm'

type FAQ = { id: string; category: string; question: string; answer: string; position: number; published?: boolean }

const normalizeFaqSearch = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim()

export function FAQPage() {
  const { t } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const { ask: confirmAction, dialog: confirmDialog } = useNovaConfirm()
  const [items, setItems] = useState<FAQ[]>([])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [isStaff, setIsStaff] = useState(false)
  const [adminMessage, setAdminMessage] = useState('')
  const [editing, setEditing] = useState<FAQ | null>(null)

  async function load() {
    setLoading(true)
    setLoadError(false)
    if (!supabase) { setLoadError(true); setLoading(false); return }
    try {
      const user = (await supabase.auth.getUser()).data.user
      let staff = false
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
        staff = profile?.role === 'ADMIN'
      }
      setIsStaff(staff)
      const request = supabase.from('faq_items').select('id,category,question,answer,position,published').order('position')
      const { data, error } = staff ? await request : await request.eq('published', true)
      if (error) throw error
      setItems((data || []) as FAQ[])
    } catch {
      reportClientIssue('faq-load')
      setItems([])
      setLoadError(true)
    } finally { setLoading(false) }
  }

  useEffect(() => { void load() }, [supabase])

  const words = normalizeFaqSearch(query).split(/\s+/).filter(Boolean)
  const filtered = items.filter((item) => item.published !== false || isStaff).filter((item) => {
    const text = normalizeFaqSearch(`${item.category} ${item.question} ${item.answer}`)
    return words.every(word => text.includes(word))
  })
  const categories = [...new Set(filtered.filter((item) => item.published !== false || isStaff).map((item) => item.category))]

  async function saveFAQ(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isStaff) return
    const form = event.currentTarget
    const data = new FormData(form)
    const payload = {
      category: String(data.get('category') || 'Geral').trim() || 'Geral',
      question: String(data.get('question') || '').trim(),
      answer: String(data.get('answer') || '').trim(),
      position: Number(data.get('position') || 0),
      published: data.get('published') === 'on',
    }
    if (!payload.question || !payload.answer) { setAdminMessage('Pergunta e resposta são obrigatórias.'); return }
    setAdminMessage('Salvando…')
    const result = editing
      ? await supabase.from('faq_items').update(payload).eq('id', editing.id)
      : await supabase.from('faq_items').insert(payload)
    if (result.error) { reportClientIssue('faq-save'); setAdminMessage('Não foi possível salvar a pergunta.') }
    else { form.reset(); setEditing(null); setAdminMessage(editing ? 'Pergunta atualizada.' : 'Pergunta criada.'); await load() }
  }

  async function removeFAQ(item: FAQ) {
    if (!supabase || !isStaff) return
    if (!(await confirmAction({
      title: 'Excluir esta pergunta?',
      description: item.question,
      confirmLabel: 'Excluir pergunta',
      tone: 'danger',
    }))) return
    const { error } = await supabase.from('faq_items').delete().eq('id', item.id)
    if (error) { setAdminMessage('Não foi possível excluir.') }
    else { setAdminMessage('Pergunta excluída.'); await load() }
  }

  async function togglePublished(item: FAQ) {
    if (!supabase || !isStaff) return
    const { error } = await supabase.from('faq_items').update({ published: item.published === false }).eq('id', item.id)
    if (error) setAdminMessage('Não foi possível alterar a visibilidade.')
    else await load()
  }

  return (
    <>
      <NovaHeader title="FAQ" />
      <main className="faq-page">
        <section className="faq-hero"><div><p className="eyebrow">{t("Central de ajuda")}</p><h1>{t("Perguntas frequentes")}</h1><p>{t("Respostas rápidas sobre conta, escrita, publicação, comunidade, apoio e publicidade.")}</p></div><label className="faq-search"><span><NovaIcon name="search" size={18} /></span><input type="search" aria-label={t("Buscar perguntas frequentes")} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Buscar uma dúvida…")} /></label></section>
        {NOVA_COMPANION_ENABLED && !words.length ? <FAQContact /> : null}
        {loading ? <div className="community-loading"><span /><p>{t("Carregando ajuda…")}</p></div> : null}
        {!loading && !loadError ? <div className="faq-layout"><aside>{categories.map((category) => <a key={category} href={`#faq-${category.replace(/\s+/g,'-').toLowerCase()}`}>{category}</a>)}<Link href="/support">{t("Apoiar o projeto")}</Link><Link href="/advertise">{t("Publicidade")}</Link></aside><section className="faq-list">{categories.map((category) => <div className="faq-category" id={`faq-${category.replace(/\s+/g,'-').toLowerCase()}`} key={category}><p className="eyebrow">{category}</p>{filtered.filter((item) => item.category === category).map((item) => <article className={open === item.id ? 'open' : ''} key={item.id}><button onClick={() => setOpen((current) => current === item.id ? null : item.id)} aria-expanded={open === item.id}><span>{item.question}{item.published === false ? <small className="faq-draft-badge">{t("rascunho")}</small> : null}</span><b>{open === item.id ? '−' : '＋'}</b></button>{open === item.id ? <div className="faq-answer"><p>{item.answer}</p>{isStaff ? <div className="faq-admin-actions"><button onClick={() => setEditing(item)}>{t("Editar")}</button><button onClick={() => void togglePublished(item)}>{item.published === false ? t("Publicar") : t("Ocultar")}</button><button className="danger" onClick={() => void removeFAQ(item)}>{t("Excluir")}</button></div> : null}</div> : null}</article>)}</div>)}</section></div> : null}
        {!loading && loadError ? <section className="studio-empty large faq-load-error"><span aria-hidden="true">!</span><h2>{t("Não foi possível carregar as perguntas")}</h2><p role="alert">{t("Confira a conexão e tente novamente.")}</p><button type="button" className="secondary-button" onClick={() => void load()}>{t("Tentar novamente")}</button></section> : null}
        {!loading && !loadError && !filtered.length ? <div className="studio-empty large" role="status"><span aria-hidden="true">?</span><h2>{t("Nada encontrado")}</h2><p>{t("Tente pesquisar com outras palavras.")}</p></div> : null}

        {isStaff ? <section className="faq-admin-panel"><header><div><p className="eyebrow">{t("Administração")}</p><h2>{editing ? t("Editar pergunta") : t("Nova pergunta")}</h2></div>{editing ? <button className="secondary-button" onClick={() => setEditing(null)}>{t("Cancelar edição")}</button> : null}</header><form key={editing?.id || 'new'} onSubmit={saveFAQ}><div className="two-columns"><label>{t("Categoria")}<input name="category" defaultValue={editing?.category || 'Geral'} maxLength={80} required /></label><label>{t("Posição")}<input name="position" type="number" defaultValue={editing?.position ?? items.length * 10 + 10} /></label></div><label>{t("Pergunta")}<input name="question" defaultValue={editing?.question || ''} maxLength={300} required /></label><label>{t("Resposta")}<textarea name="answer" defaultValue={editing?.answer || ''} rows={5} required /></label><label className="support-enable"><input name="published" type="checkbox" defaultChecked={editing?.published !== false} /><span><strong>{t("Publicada")}</strong><small>{t("Se desmarcado, somente administradores poderão visualizar.")}</small></span></label><footer><span>{adminMessage}</span><button className="primary-button">{editing ? t("Salvar alterações") : t("Adicionar ao FAQ")}</button></footer></form></section> : null}

        {!NOVA_COMPANION_ENABLED || words.length ? <FAQContact /> : null}
        {confirmDialog}
      </main>
    </>
  )
}

function FAQContact() {
  const { t } = useUiLocale()

  return (
    <section className={NOVA_COMPANION_ENABLED ? 'faq-contact nova-faq-companion' : 'faq-contact'} aria-labelledby="faq-contact-title">
      {NOVA_COMPANION_ENABLED
        ? <div className="nova-faq-portrait"><NovaCompanionPoster pose="paper-note" /></div>
        : <span aria-hidden="true">✦</span>}
      <div>
        {NOVA_COMPANION_ENABLED ? <p className="eyebrow nova-faq-eyebrow">{t("Nova · Guia do arquivo")}</p> : null}
        <h2 id="faq-contact-title">{t("Ainda ficou com dúvida?")}</h2>
        <p>{NOVA_COMPANION_ENABLED ? t("Dúvidas de conta, erros ou privacidade? Use o NovaCare. Evite dados pessoais em canais públicos.") : t("Use o NovaCare para questões de conta, problemas técnicos ou privacidade. Converse com leitores e escritores nos posts ou no Root; não compartilhe informações pessoais em canais públicos.")}</p>
      </div>
      <div className="faq-contact-actions">
        <Link className="primary-button" href="/sac">{t("Abrir NovaCare")}</Link>
        <Link className="secondary-button" href="/posts">{t("Perguntar à comunidade")}</Link>
        <RootCommunityLink compact className="secondary-button" />
        {NOVA_COMPANION_ENABLED ? <Link prefetch={false} className="secondary-button" href="/mascot">{t("Conhecer Nova")}</Link> : null}
      </div>
    </section>
  )
}
