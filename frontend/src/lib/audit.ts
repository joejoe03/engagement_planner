import type { AuditEntry } from '@/api/types'

/** Who did it, in words. */
export function actorLabel(entry: AuditEntry): string {
  if (entry.actor_kind === 'GUEST') return 'Guest (via link)'
  if (entry.actor_kind === 'SYSTEM') return 'System'
  return entry.actor_name || 'Unknown'
}

/** One line for lists: "Priya Menon: Status changed from ATTENDING to CANCELLED". */
export function entrySentence(entry: AuditEntry): string {
  const what = entry.detail || entry.action
  return entry.target_label ? `${entry.target_label}: ${what}` : what
}
