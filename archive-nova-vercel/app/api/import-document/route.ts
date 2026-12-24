import { NextResponse, type NextRequest } from 'next/server'
import { privateReply, sameOrigin } from '@/lib/nova-queue/request'
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_REQUEST_BYTES, MAX_IMPORT_RESPONSE_BYTES, IMPORT_FILE_LIMIT_MESSAGE } from '@/lib/import-limits'
import { MultipartError, readBoundedMultipart, validateMultipartHeaders } from '@/lib/bounded-multipart'
import { InvalidDocx, verifyDocxArchive } from '@/lib/docx-guard'
import sanitizeHtml from 'sanitize-html'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const maxDuration = 30

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function plainTextToHtml(value: string) {
  const normalized = value.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return '<p></p>'

  return normalized
    .split(/\n{2,}/u)
    .map((block) => `<p>${escapeHtml(block).replaceAll('\n', '<br>')}</p>`)
    .join('')
}

function markdownToHtml(value: string) {
  const lines = value.replace(/\r\n?/g, '\n').split('\n')
  const output: string[] = []
  let listType: 'ul' | 'ol' | null = null

  const closeList = () => {
    if (listType) output.push(`</${listType}>`)
    listType = null
  }

  const inline = (text: string) => escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/_(.+?)_/g, '<em>$1</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')

  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      closeList()
      continue
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      closeList()
      const level = heading[1].length
      output.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }

    const quote = line.match(/^>\s?(.+)$/)
    if (quote) {
      closeList()
      output.push(`<blockquote><p>${inline(quote[1])}</p></blockquote>`)
      continue
    }

    const bullet = line.match(/^[-*+]\s+(.+)$/)
    if (bullet) {
      if (listType !== 'ul') {
        closeList()
        listType = 'ul'
        output.push('<ul>')
      }
      output.push(`<li>${inline(bullet[1])}</li>`)
      continue
    }

    const numbered = line.match(/^\d+[.)]\s+(.+)$/)
    if (numbered) {
      if (listType !== 'ol') {
        closeList()
        listType = 'ol'
        output.push('<ol>')
      }
      output.push(`<li>${inline(numbered[1])}</li>`)
      continue
    }

    if (/^([-*_])\1\1+$/.test(line.trim())) {
      closeList()
      output.push('<hr>')
      continue
    }

    closeList()
    output.push(`<p>${inline(line)}</p>`)
  }

  closeList()
  return output.join('') || '<p></p>'
}

function rtfToText(value: string) {
  return value
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_match, code: string) => {
      const valueCode = Number(code)
      return String.fromCharCode(valueCode < 0 ? valueCode + 65536 : valueCode)
    })
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function sanitizeImportedHtml(value: string) {
  return sanitizeHtml(value, {
    allowedTags: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'mark', 'span',
      'sup', 'sub', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'hr',
      'code', 'pre', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      div: ['data-page-break', 'class'],
      p: ['style'],
      h1: ['style'],
      h2: ['style'],
      h3: ['style'],
      span: ['style'],
      mark: ['style', 'data-color'],
      table: ['class'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    allowedStyles: {
      '*': {
        'text-align': [/^(left|right|center|justify)$/],
        'text-indent': [/^\d+(?:\.\d+)?(?:px|em|rem|%)$/],
        'font-family': [/^[\w\s,"'\-]+$/],
        'font-size': [/^\d+(?:\.\d+)?(?:px|em|rem|%)$/],
        'line-height': [/^\d+(?:\.\d+)?$/],
        color: [/^#[0-9a-fA-F]{3,8}$/, /^rgba?\([^)]+\)$/],
        'background-color': [/^#[0-9a-fA-F]{3,8}$/, /^rgba?\([^)]+\)$/],
      },
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href'],
    transformTags: {
      a: (_tagName, attribs) => ({
        tagName: 'a',
        attribs: {
          ...attribs,
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
      }),
    },
  }) || '<p></p>'
}

function stripHtml(value: string) {
  return value
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-3]>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function detectTitle(html: string, fallbackName: string) {
  const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/i)?.[1]
  const headingText = heading ? stripHtml(heading) : ''
  if (headingText) return headingText.slice(0, 180)
  return fallbackName.replace(/\.[^.]+$/u, '').replace(/[_-]+/g, ' ').trim().slice(0, 180)
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return privateReply({ error: 'Origem da requisição inválida.' }, 403)
  try {
    validateMultipartHeaders(request, MAX_IMPORT_REQUEST_BYTES)

    const supabase = await createClient()
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user) {
      return privateReply({ error: 'Entre na sua conta para importar documentos.' }, 401)
    }

    const { error: rateError } = await supabase.rpc('writer_consume_import_rate_limit')
    if (rateError) {
      if (rateError.message.includes('RATE_LIMITED')) {
        return privateReply({ error: 'Muitas importações em pouco tempo. Tente novamente em alguns minutos.' }, 429, 600)
      }
      console.error('Falha no rate limit do importador.')
      return privateReply({ error: 'Não foi possível validar a importação agora.' }, 503)
    }

    const formData = await readBoundedMultipart(request, MAX_IMPORT_REQUEST_BYTES)
    const file = formData.get('file')
    if (formData.getAll('file').length !== 1 || Array.from(formData.keys()).some(key => key !== 'file')) {
      return privateReply({ error: 'Envie exatamente um arquivo.' }, 400)
    }

    if (!(file instanceof File)) {
      return privateReply({ error: 'Nenhum arquivo foi enviado.' }, 400)
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      return privateReply({ error: IMPORT_FILE_LIMIT_MESSAGE }, 413)
    }

    const extension = file.name.split('.').pop()?.toLowerCase() || ''
    if (file.size === 0) return privateReply({ error: 'O arquivo está vazio.' }, 400)
    const bytes = await file.arrayBuffer()
    const header = new Uint8Array(bytes,0,Math.min(bytes.byteLength,8))
    if (extension === 'docx' && !(header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04)) {
      return privateReply({ error: 'O arquivo não é um DOCX válido.' }, 415)
    }
    if (extension === 'pdf' && new TextDecoder().decode(header.slice(0,5)) !== '%PDF-') {
      return privateReply({ error: 'O arquivo não é um PDF válido.' }, 415)
    }
    const warnings: string[] = []
    let html = '<p></p>'

    if (extension === 'docx') {
      await verifyDocxArchive(Buffer.from(bytes))
      const mammoth = (await import('mammoth')).default
      const result = await mammoth.convertToHtml(
        { buffer: Buffer.from(bytes) },
        {
          // Images are discarded by the importer. Never call Mammoth's image reader,
          // which in this pinned version can resolve linked absolute files.
          convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
          styleMap: [
            "p[style-name='Title'] => h1:fresh",
            "p[style-name='Subtitle'] => h2:fresh",
          ],
        },
      )
      html = result.value
      warnings.push(...result.messages.map((message) => message.message).filter(Boolean))
    } else if (extension === 'pdf') {
      await import('pdf-parse/worker')
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: Buffer.from(bytes) })
      try {
        const info = await parser.getInfo({ parsePageInfo: false })
        if (info.total > 400) return privateReply({ error: 'O PDF contém mais de 400 páginas. Divida em partes menores.' }, 413)
        const result = await parser.getText()
        html = plainTextToHtml(result.text || '')
        warnings.push('PDFs são importados principalmente como texto; formatações visuais complexas podem não ser preservadas.')
      } finally {
        await parser.destroy()
      }
    } else if (extension === 'txt') {
      html = plainTextToHtml(new TextDecoder().decode(bytes))
    } else if (extension === 'md' || extension === 'markdown') {
      html = markdownToHtml(new TextDecoder().decode(bytes))
    } else if (extension === 'html' || extension === 'htm') {
      html = new TextDecoder().decode(bytes)
    } else if (extension === 'rtf') {
      const text = rtfToText(Buffer.from(bytes).toString('latin1'))
      html = plainTextToHtml(text)
      warnings.push('RTF é importado como texto limpo; parte da formatação pode ser simplificada.')
    } else if (extension === 'doc') {
      return privateReply({ error: 'O formato .DOC antigo não pode ser convertido com segurança no navegador. Abra o arquivo no Word/LibreOffice e salve como .DOCX.' }, 415)
    } else {
      return privateReply({ error: 'Formato não suportado. Use DOCX, PDF, TXT, Markdown, HTML ou RTF.' }, 415)
    }

    if (Buffer.byteLength(html,'utf8') > MAX_IMPORT_RESPONSE_BYTES) return privateReply({ error: 'O documento convertido é muito grande. Divida em partes menores.' }, 413)
    const sanitized = sanitizeImportedHtml(html)
    const text = stripHtml(sanitized)
    const words = text ? text.split(/\s+/u).filter(Boolean).length : 0

    const result = {
      name: file.name,
      title: detectTitle(sanitized, file.name),
      html: sanitized,
      preview: text.slice(0, 1600),
      words,
      characters: text.length,
      warnings: warnings.slice(0, 6),
    }
    const json = JSON.stringify(result)
    if (Buffer.byteLength(json,'utf8') > MAX_IMPORT_RESPONSE_BYTES) return privateReply({ error: 'O documento convertido é muito grande. Divida em partes menores.' }, 413)
    return new NextResponse(json, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof MultipartError || error instanceof InvalidDocx) return privateReply({ error: error.message }, error.status)
    console.error('Falha ao importar documento.')
    return privateReply({ error: 'Não foi possível processar esse documento.' }, 500)
  }
}
