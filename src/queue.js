// Entrenar por turnos (sin días de la semana): eliges programas y rutinas activos y la app enseña
// la siguiente rutina sin hacer de cada programa.
// programs.active (bool) y programs.rota (jsonb): { round, done: [tplId], skipped: [tplId] }
//   round: vuelta actual (una vuelta = hacer todos los días del programa; la usan los ciclos, ver cycle.js)
//   done: días hechos en esta vuelta; skipped: días saltados, que pasan al final de la vuelta (en orden)
// templates.active (bool): rutina suelta activa; se repite siempre.
import { programDays, sessionTplIds } from './programs'
import { isAvailable } from './data'
import { muscleLoad, overlap, overlapScore, recentLoad } from './recovery'

const uniq = (a) => [...new Set(a)]
const DAY = 864e5

// Días del programa que cuentan (con ejercicios), en su orden
export const queueDays = (templates, programId) => programDays(templates, programId).filter((t) => t.items.length)

// Estado de la vuelta a partir del historial (programas sin `rota` todavía): sigue tras el último día hecho
export function initRota(days, history) {
  const ids = new Set(days.map((d) => d.id))
  const last = history.find((h) => h.finished_at && sessionTplIds(h).some((x) => ids.has(x))) // el historial va del más reciente al más antiguo
  const i = last ? Math.max(...sessionTplIds(last).map((x) => days.findIndex((d) => d.id === x))) : -1
  return { round: 1, done: i >= 0 && i < days.length - 1 ? days.slice(0, i + 1).map((d) => d.id) : [], skipped: [] }
}

// Vuelta limpia: sin ids de días que ya no están en el programa
export function rotaOf(p, days, history) {
  const r = p?.rota || initRota(days, history)
  const ids = new Set(days.map((d) => d.id))
  return { round: +r.round || 1, done: uniq((r.done || []).filter((x) => ids.has(x))), skipped: uniq((r.skipped || []).filter((x) => ids.has(x))) }
}

// Lo que queda de la vuelta, en orden: primero los no saltados y al final los saltados
export function pendingOf(days, rota) {
  const left = days.filter((d) => !rota.done.includes(d.id))
  if (!left.length) return days
  const skipped = rota.skipped.map((id) => left.find((d) => d.id === id)).filter(Boolean)
  return [...left.filter((d) => !rota.skipped.includes(d.id)), ...skipped]
}

// Al terminar una rutina del programa: cuenta como hecha en esta vuelta; si ya están todas, empieza otra
export function advanceRota(rota, days, tplId) {
  const done = uniq([...rota.done, tplId])
  if (days.length && days.every((d) => done.includes(d.id))) return { round: rota.round + 1, done: [], skipped: [] }
  return { ...rota, done, skipped: rota.skipped.filter((x) => x !== tplId) }
}

// Saltar la siguiente: pasa al final de la vuelta (no se pierde)
export function skipRota(rota, days) {
  const pend = pendingOf(days, rota)
  if (pend.length < 2) return rota
  const id = pend[0].id
  return { ...rota, skipped: [...rota.skipped.filter((x) => x !== id), id] }
}

// Programa y día al que pertenece una rutina (una variante cuenta como su original)
export function programOfTemplate(t, templates) {
  if (!t) return null
  if (t.program_id) return t
  const root = t.variant_of && templates.find((x) => x.id === t.variant_of)
  return root?.program_id ? root : null
}

// Entradas activas: programas (con su siguiente rutina) y rutinas sueltas.
// justDone: rutina de la sesión que se está terminando (aún no está en el historial): su programa ya avanza.
export function queueEntries(templates, programs, history, { justDone } = {}) {
  const out = []
  for (const p of programs) {
    if (!p.active || p.archived) continue
    const days = queueDays(templates, p.id)
    if (!days.length) continue
    let rota = rotaOf(p, days, history)
    const jd = justDone && programOfTemplate(templates.find((t) => t.id === justDone), templates)
    if (jd && jd.program_id === p.id) rota = advanceRota(rota, days, jd.id)
    const pend = pendingOf(days, rota)
    const next = pend[0]
    out.push({ key: 'p:' + p.id, p, days, rota, pend, next, pos: days.indexOf(next) + 1, canSkip: pend.length > 1 })
  }
  for (const t of templates) {
    if (!t.active || t.archived || t.program_id || !t.items.length || programOfTemplate(t, templates)) continue
    out.push({ key: 't:' + t.id, t, next: t, days: [t], pend: [t], canSkip: false })
  }
  return out
}

// Cuándo se hizo por última vez algo de la entrada (cualquier día del programa)
const lastOf = (e, history) => { const ids = new Set(e.days.map((d) => d.id)); return history.find((h) => h.finished_at && sessionTplIds(h).some((x) => ids.has(x))) }

// Ordena las entradas y explica la primera: que no repita músculos recientes, la que llevas más días sin hacer
// y la que se puede hacer con el material del lugar.
export function rankEntries(entries, history, exMap, loc, { extraLoad } = {}) {
  if (!entries.length) return []
  const rec = recentLoad(history, exMap)
  const load = { ...rec.load }
  for (const [m, v] of Object.entries(extraLoad || {})) load[m] = (load[m] || 0) + v
  const now = Date.now()
  const scored = entries.map((e) => {
    const today = muscleLoad(e.next.items, exMap)
    const ov = overlapScore(today, load)
    const last = lastOf(e, history)
    const ago = last ? Math.floor((now - new Date(last.started_at)) / DAY) : null
    const missing = loc ? e.next.items.filter((i) => exMap[i.exercise_id] && !isAvailable(exMap[i.exercise_id], loc)).length : 0
    const doneToday = last && new Date(last.started_at).toDateString() === new Date().toDateString()
    const score = ov * 2 + missing * 3 - Math.min(ago ?? 14, 14) + (doneToday ? 20 : 0)
    return { ...e, ov, repeats: overlap(today, load).slice(0, 2).map((o) => o.m), ago, missing, doneToday, score }
  })
  return scored.sort((a, b) => a.score - b.score)
}

// Por qué se sugiere (texto corto)
export function whyText(e, hadRecent) {
  const parts = []
  if (e.ago === null) parts.push('aún no la has hecho')
  else if (e.ago >= 2) parts.push(`hace ${e.ago} días que no lo haces`)
  if (hadRecent && !e.repeats.length) parts.push('no repite lo que entrenaste hace poco')
  if (!e.missing && parts.length) parts.push('tienes todo el material')
  return parts.slice(0, 2).join(' y ')
}
