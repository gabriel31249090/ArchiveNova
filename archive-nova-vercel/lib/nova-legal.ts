import 'server-only'
import { QA_SIGNUP_VERSION } from './qa-preview-config'

export function configuredLegalVersion(env: NodeJS.ProcessEnv = process.env) {
  const version = env.NOVA_LEGAL_VERSION
  return env.NOVA_LEGAL_APPROVED === 'true' && version && version !== QA_SIGNUP_VERSION && /^[A-Za-z0-9._-]{1,64}$/.test(version) ? version : null
}

export function reacceptanceVersion(env: NodeJS.ProcessEnv = process.env) {
  return env.NOVA_LEGAL_REACCEPT_ENABLED === 'true' && env.NOVA_LEGAL_DRAFT_PREVIEW !== 'true'
    ? configuredLegalVersion(env) : null
}
