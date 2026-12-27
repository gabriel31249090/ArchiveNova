'use client'

import {WriterImageInsert} from './writer-image-insert'
import { sanitizeStoryHtml } from '@/lib/safe-story-html'

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import {useUiLocale} from '@/components/shared/ui-locale'
import { EditorContent, useEditor } from '@tiptap/react'
import { createArchiveEditorExtensions, FONT_OPTIONS, FONT_SIZE_OPTIONS } from '@/components/editor/editor-extensions'

type TiptapEditor = NonNullable<ReturnType<typeof useEditor>>

function normalizeEditorValue(value: string) {
  if (!value.trim()) return '<p></p>'
  if (/<\/?(?:p|h[1-3]|ul|ol|li|blockquote|strong|em|u|s|hr|br|span|mark|a|table|sup|sub|div|figure|img|figcaption)\b/i.test(value)) return sanitizeStoryHtml(value)
  const escaped = value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
  return escaped.split(/\n{2,}/u).map((block) => `<p>${block.replaceAll('\n', '<br>')}</p>`).join('')
}

function RichButton({ editor, name, label, title, action }: { editor: TiptapEditor | null; name?: string; label: string; title: string; action: () => void }) {
  const active=name?Boolean(editor?.isActive(name)):undefined
  return <button type="button" title={title} aria-label={`${title} ${label}`} aria-pressed={active} className={active ? 'active' : ''} disabled={!editor} onClick={action}>{label}</button>
}

export function RichTextField({
  value,
  onChange,
  placeholder,
  minHeight = 320,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  minHeight?: number
}) {
  const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const [moreOpen, setMoreOpen] = useState(false)
  const moreId=useId(),moreButton=useRef<HTMLButtonElement>(null)
  const placeholderText=placeholder??tr('Escreva…','Write…')
  const placeholderRef=useRef(placeholderText);placeholderRef.current=placeholderText
  // The extension reads the latest placeholder without rebuilding the editor,
  // resetting its history or changing the author's manuscript.
  const extensions = useMemo(() => createArchiveEditorExtensions(()=>placeholderRef.current), [])

  const editor = useEditor({
    extensions,
    content: normalizeEditorValue(value),
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: 'manage-rich-content story-editor-pro', spellcheck: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': tr('Texto formatado','Rich text') } },
    onUpdate: ({ editor: currentEditor }: { editor: TiptapEditor }) => onChange(currentEditor.getHTML()),
  })

  useEffect(() => {
    if (!editor) return
    const next = normalizeEditorValue(value)
    if (editor.getHTML() !== next) editor.commands.setContent(next, { emitUpdate: false })
  }, [editor, value])

  useEffect(()=>{if(!editor||editor.isDestroyed)return;editor.view.dom.setAttribute('aria-label',locale==='en'?'Rich text':'Texto formatado');editor.view.dispatch(editor.state.tr.setMeta('addToHistory',false))},[editor,locale,placeholderText])

  const setLink = () => {
    if (!editor) return
    const current = String(editor.getAttributes('link').href || '')
    const href = window.prompt(tr('Cole o endereço do link:','Paste the link address:'), current || 'https://')
    if (href === null) return
    if (!href.trim()) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: href.trim() }).run()
  }

  return (
    <div className="manage-rich-editor manage-rich-editor-v5" style={{ '--manage-editor-min-height': `${minHeight}px` } as CSSProperties}>
      <div className="manage-rich-toolbar manage-rich-toolbar-v5" role="group" aria-label={tr("Formatação do capítulo","Chapter formatting")}>
        <select aria-label={tr("Fonte","Font")} disabled={!editor} onChange={(event) => event.target.value ? editor?.chain().focus().setFontFamily(event.target.value).run() : editor?.chain().focus().unsetFontFamily().run()}>
          <option value="">{tr("Fonte","Font")}</option>
          {FONT_OPTIONS.map((font) => <option key={font.label} value={font.value}>{locale==='en'?({Literária:'Literary',Clássica:'Classic',Moderna:'Modern',Monoespaçada:'Monospace'} as Record<string,string>)[font.label]||font.label:font.label}</option>)}
        </select>
        <select aria-label={tr("Tamanho da fonte","Font size")} disabled={!editor} defaultValue="16px" onChange={(event) => editor?.chain().focus().setFontSize(event.target.value).run()}>
          {FONT_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size.replace('px', '')}</option>)}
        </select>
        <WriterImageInsert editor={editor} language={locale}/><RichButton editor={editor} name="bold" label="B" title={tr('Negrito','Bold')} action={() => editor?.chain().focus().toggleBold().run()} />
        <RichButton editor={editor} name="italic" label="I" title={tr('Itálico','Italic')} action={() => editor?.chain().focus().toggleItalic().run()} />
        <RichButton editor={editor} name="underline" label="U" title={tr('Sublinhado','Underline')} action={() => editor?.chain().focus().toggleUnderline().run()} />
        <button ref={moreButton} className={moreOpen ? 'active' : ''} type="button" onClick={() => setMoreOpen((current) => !current)} aria-label={tr("Mais formatações","More formatting")} aria-expanded={moreOpen} aria-controls={moreId}>•••</button>

        <div id={moreId} className="manage-rich-more" hidden={!moreOpen} role="group" aria-label={tr("Formatação adicional","Additional formatting")} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setMoreOpen(false);moreButton.current?.focus()}}}>
          <RichButton editor={editor} name="strike" label="S" title={tr('Tachado','Strikethrough')} action={() => editor?.chain().focus().toggleStrike().run()} />
          <RichButton editor={editor} name="subscript" label="x₂" title={tr('Subscrito','Subscript')} action={() => editor?.chain().focus().toggleSubscript().run()} />
          <RichButton editor={editor} name="superscript" label="x²" title={tr('Sobrescrito','Superscript')} action={() => editor?.chain().focus().toggleSuperscript().run()} />
          <RichButton editor={editor} label="H2" title={tr('Título 2','Heading 2')} action={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} />
          <RichButton editor={editor} name="bulletList" label="•" title={tr('Lista','Bullet list')} action={() => editor?.chain().focus().toggleBulletList().run()} />
          <RichButton editor={editor} name="orderedList" label="1." title={tr('Lista numerada','Numbered list')} action={() => editor?.chain().focus().toggleOrderedList().run()} />
          <RichButton editor={editor} name="blockquote" label="❝" title={tr('Citação','Blockquote')} action={() => editor?.chain().focus().toggleBlockquote().run()} />
          <RichButton editor={editor} label="↗" title={tr('Link','Link')} action={setLink} />
          <RichButton editor={editor} label="▦" title={tr('Tabela','Table')} action={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
          <RichButton editor={editor} label="⌁" title={tr('Quebra de página','Page break')} action={() => editor?.chain().focus().insertContent({ type: 'pageBreak' }).run()} />
          <RichButton editor={editor} label="↶" title={tr('Desfazer','Undo')} action={() => editor?.chain().focus().undo().run()} />
          <RichButton editor={editor} label="↷" title={tr('Refazer','Redo')} action={() => editor?.chain().focus().redo().run()} />
        </div>
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}
