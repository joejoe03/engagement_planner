/**
 * Date helpers for an event's own timezone.
 *
 * The API stores times in UTC plus the event's IANA timezone name. People type and
 * read times in the EVENT's timezone ("18:00 in London"), not the browser's, so
 * these helpers convert between that wall-clock time and UTC. They use only the
 * built-in Intl API (no date library).
 */

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

type Parts = Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>

function zonedParts(date: Date, timeZone: string): Parts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts: Parts = {
    year: 0,
    month: 0,
    day: 0,
    hour: 0,
    minute: 0,
    second: 0,
  }
  for (const part of formatter.formatToParts(date)) {
    if (part.type in parts) parts[part.type as keyof Parts] = Number(part.value)
  }
  return parts
}

/** How far ahead of UTC the timezone is at this instant, in milliseconds. */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone)
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wallAsUtc - Math.floor(date.getTime() / 1000) * 1000
}

/** "2027-03-20T18:00" typed in `timeZone`  ->  "2027-03-20T18:00:00.000Z". */
export function zonedLocalToUtcIso(local: string, timeZone: string): string {
  const match = LOCAL_PATTERN.exec(local)
  if (!match) throw new Error('Enter a valid date and time.')
  const [, year, month, day, hour, minute] = match.map(Number) as [number, number, number, number, number, number]

  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute)
  let utc = wallAsUtc - offsetMs(new Date(wallAsUtc), timeZone)
  // Near a daylight-saving change the first guess can be off by an hour: refine once.
  utc = wallAsUtc - offsetMs(new Date(utc), timeZone)
  return new Date(utc).toISOString()
}

/** "2027-03-20T18:00:00Z"  ->  "2027-03-20T18:00" as seen in `timeZone` (for <input type=datetime-local>). */
export function utcIsoToZonedLocal(iso: string, timeZone: string): string {
  const p = zonedParts(new Date(iso), timeZone)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`
}

/** Human readable date and time in the event's timezone. */
export function formatEventDateTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** Just the day, e.g. "20 March 2027", in the event's timezone. */
export function formatEventDay(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      dateStyle: 'long',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** "Saturday, 20 March 2027" in the event's timezone. */
export function formatEventDate(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      dateStyle: 'full',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** "6:00 pm" in the event's timezone. */
export function formatEventTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** "20 Nov 2026, 14:05" in the viewer's own timezone (for logs). */
export function formatWhen(iso: string | null): string {
  if (!iso) return '–'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))
}

/** "2 minutes ago", "yesterday". Older than a week falls back to the date. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86400],
  ]
  if (Math.abs(seconds) < 60) return rtf.format(0, 'second')
  if (Math.abs(seconds) >= 7 * 86400) return formatWhen(iso)
  for (let i = steps.length - 1; i >= 0; i--) {
    const [unit, size] = steps[i] as [Intl.RelativeTimeFormatUnit, number]
    if (Math.abs(seconds) >= size) return rtf.format(Math.trunc(seconds / size), unit)
  }
  return formatWhen(iso)
}
