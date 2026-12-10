// Bloques de una rutina: calentamiento, series, circuito, EMOM, AMRAP, For time, Tabata y estiramiento.
// En Supabase la rutina sigue siendo una lista plana de ejercicios: cada ejercicio lleva una copia de la
// configuración de su bloque en `block`. Las rutinas antiguas (sin `block`) se convierten al leerlas.
import { defaultTarget, uid } from './data'

export const BLOCK_TYPES = {
  calentamiento: { label: 'Calentamiento', icon: 'fire', help: 'Guía para entrar en calor. No se guarda en el historial.' },
  normal: { label: 'Series', icon: 'muscle', help: 'Cada ejercicio por separado: series, repeticiones y descanso entre series.' },
  circuito: { label: 'Circuito', icon: 'refresh', help: 'Los ejercicios seguidos, ronda a ronda. Pasas al siguiente con un toque.' },
  emom: { label: 'EMOM', icon: 'alarm', help: 'Cada minuto empieza un ejercicio; se alternan minuto a minuto. Lo que sobra del minuto es descanso.' },
  amrap: { label: 'AMRAP', icon: 'bolt', help: 'Tantas rondas como puedas en el tiempo indicado.' },
  fortime: { label: 'For time', icon: 'stopwatch', help: 'Completa las rondas lo antes posible. Se guarda el tiempo.' },
  tabata: { label: 'Tabata / intervalos', icon: 'pause', help: 'Trabajo y descanso fijos (20/10 en Tabata). Los ejercicios se alternan en cada intervalo.' },
  estiramiento: { label: 'Estiramiento', icon: 'sparkles', help: 'Vuelta a la calma. No se guarda en el historial.' },
}
export const BLOCK_ORDER = ['calentamiento', 'normal', 'circuito', 'emom', 'amrap', 'fortime', 'tabata', 'estiramiento']

// Bloques que se hacen como grupo (todos sus ejercicios juntos) en la sesión
export const GROUPED = new Set(['calentamiento', 'circuito', 'emom', 'amrap', 'fortime', 'tabata', 'estiramiento'])
// Bloques que no se guardan en el historial
export const GUIDE_ONLY = new Set(['calentamiento', 'estiramiento'])

const DEFAULTS = {
  calentamiento: {}, normal: {}, estiramiento: {},
  circuito: { rounds: 3, rest: 15, restRound: 60 },
  emom: { minutes: 10, every: 60 },
  amrap: { minutes: 12 },
  fortime: { rounds: 3, cap: 0 },
  tabata: { rounds: 8, work: 20, rest: 10 },
}
const CFG_KEYS = ['rounds', 'rest', 'restRound', 'minutes', 'every', 'cap', 'work']

export const newBlock = (type = 'normal', extra = {}) => ({ id: 'b' + uid().slice(0, 8), type, name: '', ...DEFAULTS[type], items: [], ...extra })

export const blockLabel = (b) => (b.name ? b.name : BLOCK_TYPES[b.type]?.label || 'Bloque')

// Resumen corto de la configuración: «3 rondas · pausa 15 s · 60 s entre rondas»
export function blockSummary(b) {
  switch (b.type) {
    case 'circuito': return `${b.rounds} rondas · pausa ${b.rest || 0} s · ${b.restRound || 0} s entre rondas`
    case 'emom': return `${b.minutes} min · cada ${b.every || 60} s`
    case 'amrap': return `${b.minutes} min`
    case 'fortime': return `${b.rounds} rondas${b.cap ? ` · límite ${b.cap} min` : ''}`
    case 'tabata': return `${b.rounds} × ${b.work} s trabajo / ${b.rest} s descanso`
    default: return ''
  }
}

// Ejercicio nuevo dentro de un bloque, con valores razonables según el tipo
export function newItem(ex, b) {
  const t = defaultTarget(ex)
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  const it = { _k: uid(), exercise_id: ex.id, sets: t.sets, reps: t.reps, rest: t.rest }
  if (b && GUIDE_ONLY.has(b.type)) Object.assign(it, { sets: 1, reps: timed ? 30 : 10, rest: 0 })
  if (b && GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type)) Object.assign(it, { sets: 1, rest: 0, reps: timed ? 30 : t.reps })
  return it
}

// Cuántos intervalos le tocan al ejercicio k de n en un bloque de `total` intervalos alternos
const share = (total, n, k) => Math.max(1, Math.ceil((total - k) / n))
export const intervalCount = (b) => (b.type === 'emom' ? Math.max(1, Math.round((b.minutes * 60) / (b.every || 60))) : b.type === 'tabata' ? b.rounds : 0)

// Bloques → lista plana para guardar (y para empezar la sesión)
export function fromBlocks(blocks) {
  return blocks.flatMap((b) => {
    const meta = { id: b.id, type: b.type, name: b.name || '' }
    for (const k of CFG_KEYS) if (b[k] !== undefined && b[k] !== '') meta[k] = +b[k]
    const n = b.items.length
    return b.items.map((src, k) => {
      const { _k, circuit, amrap, block, ...it } = src // eslint-disable-line no-unused-vars
      const o = { ...it, block: meta }
      if (GROUPED.has(b.type)) o.circuit = b.id
      if (b.type === 'circuito') { o.sets = +b.rounds || 1; if (!it.restCustom) o.rest = +b.rest || 0 }
      if (b.type === 'fortime') { o.sets = +b.rounds || 1; if (!it.restCustom) o.rest = 0 }
      if (b.type === 'amrap') { o.sets = 1; o.amrap = +b.minutes || 1; if (!it.restCustom) o.rest = 0 }
      if (b.type === 'emom') { o.sets = share(intervalCount(b), n, k); o.rest = 0 }
      if (b.type === 'tabata') { o.sets = share(intervalCount(b), n, k); o.reps = +b.work || 20; o.rest = +b.rest || 0 }
      if (GUIDE_ONLY.has(b.type)) o.rest = 0
      if (!o.restCustom) delete o.restCustom
      return o
    })
  })
}

// Lista plana guardada → bloques editables. Convierte también las rutinas antiguas.
export function toBlocks(items = []) {
  const blocks = []
  let cur = null
  for (const raw of items) {
    const it = { ...raw, _k: uid() }
    if (raw.block) {
      if (!cur || cur.id !== raw.block.id) { cur = { ...DEFAULTS[raw.block.type], ...raw.block, items: [] }; blocks.push(cur) }
      delete it.block; delete it.circuit; delete it.amrap
      cur.items.push(it)
    } else if (raw.circuit) {
      if (!cur || cur.legacyCircuit !== raw.circuit) {
        cur = raw.amrap
          ? { ...newBlock('amrap'), minutes: +raw.amrap, legacyCircuit: raw.circuit }
          : { ...newBlock('circuito'), rounds: +raw.sets || 1, rest: 0, restRound: 0, legacyCircuit: raw.circuit }
        blocks.push(cur)
      }
      delete it.circuit; delete it.amrap
      cur.items.push(it)
    } else {
      if (!cur || cur.type !== 'normal' || cur.fromLegacy !== true) { cur = { ...newBlock('normal'), fromLegacy: true }; blocks.push(cur) }
      cur.items.push(it)
    }
  }
  for (const b of blocks) {
    if (!b.legacyCircuit || b.type !== 'circuito') continue
    // antes, el descanso del último ejercicio era el descanso entre rondas y el resto solían ser 0
    const last = b.items[b.items.length - 1]
    b.restRound = +last.rest || 0; last.rest = 0
    for (const it of b.items) if (+it.rest) it.restCustom = true; else it.rest = 0
  }
  return blocks.map(({ legacyCircuit, fromLegacy, ...b }) => b) // eslint-disable-line no-unused-vars
}

// Segundos de trabajo de una serie: el tiempo indicado en ejercicios de tiempo/cardio; si no, unos 40 s
export const workSeconds = (it, ex) => {
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  return timed && +it.reps > 0 ? +it.reps : 40
}

// Minutos aproximados de un bloque (exMap permite usar la duración real de los ejercicios de tiempo)
export function blockMinutes(b, exMap = {}) {
  const n = b.items.length
  if (!n) return 0
  const work = (it) => workSeconds(it, exMap[it.exercise_id])
  switch (b.type) {
    case 'emom': return +b.minutes || 0
    case 'amrap': return +b.minutes || 0
    case 'tabata': return Math.round(((+b.work || 0) + (+b.rest || 0)) * (+b.rounds || 0) / 60)
    case 'circuito': case 'fortime': {
      const per = b.items.reduce((a, it) => a + work(it) + (b.type === 'circuito' ? (it.restCustom ? +it.rest || 0 : +b.rest || 0) : 0), 0)
      return Math.round(((+b.rounds || 1) * per + Math.max(0, (+b.rounds || 1) - 1) * (+b.restRound || 0)) / 60)
    }
    case 'calentamiento': case 'estiramiento':
      return Math.round(b.items.reduce((a, it) => a + (+it.sets || 1) * work(it), 0) / 60)
    default: return Math.round(b.items.reduce((a, it) => a + (+it.sets || 0) * (work(it) + (+it.rest || 0)), 0) / 60)
  }
}

// Configuración del bloque de un ejercicio de la sesión (también para sesiones de rutinas antiguas)
export function sessionBlock(item) {
  const b = item?.target?.block
  if (b) return b
  if (item?.circuit) return item.target?.amrap ? { id: item.circuit, type: 'amrap', minutes: +item.target.amrap, legacy: true } : { id: item.circuit, type: 'circuito', rounds: +item.target?.sets || item.sets?.length || 1, rest: 0, restRound: 0, legacy: true }
  return null
}

// Bloques que propone la IA ({ type, name, rounds…, items: [{ exercise_id, sets, reps, scheme?, weight?, dist?, rest, note? }] })
// → lista plana de ejercicios de rutina
export function fromAiBlocks(list, exMap) {
  return fromBlocks((list || []).map((b) => {
    const cfg = {}
    for (const k of CFG_KEYS) if (b[k] !== undefined && b[k] !== null) cfg[k] = b[k]
    const nb = newBlock(b.type, { ...cfg, name: b.name || '' })
    nb.items = (b.items || []).filter((it) => exMap[it.exercise_id]).map((it) => {
      const o = { ...newItem(exMap[it.exercise_id], nb), reps: it.reps, rest: it.rest }
      if (!GROUPED.has(b.type) || GUIDE_ONLY.has(b.type)) o.sets = it.sets
      if (it.weight) o.weight = it.weight
      if (it.note) o.note = it.note
      if (it.dist) o.dist = it.dist
      if (it.scheme && b.type === 'normal') { o.scheme = it.scheme; o.sets = it.scheme.length; o.reps = it.scheme[0] }
      if (b.type === 'circuito' && b.rest != null && it.rest && it.rest !== b.rest) o.restCustom = true
      return o
    })
    return nb
  }).filter((b) => b.items.length))
}
