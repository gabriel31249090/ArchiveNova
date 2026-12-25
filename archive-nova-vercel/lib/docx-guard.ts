import type { ZipFile } from 'yauzl'

const MAX_ENTRIES = 1000
const MAX_ENTRY_BYTES = 8 * 1024 * 1024
const MAX_INFLATED_BYTES = 32 * 1024 * 1024

export class InvalidDocx extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function verifyDocxArchive(bytes: Buffer) {
  const { fromBufferPromise } = await import('yauzl')
  let archive: ZipFile | undefined
  const names = new Set<string>()
  let total = 0
  try {
    archive = await fromBufferPromise(bytes, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true })
    if (archive.entryCount > MAX_ENTRIES) throw new InvalidDocx(413, 'O DOCX contém muitos arquivos internos.')
    for await (const entry of archive.eachEntry()) {
      if (names.has(entry.fileName) || entry.fileName.includes('\\') || entry.fileName.split('/').includes('..')
        || entry.fileName.startsWith('/') || entry.isEncrypted()) throw new InvalidDocx(415, 'O DOCX contém uma estrutura inválida.')
      names.add(entry.fileName)
      if (entry.uncompressedSize > MAX_ENTRY_BYTES || total + entry.uncompressedSize > MAX_INFLATED_BYTES) {
        throw new InvalidDocx(413, 'O DOCX convertido excede o limite de segurança.')
      }
      if (entry.fileName.endsWith('/')) continue
      // Stream validation enforces metadata vs actual decompressed size before Mammoth parses.
      const stream = await archive.openReadStreamPromise(entry)
      let actual = 0
      for await (const value of stream) {
        actual += Buffer.byteLength(value)
        total += Buffer.byteLength(value)
        if (actual > MAX_ENTRY_BYTES || total > MAX_INFLATED_BYTES) {
          stream.destroy()
          throw new InvalidDocx(413, 'O DOCX convertido excede o limite de segurança.')
        }
      }
      if (actual !== entry.uncompressedSize) throw new InvalidDocx(415, 'O DOCX contém uma estrutura inválida.')
    }
    if (!names.has('[Content_Types].xml') || !names.has('word/document.xml')) {
      throw new InvalidDocx(415, 'O arquivo não contém um documento DOCX válido.')
    }
  } catch (error) {
    if (error instanceof InvalidDocx) throw error
    throw new InvalidDocx(415, 'O arquivo DOCX está inválido ou corrompido.')
  } finally {
    archive?.close()
  }
}
