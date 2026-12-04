import { useStore } from '../store'
import { go } from '../nav'
import { fmtDate, sessionVolume } from '../data'
import { Thumb } from '../components/ui'

export default function History({ param }) {
  const { history, exMap, locations, deleteSession } = useStore()
  const s = param && history.find((x) => x.id === param)
  const locName = (id) => locations.find((l) => l.id === id)?.name
  const mins = (x) => Math.round((new Date(x.finished_at) - new Date(x.started_at)) / 60000)

  if (s) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('historial')}>‹ Historial</button></header>
      <h1>{s.name}</h1>
      <p className="muted">{fmtDate(s.started_at)} · {mins(s)} min{locName(s.location_id) ? ' · ' + locName(s.location_id) : ''} · {Math.round(sessionVolume(s.items))} kg</p>
      <div className="list">
        {s.items.map((i) => {
          const ex = exMap[i.exercise_id]
          return (
            <button key={i.uid} className={'item ' + i.status} onClick={() => go('ejercicios', i.exercise_id)}>
              <Thumb ex={ex} />
              <div className="grow">
                <b>{ex?.name || i.exercise_id}</b>
                <div className="muted small">
                  {i.status === 'skipped' ? 'Omitido' : i.sets.filter((x) => x.done).map((x) => (x.w ? `${x.w}kg×${x.r}` : x.r || (x.t ? x.t + 's' : ''))).join(' · ') || 'Sin series'}
                  {i.replaced && exMap[i.replaced] ? ` · sustituyó a ${exMap[i.replaced].name}` : ''}
                </div>
                {i.note && <div className="small">📝 {i.note}</div>}
              </div>
            </button>
          )
        })}
      </div>
      <button className="link danger" onClick={() => { if (confirm('¿Borrar esta sesión del historial?')) { deleteSession(s.id); go('historial') } }}>Borrar sesión</button>
    </div>
  )

  // Agrupado por semanas
  const weeks = {}
  history.forEach((x) => {
    const d = new Date(x.started_at); const m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); m.setHours(0, 0, 0, 0)
    ;(weeks[m.toISOString()] ||= []).push(x)
  })
  return (
    <div className="page">
      <header className="top"><h1>Historial</h1></header>
      {!history.length && <p className="muted center">Aún no has terminado ninguna sesión.</p>}
      {Object.entries(weeks).map(([w, list]) => (
        <div key={w}>
          <h3 className="muted">Semana del {new Date(w).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} · {list.length} sesiones</h3>
          <div className="list">
            {list.map((x) => (
              <button key={x.id} className="item" onClick={() => go('historial', x.id)}>
                <div className="grow">
                  <b>{x.name}</b>
                  <div className="muted small">{fmtDate(x.started_at)} · {mins(x)} min · {x.items.filter((i) => i.status === 'done').length}/{x.items.length} ejercicios · {Math.round(sessionVolume(x.items))} kg</div>
                </div>
                <span className="muted">›</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
