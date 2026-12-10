import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { MUSCLES, e1rm, fmtDate } from '../data'
import { CategoryOptions, CreateExerciseButton, ExerciseInfo, Thumb, catMatch, muscles, normName } from '../components/ui'
import ExerciseForm from '../components/ExerciseForm'

export default function Library({ param }) {
  const { exercises, exMap } = useStore()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [cat, setCat] = useState('')
  const [creating, setCreating] = useState(null)
  if (param && exMap[param]) return <Detail ex={exMap[param]} />
  const list = exercises.filter((e) => (!q || normName(e.name).includes(normName(q))) && (!muscle || e.primary_muscles.includes(muscle)) && catMatch(e, cat))
  return (
    <div className="page">
      <header className="top"><h1>Ejercicios <span className="muted small">{list.length}</span></h1><button className="btn primary" onClick={() => setCreating({ name: '' })}><Icon n="plus" /> Nuevo</button></header>
      {creating && <ExerciseForm initial={creating} onClose={() => setCreating(null)} onSaved={(ex) => { setCreating(null); go('ejercicios', ex.id) }} />}
      <div className="filters">
        <input placeholder="Buscar ejercicio…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
          <option value="">Todos los músculos</option>
          {Object.entries(MUSCLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value)}><CategoryOptions /></select>
      </div>
      <div className="grid">
        {list.map((e) => (
          <button key={e.id} className="excard" onClick={() => go('ejercicios', e.id)}>
            <Thumb ex={e} />
            <b>{e.name}</b>
            <span className="muted small">{muscles(e.primary_muscles)}</span>
            {e.created_by && <span className="tag mine">Tuyo</span>}
          </button>
        ))}
      </div>
      {(q || cat === 'mine' || !list.length) && <div className="list create-wrap"><CreateExerciseButton q={q} onClick={() => setCreating({ name: q.trim() })} /></div>}
    </div>
  )
}

function Detail({ ex }) {
  const { history, templates, userId, deleteExercise } = useStore()
  const [editing, setEditing] = useState(false)
  const mine = ex.created_by && ex.created_by === userId
  const remove = () => {
    const inT = templates.filter((t) => t.items.some((i) => i.exercise_id === ex.id)).length
    const inH = history.filter((s) => s.items.some((i) => i.exercise_id === ex.id)).length
    const extra = inT || inH ? `\n\nAparece en ${inT} rutina${inT === 1 ? '' : 's'} y ${inH} sesión${inH === 1 ? '' : 'es'} del historial: ahí se verá sin nombre.` : ''
    if (!confirm(`¿Borrar «${ex.name}» de tu biblioteca?${extra}`)) return
    deleteExercise(ex.id); go('ejercicios')
  }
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
      {mine && (
        <div className="row gap">
          <button className="btn small" onClick={() => setEditing(true)}><Icon n="note" /> Editar</button>
          <button className="btn small danger" onClick={remove}><Icon n="trash" /> Borrar</button>
        </div>
      )}
      {editing && <ExerciseForm initial={ex} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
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
