import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { LocationSelect } from '../components/ui'
import QuickLog from './QuickLog'
import Reminders, { useTodayReminder } from './Reminders'
import { fmtDate, isAvailable, sessionVolume } from '../data'

export default function Home() {
  const { auth, locations, templates, history, lastLocation, startSession, active, exMap, signOut, setLastLocation } = useStore()
  const [picked, setLocId] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const locId = picked || (lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : locations[0]?.id || null)
  const loc = locations.find((l) => l.id === locId)
  const weekAgo = Date.now() - 7 * 864e5
  const todayTime = useTodayReminder()
  const real = history.filter((s) => s.source !== 'rapido') // los registros rápidos no cuentan como sesiones
  const week = real.filter((s) => new Date(s.started_at) > weekAgo)

  const start = (template) => {
    if (active && !confirm('Ya tienes una sesión en curso. ¿Empezar otra nueva? (la actual se descartará)')) return
    startSession({ template, locationId: locId })
    go('sesion')
  }
  // Más recientes primero: última vez usada y, si no, última edición; las del lugar actual primero
  const lastUsed = {}
  history.forEach((h) => { if (h.template_id && !lastUsed[h.template_id]) lastUsed[h.template_id] = h.started_at })
  const stamp = (t) => lastUsed[t.id] || t.updated_at || ''
  const sorted = [...templates].sort((a, b) => ((b.location_id === locId) - (a.location_id === locId)) || (stamp(a) < stamp(b) ? 1 : -1))
  const shown = showAll ? sorted : sorted.slice(0, 4)

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>¡A entrenar!</h1>
          <p className="muted small">{auth.user.email}</p>
        </div>
        <button className="link small" onClick={() => confirm('¿Cerrar sesión?') && signOut()}>Salir</button>
      </header>

      {!locations.length ? (
        <div className="card hint">
          <h3>1. Crea tu primer lugar de entrenamiento</h3>
          <p className="muted">Indica qué material tienes (gimnasio, casa…) y la app adaptará las sesiones.</p>
          <button className="btn primary" onClick={() => go('lugares', 'nuevo')}>Crear lugar</button>
        </div>
      ) : (
        <div className="card">
          <label>¿Dónde entrenas hoy?
            <LocationSelect value={locId} onChange={(v) => { setLocId(v); setLastLocation(v) }} />
          </label>
        </div>
      )}

      {todayTime && <div className="card hint">⏰ Hoy toca entrenar (a las {todayTime}). ¡Elige una sesión abajo!</div>}

      <div className="stats">
        <div><b>{week.length}</b><span>sesiones esta semana</span></div>
        <div><b>{Math.round(week.reduce((a, s) => a + sessionVolume(s.items), 0) / 1000 * 10) / 10}</b><span>toneladas movidas</span></div>
        <div><b>{real.length}</b><span>sesiones totales</span></div>
      </div>

      <h2>Empezar sesión</h2>
      <div className="list">
        <div className="item ai-item">
          <div className="grow"><b><Icon n="sparkles" /> Sesión con IA</b><div className="muted small">Diseñada para hoy según tu material, objetivo e historial</div></div>
          <button className="btn primary" onClick={() => go('ia')}>Crear</button>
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
              <button className="btn primary" onClick={() => start(t)}>Empezar</button>
            </div>
          )
        })}
        {sorted.length > 4 && <button className="btn block" onClick={() => setShowAll(!showAll)}>{showAll ? 'Ver menos' : `Ver las ${sorted.length} rutinas`}</button>}
        <div className="item">
          <div className="grow"><b>Sesión libre</b><div className="muted small">Añade ejercicios sobre la marcha</div></div>
          <button className="btn" onClick={() => start(null)}>Empezar</button>
        </div>
      </div>
      {!templates.length && (
        <p className="muted small">Consejo: crea rutinas en la pestaña <a href="#/rutinas">Rutinas</a> para tenerlas listas antes de ir al gimnasio.</p>
      )}

      <QuickLog />

      <Reminders />

      {!!real.length && (
        <>
          <h2>Últimas sesiones</h2>
          <div className="list">
            {real.slice(0, 3).map((s) => (
              <button key={s.id} className="item" onClick={() => go('historial', s.id)}>
                <div className="grow"><b>{s.name}</b><div className="muted small">{fmtDate(s.started_at)} · {s.items.filter((i) => i.status === 'done').length} ejercicios</div></div>
                <span className="muted"><Icon n="next" /></span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
