import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  /** Small line above the title, e.g. the event name and date. */
  eyebrow?: string
  subtitle?: string
  actions?: ReactNode
}

export function PageHeader({ title, eyebrow, subtitle, actions }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="page-header__eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="inline-controls">{actions}</div>}
    </header>
  )
}
