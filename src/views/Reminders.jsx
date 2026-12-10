import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'

const DAYS = [['MO', 'L'], ['TU', 'M'], ['WE', 'X'], ['TH', 'J'], ['FR', 'V'], ['SA', 'S'], ['SU', 'D']]
const KEY = 'gym:reminders'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { days: [], time: '19:00' } } catch { return { days: [], time: '19:00' } } }
const JS_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] // Date.getDay()

// ¿Toca entrenar hoy y aún no lo has hecho?
export function useTodayReminder() {
  const { history, active } = useStore()
  const r = load()
  const today = JS_DAY[new Date().getDay()]
  if (!r.days.includes(today) || active) return null
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  if (history.some((h) => new Date(h.started_at) >= d0)) return null
  return r.time
}

function ics(r) {
  const pad = (n) => String(n).padStart(2, '0')
  const [hh, mm] = r.time.split(':').map(Number)
  const now = new Date()
  const first = new Date(now) // primer día elegido, hoy incluido
  while (!r.days.includes(JS_DAY[first.getDay()])) first.setDate(first.getDate() + 1)
  const stamp = first.getFullYear() + pad(first.getMonth() + 1) + pad(first.getDate())
  const dtstamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const end = pad(hh + 1 > 23 ? 23 : hh + 1) + pad(mm) + '00'
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym App//ES', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', 'UID:gym-app-entreno@local', `DTSTAMP:${dtstamp}`,
    `DTSTART:${stamp}T${pad(hh)}${pad(mm)}00`, `DTEND:${stamp}T${end}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${r.days.join(',')}`,
    'SUMMARY:💪 Hora de entrenar', 'DESCRIPTION:Abre tu app de gimnasio y empieza la sesión.',
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Hora de entrenar', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

export default function Reminders() {
  const [r, setR] = useState(load)
  const save = (n) => { setR(n); try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* lleno */ } }
  const toggle = (d) => save({ ...r, days: r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d] })
  const download = () => {
    const url = URL.createObjectURL(new Blob([ics(r)], { type: 'text/calendar' }))
    const a = document.createElement('a'); a.href = url; a.download = 'entrenamientos.ics'; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return (
    <details className="card">
      <summary><Icon n="alarm" /> Recordatorios de entreno</summary>
      <p className="muted small">Elige tus días y hora. Verás un aviso en el inicio los días que toque, y puedes añadirlos a tu calendario con alarma para que el móvil te avise aunque la app esté cerrada.</p>
      <div className="chips">
        {DAYS.map(([k, l]) => <button key={k} className={'chip' + (r.days.includes(k) ? ' on' : '')} onClick={() => toggle(k)}>{l}</button>)}
      </div>
      <label>Hora<input type="time" value={r.time} onChange={(e) => save({ ...r, time: e.target.value || '19:00' })} /></label>
      <button className="btn block" disabled={!r.days.length} onClick={download}><Icon n="calendar" /> Añadir al calendario con alarma</button>
    </details>
  )
}
