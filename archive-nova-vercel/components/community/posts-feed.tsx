'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import { filterPostMediaUrls, imageExtension } from '@/lib/post-media'

const PRIVATE_MEDIA = process.env.NEXT_PUBLIC_NOVA_PRIVATE_POST_MEDIA === 'true'

import Link from 'next/link'
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { NovaHeader, type NovaHeaderIdentity } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import type { CommunityPost } from '@/lib/types'
import { MascotCommentBody, CommunityCommentComposer } from '@/components/community/nova-mascot-stickers'
import { MASCOT_STICKERS_ENABLED, parseMascotSticker } from '@/lib/nova-mascot-stickers'

type FeedMode = 'RECOMMENDED' | 'FOLLOWING' | 'RECENT'
type PostComment = { id: string; user_id: string; body: string; created_at: string; username: string; display_name: string }

function postDate(value: string, locale: string) {
  const date = new Date(value)
  const diff = Date.now() - date.getTime()
  const minutes = Math.floor(diff / 60000)
  if(!Number.isFinite(diff))return '—'
  if (minutes < 1) return locale==='en'?'now':'agora'
  if (minutes < 60) return new Intl.RelativeTimeFormat(locale,{style:'short'}).format(-minutes,'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return new Intl.RelativeTimeFormat(locale,{style:'short'}).format(-hours,'hour')
  const days = Math.floor(hours / 24)
  if (days < 7) return new Intl.RelativeTimeFormat(locale,{style:'short'}).format(-days,'day')
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(date)
}

function normalizePost(row: Record<string, unknown>): CommunityPost {
  return {
    id: String(row.id || ''), author_id: String(row.author_id || ''), author_username: String(row.author_username || ''),
    author_display_name: String(row.author_display_name || row.author_username || ''), body: String(row.body || ''),
    image_urls: Array.isArray(row.image_urls) ? row.image_urls.map(String) : [], poll_question: row.poll_question ? String(row.poll_question) : null,
    visibility: String(row.visibility || 'PUBLIC') as CommunityPost['visibility'], comments_enabled: Boolean(row.comments_enabled),
    likes_count: Number(row.likes_count || 0), comments_count: Number(row.comments_count || 0), created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''), liked: Boolean(row.liked), viewer_poll_option: row.viewer_poll_option ? String(row.viewer_poll_option) : null,
    poll_options: Array.isArray(row.poll_options) ? row.poll_options.map((item) => {
      const option = item as Record<string, unknown>
      return { id: String(option.id || ''), text: String(option.text || ''), position: Number(option.position || 0), votes: Number(option.votes || 0) }
    }) : [], rank_score: Number(row.rank_score || 0),
  }
}

export function PostsFeed() {
  const { t,locale,translateKnownMessage } = useUiLocale()

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [user, setUser] = useState<User | null>(null)
  const [headerIdentity, setHeaderIdentity] = useState<NovaHeaderIdentity | null>(null)
  const [mode, setMode] = useState<FeedMode>('RECOMMENDED')
  const [posts, setPosts] = useState<CommunityPost[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [body, setBody] = useState('')
  const [visibility, setVisibility] = useState<'PUBLIC' | 'FOLLOWERS'>('PUBLIC')
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [pollOpen, setPollOpen] = useState(false)
  const [pollQuestion, setPollQuestion] = useState('')
  const [pollOptions, setPollOptions] = useState(['', ''])
  const [openComments, setOpenComments] = useState<string | null>(null)
  const [comments, setComments] = useState<Record<string, PostComment[]>>({})
  const fileInput = useRef<HTMLInputElement | null>(null)
  const viewer=useRef<string|null>(null)
  const identityVersion=useRef(0)
  const loadVersion=useRef(0)
  const publishPending=useRef(false)
  const pendingActions=useRef(new Set<string>())
  const [pendingKeys,setPendingKeys]=useState<string[]>([])
  const stagedImages=useRef<string[]|null>(null)
  const modeRef=useRef(mode)
  modeRef.current=mode

  function beginAction(key:string){
    if(pendingActions.current.has(key))return false
    pendingActions.current.add(key);setPendingKeys([...pendingActions.current]);return true
  }
  function endAction(key:string){
    pendingActions.current.delete(key);setPendingKeys([...pendingActions.current])
  }

  async function load(nextMode = mode) {
    if (!supabase) { setLoading(false); return }
    const version=++loadVersion.current,accountEpoch=identityVersion.current
    setLoading(true)
    const { data: auth } = await getVerifiedBrowserUser(supabase)
    if(version!==loadVersion.current||accountEpoch!==identityVersion.current)return
    viewer.current=auth.user?.id||null
    setUser(auth.user || null)
    const { data, error } = await supabase.rpc('community_post_feed', { feed_mode: nextMode, limit_count: 30, offset_count: 0 })
    if(version!==loadVersion.current||accountEpoch!==identityVersion.current)return
    if (error) {
      setMessage('Não foi possível carregar os posts.')
      setPosts([])
    } else {
      setPosts((Array.isArray(data)?data:[]).filter(row=>row&&typeof row.id==='string').map(normalizePost))
    }
    setLoading(false)
  }

  useEffect(() => { setOpenComments(null);setComments({});void load(mode) }, [mode, supabase])
  useEffect(()=>{
    if(!supabase)return
    let active=true,timer:number|undefined
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id||null
      if(!active||viewer.current===next)return
      identityVersion.current++;loadVersion.current++;viewer.current=next
      publishPending.current=false;pendingActions.current.clear();stagedImages.current=null
      setUser(null);setPosts([]);setComments({});setOpenComments(null);setBody('');setFiles([]);setPreviews([])
      setPollOpen(false);setPollQuestion('');setPollOptions(['','']);setVisibility('PUBLIC');setPendingKeys([]);setMessage('');setBusy(false);setLoading(true)
      if(fileInput.current)fileInput.current.value=''
      if(timer!==undefined)window.clearTimeout(timer)
      timer=window.setTimeout(()=>void load(modeRef.current),0)
    })
    return()=>{active=false;identityVersion.current++;loadVersion.current++;subscription.unsubscribe();if(timer!==undefined)window.clearTimeout(timer)}
  },[supabase])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])

  function requireLogin() {
    if (user) return true
    window.location.href = `/explore?auth=login&return=${encodeURIComponent('/posts')}`
    return false
  }

  function chooseImages(event: ChangeEvent<HTMLInputElement>) {
    if(publishPending.current)return
    stagedImages.current=null
    const all = Array.from(event.target.files || [])
    const selected = all.filter((file) => imageExtension(file.type) && file.size>0 && file.size<=10*1024*1024).slice(0, 4)
    if (selected.length !== all.length) setMessage('Selecione até quatro imagens JPEG, PNG, WebP ou GIF de até 10 MB cada.')
    previews.forEach((url) => URL.revokeObjectURL(url))
    setFiles(selected)
    setPreviews(selected.map((file) => URL.createObjectURL(file)))
  }

  async function uploadImages() {
    if (!supabase || !user || files.length === 0) return [] as string[]
    const urls: string[] = [], uploaded: string[] = []
    const bucket = PRIVATE_MEDIA ? 'post-media-private' : 'post-media'
    try {
      for (const file of files) {
        const ext=imageExtension(file.type)
        if(!ext || file.size<=0 || file.size>10*1024*1024) throw new Error('Invalid image')
        const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '-').slice(-90)
        const path = PRIVATE_MEDIA ? `${user.id}/${crypto.randomUUID()}.${ext}` : `${user.id}/${crypto.randomUUID()}-${safe}`
        const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type, ...(PRIVATE_MEDIA?{cacheControl:'0'}:{}) })
        if (error) throw error
        uploaded.push(path)
        urls.push(PRIVATE_MEDIA ? '/api/post-media/'+path : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl)
      }
      return urls
    } catch (error) {
      // No post has been submitted yet. Best effort cleanup of known staged uploads only.
      if(uploaded.length) await supabase.storage.from(bucket).remove(uploaded).catch(()=>undefined)
      throw error
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !requireLogin() || publishPending.current || !viewer.current) return
    const cleanOptions = pollOpen ? pollOptions.map((item) => item.trim()).filter(Boolean) : []
    if (!body.trim() && files.length === 0 && (!pollOpen || !pollQuestion.trim())) { setMessage('Escreva algo, adicione uma imagem ou crie uma enquete.'); return }
    if (pollOpen && (!pollQuestion.trim() || cleanOptions.length < 2)) { setMessage('A enquete precisa de uma pergunta e pelo menos duas opções.'); return }
    if(pollOpen&&new Set(cleanOptions.map(option=>option.toLowerCase())).size!==cleanOptions.length){setMessage('As opções da enquete precisam ser diferentes.');return}
    if(visibility==='FOLLOWERS'&&!PRIVATE_MEDIA&&files.length){setMessage('Imagens para seguidores aguardam a ativação do armazenamento privado. Você pode publicar texto ou enquete.');return}
    const accountEpoch=identityVersion.current
    publishPending.current=true;setBusy(true);setMessage('')
    try {
      const imageUrls=stagedImages.current||await uploadImages()
      if(accountEpoch!==identityVersion.current)return
      stagedImages.current=imageUrls
      const { error } = await supabase.rpc('create_community_post', {
        post_body: body.trim(), post_images: imageUrls, post_visibility: visibility,
        poll_question_input: pollOpen ? pollQuestion.trim() : null,
        poll_options_input: cleanOptions,
      })
      if(accountEpoch!==identityVersion.current)return
      if (error) throw error
      stagedImages.current=null
      previews.forEach((url) => URL.revokeObjectURL(url))
      setBody(''); setFiles([]); setPreviews([]); setPollOpen(false); setPollQuestion(''); setPollOptions(['', ''])
      if (fileInput.current) fileInput.current.value = ''
      setMessage('Post publicado.')
      await load(mode)
    } catch (error) {
      reportClientIssue('community-publish')
      if(accountEpoch===identityVersion.current)setMessage((error as {message?:string})?.message==='RATE_LIMITED'?'Limite temporário de publicações. Tente novamente em instantes.':'Não foi possível publicar. Tente novamente.')
    } finally { if(accountEpoch===identityVersion.current){publishPending.current=false;setBusy(false)} }
  }

  async function toggleLike(post: CommunityPost) {
    if (!supabase || !requireLogin() || !viewer.current) return
    const key='like:'+post.id,accountEpoch=identityVersion.current
    if(!beginAction(key))return
    try{
      const { data, error } = await supabase.rpc('toggle_post_like', { target_post: post.id })
      if(accountEpoch!==identityVersion.current)return
      if(error||typeof data!=='boolean'){setMessage(error?.message==='RATE_LIMITED'?'Muitas curtidas em pouco tempo. Tente novamente em instantes.':'Não foi possível registrar a curtida.');return}
      setPosts(current=>current.map(item=>item.id===post.id?{...item,liked:data,likes_count:Math.max(0,item.likes_count+(item.liked===data?0:data?1:-1))}:item))
    }finally{if(accountEpoch===identityVersion.current)endAction(key)}
  }

  async function vote(postId: string, optionId: string) {
    if (!supabase || !requireLogin() || !viewer.current) return
    const key='vote:'+postId,accountEpoch=identityVersion.current
    if(!beginAction(key))return
    try{
      const { error } = await supabase.rpc('vote_post_poll', { target_post: postId, target_option: optionId })
      if(accountEpoch!==identityVersion.current)return
      if(error){setMessage('Não foi possível votar.');return}
      await load(modeRef.current)
    }finally{if(accountEpoch===identityVersion.current)endAction(key)}
  }

  async function fetchComments(postId:string){
    if(!supabase)return
    const accountEpoch=identityVersion.current,feedVersion=loadVersion.current
    const { data,error } = await supabase.from('post_comments').select('id,user_id,body,created_at').eq('post_id',postId).eq('status','VISIBLE').order('created_at',{ascending:false}).limit(20)
    if(accountEpoch!==identityVersion.current||feedVersion!==loadVersion.current)return
    if(error){setMessage('Não foi possível carregar os comentários.');return}
    const rows=(data||[]) as Array<{id:string;user_id:string;body:string;created_at:string}>
    const ids=[...new Set(rows.map(row=>row.user_id))]
    const profiles=ids.length?(await supabase.from('profiles').select('id,username,display_name').in('id',ids)).data||[]:[]
    if(accountEpoch!==identityVersion.current||feedVersion!==loadVersion.current)return
    const map=new Map((profiles as Array<{id:string;username:string;display_name:string|null}>).map(p=>[p.id,p]))
    setComments(current=>({...current,[postId]:rows.map(row=>({...row,username:map.get(row.user_id)?.username||'usuario',display_name:map.get(row.user_id)?.display_name||map.get(row.user_id)?.username||'Usuário'}))}))
  }

  async function loadComments(postId:string){
    if(openComments===postId){setOpenComments(null);return}
    setOpenComments(postId)
    await fetchComments(postId)
  }

  async function saveComment(input: string, postId: string, onSuccess?: () => void) {
    if (!supabase || !user || viewer.current !== user.id) { requireLogin(); return false }
    const key='comment:'+postId,accountEpoch=identityVersion.current
    if (!input || input.length>10000 || !beginAction(key)) return false
    try{
      const { error } = await supabase.from('post_comments').insert({ post_id: postId, user_id: user.id, body: input })
      if(accountEpoch!==identityVersion.current)return false
      if(error){
        setMessage(error.message==='RATE_LIMITED'?'Muitos comentários em pouco tempo. Tente novamente em instantes.':'Não foi possível comentar.')
        return false
      }
      onSuccess?.()
      setPosts(current=>current.map(post=>post.id===postId?{...post,comments_count:post.comments_count+1}:post))
      await fetchComments(postId)
      return accountEpoch===identityVersion.current
    }catch{
      if(accountEpoch===identityVersion.current)setMessage('Não foi possível confirmar o comentário. Atualize antes de tentar de novo.')
      return false
    }finally{if(accountEpoch===identityVersion.current)endAction(key)}
  }

  function sendMascotSticker(body: string, postId: string) {
    if (!MASCOT_STICKERS_ENABLED || !parseMascotSticker(body)) return Promise.resolve(false)
    return saveComment(body,postId)
  }

  const totalVotes = (post: CommunityPost) => post.poll_options.reduce((sum, option) => sum + option.votes, 0)

  return (
    <>
      <NovaHeader title="Posts" onIdentity={setHeaderIdentity} />
      <main className="community-page nova-community-polish">
        <section className="community-head">
          <div><p className="eyebrow">{t("Comunidade")}</p><h1>{t("Posts do Archive Nova")}</h1><p>{t("Atualizações, bastidores, enquetes e conversas entre leitores e escritores.")}</p></div>
          <Link prefetch={false} className="secondary-button" href="/feed">{t("Ver histórias recomendadas")}</Link>
        </section>

        {user ? <form className="post-composer" onSubmit={publish}>
          <div className="post-composer-avatar" aria-hidden="true">{(headerIdentity?.userId === user.id ? headerIdentity.name : 'U').slice(0, 1).toUpperCase()}</div>
          <div className="post-composer-main">
            <label className="nova-post-composer-label" htmlFor="nova-community-post-text">{t("Nova publicação")}</label>
            <textarea id="nova-community-post-text" aria-label={t("Texto da publicação")} disabled={busy} value={body} onChange={(event) => setBody(event.target.value)} maxLength={12000} rows={3} placeholder={t("Compartilhe uma atualização com a comunidade…")} />
            {previews.length ? <div className={`post-preview-grid count-${previews.length}`}>{previews.map((url) => <img key={url} src={url} alt={t("Prévia da imagem do post")} decoding="async" />)}</div> : null}
            {pollOpen ? <div className="post-poll-editor"><input aria-label={t("Pergunta da enquete")} disabled={busy} value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} maxLength={300} placeholder={t("Pergunta da enquete")} />{pollOptions.map((option, index) => <div key={index}><input aria-label={t("Opção")+" "+(index+1)} disabled={busy} value={option} onChange={(event) => setPollOptions((items) => items.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={180} placeholder={t("Opção")+" "+(index+1)} />{pollOptions.length > 2 ? <button type="button" aria-label={t("Remover opção")+" "+(index+1)} onClick={() => setPollOptions((items) => items.filter((_, itemIndex) => itemIndex !== index))}><NovaIcon name="close" size={15} /></button> : null}</div>)}{pollOptions.length < 8 ? <button type="button" className="text-button" onClick={() => setPollOptions((items) => [...items, ''])}><NovaIcon name="plus" size={15} />{' '}{t("Adicionar opção")}</button> : null}</div> : null}
            <div className="post-composer-footer">
              <div><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={chooseImages} /><button type="button" disabled={busy} onClick={() => fileInput.current?.click()}><NovaIcon name="image" size={16} />{' '}{t("Imagem")}</button><button type="button" disabled={busy} className={pollOpen ? 'active' : ''} aria-pressed={pollOpen} onClick={() => setPollOpen((value) => !value)}><NovaIcon name="poll" size={16} />{' '}{t("Enquete")}</button><select aria-label={t("Visibilidade da publicação")} disabled={busy} value={visibility} onChange={(event) => setVisibility(event.target.value as 'PUBLIC' | 'FOLLOWERS')}><option value="PUBLIC">{t("Público")}</option><option value="FOLLOWERS">{t("Seguidores")}</option></select></div>{visibility==='FOLLOWERS'&&!PRIVATE_MEDIA&&files.length>0?<p role="status">{t("Imagens para seguidores só serão liberadas quando o armazenamento privado estiver ativo.")}</p>:null}
              <div><small>{body.length}/12000</small><button className="primary-button" disabled={busy}>{busy ? t("Publicando…") : t("Publicar")}</button></div>
            </div>
          </div>
        </form> : <div className="post-login-card"><span>✦</span><div><strong>{t("Participe da comunidade")}</strong><p>{t("Entre para publicar atualizações, votar em enquetes e comentar.")}</p></div><Link prefetch={false} className="primary-button" href={`/explore?auth=login&return=${encodeURIComponent('/posts')}`}>{t("Entrar")}</Link></div>}

        <div className="nova-community-toolbar"><div><p className="eyebrow">{t("Conversas do arquivo")}</p><h2>{t("Publicações da comunidade")}</h2></div><div className="community-tabs" role="group" aria-label={t("Ordenar publicações")}>
          {([['RECOMMENDED','Para você'],['FOLLOWING','Seguindo'],['RECENT','Recentes']] as const).map(([value,label]) => <button key={value} className={mode === value ? 'active' : ''} aria-pressed={mode===value} onClick={() => setMode(value)}>{t(label)}</button>)}
        </div></div>

        {message ? <div className="community-message" role="status">{translateKnownMessage(message)}</div> : null}
        {loading ? <div className="community-loading"><span /><p>{t("Carregando posts…")}</p></div> : null}

        {!loading && posts.length ? <section className="post-feed">{posts.map((post) => {
          const votes = totalVotes(post)
          return <article className="community-post" id={post.id} key={post.id}>
            <header><Link prefetch={false} className="post-avatar" href={`/users/${encodeURIComponent(post.author_username)}`}>{post.author_display_name.slice(0,1).toUpperCase()}</Link><div><Link prefetch={false} href={`/users/${encodeURIComponent(post.author_username)}`}><strong>{post.author_display_name}</strong></Link><span>@{post.author_username} · {postDate(post.created_at,locale)}</span></div>{post.visibility === 'FOLLOWERS' ? <small>{t("Seguidores")}</small> : null}</header>
            {post.body ? <div className="post-body">{post.body}</div> : null}
            {filterPostMediaUrls(post.image_urls).length ? <div className={`post-image-grid count-${filterPostMediaUrls(post.image_urls).length}`}>{filterPostMediaUrls(post.image_urls).map((url, index) => <a href={url} target="_blank" rel="noopener noreferrer" key={url}><img src={url} alt={t("Imagem do post")+" "+(index+1)} loading="lazy" decoding="async" referrerPolicy="no-referrer" /></a>)}</div> : null}
            {post.poll_question ? <div className="post-poll"><strong>{post.poll_question}</strong><div>{post.poll_options.map((option) => { const percent = votes ? Math.round(option.votes / votes * 100) : 0; const selected = post.viewer_poll_option === option.id; return <button key={option.id} className={selected ? 'selected' : ''} onClick={() => void vote(post.id, option.id)} disabled={!user||pendingKeys.includes('vote:'+post.id)} aria-pressed={selected}><span className="poll-fill" style={{ width: `${percent}%` }} /><span>{option.text}</span><b>{post.viewer_poll_option ? `${percent}%` : ''}</b></button> })}</div><small>{votes} {votes===1?t("voto"):t("votos")}{!user?" · "+t("entre para votar"):""}</small></div> : null}
            <footer className="post-actions"><button className={post.liked ? 'active' : ''} aria-label={t("Curtir publicação")+" "+post.likes_count} aria-pressed={post.liked} disabled={pendingKeys.includes('like:'+post.id)} onClick={() => void toggleLike(post)}><NovaIcon name="heart" size={17} /> <span>{post.likes_count}</span></button><button aria-label={t("Comentários da publicação")+" "+post.comments_count} aria-expanded={openComments===post.id} onClick={() => void loadComments(post.id)}><NovaIcon name="comment" size={17} /> <span>{post.comments_count}</span></button><button onClick={async()=>{try{if(!navigator.clipboard)throw new Error('clipboard');await navigator.clipboard.writeText(`${window.location.origin}/posts#${post.id}`);setMessage('Link do post copiado.')}catch{setMessage('Não foi possível copiar o link.')}}}><NovaIcon name="share" size={16} />{' '}{t("Compartilhar")}</button></footer>
            {openComments === post.id ? <section className="post-comments-panel">{post.comments_enabled ? <CommunityCommentComposer key={(user?.id||'guest')+':'+post.id} authenticated={Boolean(user)} disabled={pendingKeys.includes('comment:'+post.id)} sendText={(body,onSuccess)=>saveComment(body,post.id,onSuccess)} sendSticker={body=>sendMascotSticker(body,post.id)}/> : <p>{t("Comentários desativados.")}</p>}<div>{(comments[post.id] || []).map((comment) => <article key={comment.id}><Link prefetch={false} href={`/users/${encodeURIComponent(comment.username)}`}>{comment.display_name}</Link><MascotCommentBody body={comment.body}/><small>{postDate(comment.created_at,locale)}</small></article>)}</div></section> : null}
          </article>
        })}</section> : null}

        {!loading && !posts.length ? <div className="studio-empty large"><span><NovaIcon name="posts" size={30} /></span><h2>{t("Nenhum post por aqui ainda")}</h2><p>{t("Quando a comunidade publicar novidades, elas aparecerão aqui.")}</p></div> : null}
      </main>
    </>
  )
}
