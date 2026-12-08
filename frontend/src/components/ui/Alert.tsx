import type { ReactNode } from 'react'

interface AlertProps {
  variant?: 'error' | 'info' | 'success'
  children: ReactNode
}

/** Messages are rendered as text children, so React escapes them. */
export function Alert({ variant = 'error', children }: AlertProps) {
  return (
    <div className={`alert alert--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  )
}
