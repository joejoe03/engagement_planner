import { useEffect, useState } from 'react'
import { applyTheme, currentTheme, savedTheme, systemTheme, type Theme } from '@/lib/theme'

interface ThemeToggleProps {
  /** Float in the top-right corner (screens that have no menu: sign-in and guest pages). */
  floating?: boolean
}

/** One button that switches between the light and the dark theme, and remembers the choice. */
export function ThemeToggle({ floating = false }: ThemeToggleProps) {
  const [theme, setTheme] = useState<Theme>(currentTheme)

  // With no saved choice the page follows the system setting, so follow it here too.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (!savedTheme()) setTheme(systemTheme())
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} theme`

  function toggle() {
    applyTheme(next)
    setTheme(next)
  }

  const button = (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  )
  return floating ? <div className="theme-toggle-float">{button}</div> : button
}

// The icon shows what you will switch to: a sun in the dark theme, a moon in the light one.
function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </svg>
  )
}
