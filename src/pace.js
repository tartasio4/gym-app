// Duración realista: tu ritmo sacado del historial en vez de la fórmula fija (40 s por serie + descanso).
// Modelo: minutos = (series × (trabajo + descanso) × k + bloques por tiempo + cambios × c) / 60
//   k = cuánto tardas de verdad en cada serie con su descanso respecto a lo previsto (1 = justo lo previsto)
//   c = segundos que se van en cada cambio de ejercicio o de bloque (preparar, moverse, ajustar el aparato…)
// Con la hora de cada serie (`at` en las series hechas) k sale de lo que pasa entre una serie y la siguiente;
// sin ella, de la duración total de las sesiones suponiendo 60 s por cambio.
import { GROUPED, blockMinutes, newBlock, toBlocks, workSeconds } from './blocks'
import { isLadder, ladderRestTotal } from './ladder'

export const DEFAULT_CHANGE = 60
const MAX_SESSIONS = 15
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const full = (b) => ({ ...newBlock(b.type), ...Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && v !== null && k !== 'items')), items: b.items })

// Partes de una rutina (en bloques): segundos que dependen de tu ritmo, segundos fijos y número de cambios
export function breakdown(blocks, exMap) {
  let V = 0, F = 0, N = 0
  for (const b0 of blocks || []) {
    if (!b0.items?.length) continue
    const b = full(b0)
    if (b.type === 'normal') {
      for (const it of b.items) {
        const n = +it.sets || 0
        if (!n) continue
        if (isLadder(it)) { // escalera: trabajo según sus peldaños y descanso medio entre ellos
          const sch = it.scheme.map(Number), avg = sch.reduce((x, v) => x + v, 0) / sch.length
          V += n * (workSeconds({ ...it, reps: avg }, exMap[it.exercise_id]) + ladderRestTotal(it) / Math.max(1, sch.length - 1))
        } else V += n * (workSeconds(it, exMap[it.exercise_id]) + (+it.rest || 0))
        N++
      }
    } else if (b.type === 'circuito' || b.type === 'fortime') { V += blockMinutes(b, exMap) * 60; N++ }
    else { F += blockMinutes(b, exMap) * 60; N++ } // emom, amrap, tabata, calentamiento y estiramiento duran lo que duran
  }
  return { V, F, N }
}

// Minutos estimados de una rutina en bloques (sin ritmo propio: la fórmula de siempre)
export function estMinutes(blocks, exMap, pace) {
  const { V, F, N } = breakdown(blocks, exMap)
  return pace ? (V * pace.k + F + N * pace.c) / 60 : (V + F) / 60
}

// Una sesión del historial como rutina en bloques con solo lo hecho
const doneSets = (it) => (it.status === 'skipped' ? 0 : (it.sets || []).filter((s) => s.done).length)
function sessionBlocks(h) {
  const items = (h.items || []).map((it) => ({ ...(it.target || {}), exercise_id: it.exercise_id, sets: doneSets(it) }))
  const blocks = toBlocks(items)
  // los bloques en grupo cuentan enteros si se hizo algo; los de series, solo las series hechas
  return blocks.filter((b) => (GROUPED.has(b.type) ? b.items.some((i) => i.sets > 0) : true))
}

// Tu ritmo a partir de las últimas sesiones terminadas; null si aún no hay datos suficientes
export function computePace(history, templates, exMap) {
  const tplMap = Object.fromEntries((templates || []).map((t) => [t.id, t]))
  const recent = (history || []).filter((h) => h.source !== 'rapido' && h.finished_at && h.items?.length).slice(0, MAX_SESSIONS)

  // 1) Con la hora de cada serie: tiempo real entre series del mismo ejercicio frente a trabajo + descanso
  const within = [], trans = []
  for (const h of recent) {
    const evs = []
    for (const it of h.items) {
      if (it.target?.block && GROUPED.has(it.target.block.type)) continue
      const plan = workSeconds(it.target || {}, exMap[it.exercise_id]) + (+it.target?.rest || 0)
      for (const s of it.sets || []) if (s.done && s.at) evs.push({ at: +s.at, uid: it.uid, plan, work: workSeconds(it.target || {}, exMap[it.exercise_id]), rest: +it.target?.rest || 0 })
    }
    evs.sort((a, b) => a.at - b.at)
    for (let i = 1; i < evs.length; i++) {
      const a = evs[i - 1], b = evs[i], g = (b.at - a.at) / 1000
      if (g <= 5 || g > 900) continue // pausas largas o series marcadas a la vez
      if (a.uid === b.uid) { if (a.plan > 0) within.push(g / a.plan) } else trans.push({ g, a, b })
    }
  }

  // 2) Duración total de cada sesión (sin las que se quedaron abiertas horas)
  const rows = []
  for (const h of recent) {
    const R = (new Date(h.finished_at) - new Date(h.started_at)) / 1000
    if (!(R >= 300 && R <= 4 * 3600)) continue
    const bd = breakdown(sessionBlocks(h), exMap)
    // el calentamiento y el estiramiento no se guardan en el historial: se suponen hechos como en la rutina
    const tpl = tplMap[h.template_id]
    if (tpl) {
      const guide = breakdown(toBlocks(tpl.items).filter((b) => b.type === 'calentamiento' || b.type === 'estiramiento'), exMap)
      bd.F += guide.F; bd.N += guide.N
    }
    if (bd.V >= 180) rows.push({ R, ...bd })
  }

  let k, c, from
  if (within.length >= 8) {
    k = clamp(median(within), 0.5, 3)
    const cs = rows.filter((r) => r.N).map((r) => (r.R - r.F - r.V * k) / r.N)
    c = cs.length >= 2 ? clamp(median(cs), 0, 300)
      : trans.length >= 3 ? clamp(median(trans.map((t) => t.g - (t.a.rest + t.b.work) * k)), 0, 300)
      : DEFAULT_CHANGE
    from = 'sets'
  } else if (rows.length >= 2) {
    c = DEFAULT_CHANGE
    k = clamp(median(rows.map((r) => (r.R - r.F - r.N * c) / r.V)), 0.5, 3)
    from = 'total'
  } else return null
  return { k: Math.round(k * 100) / 100, c: Math.round(c), sessions: rows.length, sets: within.length, from }
}

// Texto corto para explicar de dónde sale la estimación
export function paceText(p) {
  if (!p) return ''
  const pct = Math.round((p.k - 1) * 100)
  const serie = Math.abs(pct) < 5 ? 'vas a tu ritmo previsto en cada serie' : pct > 0 ? `cada serie con su descanso te lleva un ${pct} % más de lo previsto` : `cada serie con su descanso te lleva un ${-pct} % menos de lo previsto`
  const lead = p.from === 'sets' ? `Con lo que tardas entre series (${p.sets} medidas)` : `Con tus últimas ${p.sessions} sesiones`
  const cambio = p.from === 'sets' ? `unos ${p.c} s por cambio de ejercicio` : 'cuento 1 min por cambio de ejercicio'
  return `${lead}: ${serie} y ${cambio}.`
}

// Minutos que quedan de una sesión en marcha (ejercicios pendientes y sus series sin hacer)
export function remainingMinutes(items, exMap, pace) {
  const left = (items || []).filter((i) => i.status === 'pending')
    .map((i) => ({ ...(i.target || {}), exercise_id: i.exercise_id, sets: (i.sets || []).filter((s) => !s.done).length }))
    .filter((i) => i.sets > 0 || (i.block && GROUPED.has(i.block.type)))
  return estMinutes(toBlocks(left), exMap, pace)
}
