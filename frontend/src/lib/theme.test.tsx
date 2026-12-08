import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/ui'
import { applyTheme, currentTheme, savedTheme } from './theme'

function stubSystemTheme(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: dark && query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

describe('theme', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
  })

  it('follows the system setting until a choice is made', () => {
    stubSystemTheme(true)
    expect(currentTheme()).toBe('dark')
    stubSystemTheme(false)
    expect(currentTheme()).toBe('light')
  })

  it('remembers the choice and puts it on the page', () => {
    applyTheme('dark')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(savedTheme()).toBe('dark')
  })

  it('ignores a saved value it does not know', () => {
    window.localStorage.setItem('theme', 'neon')
    expect(savedTheme()).toBeNull()
  })

  it('still works when storage is blocked', () => {
    stubSystemTheme(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => applyTheme('dark')).not.toThrow()
    expect(currentTheme()).toBe('dark') // taken from the page, not from storage
    vi.restoreAllMocks()
  })
})

describe('ThemeToggle', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    window.localStorage.clear()
    stubSystemTheme(false)
  })

  it('switches from light to dark and back, and says what it will do', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('theme')).toBe('dark')

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(window.localStorage.getItem('theme')).toBe('light')
  })

  it('starts in dark when the system prefers it', () => {
    stubSystemTheme(true)
    render(<ThemeToggle />)
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument()
  })
})
