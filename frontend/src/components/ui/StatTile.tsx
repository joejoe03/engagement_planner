interface StatTileProps {
  label: string
  value: number | string
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'muted'
}

export function StatTile({ label, value, tone = 'default' }: StatTileProps) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      <div className={`stat__value stat__value--${tone}`}>{value}</div>
    </div>
  )
}
