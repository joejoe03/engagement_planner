/** Light / dark theme: the saved choice, the system setting, and applying it to the page. */

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark'
}

/** The theme the person chose earlier, if any. Storage can be blocked, so never trust it to work. */
export function savedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return isTheme(value) ? value : null
  } catch {
    return null
  }
}

export function systemTheme(): Theme {
  if (typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** The theme in use right now: the page's own setting, else the saved choice, else the system's. */
export function currentTheme(): Theme {
  const onPage = document.documentElement.getAttribute('data-theme')
  if (isTheme(onPage)) return onPage
  return savedTheme() ?? systemTheme()
}

/** Show a theme and remember it for next time. */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme)
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Not saved: the choice still applies until the page is closed.
  }
}
