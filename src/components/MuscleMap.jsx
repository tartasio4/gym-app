import { BASE_PATHS, COLORS, VIEW, layers } from '../muscleMap'

const MIRROR = `translate(${VIEW.w} 0) scale(-1 1)`

function Body({ view, primary, secondary }) {
  const ls = layers(view, primary, secondary)
  // los músculos activos se dibujan encima de los apagados
  const sorted = [...ls.filter((l) => !l.on), ...ls.filter((l) => l.on)]
  return (
    <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} className="mm-body" role="img" aria-label={view === 'front' ? 'Vista frontal' : 'Vista trasera'}>
      <ellipse cx="100" cy="30" rx="16" ry="20" fill={COLORS.base} stroke={COLORS.line} strokeWidth="1.5" />
      <rect x="92" y="46" width="16" height="16" rx="4" fill={COLORS.base} />
      {[false, true].map((m) => (
        <g key={m ? 'l' : 'r'} transform={m ? MIRROR : undefined}>
          {BASE_PATHS.map((d, i) => <path key={i} d={d} fill={COLORS.base} stroke={COLORS.line} strokeWidth="1.5" strokeLinejoin="round" />)}
          {sorted.map((l, i) => <path key={l.k + i} d={l.d} fill={l.color} stroke={COLORS.line} strokeWidth="1" strokeLinejoin="round" />)}
        </g>
      ))}
    </svg>
  )
}

// Muestra qué músculos trabaja un ejercicio: principales (naranja) y secundarios (ocre)
export default function MuscleMap({ ex }) {
  if (!ex) return null
  const primary = ex.primary_muscles || [], secondary = ex.secondary_muscles || []
  return (
    <div className="mm">
      <div className="mm-views"><Body view="front" primary={primary} secondary={secondary} /><Body view="back" primary={primary} secondary={secondary} /></div>
      <div className="mm-legend small muted">
        <span><i style={{ background: COLORS.primary }} /> Principales</span>
        <span><i style={{ background: COLORS.secondary }} /> Secundarios</span>
      </div>
    </div>
  )
}
