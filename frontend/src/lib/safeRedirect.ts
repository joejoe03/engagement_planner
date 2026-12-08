/**
 * Validate a post-login redirect target taken from the URL (?next=...).
 *
 * Only in-app paths are accepted. Anything that could leave the site
 * ("//evil.com", "https://evil.com", "/\evil.com", control characters) falls
 * back to the default, which prevents open-redirect attacks.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next) return fallback
  if (!next.startsWith('/') || next.startsWith('//')) return fallback
  if (next.includes('\\')) return fallback
  for (let i = 0; i < next.length; i++) {
    const code = next.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return fallback
  }
  return next
}
