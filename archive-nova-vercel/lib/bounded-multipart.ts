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
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        // Stop reading immediately even if the client omitted/falsified Content-Length.
        await reader.cancel().catch(()=>undefined)
        throw new MultipartError(413, 'A requisição excede o limite permitido.')
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof MultipartError) throw error
    throw new MultipartError(400, 'Não foi possível receber o arquivo.')
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength }
  try {
    return await new Response(bytes,{headers:{'Content-Type':contentType}}).formData()
  } catch {
    throw new MultipartError(400, 'O formulário de importação é inválido.')
  }
}
