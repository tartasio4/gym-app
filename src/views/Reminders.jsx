import { prefetchRoutine } from '../offline'
import { useEffect, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { todayRoutine, weekKey, weekdayRoutines } from '../week'
import { tplMinutes } from './Program'
import { queueEntries } from '../queue'

const DAYS = [['MO', 'L', 1], ['TU', 'M', 2], ['WE', 'X', 3], ['TH', 'J', 4], ['FR', 'V', 5], ['SA', 'S', 6], ['SU', 'D', 7]]
const DAY_NAME = { MO: 'lunes', TU: 'martes', WE: 'miércoles', TH: 'jueves', FR: 'viernes', SA: 'sábado', SU: 'domingo' }
const KEY = 'gym:reminders'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { days: [], time: '19:00' } } catch { return { days: [], time: '19:00' } } }
const JS_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] // Date.getDay()
const ISO = Object.fromEntries(DAYS.map(([k, , n]) => [k, n]))
// Dirección de la app (el enlace #/hoy abre la preparación de lo que toque ese día)
export const appLink = (hash) => `${location.origin}${location.pathname}#/${hash}`

// ¿Toca entrenar hoy y aún no lo has hecho? → { time, routine } (routine: { t, why, program? } o null)
export function useTodayReminder() {
  const { history, active, templates, programs, weekPlans } = useStore()
  const r = load()
  const today = JS_DAY[new Date().getDay()]
  if (!r.days.includes(today) || active) return null
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  if (history.some((h) => new Date(h.started_at) >= d0 && h.source !== 'rapido')) return null
  const moves = weekPlans.find((w) => w.week === weekKey())?.moves || {}
  return { time: r.time, routine: todayRoutine(templates, programs, history, moves) }
}

// Qué pone el recordatorio de cada día
function dayPlan(day, plan, exMap, pace) {
  // con programas o rutinas activos, lo que toca depende de lo que hagas: el aviso lleva a #/hoy
  if (plan.queue?.length) {
    const names = plan.queue.map((e) => (e.p ? `siguiente de «${e.p.name}»` : `«${e.t.name}»`))
    const title = names.length > 2 ? `${names.slice(0, 2).join(', ')} u otra` : names.join(' o ')
    return { title: title[0].toUpperCase() + title.slice(1), detail: 'Abre la app para elegir entre lo que estás entrenando.', link: 'hoy' }
  }
  const ts = plan.fixed[ISO[day]] || []
  if (ts.length) return { title: ts.map((t) => t.name).join(' + '), detail: ts.map((t) => `${t.name}: ${t.items.length} ejercicio${t.items.length === 1 ? '' : 's'}, unos ${tplMinutes(t, exMap, pace)} min`).join('\n'), link: ts.length === 1 ? `preparar/${ts[0].id}` : 'hoy' }
  if (plan.loop) return { title: `Siguiente sesión de «${plan.loop.name}»`, detail: `Toca la siguiente sesión de tu programa «${plan.loop.name}».`, link: 'hoy' }
  return { title: '', detail: '', link: 'hoy' }
}

// Texto de iCalendar: escapa y parte las líneas largas
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const fold = (line) => { const out = []; let s = line; while (s.length > 72) { out.push(s.slice(0, 72)); s = ' ' + s.slice(72) } out.push(s); return out.join('\r\n') }

function ics(r, plan, exMap, pace) {
  const pad = (n) => String(n).padStart(2, '0')
  const [hh, mm] = r.time.split(':').map(Number)
  const now = new Date()
  const dtstamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const end = pad(hh + 1 > 23 ? 23 : hh + 1) + pad(mm) + '00'
  // un evento semanal por día, cada uno con su rutina y el enlace a su preparación
  const events = r.days.map((day) => {
    const first = new Date(now) // ese día de la semana, hoy incluido
    while (JS_DAY[first.getDay()] !== day) first.setDate(first.getDate() + 1)
    const stamp = first.getFullYear() + pad(first.getMonth() + 1) + pad(first.getDate())
    const dp = dayPlan(day, plan, exMap, pace)
    const url = appLink(dp.link)
    const summary = dp.title ? `💪 ${dp.title}` : '💪 Hora de entrenar'
    const desc = `${dp.detail ? dp.detail + '\n\n' : ''}Abrir la preparación: ${url}${dp.link === 'hoy' ? '' : `\nSi cambias de día, lo que toque hoy: ${appLink('hoy')}`}`
    return [
      'BEGIN:VEVENT', `UID:gym-app-entreno-${day}@local`, `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp}T${pad(hh)}${pad(mm)}00`, `DTEND:${stamp}T${end}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${day}`,
      `SUMMARY:${esc(summary)}`, `DESCRIPTION:${esc(desc)}`, `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(dp.title ? `Toca ${dp.title}` : 'Hora de entrenar')}`, 'END:VALARM',
      'END:VEVENT',
    ]
  })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym App//ES', 'CALSCALE:GREGORIAN', ...events.flat(), 'END:VCALENDAR'].map(fold).join('\r\n')
}

export default function Reminders({ open = false }) {
  const { templates, programs, history, exMap, pace } = useStore()
  const [r, setR] = useState(load)
  const save = (n) => { setR(n); try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* lleno */ } }
  const toggle = (d) => save({ ...r, days: r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d] })
  const plan = { ...weekdayRoutines(templates, programs), queue: queueEntries(templates, programs, history) }
  const routineDays = DAYS.filter(([, , n]) => plan.fixed[n].length).map(([k]) => k)
  const sameDays = routineDays.length && routineDays.length === r.days.length && routineDays.every((d) => r.days.includes(d))
  const ordered = DAYS.map(([k]) => k).filter((k) => r.days.includes(k))
  const download = () => {
    const url = URL.createObjectURL(new Blob([ics({ ...r, days: ordered }, plan, exMap, pace)], { type: 'text/calendar' }))
    const a = document.createElement('a'); a.href = url; a.download = 'entrenamientos.ics'; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return (
    <details className="card" open={open}>
      <summary><Icon n="alarm" /> Recordatorios de entreno</summary>
      <p className="muted small">Elige tus días y hora. Verás un aviso en el inicio los días que toque, y puedes añadirlos a tu calendario con alarma para que el móvil te avise aunque la app esté cerrada.</p>
      <div className="chips">
        {DAYS.map(([k, l]) => <button key={k} className={'chip' + (r.days.includes(k) ? ' on' : '')} onClick={() => toggle(k)}>{l}</button>)}
      </div>
      {!plan.queue.length && routineDays.length > 0 && !sameDays && <button className="link small" onClick={() => save({ ...r, days: routineDays })}><Icon n="calendar" /> Usar los días de mis rutinas</button>}
      <label>Hora<input type="time" value={r.time} onChange={(e) => save({ ...r, time: e.target.value || '19:00' })} /></label>
      {ordered.length > 0 && (
        <ul className="rem-list small">
          {ordered.map((d) => { const dp = dayPlan(d, plan, exMap, pace); return <li key={d}><b>{DAY_NAME[d][0].toUpperCase() + DAY_NAME[d].slice(1)}</b>: {dp.title || <span className="muted">sin rutina asignada</span>}</li> })}
        </ul>
      )}
      <button className="btn block" disabled={!r.days.length} onClick={download}><Icon n="calendar" /> Añadir al calendario<span className="lbl-xs"> con alarma</span></button>
      {ordered.length > 0 && <p className="muted small">Cada aviso lleva el nombre de la rutina y un enlace a su preparación. Si cambias las rutinas de los días, vuelve a añadirlo (sustituye a los anteriores si tu calendario lo permite; si no, borra los viejos).</p>}
    </details>
  )
}

// Lo que puede tocar hoy: la siguiente de cada programa o rutina activos; si no hay, lo de «Tu semana» o el programa en bucle
function todayOptions({ templates, programs, history, weekPlans, plan }) {
  // la sesión preparada para luego va primero (como rutina para descargar sus fotos)
  const pl = plan ? [{ id: 'plan:' + (plan.saved_at || ''), name: plan.name, items: plan.items, location_id: plan.location_id, plan: true }] : []
  return [...pl, ...queueOptions({ templates, programs, history, weekPlans })]
}
function queueOptions({ templates, programs, history, weekPlans }) {
  const real = history.filter((h) => h.source !== 'rapido')
  const q = queueEntries(templates, programs, real)
  if (q.length) return q.map((e) => e.next)
  const moves = weekPlans.find((w) => w.week === weekKey())?.moves || {}
  const t = todayRoutine(templates, programs, history, moves)?.t
  return t ? [t] : []
}

// #/hoy: abre la preparación de lo que toca hoy; si hay varias opciones (cola) o una sesión preparada, Inicio
export function GoToday() {
  const st = useStore()
  const { active } = st
  const opts = todayOptions(st)
  const id = opts.length === 1 && !opts[0].plan ? opts[0].id : null // con sesión preparada: Inicio, donde sale arriba
  // replace: que «atrás» no vuelva a #/hoy. Con una sesión en marcha, se sigue con ella.
  useEffect(() => { location.replace(active ? '#/sesion' : id ? `#/preparar/${encodeURIComponent(id)}` : '#/inicio') }, [id, active])
  return <div className="empty-page muted">Buscando lo que toca hoy…</div>
}

// Descarga en segundo plano las fotos de lo que puede tocar hoy, para tenerlas aunque en el gimnasio no haya cobertura
export function PrefetchToday() {
  const st = useStore()
  const { exMap, machines, online } = st
  const ts = todayOptions(st)
  const ids = ts.map((t) => t.id).join(',')
  const ready = Object.keys(exMap).length > 0
  useEffect(() => {
    if (!ts.length || !ready || !online) return
    const id = setTimeout(() => ts.forEach((t) => prefetchRoutine(t, exMap, machines)), 3000) // sin estorbar la carga
    return () => clearTimeout(id)
  }, [ids, ready, online]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
