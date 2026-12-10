import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { SERIES_LABEL, exerciseSeries, fmtDate, fmtTime, seriesKey, sessionVolume } from '../data'
import { Thumb } from '../components/ui'
import CalendarView from './CalendarView'

export default function History({ param }) {
  const { history, exMap, locations, deleteSession } = useStore()
  const [tab, setTab] = useState('sesiones')
  const s = param && history.find((x) => x.id === param)
  const locName = (id) => locations.find((l) => l.id === id)?.name
  const mins = (x) => Math.round((new Date(x.finished_at) - new Date(x.started_at)) / 60000)

  if (s) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('historial')}><Icon n="back" /> Historial</button></header>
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
                  {i.result?.time != null ? <b className="res"> {(i.target?.block?.name || 'For time')}: {fmtTime(i.result.time)} · </b> : i.result?.rounds != null ? <b className="res"> {(i.target?.block?.name || 'AMRAP')}: {i.result.rounds} rondas{i.result.reps ? ' + ' + i.result.reps : ''} · </b> : null}
                  {i.status === 'skipped' ? 'Omitido' : i.sets.filter((x) => x.done).map((x) => (x.w ? `${x.w}kg×${x.r}` : x.r || (x.t ? x.t + 's' : ''))).join(' · ') || 'Sin series'}
                  {i.replaced && exMap[i.replaced] ? ` · sustituyó a ${exMap[i.replaced].name}` : ''}
                  {i.ai ? <span className="tag-ai"> · <Icon n="sparkles" /> extra IA</span> : ''}
                </div>
                {i.note && <div className="small"><Icon n="note" /> {i.note}</div>}
              </div>
            </button>
          )
        })}
      </div>
      <button className="link danger" onClick={() => { if (confirm('¿Borrar esta sesión del historial?')) { deleteSession(s.id); go('historial') } }}>Borrar sesión</button>
    </div>
  )

  // Resumen (antes en Inicio): los registros rápidos no cuentan como sesiones
  const real = history.filter((x) => x.source !== 'rapido')
  const thisWeek = real.filter((x) => new Date(x.started_at) > Date.now() - 7 * 864e5)
  // Agrupado por semanas
  const weeks = {}
  history.forEach((x) => {
    const d = new Date(x.started_at); const m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); m.setHours(0, 0, 0, 0)
    ;(weeks[m.toISOString()] ||= []).push(x)
  })
  return (
    <div className="page">
      <header className="top"><h1>Historial</h1></header>
      <div className="stats">
        <div><b>{thisWeek.length}</b><span>sesiones esta semana</span></div>
        <div><b>{Math.round(thisWeek.reduce((a, x) => a + sessionVolume(x.items), 0) / 1000 * 10) / 10}</b><span>toneladas esta semana</span></div>
        <div><b>{real.length}</b><span>sesiones en total</span></div>
      </div>
      <div className="chips">
        <button className={'chip' + (tab === 'sesiones' ? ' on' : '')} onClick={() => setTab('sesiones')}>Sesiones</button>
        <button className={'chip' + (tab === 'calendario' ? ' on' : '')} onClick={() => setTab('calendario')}><Icon n="calendar" /> Calendario</button>
        <button className={'chip' + (tab === 'progreso' ? ' on' : '')} onClick={() => setTab('progreso')}><Icon n="trophy" /> Progreso y récords</button>
      </div>
      {tab === 'calendario' && <CalendarView />}
      {tab === 'progreso' && <Progress />}
      {tab === 'sesiones' && !history.length && <p className="muted center">Aún no has terminado ninguna sesión.</p>}
      {tab === 'sesiones' && Object.entries(weeks).map(([w, list]) => (
        <div key={w}>
          <h3 className="muted">Semana del {new Date(w).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} · {list.length} sesiones</h3>
          <div className="list">
            {list.map((x) => (
              <button key={x.id} className="item" onClick={() => go('historial', x.id)}>
                <div className="grow">
                  <b>{x.name}</b>
                  <div className="muted small">{fmtDate(x.started_at)} · {mins(x)} min · {x.items.filter((i) => i.status === 'done').length}/{x.items.length} ejercicios · {Math.round(sessionVolume(x.items))} kg</div>
                </div>
                <span className="muted"><Icon n="next" /></span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Progress() {
  const { history, exMap } = useStore()
  const [sel, setSel] = useState(null)
  const ids = [...new Set(history.flatMap((s) => s.items.filter((i) => i.status === 'done').map((i) => i.exercise_id)))]
  const rows = ids.map((id) => {
    const pts = exerciseSeries(history, id)
    if (!pts.length) return null
    const k = seriesKey(pts)
    return { id, pts, k, best: Math.max(...pts.map((p) => p[k])), last: pts[pts.length - 1][k], maxW: Math.max(...pts.map((p) => p.maxW)) }
  }).filter(Boolean).sort((a, b) => b.pts.length - a.pts.length)
  if (!rows.length) return <p className="muted center">Aún no hay datos. Termina sesiones anotando pesos y repeticiones para ver tu progreso.</p>
  const cur = rows.find((r) => r.id === sel)
  return (
    <>
      {cur && (
        <div className="card">
          <div className="row gap"><b className="grow">{exMap[cur.id]?.name}</b><button className="link" onClick={() => setSel(null)}>Cerrar</button></div>
          <div className="muted small">{SERIES_LABEL[cur.k]} · récord {cur.best}{cur.maxW ? ` · mayor peso ${cur.maxW} kg` : ''}</div>
          <Chart pts={cur.pts} k={cur.k} />
        </div>
      )}
      <div className="list">
        {rows.map((r) => (
          <button key={r.id} className="item" onClick={() => setSel(r.id)}>
            <Thumb ex={exMap[r.id]} />
            <div className="grow"><b>{exMap[r.id]?.name || r.id}</b>
              <div className="muted small">{r.pts.length} sesiones · récord {r.best} · última {r.last}{r.k === 'e1rm' ? ' kg (1RM est.)' : r.k === 'maxT' ? ' s' : r.k === 'maxD' ? ' m' : ' reps'}</div></div>
            <span className="muted"><Icon n="next" /></span>
          </button>
        ))}
      </div>
    </>
  )
}

function Chart({ pts, k }) {
  const W = 320, H = 130, P = 22
  if (pts.length < 2) return <p className="muted small">Hacen falta al menos 2 sesiones para dibujar la gráfica.</p>
  const vs = pts.map((p) => p[k]), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1
  const X = (i) => P + (i * (W - 2 * P)) / (pts.length - 1), Y = (v) => H - P - ((v - lo) / span) * (H - 2 * P)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Progreso">
      <polyline points={pts.map((p, i) => `${X(i)},${Y(p[k])}`).join(' ')} fill="none" stroke="var(--acc)" strokeWidth="2.5" />
      {pts.map((p, i) => <circle key={i} cx={X(i)} cy={Y(p[k])} r="3.5" fill="var(--acc)" />)}
      <text x={P} y={12} className="chart-t">{hi}</text><text x={P} y={H - 6} className="chart-t">{lo}</text>
      <text x={W - P} y={H - 6} textAnchor="end" className="chart-t">{new Date(pts[pts.length - 1].date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</text>
      <text x={P + 24} y={H - 6} className="chart-t">{new Date(pts[0].date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</text>
    </svg>
  )
}
