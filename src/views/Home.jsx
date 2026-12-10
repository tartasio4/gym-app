import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import WeekPlanner from '../components/WeekPlanner'
import { ActiveModal, DaysModal, QueueList, entryMeta, musclesText, useQueue, useSkip } from '../components/Queue'
import { useTodayReminder } from './Reminders'
import { whyText } from '../queue'
import { todayRoutine, weekKey } from '../week'

const sameDay = (a, b) => a.toDateString() === b.toDateString()
// «Tu semana» (planificar por días) es opcional: se activa en Ajustes
export const SHOW_WEEK = 'gym:showWeek'
export const showWeekOn = () => { try { return localStorage.getItem(SHOW_WEEK) === '1' } catch { return false } }

export default function Home() {
  const { locations, templates, programs, history, weekPlans, lastLocation, startSession, active, exMap, pace, setLastLocation } = useStore()
  const [picked, setLocId] = useState(null)
  const [modal, setModal] = useState(null) // 'active' | { days: entry }
  const locId = picked || (lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : locations[0]?.id || null)
  const loc = locations.find((l) => l.id === locId)
  const reminder = useTodayReminder()
  const { ranked, hadRecent } = useQueue(loc)
  const { skip, note } = useSkip()
  const doneToday = history.filter((s) => s.source !== 'rapido' && s.finished_at && sameDay(new Date(s.started_at), new Date()))
  const hasTemplates = templates.some((t) => t.items.length)
  const showWeek = showWeekOn() && hasTemplates

  const prepare = (t) => { if (locId) setLastLocation(locId); setModal(null); go('preparar', t.id) }
  const free = () => {
    if (active && !confirm('Ya tienes una sesión en curso. ¿Empezar otra nueva? (la actual se descartará)')) return
    startSession({ template: null, locationId: locId })
    go('sesion')
  }
  // sin nada activo: lo que toque por días de la semana o programa en bucle (como antes)
  const old = !ranked.length && !active ? todayRoutine(templates, programs, history, weekPlans.find((w) => w.week === weekKey())?.moves || {}) : null
  const [top, ...rest] = ranked
  const why = top && ranked.length > 1 ? whyText(top, hadRecent) : ''

  return (
    <div className="page home">
      <header className="top home-top">
        <h1>¡A entrenar!</h1>
        <div className="row gap home-tools">
          {locations.length > 0 && (
            <label className="loc-tag" title="Dónde entrenas hoy">
              <Icon n="pin" /> <span className="ellip">{loc?.name || 'Elige lugar'}</span> <span className="loc-chev"><Icon n="down" /></span>
              <select value={locId || ''} aria-label="Dónde entrenas hoy" onChange={(e) => { setLocId(e.target.value); setLastLocation(e.target.value) }}>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          )}
          <button className="icon" onClick={() => go('ajustes')} aria-label="Ajustes"><Icon n="settings" /></button>
        </div>
      </header>

      {!locations.length && (
        <div className="card hint">
          <h3>1. Crea tu primer lugar de entrenamiento</h3>
          <p className="muted">Indica qué material tienes (gimnasio, casa…) y la app adaptará las sesiones.</p>
          <button className="btn primary" onClick={() => go('lugares', 'nuevo')}>Crear lugar</button>
        </div>
      )}

      {active ? (
        <div className="card today-big live">
          <div className="muted small today-kicker"><Icon n="stopwatch" /> Sesión en curso</div>
          <div className="today-title">{active.name}</div>
          <div className="muted small">{active.items.filter((i) => i.status === 'done').length} de {active.items.length} ejercicios hechos</div>
          <button className="btn primary big" onClick={() => go('sesion')}><Icon n="play" /> Seguir</button>
        </div>
      ) : top ? (
        <>
          {doneToday.length > 0 && (
            <p className="small home-done"><Icon n="check" /> Hoy ya hiciste {doneToday.map((s) => `«${s.name}»`).join(' y ')}. <button className="link" onClick={() => go('historial', doneToday[0].id)}>Ver</button></p>
          )}
          <div className="card today-big">
            <div className="muted small today-kicker"><Icon n="sparkles" /> {ranked.length > 1 ? 'Te sugiero' : 'Te toca'}{reminder?.time ? ` · a las ${reminder.time}` : ''}</div>
            <div className="muted small ellip">{top.p ? <><Icon n="layers" /> {top.p.name}</> : <><Icon n="routines" /> Rutina suelta</>}</div>
            <div className="today-title">{top.next.name}</div>
            <div className="muted small">{entryMeta(top, { exMap, pace, loc }).replace(/^Rutina suelta · /, '')}</div>
            {why && <div className="small q-why">Porque {why}.</div>}
            {top.repeats.length > 0 && <div className="warn small"><Icon n="warn" /> Repite {musclesText(top.repeats)}, que entrenaste hace poco.</div>}
            <button className="btn primary big" onClick={() => prepare(top.next)}><Icon n="play" /> Preparar</button>
            {(top.canSkip || (top.p && top.days.length > 1)) && (
              <div className="row gap q-links">
                {top.canSkip && <button className="link small" onClick={() => skip(top)}><Icon n="redo" /> Saltar, pasa al final</button>}
                {top.p && top.days.length > 1 && <button className="link small" onClick={() => setModal({ days: top })}><Icon n="layers" /> Otro día del programa</button>}
              </div>
            )}
          </div>
          {note}
          {rest.length > 0 && (
            <>
              <h2>También puedes hacer</h2>
              <QueueList list={rest} loc={loc} onPrepare={prepare} onSkip={skip} onDays={(e) => setModal({ days: e })} />
            </>
          )}
        </>
      ) : (
        <div className="card today-big">
          <div className="muted small today-kicker"><Icon n="layers" /> Qué estás entrenando</div>
          <div className="today-title">{hasTemplates ? 'Elige tus programas activos' : 'Empieza tu primera sesión'}</div>
          <div className="muted small">{hasTemplates
            ? 'Marca los programas (y rutinas sueltas) que estás haciendo: cada día verás la siguiente rutina de cada uno y podrás elegir.'
            : 'Crea una rutina o un programa, pide una a la IA o haz una sesión libre.'}</div>
          {hasTemplates ? <button className="btn primary big" onClick={() => setModal('active')}><Icon n="check" /> Elegir programas activos</button>
            : <button className="btn primary big" onClick={() => go('rutinas')}><Icon n="plus" /> Crear una rutina</button>}
          {old && <button className="btn block" onClick={() => prepare(old.t)}><Icon n="play" /> Preparar «{old.t.name}»</button>}
        </div>
      )}

      <div className="home-links">
        {ranked.length > 0 && <button className="btn" onClick={() => setModal('active')}><Icon n="filter" /> Cambiar activos</button>}
        <button className="btn" onClick={() => go('rutinas')}><Icon n="routines" /> Otra rutina</button>
        <button className="btn" onClick={() => go('ia')}><Icon n="sparkles" /> Con IA</button>
        <button className="btn" onClick={free}><Icon n="plus" /> Sesión libre</button>
        <button className="btn" onClick={() => go('registro')}><Icon n="bolt" /> Registro rápido</button>
      </div>

      {showWeek && <WeekPlanner onStart={prepare} />}

      {modal === 'active' && <ActiveModal onClose={() => setModal(null)} />}
      {modal?.days && <DaysModal e={modal.days} onClose={() => setModal(null)} onPick={prepare} />}
    </div>
  )
}
