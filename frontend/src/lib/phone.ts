/** "+447700900123" -> "•• •••• 0123": shows enough to recognise, hides the rest. */
export function maskPhone(phone: string): string {
  if (!phone) return 'No phone'
  return `•• •••• ${phone.slice(-4)}`
}

export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
  return letters.join('') || '?'
}
