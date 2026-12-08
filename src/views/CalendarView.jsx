import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { fmtTime } from '../data'

const key = (d) => { const x = new Date(d); return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate() }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export default function CalendarView() {
  const { history, exMap, deleteSession } = useStore()
  const today = new Date()
  const [m, setM] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [sel, setSel] = useState(key(today))
  const byDay = {}
  history.forEach((s) => { (byDay[key(s.started_at)] ||= []).push(s) })
  const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()
  const offset = (new Date(m.getFullYear(), m.getMonth(), 1).getDay() + 6) % 7 // lunes primero
  const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const monthActive = Array.from({ length: days }, (_, i) => key(new Date(m.getFullYear(), m.getMonth(), i + 1))).filter((k) => byDay[k]).length

  // racha: días seguidos con actividad hasta hoy (o ayer si hoy aún no)
  let streak = 0
  const cur = new Date(today)
  if (!byDay[key(cur)]) cur.setDate(cur.getDate() - 1)
  while (byDay[key(cur)]) { streak++; cur.setDate(cur.getDate() - 1) }

  const daySessions = (byDay[sel] || []).sort((a, b) => (a.started_at < b.started_at ? -1 : 1))
  const [sy, sm, sd] = sel.split('-').map(Number)
  const selDate = new Date(sy, sm - 1, sd)
  const sumSets = (it) => it.sets.filter((x) => x.done).map((x) => +x.r || +x.t || 0).reduce((a, b) => a + b, 0)

  return (
    <>
      <div className="card">
        <div className="row gap">
          <button className="icon" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label="Mes anterior"><Icon n="back" /></button>
          <b className="grow center">{MESES[m.getMonth()]} {m.getFullYear()}</b>
          <button className="icon" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Mes siguiente"><Icon n="next" /></button>
        </div>
        <div className="cal">
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} className="cal-h">{d}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={'e' + i} />
            const k = key(new Date(m.getFullYear(), m.getMonth(), d))
            const list = byDay[k] || []
            const gym = list.some((s) => s.source !== 'rapido'), quick = list.some((s) => s.source === 'rapido')
            const isToday = k === key(today)
            return (
              <button key={k} className={'cal-d' + (k === sel ? ' sel' : '') + (isToday ? ' today' : '') + (list.length ? ' has' : '')} onClick={() => setSel(k)}>
                {d}
                <span className="cal-dots">{gym && <i className="dot-g" />}{quick && <i className="dot-q" />}</span>
              </button>
            )
          })}
        </div>
        <div className="muted small"><i className="dot-g" /> sesión completa · <i className="dot-q" /> registro rápido</div>
        <div className="stats">
          <div><b>{monthActive}</b><span>días activos este mes</span></div>
          <div><b>{streak}</b><span>días seguidos</span></div>
        </div>
      </div>

      <h3>{selDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      {!daySessions.length && <p className="muted">Sin actividad este día.</p>}
      <div className="list">
        {daySessions.map((s) => s.source === 'rapido' ? (
          <div key={s.id} className="item">
            <div className="grow">
              <b><Icon n="bolt" /> {exMap[s.items[0].exercise_id]?.name || 'Ejercicio'}</b>
              <div className="muted small">{sumSets(s.items[0])} {(exMap[s.items[0].exercise_id]?.metric === 'tiempo') ? 's' : 'repeticiones'} · {s.items[0].sets.map((x) => +x.r || +x.t).join(' + ')}</div>
            </div>
            <button className="icon danger" aria-label="Borrar" onClick={() => confirm('¿Borrar este registro?') && deleteSession(s.id)}><Icon n="trash" /></button>
          </div>
        ) : (
          <button key={s.id} className="item" onClick={() => go('historial', s.id)}>
            <div className="grow">
              <b><Icon n="exercises" /> {s.name}</b>
              <div className="muted small">{s.items.filter((i) => i.status === 'done').length} ejercicios · {fmtTime((new Date(s.finished_at) - new Date(s.started_at)) / 1000)}</div>
            </div>
            <span className="muted"><Icon n="next" /></span>
          </button>
        ))}
      </div>
    </>
  )
}
