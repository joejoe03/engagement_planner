import type { ReactNode } from 'react'

export function Badge({ variant, children }: { variant?: 'primary' | 'success'; children: ReactNode }) {
  return <span className={`badge ${variant ? `badge--${variant}` : ''}`.trim()}>{children}</span>
}
