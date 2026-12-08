import type { ReactNode } from 'react'

export type BadgeVariant = 'primary' | 'success' | 'warning' | 'danger' | 'muted'

export function Badge({ variant, children }: { variant?: BadgeVariant; children: ReactNode }) {
  return <span className={`badge ${variant ? `badge--${variant}` : ''}`.trim()}>{children}</span>
}
