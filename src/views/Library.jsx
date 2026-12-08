import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { CATEGORIES, MUSCLES, e1rm, fmtDate } from '../data'
import { ExerciseInfo, Thumb, muscles } from '../components/ui'

export default function Library({ param }) {
  const { exercises, exMap } = useStore()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [cat, setCat] = useState('')
  if (param && exMap[param]) return <Detail ex={exMap[param]} />
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const list = exercises.filter((e) => (!q || norm(e.name).includes(norm(q))) && (!muscle || e.primary_muscles.includes(muscle)) && (!cat || e.category === cat))
  return (
    <div className="page">
      <header className="top"><h1>Ejercicios</h1><span className="muted small">{list.length}</span></header>
      <div className="filters">
        <input placeholder="Buscar ejercicio…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
          <option value="">Todos los músculos</option>
          {Object.entries(MUSCLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas las categorías</option>
          {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="grid">
        {list.map((e) => (
          <button key={e.id} className="excard" onClick={() => go('ejercicios', e.id)}>
            <Thumb ex={e} />
            <b>{e.name}</b>
            <span className="muted small">{muscles(e.primary_muscles)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Detail({ ex }) {
  const { history } = useStore()
  // Progreso: mejor serie de cada sesión
  const points = history
    .map((s) => {
      const it = s.items.find((i) => i.exercise_id === ex.id)
      const sets = it?.sets.filter((x) => x.done) || []
      if (!sets.length) return null
      const best = sets.reduce((a, x) => (e1rm(+x.w, +x.r) > e1rm(+a.w, +a.r) ? x : a), sets[0])
      return { date: s.started_at, w: +best.w || 0, r: +best.r || 0, est: e1rm(+best.w, +best.r) }
    })
    .filter(Boolean)
    .reverse()
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => window.history.back()}><Icon n="back" /> Volver</button></header>
      <h1>{ex.name}</h1>
      <ExerciseInfo ex={ex} />
      {points.length > 0 && (
        <div className="card">
          <h3>Tu progreso</h3>
          {points.some((p) => p.w) && <Spark points={points.map((p) => p.est || p.w)} />}
          <table className="tbl">
            <thead><tr><th>Fecha</th><th>Mejor serie</th><th>1RM est.</th></tr></thead>
            <tbody>
              {[...points].reverse().slice(0, 10).map((p, i) => (
                <tr key={i}><td>{fmtDate(p.date)}</td><td>{p.w ? `${p.w} kg × ${p.r}` : `${p.r} reps`}</td><td>{p.est ? p.est + ' kg' : '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function Spark({ points, h = 70 }) {
  if (points.length < 2) return null
  const w = 300, min = Math.min(...points), max = Math.max(...points), rng = max - min || 1
  const xy = points.map((p, i) => [(i / (points.length - 1)) * (w - 10) + 5, h - 8 - ((p - min) / rng) * (h - 16)])
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="spark" preserveAspectRatio="none">
      <polyline points={xy.map((p) => p.join(',')).join(' ')} />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" />)}
    </svg>
  )
}
