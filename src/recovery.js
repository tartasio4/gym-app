// Aviso de recuperación: ¿la sesión de hoy carga mucho los mismos músculos que lo entrenado hace poco?
// Carga = series por músculo (principal 1, secundario 0,5). Calentamiento y estiramiento no cuentan.
import { GUIDE_ONLY } from './blocks'

const RECENT_H = 52 // ayer o anteayer
const MIN_SETS = 3 // a partir de cuántas series en ambos lados se avisa

// items: de una rutina (sets = número) o de una sesión del historial (sets = lista; solo las hechas)
export function muscleLoad(items, exMap) {
  const load = {}
  for (const it of items || []) {
    if (it.block && GUIDE_ONLY.has(it.block.type)) continue
    const n = Array.isArray(it.sets) ? (it.status === 'skipped' ? 0 : it.sets.filter((s) => s.done).length) : +it.sets || 0
    const ex = exMap[it.exercise_id]
    if (!n || !ex) continue
    for (const m of ex.primary_muscles || []) load[m] = (load[m] || 0) + n
    for (const m of ex.secondary_muscles || []) load[m] = (load[m] || 0) + n * 0.5
  }
  return load
}

// Sesiones de las últimas ~52 h y su carga sumada
export function recentLoad(history, exMap, now = Date.now()) {
  const recent = history.filter((h) => h.source !== 'rapido' && h.finished_at && now - new Date(h.started_at) < RECENT_H * 3600e3)
  const load = {}
  for (const h of recent) for (const [m, v] of Object.entries(muscleLoad(h.items, exMap))) load[m] = (load[m] || 0) + v
  return { sessions: recent, load }
}

// Músculos que se repiten con carga alta en ambos lados (los más cargados primero)
export const overlap = (today, recent) => Object.keys(today)
  .filter((m) => today[m] >= MIN_SETS && (recent[m] || 0) >= MIN_SETS)
  .map((m) => ({ m, today: today[m], recent: recent[m] }))
  .sort((a, b) => b.recent + b.today - a.recent - a.today)

// Cuánto se pisan dos cargas (para comparar alternativas)
export const overlapScore = (today, recent) => Object.keys(today).reduce((a, m) => a + Math.min(today[m], recent[m] || 0), 0)
