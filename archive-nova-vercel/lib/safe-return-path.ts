/** Accept only a normalized same-origin relative browser destination. */
export function safeSameOriginPath(value: string | null, origin: string): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\u0000-\u001f\u007f\\]/.test(value)) return null
  try {
    const base = new URL(origin)
    const target = new URL(value, base.origin)
    if (target.origin !== base.origin || target.username || target.password) return null
    // URL normalizes dot segments: /../ // must not yield a protocol-relative redirect.
    if (!target.pathname.startsWith('/') || target.pathname.startsWith('//')) return null
    // Also reject ambiguous encoded path separators/control characters (not query content).
    if (/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(target.pathname)) return null
    const normalized = target.pathname + target.search + target.hash
    return normalized.startsWith('/') && !normalized.startsWith('//') ? normalized : null
  } catch {
    return null
  }
}
