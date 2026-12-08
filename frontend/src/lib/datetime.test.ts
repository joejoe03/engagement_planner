import { formatEventDateTime, utcIsoToZonedLocal, zonedLocalToUtcIso } from './datetime'

describe('zonedLocalToUtcIso', () => {
  it('converts winter time in London (UTC+0)', () => {
    expect(zonedLocalToUtcIso('2027-03-20T18:00', 'Europe/London')).toBe('2027-03-20T18:00:00.000Z')
  })

  it('converts summer time in London (UTC+1)', () => {
    expect(zonedLocalToUtcIso('2027-07-01T18:00', 'Europe/London')).toBe('2027-07-01T17:00:00.000Z')
  })

  it('converts New York summer time (UTC-4)', () => {
    expect(zonedLocalToUtcIso('2027-07-01T12:00', 'America/New_York')).toBe('2027-07-01T16:00:00.000Z')
  })

  it('converts a zone ahead of UTC (Cairo, UTC+2 in winter)', () => {
    expect(zonedLocalToUtcIso('2027-01-15T20:30', 'Africa/Cairo')).toBe('2027-01-15T18:30:00.000Z')
  })

  it('handles UTC', () => {
    expect(zonedLocalToUtcIso('2027-03-20T18:00', 'UTC')).toBe('2027-03-20T18:00:00.000Z')
  })

  it('rejects malformed input', () => {
    expect(() => zonedLocalToUtcIso('', 'UTC')).toThrow()
    expect(() => zonedLocalToUtcIso('20/03/2027 18:00', 'UTC')).toThrow()
  })
})

describe('utcIsoToZonedLocal', () => {
  it('is the inverse of zonedLocalToUtcIso', () => {
    for (const [local, zone] of [
      ['2027-03-20T18:00', 'Europe/London'],
      ['2027-07-01T18:00', 'Europe/London'],
      ['2027-07-01T12:00', 'America/New_York'],
      ['2027-12-31T23:30', 'Asia/Tokyo'],
    ] as const) {
      expect(utcIsoToZonedLocal(zonedLocalToUtcIso(local, zone), zone)).toBe(local)
    }
  })
})

describe('formatEventDateTime', () => {
  it('formats in the event timezone', () => {
    const text = formatEventDateTime('2027-07-01T17:00:00Z', 'Europe/London')
    expect(text).toContain('2027')
    expect(text).toMatch(/6:00/) // 18:00 London time
  })

  it('does not throw on a bad timezone', () => {
    expect(formatEventDateTime('2027-07-01T17:00:00Z', 'Mars/Phobos')).toBe('2027-07-01T17:00:00Z')
  })
})
