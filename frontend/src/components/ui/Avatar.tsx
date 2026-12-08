import { initials } from '@/lib/phone'

/** Round badge with a person's initials. Decorative: the name is always next to it. */
export function Avatar({ name, tone = 'green' }: { name: string; tone?: 'green' | 'sand' }) {
  return (
    <span className={`avatar avatar--${tone}`} aria-hidden="true">
      {initials(name)}
    </span>
  )
}
