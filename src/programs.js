// Programas: varias rutinas (días) agrupadas, p. ej. una semana de 5 días.
// Cada rutina del programa guarda program_id, program_day (orden) y weekday (1 = lunes … 7 = domingo, opcional).

export const WEEKDAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const WD_SHORT = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const isoWeekday = (d = new Date()) => ((d.getDay() + 6) % 7) + 1

// Rutinas hechas en una sesión: la suya y las añadidas en Preparar («Añadir otra rutina»: `target.src` en sus ejercicios)
export const sessionTplIds = (h) => [...new Set([h.template_id, ...(h.items || []).map((i) => i.target?.src)].filter(Boolean))]

// Días de un programa, en orden
export const programDays = (templates, programId) =>
  templates.filter((t) => t.program_id === programId)
    .sort((a, b) => (a.program_day ?? 99) - (b.program_day ?? 99) || (a.weekday ?? 9) - (b.weekday ?? 9) || String(a.name).localeCompare(String(b.name), 'es'))

// Día de la semana a partir del nombre («Lunes – Pecho», «Día 3 (miércoles)»…)
export function weekdayFromName(name) {
  const n = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const keys = [['lunes', 'monday'], ['martes', 'tuesday'], ['miercoles', 'wednesday'], ['jueves', 'thursday'], ['viernes', 'friday'], ['sabado', 'saturday'], ['domingo', 'sunday']]
  const i = keys.findIndex((ws) => ws.some((w) => new RegExp(`\\b${w}\\b`).test(n)))
  return i < 0 ? null : i + 1
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

// Qué toca hoy en un programa.
// - Con días de la semana asignados: el de hoy (o descanso y el próximo).
// - Sin ellos: el siguiente al último que hiciste (en bucle).
export function programToday(days, history, now = new Date()) {
  if (!days.length) return null
  const ids = new Set(days.map((d) => d.id))
  const last = history.find((h) => ids.has(h.template_id)) // el historial va del más reciente al más antiguo
  const doneToday = (t) => history.some((h) => h.template_id === t.id && sameDay(new Date(h.started_at), now))
  const wd = isoWeekday(now)
  if (days.some((d) => d.weekday)) {
    const today = days.find((d) => d.weekday === wd)
    if (today) return { day: today, mode: 'hoy', done: doneToday(today) }
    const next = [...days].filter((d) => d.weekday).sort((a, b) => ((a.weekday - wd + 7) % 7) - ((b.weekday - wd + 7) % 7))[0]
    return { day: next, mode: 'descanso', done: false }
  }
  if (!last) return { day: days[0], mode: 'siguiente', done: false }
  const i = days.findIndex((d) => d.id === last.template_id)
  if (sameDay(new Date(last.started_at), now)) return { day: days[i], mode: 'siguiente', done: true, next: days[(i + 1) % days.length] }
  return { day: days[(i + 1) % days.length], mode: 'siguiente', done: false }
}

// Última vez que se usó alguna rutina del programa
export const programLastUsed = (days, history) => {
  const ids = new Set(days.map((d) => d.id))
  return history.find((h) => ids.has(h.template_id))?.started_at || ''
}
