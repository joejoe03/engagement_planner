interface OrnamentProps {
  /** "both": a sprig on each side of the rings. "start": one sprig, then the rings. */
  sides?: 'both' | 'start'
  className?: string
}

const LEAVES = [
  { x: 13, y: 7.5, angle: -38 },
  { x: 25, y: 14.5, angle: 38 },
  { x: 37, y: 7.5, angle: -38 },
  { x: 49, y: 14.5, angle: 38 },
]

function Sprig({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg
      className={mirrored ? 'ornament__sprig ornament__sprig--mirrored' : 'ornament__sprig'}
      width="66"
      height="22"
      viewBox="0 0 66 22"
      fill="none"
      aria-hidden="true"
    >
      <path className="ornament__stem" d="M2 12 Q 30 8 58 11" strokeWidth="1.4" strokeLinecap="round" />
      {LEAVES.map((leaf) => (
        <ellipse
          key={leaf.x}
          className="ornament__leaf"
          cx={leaf.x}
          cy={leaf.y}
          rx="6"
          ry="2.6"
          transform={`rotate(${leaf.angle} ${leaf.x} ${leaf.y})`}
        />
      ))}
      <ellipse className="ornament__leaf" cx="62" cy="11" rx="5.5" ry="2.4" />
    </svg>
  )
}

/** Decoration only (two olive sprigs and two interlocking rings), hidden from screen readers. */
export function Ornament({ sides = 'both', className }: OrnamentProps) {
  return (
    <div className={className ? `ornament ${className}` : 'ornament'} aria-hidden="true">
      <Sprig />
      <svg width="30" height="18" viewBox="0 0 30 18" fill="none">
        <circle className="ornament__ring" cx="10" cy="9" r="7" strokeWidth="1.6" />
        <circle className="ornament__ring" cx="20" cy="9" r="7" strokeWidth="1.6" />
      </svg>
      {sides === 'both' && <Sprig mirrored />}
    </div>
  )
}
