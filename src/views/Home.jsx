import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import QuickLog from './QuickLog'
import WeekPlanner from '../components/WeekPlanner'
import { useTodayReminder } from './Reminders'
import { tplMinutes } from './Program'
import { fmtDate, isAvailable } from '../data'
import { WEEKDAYS, isoWeekday, programDays, programLastUsed, programToday } from '../programs'
import { buildWeek, todayRoutine, weekKey } from '../week'
import { cycleInfo } from '../cycle'

const sameDay = (a, b) => a.toDateString() === b.toDateString()

export default function Home() {
  const { locations, templates, programs, history, weekPlans, lastLocation, startSession, active, exMap, pace, setLastLocation } = useStore()
  const [picked, setLocId] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const locId = picked || (lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : locations[0]?.id || null)
  const loc = locations.find((l) => l.id === locId)
  const reminder = useTodayReminder()
  const real = history.filter((s) => s.source !== 'rapido') // los registros rápidos no cuentan como sesiones

  const start = (template) => {
    if (template) { if (locId) setLastLocation(locId); go('preparar', template.id); return }
    if (active && !confirm('Ya tienes una sesión en curso. ¿Empezar otra nueva? (la actual se descartará)')) return
    startSession({ template, locationId: locId })
    go('sesion')
  }
  // Más recientes primero: última vez usada y, si no, última edición; las del lugar actual primero
  const lastUsed = {}
  history.forEach((h) => { if (h.template_id && !lastUsed[h.template_id]) lastUsed[h.template_id] = h.started_at })
  const stamp = (t) => lastUsed[t.id] || t.updated_at || ''
  const sorted = templates.filter((t) => t.items.length).sort((a, b) => ((b.location_id === locId) - (a.location_id === locId)) || (stamp(a) < stamp(b) ? 1 : -1))

  // Lo que toca hoy (Tu semana con los cambios de esta semana; si no, el programa en bucle)
  const moves = weekPlans.find((w) => w.week === weekKey())?.moves || {}
  const today = todayRoutine(templates, programs, history, moves)
  const doneToday = real.filter((s) => sameDay(new Date(s.started_at), new Date()) && s.finished_at)
  // próximo día con algo asignado esta semana (para cuando hoy no toca nada)
  const wk = buildWeek(templates.filter((t) => t.items.length), history, moves)
  const next = wk.days.slice(isoWeekday()).find((d) => d.planned.some((x) => !x.done))

  // Programas en bucle (los de días fijos ya salen en «Tu semana»; el de la tarjeta Hoy no se repite)
  const plans = programs.map((p) => { const all = programDays(templates, p.id), days = all.filter((t) => t.items.length); return { p, days: all, today: programToday(days, history), used: programLastUsed(days, history) } })
    .filter((x) => x.today && !x.days.some((t) => t.weekday) && x.p.id !== today?.program?.id)
    .sort((a, b) => (a.used < b.used ? 1 : -1)).slice(0, 3)
  const others = sorted.filter((t) => t.id !== today?.t.id)
  const shown = showAll ? others : others.slice(0, 4)
  const toList = () => document.getElementById('empezar')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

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

      <TodayCard prog={today ? programs.find((p) => p.id === today.t.program_id) : null} active={active} today={today} done={doneToday} next={next} reminder={reminder} loc={loc} exMap={exMap} pace={pace} hasTemplates={sorted.length > 0}
        onStart={start} onList={toList} />

      {templates.some((t) => t.items.length) && <WeekPlanner onStart={start} />}

      {plans.length > 0 && (
        <>
          <h2>Tu programa</h2>
          <div className="list">
            {plans.map(({ p, days, today: td }) => (
              <div key={p.id} className="item today-card">
                <div className="grow" onClick={() => go('programa', p.id)}>
                  <div className="muted small"><Icon n="layers" /> {p.name} · {td.mode === 'descanso' ? 'hoy no hay nada asignado' : td.done ? 'hoy ya has entrenado' : 'hoy toca'}</div>
                  <b>{td.mode === 'descanso' ? `Próximo: ${td.day.name} (${WEEKDAYS[td.day.weekday].toLowerCase()})` : td.done ? (td.next ? `Siguiente: ${td.next.name}` : td.day.name) : td.day.name}</b>
                  <div className="muted small">{(() => { const c = cycleInfo(p); return c && !c.ended && !c.upcoming ? `Semana ${c.week} de ${c.weeks}${c.deloadNow ? ' (descarga)' : ''} · ` : '' })()}Día {days.indexOf(td.mode === 'descanso' || !td.done ? td.day : td.next || td.day) + 1} de {days.length}</div>
                </div>
                {td.mode !== 'descanso' && !td.done && <button className="btn" onClick={() => start(td.day)}>Empezar</button>}
                {td.done && <span className="ok"><Icon n="check" /></span>}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 id="empezar">{today ? 'Otra sesión' : 'Empezar sesión'}</h2>
      <div className="list">
        <div className="item ai-item">
          <div className="grow"><b><Icon n="sparkles" /> Sesión con IA</b><div className="muted small">Diseñada para hoy según tu material, objetivo e historial</div></div>
          <button className="btn" onClick={() => go('ia')}>Crear</button>
        </div>
        {shown.map((t) => {
          const missing = loc ? t.items.filter((i) => exMap[i.exercise_id] && !isAvailable(exMap[i.exercise_id], loc)).length : 0
          return (
            <div key={t.id} className="item">
              <div className="grow" onClick={() => go('rutinas', t.id)}>
                <b>{t.name}</b>
                <div className="muted small">
                  {t.items.length} ejercicios{missing ? <span className="warn"> · {missing} sin material aquí (podrás sustituirlos)</span> : ''}
                </div>
              </div>
              <button className="btn" onClick={() => start(t)}>Empezar</button>
            </div>
          )
        })}
        {others.length > 4 && <button className="btn block" onClick={() => setShowAll(!showAll)}>{showAll ? 'Ver menos' : `Ver las ${others.length} rutinas`}</button>}
        <div className="item">
          <div className="grow"><b>Sesión libre</b><div className="muted small">Añade ejercicios sobre la marcha</div></div>
          <button className="btn" onClick={() => start(null)}>Empezar</button>
        </div>
      </div>
      {!templates.length && (
        <p className="muted small">Consejo: crea rutinas en la pestaña <a href="#/rutinas">Rutinas</a> para tenerlas listas antes de ir al gimnasio.</p>
      )}

      {!!real.length && (
        <>
          <div className="row between"><h2>Últimas sesiones</h2><button className="link small" onClick={() => go('historial')}>Ver historial <Icon n="next" /></button></div>
          <div className="list">
            {real.slice(0, 2).map((s) => (
              <button key={s.id} className="item" onClick={() => go('historial', s.id)}>
                <div className="grow"><b>{s.name}</b><div className="muted small">{fmtDate(s.started_at)} · {s.items.filter((i) => i.status === 'done').length} ejercicios</div></div>
                <span className="muted"><Icon n="next" /></span>
              </button>
            ))}
          </div>
        </>
      )}

      <QuickLog />
    </div>
  )
}

// Tarjeta «Hoy»: lo que toca y un único botón
function TodayCard({ prog, active, today, done, next, reminder, loc, exMap, pace, hasTemplates, onStart, onList }) {
  const dayName = WEEKDAYS[isoWeekday()].toLowerCase()
  let kicker, title, meta, btn
  if (active) {
    kicker = 'Sesión en curso'; title = active.name
    meta = `${active.items.filter((i) => i.status === 'done').length} de ${active.items.length} ejercicios hechos`
    btn = <button className="btn primary big" onClick={() => go('sesion')}><Icon n="play" /> Seguir</button>
  } else if (today) {
    const t = today.t
    const c = cycleInfo(prog)
    const missing = loc ? t.items.filter((i) => exMap[i.exercise_id] && !isAvailable(exMap[i.exercise_id], loc)).length : 0
    kicker = `Hoy, ${dayName}${reminder?.time ? ` · a las ${reminder.time}` : ''}`
    title = t.name
    meta = [`${t.items.length} ejercicios`, `≈ ${tplMinutes(t, exMap, pace)} min`, today.program ? `siguiente de «${today.program.name}»` : '', c && !c.ended && !c.upcoming ? `semana ${c.week} de ${c.weeks}` : '', missing ? `${missing} sin material en ${loc.name}` : ''].filter(Boolean).join(' · ')
    if (done.length) kicker = `Hoy ya hiciste ${done.map((s) => s.name).join(' y ')} · también toca`
    btn = <button className="btn primary big" onClick={() => onStart(t)}><Icon n="play" /> Preparar</button>
  } else if (done.length) {
    kicker = `Hoy, ${dayName}`; title = 'Ya has entrenado'
    meta = `${done.map((s) => s.name).join(' y ')}${next ? ` · próximo: ${next.planned.find((x) => !x.done).t.name}, el ${WEEKDAYS[next.wd].toLowerCase()}` : ''}`
    btn = <button className="btn big" onClick={() => go('historial', done[0].id)}><Icon n="history" /> Ver la sesión</button>
  } else {
    kicker = `Hoy, ${dayName}`; title = hasTemplates ? 'Hoy no tienes nada asignado' : 'Empieza tu primera sesión'
    meta = next ? `Próximo: ${next.planned.find((x) => !x.done).t.name}, el ${WEEKDAYS[next.wd].toLowerCase()}` : hasTemplates ? 'Puedes entrenar igual con una de tus rutinas.' : 'Crea una rutina, pide una a la IA o haz una sesión libre.'
    btn = <button className="btn primary big" onClick={onList}><Icon n="play" /> Elegir sesión</button>
  }
  return (
    <div className={'card today-big' + (active ? ' live' : '')}>
      <div className="muted small today-kicker"><Icon n={active ? 'stopwatch' : 'calendar'} /> {kicker}</div>
      <div className="today-title">{title}</div>
      {meta && <div className="muted small">{meta}</div>}
      {btn}
    </div>
  )
}
