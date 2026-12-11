// Datos para la lista de rutinas: tipo (fuerza, metcon, cardio), músculos principales y última vez que se hizo
import { GUIDE_ONLY } from './blocks'
import { muscleLoad } from './recovery'
import { sessionTplIds } from './programs'

export const KINDS = { fuerza: 'Fuerza', metcon: 'Metcon', cardio: 'Cardio' }
const METCON = new Set(['circuito', 'emom', 'amrap', 'fortime', 'tabata'])

// Tipo de rutina según lo que tiene la mayoría de sus ejercicios (sin calentamiento ni estiramiento)
export function tplKind(t, exMap) {
  const items = (t.items || []).filter((i) => !(i.block && GUIDE_ONLY.has(i.block.type)))
  if (!items.length) return null
  const cardio = items.filter((i) => { const ex = exMap[i.exercise_id]; return ex?.category === 'cardio' || ex?.metric === 'cardio' }).length
  if (cardio * 2 >= items.length) return 'cardio'
  const met = items.filter((i) => (i.block && METCON.has(i.block.type)) || i.circuit || i.amrap).length
  return met * 2 >= items.length ? 'metcon' : 'fuerza'
}

// Músculos con más series (principal 1, secundario 0,5), los n primeros
export const tplMuscles = (t, exMap, n = 3) => Object.entries(muscleLoad(t.items, exMap)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([m]) => m)

// Fecha de la última sesión de cada rutina
export function lastDoneMap(history) {
  const m = {}
  for (const h of history) if (h.finished_at) for (const id of sessionTplIds(h)) if (!m[id]) m[id] = h.started_at
  return m
}
export const agoText = (d) => {
  if (!d) return 'aún sin hacer'
  const a = new Date(d); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0)
  const n = Math.round((b - a) / 864e5)
  return n <= 0 ? 'hecha hoy' : n === 1 ? 'hecha ayer' : n < 14 ? `hace ${n} días` : n < 60 ? `hace ${Math.round(n / 7)} semanas` : `hace ${Math.round(n / 30)} meses`
}

// Etiquetas: texto corto, sin repetir (sin distinguir mayúsculas)
export const cleanTag = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 24)
export const allTags = (templates) => [...new Map(templates.flatMap((t) => t.tags || []).map((x) => [x.toLowerCase(), x])).values()].sort((a, b) => a.localeCompare(b, 'es'))
