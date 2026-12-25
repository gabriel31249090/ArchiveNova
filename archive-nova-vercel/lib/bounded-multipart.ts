// Request body cap is enforced on the actual stream, not the optional Content-Length.
export class MultipartError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export function validateMultipartHeaders(request: Request, maxBytes: number) {
  const type = request.headers.get('content-type') || ''
  if (!/^multipart\/form-data\s*;/i.test(type) || !/;\s*boundary\s*=/i.test(type)) {
    throw new MultipartError(415, 'Envie um arquivo usando o formulário de importação.')
  }
  const header = request.headers.get('content-length')
  if (header !== null) {
    if (!/^\d+$/.test(header) || !Number.isSafeInteger(Number(header))) throw new MultipartError(400, 'Requisição inválida.')
    if (Number(header) > maxBytes) throw new MultipartError(413, 'A requisição excede o limite permitido.')
  }
  return type
}

export async function readBoundedMultipart(request: Request, maxBytes: number) {
  const contentType = validateMultipartHeaders(request, maxBytes)
  const reader = request.body?.getReader()
  if (!reader) throw new MultipartError(400, 'Nenhum arquivo foi enviado.')
  let size = 0
  let bodyFailure: MultipartError | undefined
  let finished = false
  // The native multipart parser already buffers its result. Do not also keep
  // every network chunk and make a second full-size contiguous body first.
  const bounded = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) { finished = true; controller.close(); return }
        size += value.byteLength
        if (size > maxBytes) {
          bodyFailure = new MultipartError(413, 'A requisição excede o limite permitido.')
          await reader.cancel().catch(() => undefined)
          finished = true
          controller.error(bodyFailure)
          return
        }
        controller.enqueue(value)
      } catch {
        bodyFailure ??= new MultipartError(400, 'Não foi possível receber o arquivo.')
        controller.error(bodyFailure)
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined)
      finished = true
    },
  }, { highWaterMark: 0 })
  try {
    return await new Response(bounded, {headers:{'Content-Type':contentType}}).formData()
  } catch {
    // Native formData() may wrap stream errors, so preserve the precise cause.
    throw bodyFailure ?? new MultipartError(400, 'O formulário de importação é inválido.')
  } finally {
    if (!finished) await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
