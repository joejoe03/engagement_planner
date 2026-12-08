import { safeNextPath } from './safeRedirect'

describe('safeNextPath', () => {
  it('accepts in-app paths', () => {
    expect(safeNextPath('/events/123/team')).toBe('/events/123/team')
    expect(safeNextPath('/events?page=2')).toBe('/events?page=2')
  })

  it('falls back when missing', () => {
    expect(safeNextPath(null)).toBe('/')
    expect(safeNextPath(undefined)).toBe('/')
    expect(safeNextPath('')).toBe('/')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    'events/1',
    '/\t/evil.example',
    '/\nfoo',
  ])('rejects %j (open redirect)', (value) => {
    expect(safeNextPath(value)).toBe('/')
  })

  it('uses the given fallback', () => {
    expect(safeNextPath('//evil.example', '/home')).toBe('/home')
  })
})
