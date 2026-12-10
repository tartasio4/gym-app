// Planificador semanal en Inicio: los 7 días de esta semana con lo que toca, lo hecho y el día de hoy.
// Arrastrar una rutina (por el asa) a otro día la mueve solo esta semana; «Añadir rutina» asigna una a un día.
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import { DragGhost, useDnd } from './dnd'
import { go } from '../nav'
import { WEEKDAYS, WD_SHORT } from '../programs'
import { buildWeek, weekKey } from '../week'
import { cycleInfo, cycleLabel } from '../cycle'

const LETTER = ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D']

export default function WeekPlanner({ onStart }) {
  const { templates, history, programs, weekPlans, saveWeekPlan, saveTemplate } = useStore()
  const key = weekKey()
  const moves = weekPlans.find((w) => w.week === key)?.moves || {}
  const { days, today } = buildWeek(templates, history, moves)
  const [sel, setSel] = useState(today)
  const [adding, setAdding] = useState(false)
  const [repeat, setRepeat] = useState(false)

  const setMove = (t, wd) => {
    const next = { ...moves }
    if (wd === (t.weekday || 0)) delete next[t.id]
    else next[t.id] = wd
    saveWeekPlan(key, next)
  }
  const forever = (t, wd) => { // cambia el día fijo de la rutina (todas las semanas)
    saveTemplate({ id: t.id, weekday: wd || null })
    if (t.id in moves) { const next = { ...moves }; delete next[t.id]; saveWeekPlan(key, next) }
  }
  const { drag, start, clickGuard } = useDnd((p, over) => { if (over.wd) { setMove(p.t, over.wd); setSel(over.wd) } })

  const day = days[sel - 1]
  const anyPlanned = days.some((d) => d.planned.length)
  const progName = (t) => programs.find((p) => p.id === t.program_id)?.name
  const meta = (x) => [
    progName(x.t),
    x.moved ? (x.from ? `movida del ${WEEKDAYS[x.from].toLowerCase()}, solo esta semana` : 'solo esta semana') : x.t.weekday ? `cada ${WEEKDAYS[x.t.weekday].toLowerCase()}` : '',
  ].filter(Boolean).join(' · ')
  const label = (d) => (d.wd === today ? 'Hoy' : WEEKDAYS[d.wd]) + ' ' + d.date.getDate()
  const candidates = templates.filter((t) => t.items.length && !day.planned.some((x) => x.t.id === t.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))

  const pick = (t) => {
    if (repeat) forever(t, sel)
    else setMove(t, sel)
    setAdding(false)
  }
  const onMoveSelect = (t, v) => {
    if (v === 'skip') setMove(t, 0)
    else if (v === 'never') forever(t, null)
    else if (v === 'always') forever(t, sel)
    else setMove(t, +v)
  }

  // programas por semanas con algo en marcha (Semana 3 de 6…)
  const cycles = programs.map((p) => ({ p, c: cycleInfo(p) })).filter(({ p, c }) => c && !c.ended && templates.some((t) => t.program_id === p.id))
  return (
    <div className="wk">
      <div className="row between"><h2>Tu semana</h2>
        {Object.keys(moves).length > 0 && <button className="link small" onClick={() => saveWeekPlan(key, {})}><Icon n="undo" /> Deshacer cambios</button>}</div>
      {cycles.map(({ p, c }) => <button key={p.id} className={'link small wk-cycle' + (c.deloadNow ? ' dl' : '')} onClick={() => go('programa', p.id)}><Icon n="trend" /> {p.name}: {cycleLabel(c)}</button>)}
      <div className="wk-strip">
        {days.map((d) => {
          const pend = d.planned.filter((x) => !x.done)
          const past = d.wd < today
          return (
            <button key={d.wd} data-drop-day={d.wd} onClick={clickGuard(() => setSel(d.wd))}
              className={'wk-day' + (d.wd === today ? ' today' : '') + (d.wd === sel ? ' sel' : '') + (drag?.over?.wd === d.wd ? ' over' : '') + (past ? ' past' : '')}>
              <span className="wk-d">{LETTER[d.wd]}</span>
              <span className="wk-n">{d.date.getDate()}</span>
              {d.done.length > 0 && <span className="wk-name done"><Icon n="check" /> {d.done.length > 1 ? d.done.length : d.done[0].name}</span>}
              {pend.slice(0, d.done.length ? 1 : 2).map((x) => <span key={x.t.id} className={'wk-name' + (past ? ' miss' : '')}>{x.t.name}</span>)}
              {!d.done.length && !pend.length && <span className="wk-name rest">·</span>}
            </button>
          )
        })}
      </div>

      <div className="card wk-detail">
        <div className="row between"><b>{label(day)}</b>
          <button className="link small" onClick={() => { setRepeat(false); setAdding(true) }}><Icon n="plus" /> Añadir rutina</button></div>
        {day.done.map((h) => (
          <button key={h.id} className="wk-row done" onClick={() => go('historial', h.id)}>
            <span className="ok"><Icon n="check" /></span>
            <div className="grow"><b>{h.name}</b><div className="muted small">Hecha{h.finished_at ? ` · ${Math.round((new Date(h.finished_at) - new Date(h.started_at)) / 60000)} min` : ''}</div></div>
            <Icon n="next" />
          </button>
        ))}
        {day.planned.filter((x) => !x.done).map((x) => (
          <div key={x.t.id} className="wk-row">
            <span className="grip" onPointerDown={(e) => start(e, { kind: 'day', t: x.t }, x.t.name)} title="Arrastra a otro día"><Icon n="grip" /></span>
            <div className="grow" onClick={() => go('rutinas', x.t.id)}><b>{x.t.name}</b><div className="muted small">{meta(x) || `${x.t.items.length} ejercicios`}</div></div>
            <select className="wd-select" value="" aria-label="Mover a otro día" onChange={(e) => onMoveSelect(x.t, e.target.value)}>
              <option value="" disabled>Mover</option>
              {[1, 2, 3, 4, 5, 6, 7].filter((w) => w !== sel).map((w) => <option key={w} value={w}>Al {WEEKDAYS[w].toLowerCase()} (esta semana)</option>)}
              {x.t.weekday !== sel && <option value="always">Cada {WEEKDAYS[sel].toLowerCase()}</option>}
              <option value="skip">Quitar esta semana</option>
              {x.t.weekday && <option value="never">Quitar de todas las semanas</option>}
            </select>
            <button className={'btn small' + (sel === today ? ' primary' : '')} onClick={() => onStart(x.t)}>Empezar</button>
          </div>
        ))}
        {day.planned.filter((x) => x.done).map((x) => (
          <div key={x.t.id} className="wk-row muted small"><Icon n="check" /> {x.t.name}: ya la hiciste esta semana</div>
        ))}
        {!day.done.length && !day.planned.length && <p className="muted small">{sel < today ? 'No entrenaste.' : 'Descanso.'} {!anyPlanned && 'Asigna rutinas a los días con «Añadir rutina» y aquí verás qué toca cada día.'}</p>}
        {day.planned.some((x) => !x.done) && <p className="muted small wk-tip">Arrastra una rutina por <Icon n="grip" /> a otro día para moverla solo esta semana.</p>}
      </div>
      <DragGhost drag={drag} />

      {adding && createPortal(
        <Modal title={`Añadir rutina · ${WEEKDAYS[sel]}`} onClose={() => setAdding(false)}>
          <label className="check"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repetir cada {WEEKDAYS[sel].toLowerCase()} (si no, solo esta semana)</label>
          <div className="list">
            {candidates.map((t) => (
              <button key={t.id} className="item" onClick={() => pick(t)}>
                <div className="grow"><b>{t.name}</b><div className="muted small">{[progName(t), t.weekday ? `ahora: ${WD_SHORT[t.weekday].toLowerCase()}` : '', `${t.items.length} ejercicios`].filter(Boolean).join(' · ')}</div></div>
                <Icon n="plus" />
              </button>
            ))}
            {!candidates.length && <p className="muted small">No hay más rutinas. Crea una en <a href="#/rutinas">Rutinas</a>.</p>}
          </div>
        </Modal>,
        document.body,
      )}
    </div>
  )
}
