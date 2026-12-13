// Ciclos por vueltas: N vueltas al programa (una vuelta = hacer todos sus días, ver queue.js) con progresión
// automática y, si se quiere, la última vuelta de descarga.
// programs.cycle (jsonb): { weeks (= número de vueltas), startRound (vuelta del programa en la que empieza),
//   start: 'YYYY-MM-DD' (día en que empezó, para buscar en el historial), mode: 'peso' | 'reps' | 'mixto' | 'auto', step, repStep, deload }
//   peso: cada vuelta sube el peso de los ejercicios de series (+step; la mitad en mancuernas/kettlebell)
//   reps: cada vuelta una o dos repeticiones más (+5 s en los de tiempo)
//   mixto: cada ejercicio según su tipo (autoRule): con barra, más peso; otros con peso, doble progresión;
//          sin peso, más reps (+5 s los de tiempo); cardio y distancia, igual
//   Cada ejercicio puede tener su propia regla (it.prog = { type: 'peso'|'reps'|'doble'|'series'|'fijo', max? }), ver ruleFor/planFor
//   auto: sin cambios programados; se sigue usando la propuesta de cada día según lo que hiciste
//   deload: la última vuelta es de descarga (mitad de series y 80 % del peso)
// Los campos se llaman week/weeks por los ciclos antiguos (por semanas); ahora cuentan vueltas.
// Lo programado se aplica en Preparar y cada ejercicio cambiado lleva `wk` con sus valores de la rutina (base).
import { GROUPED } from './blocks'
import { usesPlates } from './plates'
import { snap, stepsUp } from './loads'

export const CYCLE_MODES = {
  peso: { label: 'Más peso cada vuelta', short: 'más peso' },
  reps: { label: 'Más repeticiones cada vuelta', short: 'más repeticiones' },
  mixto: { label: 'Según el tipo de ejercicio', short: 'según cada ejercicio' },
  auto: { label: 'Según lo que hagas cada día', short: 'propuesta de cada día' },
}
export const DEFAULT_CYCLE = { weeks: 6, mode: 'mixto', step: 2.5, repStep: 1, deload: true }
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
export const isSetItem = (it) => !(it.block && GROUPED.has(it.block.type)) && !it.circuit

// Reglas de progresión por ejercicio (it.prog = { type, max? } en el ejercicio de la rutina; sin prog, la del programa)
export const PROG_RULES = {
  peso: { label: 'Más peso', hint: 'sube el peso cada vuelta' },
  reps: { label: 'Más reps', hint: 'una o dos repeticiones más cada vuelta (+5 s en los de tiempo)' },
  doble: { label: 'Doble progresión', hint: 'sube las reps hasta el tope y entonces más peso y vuelta a las reps de partida' },
  series: { label: 'Más series', hint: 'una serie más cada vuelta hasta el tope' },
  fijo: { label: 'Sin cambios', hint: 'igual todas las vueltas' },
}
const hasScheme = (it) => Array.isArray(it.scheme) && it.scheme.length > 0
// Regla que toca a cada ejercicio según su tipo (modo «mixto»)
export const autoRule = (ex) => {
  if (!ex) return 'fijo'
  if (ex.metric === 'peso_reps') return usesPlates(ex) ? 'peso' : 'doble'
  if (ex.metric === 'reps' || ex.metric === 'tiempo') return 'reps'
  return 'fijo'
}
// Regla del programa para un ejercicio (sin contar la suya propia)
export const modeRule = (mode, ex) => {
  if (mode === 'mixto') return autoRule(ex)
  if (mode === 'peso') return ex?.metric === 'peso_reps' ? 'peso' : 'fijo'
  if (mode === 'reps') return ex && ex.metric !== 'cardio' && ex.metric !== 'distancia' ? 'reps' : 'fijo'
  return 'fijo'
}
// Regla efectiva: la del ejercicio si la tiene; ajustada a lo que se puede hacer (escaleras: solo el peso)
export const ruleFor = (it, ex, mode) => {
  let r = it.prog?.type || modeRule(mode, ex)
  if (!PROG_RULES[r] || !ex || ex.metric === 'cardio' || ex.metric === 'distancia') return 'fijo'
  if ((r === 'peso' || r === 'doble') && ex.metric !== 'peso_reps') r = r === 'doble' ? 'reps' : 'fijo'
  if (hasScheme(it)) r = r === 'peso' || r === 'doble' ? 'peso' : 'fijo'
  if ((r === 'reps' || r === 'doble') && !(+it.reps > 0)) r = r === 'doble' ? 'peso' : 'fijo'
  if (r === 'series' && !(+it.sets > 0)) r = 'fijo'
  return r
}
// Tope por defecto: doble = reps de partida + 4; series = series de partida + 2
export const ruleMax = (it, rule, repStep = 1) => +it.prog?.max > 0 ? +it.prog.max
  : rule === 'doble' ? +it.reps + 4 * Math.max(1, +repStep || 1) : rule === 'series' ? +it.sets + 2 : null

// Lo programado para la vuelta n (1…) de un ejercicio. baseW = peso de partida (0 si no se sabe: dw dice cuánto sube).
// loads: pesos que hay (loads.js); con ellos cada subida es al siguiente peso que existe.
// Devuelve { sets, reps, weight, dw, timed }
export function planFor(it, ex, info, n, baseW = +it.weight || 0, loads = null) {
  const rule = ruleFor(it, ex, info.mode)
  const k = Math.max(0, n - 1)
  const s = stepFor(ex, info.step)
  const timed = ex?.metric === 'tiempo'
  const r0 = +it.reps || 0
  let sets = +it.sets || null, reps = it.reps ?? null, dw = 0, up = 0
  if (rule === 'peso') { dw = s * k; up = k }
  else if (rule === 'reps') reps = r0 + (timed ? 5 : +info.repStep || 1) * k
  else if (rule === 'doble') {
    const st = +info.repStep || 1
    const L = Math.max(1, Math.floor((ruleMax(it, rule, st) - r0) / st) + 1)
    up = Math.floor(k / L)
    dw = s * up
    reps = r0 + st * (k % L)
  } else if (rule === 'series') sets = Math.min(ruleMax(it, rule), (+it.sets || 1) + k)
  const weight = !(baseW > 0) ? null : loads?.length ? (up ? stepsUp(loads, baseW, up) : baseW) : Math.round((baseW + dw) * 4) / 4
  return { rule, sets, reps, weight, dw, timed }
}

// Tabla vuelta a vuelta de un ejercicio (para ver el plan): [{ n, sets, reps, weight, dw, deload }]
export function cyclePlan(it, ex, cycle, loads = null) {
  const info = { ...DEFAULT_CYCLE, ...cycle }
  const N = +info.weeks || 0
  return Array.from({ length: N }, (_, i) => {
    const n = i + 1
    if (info.deload && n === N && N > 1) {
      const prev = planFor(it, ex, info, N - 1, +it.weight || 0, loads)
      const sets = Math.max(1, Math.ceil((+it.sets || 1) * DELOAD_SETS))
      return { n, deload: true, sets, reps: it.reps ?? null, weight: prev.weight ? snap(loads, roundW(prev.weight * DELOAD_WEIGHT, ex)) : null, dw: 0, timed: prev.timed }
    }
    return { n, ...planFor(it, ex, info, n, +it.weight || 0, loads) }
  })
}

const unitOf = (ex) => (ex?.metric === 'tiempo' ? 's' : 'reps')

// Aplica la vuelta del ciclo a los ejercicios de una rutina.
// history: para la referencia de peso de los ejercicios sin peso en la rutina (su primera sesión del ciclo).
// lastPerf(exId): última vez que se hizo (para la descarga sin peso en la rutina).
// loadsOf(ex): pesos que hay para ese ejercicio en el lugar de hoy (o null)
export function applyWeek(items, info, { exMap, history = [], tplId, lastPerf, loadsOf } = {}) {
  if (!info || info.ended || info.upcoming) return { items, changes: [] }
  const changes = []
  const firstInCycle = [...history].reverse().find((h) => h.template_id === tplId && h.finished_at && new Date(h.started_at) >= parseYmd(info.start))
  // peso de partida: el de la rutina o, sin él, lo más pesado de la primera vez en el ciclo (= vuelta 1)
  const baseOf = (it) => {
    if (+it.weight > 0) return +it.weight
    const ref = firstInCycle?.items.find((i) => i.exercise_id === it.exercise_id)
    return ref ? topW(ref.sets.filter((x) => x.done)) : 0
  }
  const out = items.map((it) => {
    const ex = exMap?.[it.exercise_id]
    if (!ex || !isSetItem(it)) return it
    const name = ex.name || it.exercise_id
    const base = { weight: it.weight ?? null, reps: it.reps ?? null, sets: it.sets ?? null, scheme: it.scheme ?? null }
    const n = { ...it }
    const loads = loadsOf?.(ex) || null
    if (info.deloadNow) {
      const s = Math.max(1, Math.ceil((+it.sets || 1) * DELOAD_SETS))
      if (s !== +it.sets) { n.sets = s; if (Array.isArray(it.scheme)) n.scheme = it.scheme.slice(0, s) }
      if (ex.metric === 'peso_reps') {
        const prev = planFor(it, ex, info, info.weeks - 1, baseOf(it), loads).weight || +it.weight || topW(lastPerf?.(it.exercise_id)?.sets)
        if (prev > 0) n.weight = snap(loads, roundW(prev * DELOAD_WEIGHT, ex))
      }
      if (n.sets === it.sets && n.weight === it.weight) return it
      changes.push({ name, text: `${n.sets} series en vez de ${it.sets}${n.weight !== it.weight ? ` · ${kgs(n.weight)} kg` : ''}` })
      return { ...n, wk: { base, plan: { weight: n.weight, reps: n.reps, sets: n.sets }, deload: true } }
    }
    const p = planFor(it, ex, info, info.week, baseOf(it), loads)
    if (p.rule === 'fijo') return it
    const txt = []
    if (p.sets && p.sets !== +it.sets) { n.sets = p.sets; txt.push(`${p.sets} series en vez de ${it.sets}`) }
    if (p.reps !== null && p.reps !== undefined && +p.reps !== +it.reps) { n.reps = p.reps; txt.push(`de ${it.reps} a ${p.reps} ${unitOf(ex)}`) }
    if (p.weight > 0 && p.weight !== +it.weight) { n.weight = p.weight; txt.push(`${+it.weight > 0 ? `de ${kgs(it.weight)} a ` : ''}${kgs(p.weight)} kg`) }
    if (!txt.length) return it
    changes.push({ name, text: txt.join(' · ') })
    return { ...n, wk: { base, plan: { weight: n.weight, reps: n.reps, sets: n.sets } } }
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

// Ejercicio de la rutina con la base subida (para empezar otro ciclo con más peso): solo los que suben de peso
export const raiseBase = (items, exMap, cycle, times = 2) => items.map((it) => {
  const ex = exMap[it.exercise_id]
  if (!ex || !isSetItem(it) || ex.metric !== 'peso_reps' || !(+it.weight > 0)) return it
  const r = ruleFor(it, ex, cycle.mode)
  if (r !== 'peso' && r !== 'doble') return it
  return { ...it, weight: +it.weight + stepFor(ex, cycle.step) * times }
})
// ¿Algún ejercicio de estas rutinas sube de peso con este ciclo?
export const raisesWeight = (days, exMap, cycle) => days.some((t) => (t.items || []).some((it) => {
  const ex = exMap[it.exercise_id]
  return ex && isSetItem(it) && +it.weight > 0 && ['peso', 'doble'].includes(ruleFor(it, ex, cycle.mode))
}))
