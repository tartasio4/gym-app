// Escaleras: un ejercicio de un bloque de series con las repeticiones subiendo, bajando o en pirámide.
// En la rutina: `ladder: { from, to, step, dir: 'up' | 'down' | 'pyramid', restPer? }` y `scheme` con los peldaños
// (lo que de verdad se hace: el recorte, la descarga o el ciclo pueden acortarlo), `sets` = peldaños y `reps` = el primero.
// `rest` es el descanso entre peldaños; con `restPer` (s por repetición) el descanso crece con el peldaño.
// En la sesión cada peldaño es una serie normal: volumen y marcas funcionan igual.

export const LADDER_DIRS = { up: 'Subir', down: 'Bajar', pyramid: 'Pirámide' }
export const DEFAULT_LADDER = { from: 3, to: 10, step: 1, dir: 'up' }
const MAX_RUNGS = 30

// Peldaños: 3-4-…-10 (subir), 10-…-3 (bajar) o 3-…-10-…-3 (pirámide, la cima una vez)
export function ladderScheme(l) {
  const a = Math.max(1, Math.round(+l.from || 1)), b = Math.max(1, Math.round(+l.to || 1)), st = Math.max(1, Math.round(+l.step || 1))
  const lo = Math.min(a, b), hi = Math.max(a, b)
  const up = []
  for (let v = lo; v <= hi && up.length < MAX_RUNGS; v += st) up.push(v)
  if (up[up.length - 1] !== hi && up.length < MAX_RUNGS) up.push(hi) // que siempre llegue a la cima
  if (l.dir === 'down') return [...up].reverse()
  if (l.dir === 'pyramid') return [...up, ...up.slice(0, -1).reverse()].slice(0, MAX_RUNGS)
  return up
}

// Campos de la rutina para una escalera (al crearla o cambiarla en el editor)
export function ladderFields(l) {
  const scheme = ladderScheme(l)
  const v = (x) => (x === '' || x == null ? '' : +x) // vacío mientras se escribe
  return { ladder: { from: v(l.from), to: v(l.to), step: v(l.step), dir: l.dir || 'up', ...(l.restPer ? { restPer: +l.restPer } : {}) }, scheme, sets: scheme.length, reps: scheme[0] }
}
// Volver a series normales: sin escalera ni esquema
export const unLadder = (it) => ({ ladder: undefined, scheme: undefined, sets: 3, reps: Math.max(...(it.scheme || [it.reps || 10])) })

export const isLadder = (it) => !!(it?.ladder && Array.isArray(it.scheme) && it.scheme.length)
const steps = (it) => (Array.isArray(it.scheme) ? it.scheme.map(Number) : [])
export const ladderTotal = (it) => steps(it).reduce((a, v) => a + v, 0)

// Descanso después del peldaño i (con restPer, proporcional a sus repeticiones)
export const ladderRest = (it, i) => {
  const l = it?.ladder
  const r = steps(it)[i]
  return l?.restPer && r ? Math.round(r * l.restPer) : +it?.rest || 0
}
// Segundos de descanso de toda la escalera (sin el último peldaño), para la duración
export const ladderRestTotal = (it) => steps(it).slice(0, -1).reduce((a, _, i) => a + ladderRest(it, i), 0)

const unit = (timed) => (timed ? ' s' : ' reps')
// «Escalera 3 a 10 · 8 peldaños · 52 reps» (con el esquema real)
export function ladderText(it, timed, { short = false } = {}) {
  const s = steps(it)
  if (!s.length) return ''
  const dir = it.ladder?.dir
  const first = s[0], peak = dir === 'down' ? s[0] : Math.max(...s), last = s[s.length - 1]
  const range = dir === 'pyramid' ? `${first} a ${peak} y vuelta a ${last}` : `${first} a ${last}`
  const head = `${dir === 'pyramid' ? 'Pirámide' : 'Escalera'} ${range}`
  return short ? `${head}${timed ? ' s' : ''}` : `${head} · ${s.length} peldaños · ${ladderTotal(it)}${unit(timed)}`
}
// Texto del descanso: «15 s» o «2 s por rep»
export const ladderRestText = (it) => (it?.ladder?.restPer ? `${it.ladder.restPer} s por rep` : `${+it?.rest || 0} s`)

// Hasta qué peldaño llegaste la última vez (series hechas) frente a lo que pide la rutina
export function ladderReach(last, it, timed) {
  const s = steps(it)
  const done = (last?.sets || []).filter((x) => x.done !== false)
  if (!s.length || !done.length) return null
  const f = timed ? 't' : 'r'
  const did = done.length
  const peak = Math.max(...done.map((x) => +x[f] || 0))
  return { did, total: s.length, peak, full: did >= s.length, w: Math.max(0, ...done.map((x) => +x.w || 0)) }
}

// Propuesta para una escalera (en vez de suggestProgression): si la completaste, más peso; si no, llegar más arriba
export function ladderProgression(last, it, ex) {
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  const r = ladderReach(last, it, timed)
  if (!r) return null
  const w = r.w
  if (!r.full) {
    const text = `La última vez hiciste ${r.did} de ${r.total} peldaños${it.ladder?.dir === 'down' ? '' : ` (hasta ${r.peak}${unit(timed)})`}: hoy intenta uno más.`
    return { w: w > 0 ? w : null, text }
  }
  if (w > 0 && ex?.metric === 'peso_reps') {
    const step = ex.equipment?.includes('mancuernas') || ex.equipment?.includes('kettlebell') ? 1 : 2.5
    const nw = Math.round((w + step) * 2) / 2
    return { w: nw, text: `Completaste la escalera con ${w} kg: prueba ${nw} kg.` }
  }
  return { w: null, text: 'Completaste la escalera: puedes alargarla un peldaño en la rutina.' }
}
