// Ciclos por vueltas: N vueltas al programa (una vuelta = hacer todos sus días, ver queue.js) con progresión
// automática y, si se quiere, la última vuelta de descarga.
// programs.cycle (jsonb): { weeks (= número de vueltas), startRound (vuelta del programa en la que empieza),
//   start: 'YYYY-MM-DD' (día en que empezó, para buscar en el historial), mode: 'peso' | 'reps' | 'auto', step, repStep, deload }
//   peso: cada vuelta sube el peso de los ejercicios de series (+step; la mitad en mancuernas/kettlebell)
//   reps: cada vuelta una o dos repeticiones más (+5 s en los de tiempo)
//   auto: sin cambios programados; se sigue usando la propuesta de cada día según lo que hiciste
//   deload: la última vuelta es de descarga (mitad de series y 80 % del peso)
// Los campos se llaman week/weeks por los ciclos antiguos (por semanas); ahora cuentan vueltas.
// Lo programado se aplica en Preparar y cada ejercicio cambiado lleva `wk` con sus valores de la rutina (base).
import { GROUPED } from './blocks'

export const CYCLE_MODES = {
  peso: { label: 'Más peso cada vuelta', short: 'más peso' },
  reps: { label: 'Más repeticiones cada vuelta', short: 'más repeticiones' },
  auto: { label: 'Según lo que hagas cada día', short: 'propuesta de cada día' },
}
export const DEFAULT_CYCLE = { weeks: 6, mode: 'peso', step: 2.5, repStep: 1, deload: true }
export const DELOAD_SETS = 0.5
export const DELOAD_WEIGHT = 0.8

const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d) }

export const ymdToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
// Vuelta actual del programa (queue.js)
export const programRound = (program) => +program?.rota?.round || 1

// En qué vuelta del ciclo estamos (1…weeks); ended si ya se hicieron todas, upcoming si empieza en la próxima vuelta
export function cycleInfo(program) {
  const c = program?.cycle
  if (!c?.weeks) return null
  const week = programRound(program) - (+c.startRound || 1) + 1
  return { ...DEFAULT_CYCLE, ...c, start: c.start || '1970-01-01', week, ended: week > c.weeks, upcoming: week < 1, deloadNow: !!c.deload && week === +c.weeks }
}

export const isDumbbell = (ex) => (ex?.equipment || []).some((k) => k === 'mancuernas' || k === 'kettlebell')
export const stepFor = (ex, step) => (isDumbbell(ex) ? Math.max(1, Math.floor(step / 2)) : +step)
const roundW = (w, ex) => (isDumbbell(ex) ? Math.round(w) : Math.round(w / 2.5) * 2.5)
const kgs = (w) => String(+w).replace('.', ',')
const topW = (sets) => Math.max(0, ...(sets || []).filter((s) => s.done !== false).map((s) => +s.w || 0))

export const cycleLabel = (info) => !info ? '' : info.upcoming ? 'Empieza en la próxima vuelta' : info.ended ? `Ciclo de ${info.weeks} vueltas terminado` : `Vuelta ${info.week} de ${info.weeks}${info.deloadNow ? ' · descarga' : ''}`

// Ejercicios de series (no circuitos ni bloques por tiempo)
const isSetItem = (it) => !(it.block && GROUPED.has(it.block.type)) && !it.circuit

// Aplica la vuelta del ciclo a los ejercicios de una rutina.
// history: para la referencia de peso de los ejercicios sin peso en la rutina (su primera sesión del ciclo).
// lastPerf(exId): última vez que se hizo (para la descarga sin peso en la rutina).
export function applyWeek(items, info, { exMap, history = [], tplId, lastPerf } = {}) {
  if (!info || info.ended || info.upcoming) return { items, changes: [] }
  const changes = []
  const firstInCycle = [...history].reverse().find((h) => h.template_id === tplId && h.finished_at && new Date(h.started_at) >= parseYmd(info.start))
  // cada vuelta tiene un día de cada: la primera vez que se hizo en el ciclo fue la vuelta 1
  const refWeek = firstInCycle ? 1 : 0
  // peso programado para la vuelta n
  const plannedW = (it, ex, n) => {
    const s = stepFor(ex, info.step)
    if (+it.weight > 0) return +it.weight + s * (n - 1)
    const ref = firstInCycle?.items.find((i) => i.exercise_id === it.exercise_id)
    const w = ref ? topW(ref.sets.filter((x) => x.done)) : 0
    return w > 0 ? w + s * (n - refWeek) : 0
  }
  const out = items.map((it) => {
    const ex = exMap?.[it.exercise_id]
    if (!ex || !isSetItem(it)) return it
    const name = ex.name || it.exercise_id
    const base = { weight: it.weight ?? null, reps: it.reps ?? null, sets: it.sets ?? null, scheme: it.scheme ?? null }
    const n = { ...it }
    if (info.deloadNow) {
      const s = Math.max(1, Math.ceil((+it.sets || 1) * DELOAD_SETS))
      if (s !== +it.sets) { n.sets = s; if (Array.isArray(it.scheme)) n.scheme = it.scheme.slice(0, s) }
      if (ex.metric === 'peso_reps') {
        const prev = (info.mode === 'peso' ? plannedW(it, ex, info.weeks - 1) : +it.weight) || topW(lastPerf?.(it.exercise_id)?.sets)
        if (prev > 0) n.weight = roundW(prev * DELOAD_WEIGHT, ex)
      }
      if (n.sets === it.sets && n.weight === it.weight) return it
      changes.push({ name, text: `${n.sets} series en vez de ${it.sets}${n.weight !== it.weight ? ` · ${kgs(n.weight)} kg` : ''}` })
      return { ...n, wk: { base, plan: { weight: n.weight, reps: n.reps, sets: n.sets }, deload: true } }
    }
    const k = info.week - 1
    if (info.mode === 'peso' && ex.metric === 'peso_reps') {
      const w = plannedW(it, ex, info.week)
      if (!(w > 0) || w === +it.weight) return it
      n.weight = Math.round(w * 4) / 4
      changes.push({ name, text: `${+it.weight > 0 ? `de ${kgs(it.weight)} a ` : ''}${kgs(n.weight)} kg` })
      return { ...n, wk: { base, plan: { weight: n.weight, reps: n.reps, sets: n.sets } } }
    }
    if (info.mode === 'reps' && k > 0 && !(Array.isArray(it.scheme) && it.scheme.length) && Number.isFinite(+it.reps) && +it.reps > 0) {
      const timed = ex.metric === 'tiempo'
      if (ex.metric === 'cardio' || ex.metric === 'distancia') return it
      n.reps = +it.reps + (timed ? 5 : +info.repStep || 1) * k
      changes.push({ name, text: `de ${it.reps} a ${n.reps} ${timed ? 's' : 'reps'}` })
      return { ...n, wk: { base, plan: { weight: n.weight, reps: n.reps, sets: n.sets } } }
    }
    return it
  })
  return { items: out, changes }
}

// Antes de guardar en la rutina: lo que sigue igual que lo programado vuelve a su valor de base
// (lo que se haya cambiado a mano se guarda tal cual)
export const unWeek = (items) => items.map((it) => {
  if (!it.wk) return it
  const { wk, ...n } = it
  for (const f of ['weight', 'reps', 'sets']) {
    if (n[f] !== wk.plan?.[f]) continue
    if (wk.base[f] === null || wk.base[f] === undefined) delete n[f]; else n[f] = wk.base[f]
  }
  if (n.sets === wk.base.sets && wk.base.scheme) n.scheme = wk.base.scheme
  return n
})

// Ejercicio de la rutina con la base subida (para empezar otro ciclo con más peso)
export const raiseBase = (items, exMap, step, times = 2) => items.map((it) => {
  const ex = exMap[it.exercise_id]
  if (!ex || !isSetItem(it) || ex.metric !== 'peso_reps' || !(+it.weight > 0)) return it
  return { ...it, weight: +it.weight + stepFor(ex, step) * times }
})
