import { nearest, nextUp } from './loads'
import { isLadder, ladderProgression, ladderRest } from './ladder'
export const IMG_BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/'
// Las fotos del catálogo son rutas relativas; las que sube el usuario, direcciones completas
export const imgSrc = (src) => (/^(https?:|blob:|data:)/.test(src) ? src : IMG_BASE + src)

export const EQUIPMENT_GROUPS = [
  ['Peso libre', [
    ['barra', 'Barra olímpica y discos'], ['mancuernas', 'Mancuernas'], ['kettlebell', 'Kettlebells'],
    ['banco', 'Banco plano'], ['banco_inclinado', 'Banco inclinable'], ['rack', 'Rack / jaula'],
    ['balon_medicinal', 'Balón medicinal / slam ball'], ['rueda_abdominal', 'Rueda abdominal'],
  ]],
  ['Máquinas', [
    ['polea', 'Poleas'], ['jalon', 'Jalón'], ['smith', 'Máquina Smith'], ['maquina_prensa', 'Prensa'],
    ['maquina_hack', 'Sentadilla hack'], ['maquina_extension', 'Extensión de cuádriceps'],
    ['maquina_curl_femoral', 'Curl femoral'], ['maquina_gemelos', 'Gemelos'],
    ['maquina_abductor', 'Abductores / aductores'], ['maquina_pecho', 'Press de pecho'],
    ['maquina_contractora', 'Contractora (pec deck)'], ['maquina_hombro', 'Press de hombro'],
    ['maquina_remo', 'Remo en máquina'], ['banco_lumbar', 'Banco de lumbares'],
  ]],
  ['Peso corporal / CrossFit', [
    ['barra_dominadas', 'Barra de dominadas'], ['paralelas', 'Paralelas / fondos'], ['anillas', 'Anillas'],
    ['cajon', 'Cajón pliométrico'], ['comba', 'Comba'], ['cuerda_trepa', 'Cuerda de trepa'],
    ['cuerdas_batalla', 'Cuerdas de batalla'], ['trineo', 'Trineo'],
  ]],
  ['Cardio', [
    ['remo_ergometro', 'Remo ergómetro'], ['bici', 'Bicicleta estática'], ['bici_aire', 'Bici de aire'],
    ['cinta', 'Cinta de correr'], ['eliptica', 'Elíptica'],
  ]],
]
export const EQUIPMENT = Object.fromEntries(EQUIPMENT_GROUPS.flatMap(([, l]) => l))

export const MUSCLES = {
  cuadriceps: 'Cuádriceps', isquios: 'Isquiotibiales', gluteos: 'Glúteos', gemelos: 'Gemelos',
  aductores: 'Aductores', abductores: 'Abductores', pecho: 'Pecho', dorsales: 'Dorsales',
  espalda_media: 'Espalda media', trapecio: 'Trapecio', lumbares: 'Lumbares', hombros: 'Hombros',
  biceps: 'Bíceps', triceps: 'Tríceps', antebrazos: 'Antebrazos', abdominales: 'Abdominales',
  oblicuos: 'Oblicuos', cuerpo_completo: 'Cuerpo completo',
}
export const CATEGORIES = { fuerza: 'Fuerza', crossfit: 'CrossFit', cardio: 'Cardio' }
export const METRICS = {
  peso_reps: { label: 'Peso × reps', fields: ['w', 'r'] },
  reps: { label: 'Repeticiones', fields: ['w', 'r'] },
  tiempo: { label: 'Tiempo', fields: ['t'] },
  cardio: { label: 'Tiempo / distancia', fields: ['t', 'd'] },
  distancia: { label: 'Peso × distancia', fields: ['w', 'd'] },
}
export const FIELD_LABEL = { w: 'kg', r: 'reps', t: 'seg', d: 'm' }

export const isAvailable = (ex, location) =>
  !location || !ex || ex.equipment.every((k) => location.equipment.includes(k))

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const defaultTarget = (ex) => {
  const m = ex?.metric
  if (m === 'tiempo') return { sets: 3, reps: 30, rest: 60 }
  if (m === 'cardio') return { sets: 1, reps: 600, rest: 60 }
  if (m === 'distancia') return { sets: 3, reps: 20, rest: 90 }
  if (ex?.category === 'crossfit') return { sets: 3, reps: 12, rest: 60 }
  return { sets: 3, reps: 10, rest: 90 }
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.round(s))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0')
}
export const fmtDate = (d) => new Date(d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })

export const setVolume = (s) => (s.done && s.w && s.r ? s.w * s.r : 0)
export const sessionVolume = (items) => items.reduce((a, it) => a + it.sets.reduce((b, s) => b + setVolume(s), 0), 0)
// 1RM estimado (Epley)
export const e1rm = (w, r) => (w && r ? Math.round(w * (1 + r / 30)) : 0)

// Sustitutos: mismo músculo principal, disponibles en el lugar, ordenados por coincidencia
export function substitutes(ex, all, location, excludeIds = []) {
  if (!ex) return []
  return all
    .filter((o) => o.id !== ex.id && !excludeIds.includes(o.id) && isAvailable(o, location))
    .map((o) => {
      const p = o.primary_muscles.filter((m) => ex.primary_muscles.includes(m)).length
      const s = o.secondary_muscles.filter((m) => ex.primary_muscles.includes(m)).length
      return { o, score: p * 3 + s + (o.category === ex.category ? 1 : 0) + (o.metric === ex.metric ? 0.5 : 0) }
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => x.o)
}

// Progresión: si la última vez completaste todas las series con las reps objetivo, sugiere subir carga.
// loads: pesos que hay (loads.js); con ellos se propone el siguiente que existe
export const suggestProgression = (last, target, ex, loads) => {
  if (!last || !ex || (ex.metric !== 'peso_reps' && ex.metric !== 'reps')) return null
  // escaleras: más peso si la completaste o el mismo para llegar más arriba (sin peso, ver ladderProgression)
  if (isLadder(target)) { const p = ladderProgression(last, target, ex); return p?.w ? p : null }
  const sets = last.sets.filter((s) => +s.w > 0 && +s.r > 0)
  if (!sets.length) return null
  const top = Math.max(...sets.map((s) => +s.w))
  const goal = +target?.reps || 0
  const hitAll = sets.length >= Math.min(+target?.sets || sets.length, sets.length) && sets.every((s) => +s.r >= goal)
  if (!hitAll) return { w: top, text: `Repite ${top} kg y busca completar ${goal} reps en todas las series.` }
  const step = ex.equipment.includes('mancuernas') || ex.equipment.includes('kettlebell') ? 1 : 2.5
  const w = loads?.length ? nextUp(loads, top) : Math.round((top + step) * 2) / 2
  const k = (v) => String(v).replace('.', ',')
  if (!(w > top)) return { w: top, text: `Completaste ${goal}+ reps con ${k(top)} kg, el más alto que hay: sube reps o series.` }
  return { w, text: `Completaste ${goal}+ reps con ${k(top)} kg: prueba ${k(w)} kg${loads?.length ? ' (el siguiente que hay)' : ''}.` }
}

// Minutos estimados que cuesta un ejercicio pendiente
export const itemMinutes = (it) => isLadder(it.target)
  ? it.sets.reduce((a, s, i) => a + (s.done ? 0 : 40 + (i < it.sets.length - 1 ? ladderRest(it.target, i) : 0)), 0) / 60
  : it.sets.filter((s) => !s.done).length * (40 + (+it.target?.rest || 0)) / 60

// Mejor marca de un ejercicio dentro de una sesión (solo series hechas)
export const bestOfItem = (it) => {
  const sets = (it.sets || []).filter((s) => s.done)
  const n = (v) => +v || 0
  return {
    e1rm: Math.max(0, ...sets.map((s) => e1rm(n(s.w), n(s.r)))),
    maxW: Math.max(0, ...sets.map((s) => n(s.w))),
    maxR: Math.max(0, ...sets.map((s) => n(s.r))),
    maxT: Math.max(0, ...sets.map((s) => n(s.t))),
    maxD: Math.max(0, ...sets.map((s) => n(s.d))),
  }
}
// Serie temporal de un ejercicio (de más antigua a más reciente)
export const exerciseSeries = (history, exId) =>
  [...history].reverse().flatMap((s) => s.items.filter((i) => i.exercise_id === exId && i.status !== 'skipped')
    .map((i) => ({ id: s.id, date: s.started_at, ...bestOfItem(i) })))
    .filter((p) => p.e1rm || p.maxR || p.maxT || p.maxD)
// Qué valor representar para un ejercicio
export const seriesKey = (pts) => (pts.some((p) => p.e1rm) ? 'e1rm' : pts.some((p) => p.maxT) ? 'maxT' : pts.some((p) => p.maxD) ? 'maxD' : 'maxR')
export const SERIES_LABEL = { e1rm: '1RM estimado (kg)', maxT: 'Mejor tiempo (s)', maxD: 'Mejor distancia (m)', maxR: 'Mejores repeticiones' }

// Series de aproximación para un ejercicio pesado: barra vacía × 10, 50 % × 5, 70 % × 3, 85 % × 1 del peso de trabajo de hoy.
// Solo ejercicios de fuerza con peso que no sean de aislamiento. Devuelve [] si no aplica. No cuentan en el volumen.
const ISOLATION = ['biceps', 'triceps', 'antebrazos', 'abdominales', 'oblicuos', 'gemelos']
const BAR = ['barra', 'smith']
export const canWarmup = (ex) => !!ex && ex.metric === 'peso_reps' && ex.category === 'fuerza' && !ex.primary_muscles.every((m) => ISOLATION.includes(m))
export const warmupSets = (ex, work, loads) => {
  if (!canWarmup(ex)) return []
  const w = +work
  if (!w || w < 20) return []
  const bar = ex.equipment.some((k) => BAR.includes(k))
  const r = (v) => (loads?.length ? nearest(loads, v) : Math.max(bar ? 20 : 2.5, Math.round(v / 2.5) * 2.5))
  const out = [...(bar && w >= 40 ? [{ w: 20, r: 10, label: 'Barra vacía' }] : []), { w: r(w * 0.5), r: 5 }, { w: r(w * 0.7), r: 3 }, { w: r(w * 0.85), r: 1 }]
  return out.filter((x) => x.w < w).filter((x, i, a) => i === 0 || x.w > a[i - 1].w)
}
// Qué ejercicios llevan aproximación: los marcados (warmup: true) y el primero pesado que no esté desmarcado (warmup: false).
// list: [{ exercise_id, warmup, w }] en orden (w = peso de trabajo de hoy)
export function warmupPlan(list, exMap) {
  const on = new Set()
  let auto = false
  list.forEach((x, i) => {
    if (x.skip || x.warmup === false || !warmupSets(exMap[x.exercise_id], x.w).length) return
    if (x.warmup === true || !auto) { on.add(i); auto = true }
  })
  return on
}
