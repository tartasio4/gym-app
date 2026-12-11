// Planificador de programas: cada sesión del programa es una rutina (template) hecha con «piezas».
// Al soltar una rutina en una sesión se COPIAN sus bloques (la original no cambia). Cada ejercicio copiado
// lleva `pc: { id, name, from }` con la pieza de la que sale; una pieza son los bloques seguidos con el mismo pc.
import { fromBlocks, toBlocks, GUIDE_ONLY } from './blocks'
import { isAvailable, uid } from './data'
import { muscleLoad } from './recovery'
import { PROGRAMS } from './library'

// Pieza de cada bloque: la del primer ejercicio que la tenga (lo añadido a mano en el editor no la lleva)
const blockPiece = (b) => b.items.find((i) => i.pc)?.pc || null

// Grupos de bloques seguidos de la misma pieza: [{ pc, blocks: [índices] }]
export function piecesOf(items = []) {
  const blocks = toBlocks(items)
  const out = []
  blocks.forEach((b, i) => {
    const pc = blockPiece(b)
    const last = out[out.length - 1]
    if (last && (last.pc?.id || null) === (pc?.id || null)) last.blocks.push(i)
    else out.push({ pc, blocks: [i] })
  })
  return out
}
// ¿La sesión está hecha de piezas? (si no, es una rutina normal y no se enseñan)
export const hasPieces = (items = []) => items.some((i) => i.pc)

// Nombre automático: «A + B» con las piezas, o «Sesión N» si está vacía
export const piecesName = (items) => [...new Set(piecesOf(items).filter((g) => g.pc).map((g) => g.pc.name))].join(' + ')
export const isAutoName = (t) => /^(Sesión|Día) \d+$/.test(t.name || '') || (hasPieces(t.items) && t.name === piecesName(t.items))

// Copia los ejercicios de una rutina como pieza nueva: bloques con ids nuevos para no mezclar circuitos
export function asPiece(src) {
  const pc = { id: 'pc' + uid().slice(0, 8), name: src.name, ...(src.id ? { from: src.id } : {}) }
  const blocks = toBlocks(src.items || []).map((b) => ({ ...b, id: 'b' + uid().slice(0, 8), items: b.items.map(({ wk, src: _s, partOf, ...it }) => ({ ...it, pc })) })) // eslint-disable-line no-unused-vars
  return fromBlocks(blocks)
}

export const addPiece = (items, src) => [...(items || []), ...asPiece(src)]

export function removePiece(items, gi) {
  const groups = piecesOf(items), drop = new Set(groups[gi]?.blocks || [])
  return fromBlocks(toBlocks(items).filter((_, i) => !drop.has(i)))
}

export function movePiece(items, gi, d) {
  const groups = piecesOf(items), j = gi + d
  if (j < 0 || j >= groups.length) return items
  ;[groups[gi], groups[j]] = [groups[j], groups[gi]]
  const blocks = toBlocks(items)
  return fromBlocks(groups.flatMap((g) => g.blocks.map((i) => blocks[i])))
}

// Lo que cambia en la rutina de la sesión al tocar sus piezas (nombre automático y «Qué llevar»)
export function sessionPatch(t, items, src) {
  const patch = { id: t.id, items }
  if (isAutoName(t)) patch.name = piecesName(items) || t.name
  if (src?.bag?.length) patch.bag = [...new Set([...(t.bag || []), ...src.bag])]
  if (!t.location_id && src?.location_id) patch.location_id = src.location_id
  return patch
}

// Sesiones de la biblioteca prediseñada como piezas: payload `lib: '<programa>:<n>'`
export function libSession(key) {
  const [pid, n] = String(key).split(':')
  const p = PROGRAMS.find((x) => x.id === pid), s = p?.sessions[+n]
  return s ? { id: null, name: s.name, items: s.items, location_id: null, lib: p.name } : null
}

// ---------- Balance del programa (una vuelta = todas sus sesiones) ----------
const MAIN = 3 // series de un músculo en una sesión para contar como «carga»

export function programBalance(days, exMap, loc) {
  const per = days.map((t) => muscleLoad(t.items, exMap))
  const total = {}
  for (const l of per) for (const [m, v] of Object.entries(l)) total[m] = (total[m] || 0) + v
  const sets = days.reduce((a, t) => a + (t.items || []).filter((i) => !(i.block && GUIDE_ONLY.has(i.block.type))).reduce((s, i) => s + (+i.sets || 0), 0), 0)
  // Sesiones seguidas (también la última con la primera de la vuelta siguiente) que cargan lo mismo
  const overlaps = []
  const n = days.length
  for (let i = 0; i < n && n > 1; i++) {
    const j = (i + 1) % n
    if (n === 2 && i === 1) break
    const both = Object.keys(per[i]).filter((m) => per[i][m] >= MAIN && (per[j][m] || 0) >= MAIN)
    if (both.length) overlaps.push({ a: i, b: j, muscles: both })
  }
  // Material que falta en el lugar
  const missing = loc ? days.map((t, i) => ({ i, ex: [...new Set((t.items || []).map((it) => exMap[it.exercise_id]).filter((e) => e && !isAvailable(e, loc)))] })).filter((x) => x.ex.length) : []
  return { total, sets, overlaps, missing }
}

// ---------- Rellenar una sesión con IA: lo que ya cargan las demás sesiones del programa ----------
const NAME_FOCUS = [
  [/cuerpo\s*completo|full\s*body/i, ['Cuerpo completo']],
  [/empuje|push/i, ['Pecho', 'Hombros', 'Brazos']],
  [/tir[oó]n|pull/i, ['Espalda', 'Brazos']],
  [/torso|upper/i, ['Pecho', 'Espalda', 'Hombros']],
  [/pierna|leg|lower/i, ['Piernas', 'Glúteos']],
  [/pecho/i, ['Pecho']], [/espalda/i, ['Espalda']], [/hombro/i, ['Hombros']], [/brazo/i, ['Brazos']], [/core|abdom/i, ['Core']],
]
export const focusFromName = (name) => NAME_FOCUS.find(([re]) => re.test(name || ''))?.[1] || []
const BIG = ['cuadriceps', 'isquios', 'gluteos', 'pecho', 'dorsales', 'espalda_media', 'hombros', 'biceps', 'triceps', 'abdominales']

// Texto corto (cabe en las notas de la IA, máx. 500) con el resto del programa y los músculos que faltan
export function fillContext(p, days, i, exMap, MUSCLES) {
  const name = (m) => (MUSCLES[m] || m).toLowerCase()
  const per = days.map((t) => muscleLoad(t.items, exMap))
  const top = (l, n) => Object.entries(l).filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]).slice(0, n)
  const others = days.map((t, k) => (k !== i && t.items.length ? `S${k + 1} «${t.name}»: ${top(per[k], 3).map(([m, v]) => `${name(m)} ${Math.round(v)}`).join(', ') || 'poco'}` : null)).filter(Boolean)
  const n = days.length
  const near = n > 1 ? [...new Set([(i - 1 + n) % n, (i + 1) % n])].filter((k) => k !== i) : []
  const avoid = [...new Set(near.flatMap((k) => Object.entries(per[k]).filter(([, v]) => v >= MAIN).map(([m]) => m)))]
  const total = {}
  for (const l of per) for (const [m, v] of Object.entries(l)) total[m] = (total[m] || 0) + v
  const low = others.length ? BIG.filter((m) => (total[m] || 0) < 4 && !avoid.includes(m)) : []
  const auto = isAutoName(days[i] || {})
  const parts = [
    `Sesión ${i + 1} de ${n} del programa «${p.name}»${auto ? '' : `, se llama «${days[i].name}»`}.`,
    others.length ? `Las otras sesiones ya trabajan (series por vuelta): ${others.join('; ')}.` : '',
    avoid.length ? `No cargues mucho ${avoid.slice(0, 5).map(name).join(', ')} (lo hacen la sesión anterior o la siguiente).` : '',
    low.length ? `Poco trabajado en el programa: ${low.slice(0, 6).map(name).join(', ')}.` : '',
  ]
  return parts.filter(Boolean).join(' ').slice(0, 420)
}
