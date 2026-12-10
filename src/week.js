// Planificador semanal: qué rutina toca cada día de esta semana (lunes a domingo).
// Base: el día de la semana de cada rutina (weekday). Encima, los cambios solo de esta semana
// guardados en week_plans.moves: { [tplId]: 1-7 (otro día) | 0 (esta semana no) }.
import { isoWeekday, programDays, programToday } from './programs'

export const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - isoWeekday(x) + 1); return x }
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const weekKey = (d = new Date()) => ymd(weekStart(d))

export function buildWeek(templates, history, moves = {}, now = new Date()) {
  const start = weekStart(now)
  const end = new Date(start); end.setDate(end.getDate() + 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start); date.setDate(start.getDate() + i)
    return { wd: i + 1, date, planned: [], done: [] }
  })
  const sessions = history.filter((h) => h.source !== 'rapido' && new Date(h.started_at) >= start && new Date(h.started_at) < end)
  for (const h of sessions) days[isoWeekday(new Date(h.started_at)) - 1].done.push(h)
  const doneIds = new Set(sessions.map((h) => h.template_id).filter(Boolean))
  for (const t of templates) {
    if (!t.items?.length) continue
    const moved = Object.prototype.hasOwnProperty.call(moves, t.id)
    const wd = moved ? moves[t.id] : t.weekday
    if (wd >= 1 && wd <= 7) days[wd - 1].planned.push({ t, done: doneIds.has(t.id), moved: moved && t.weekday !== wd, from: moved ? t.weekday : null })
  }
  return { start, days, today: isoWeekday(now), sessions }
}

// Qué rutina toca hoy (para el aviso de Inicio, el enlace #/hoy y los recordatorios):
// 1) la que está en «Tu semana» para hoy (con los cambios de esta semana) y aún no está hecha;
// 2) si no, la siguiente de un programa sin días fijos (en bucle). null si no hay nada.
export function todayRoutine(templates, programs, history, moves = {}, now = new Date()) {
  const wk = buildWeek(templates.filter((t) => t.items?.length), history, moves, now)
  const day = wk.days[isoWeekday(now) - 1]
  const due = day.planned.find((x) => !x.done)
  if (due) return { t: due.t, why: 'semana' }
  for (const p of programs) {
    const days = programDays(templates, p.id).filter((t) => t.items?.length)
    if (!days.length || days.some((t) => t.weekday)) continue
    const td = programToday(days, history, now)
    if (td && !td.done) return { t: td.day, why: 'programa', program: p }
  }
  return null
}

// Para los recordatorios del calendario: qué rutinas tienen asignado cada día de la semana (1 = lunes)
// y, para el resto de días, el programa en bucle que toque (si lo hay)
export function weekdayRoutines(templates, programs) {
  const fixed = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((wd) => [wd, templates.filter((t) => t.weekday === wd && t.items?.length)]))
  const loop = programs.find((p) => { const d = programDays(templates, p.id).filter((t) => t.items?.length); return d.length && !d.some((t) => t.weekday) }) || null
  return { fixed, loop }
}
