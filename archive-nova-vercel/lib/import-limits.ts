// Keep a conservative margin under Vercel's default 4.5 MB body limits,
// including multipart headers and JSON response framing.
export const MAX_IMPORT_FILE_BYTES = 4 * 1024 * 1024
export const MAX_IMPORT_REQUEST_BYTES = 4_400_000
export const MAX_IMPORT_RESPONSE_BYTES = 4_400_000
export const IMPORT_FILE_LIMIT_MESSAGE = 'O arquivo excede o limite de 4 MB. Divida o documento em partes menores.'
