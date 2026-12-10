// «Tengo X minutos»: recorta una rutina (en bloques) para que quepa en el tiempo disponible, sin IA.
// Va de lo que menos se nota a lo que más: descansos largos, series de accesorios, bloques por tiempo,
// estiramiento, ejercicios accesorios y, por último, series de los principales.
import { blockMinutes, newBlock } from './blocks'
import { estMinutes } from './pace'

const full = (b) => ({ ...newBlock(b.type), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined && v !== null)) })
export const formulaMinutes = (blocks, exMap) => blocks.reduce((a, b) => a + blockMinutes(full(b), exMap), 0)

const setSets = (it, n) => ({ ...it, sets: n, ...(Array.isArray(it.scheme) && it.scheme.length ? { scheme: it.scheme.slice(0, n) } : {}) })
const MAIN = new Set(['normal', 'circuito', 'emom', 'amrap', 'fortime', 'tabata'])

// Ejercicios de series en orden; los dos primeros son los principales y el resto, accesorios
const normalRefs = (blocks) => blocks.flatMap((b, bi) => (b.type === 'normal' ? b.items.map((it, j) => ({ bi, j, it })) : []))
const mapItem = (blocks, bi, j, fn) => blocks.map((b, k) => (k === bi ? { ...b, items: b.items.map((it, jj) => (jj === j ? fn(it) : it)) } : b))

// Pasos posibles, en orden de preferencia. Cada uno devuelve los bloques cambiados o null si ya no aplica.
const STEPS = [
  // 1. Descansos largos entre series (> 90 s) y entre rondas (> 60 s)
  (bs) => {
    let hit = false
    const out = bs.map((b) => {
      if (b.type === 'normal') return { ...b, items: b.items.map((it) => (+it.rest > 90 ? ((hit = true), { ...it, rest: 90 }) : it)) }
      if (b.type === 'circuito' && +b.restRound > 60) { hit = true; return { ...b, restRound: 60 } }
      return b
    })
    return hit ? out : null
  },
  // 2. Una serie menos en el último accesorio que tenga más de 2
  (bs) => {
    const acc = normalRefs(bs).slice(2).reverse().find((r) => +r.it.sets > 2)
    return acc ? mapItem(bs, acc.bi, acc.j, (it) => setSets(it, +it.sets - 1)) : null
  },
  // 3. Bloques por tiempo más cortos (el último primero)
  (bs) => {
    for (let k = bs.length - 1; k >= 0; k--) {
      const b = bs[k]
      if ((b.type === 'circuito' || b.type === 'fortime') && +b.rounds > 2) return bs.map((x, i) => (i === k ? { ...b, rounds: +b.rounds - 1 } : x))
      if ((b.type === 'emom' || b.type === 'amrap') && +b.minutes > 6) return bs.map((x, i) => (i === k ? { ...b, minutes: Math.max(6, +b.minutes - 2) } : x))
      if (b.type === 'tabata' && +b.rounds > 4) return bs.map((x, i) => (i === k ? { ...b, rounds: Math.max(4, +b.rounds - 2) } : x))
    }
    return null
  },
  // 4. Descansos de accesorios a 60 s
  (bs) => {
    const acc = normalRefs(bs).slice(2).filter((r) => +r.it.rest > 60)
    if (!acc.length) return null
    let out = bs
    for (const r of acc) out = mapItem(out, r.bi, r.j, (it) => ({ ...it, rest: 60 }))
    return out
  },
  // 5. Sin estiramiento final
  (bs) => (bs.some((b) => b.type === 'estiramiento') ? bs.filter((b) => b.type !== 'estiramiento') : null),
  // 6. Quitar el último accesorio (siempre quedan al menos dos ejercicios de series)
  (bs) => {
    const refs = normalRefs(bs)
    if (refs.length <= 2) return null
    const last = refs[refs.length - 1]
    return bs.map((b, k) => (k === last.bi ? { ...b, items: b.items.filter((_, j) => j !== last.j) } : b)).filter((b) => b.items.length)
  },
  // 7. Quitar el último bloque de trabajo si hay otro antes
  (bs) => {
    const main = bs.map((b, k) => [b, k]).filter(([b]) => MAIN.has(b.type))
    if (main.length <= 1) return null
    const k = main[main.length - 1][1]
    return bs.filter((_, i) => i !== k)
  },
  // 8. Principales: una serie menos (mínimo 3)
  (bs) => {
    const r = normalRefs(bs).slice(0, 2).reverse().find((x) => +x.it.sets > 3)
    return r ? mapItem(bs, r.bi, r.j, (it) => setSets(it, +it.sets - 1)) : null
  },
  // 9. Calentamiento más corto (solo el primer ejercicio)
  (bs) => {
    const k = bs.findIndex((b) => b.type === 'calentamiento' && b.items.length > 1)
    return k < 0 ? null : bs.map((b, i) => (i === k ? { ...b, items: b.items.slice(0, 1) } : b))
  },
]

export function trimToMinutes(blocks, target, exMap, pace) {
  const totalMinutes = (bs) => (pace ? estMinutes(bs, exMap, pace) : formulaMinutes(bs, exMap))
  let bs = blocks
  let guard = 0
  while (totalMinutes(bs) > target && guard++ < 200) {
    let next = null
    for (const step of STEPS) { next = step(bs); if (next) break }
    if (!next) break
    bs = next
  }
  const minutes = totalMinutes(bs)
  return { blocks: bs, minutes, reached: minutes <= target, changes: describe(blocks, bs, exMap) }
}

// Lista legible de lo que ha cambiado
function describe(before, after, exMap) {
  const out = []
  const name = (it) => exMap[it.exercise_id]?.name || it.exercise_id
  const label = (b) => b.name || { calentamiento: 'Calentamiento', circuito: 'Circuito', emom: 'EMOM', amrap: 'AMRAP', fortime: 'For time', tabata: 'Tabata', estiramiento: 'Estiramiento', normal: 'Series' }[b.type]
  let rests = 0
  for (const b of before) {
    const a = after.find((x) => x.id === b.id)
    if (!a) { out.push(b.type === 'normal' ? `Quitados: ${b.items.map(name).join(', ')}` : `Sin bloque «${label(b)}»`); continue }
    if (+a.rounds !== +b.rounds && b.rounds != null) out.push(`${label(b)}: ${a.rounds} rondas en vez de ${b.rounds}`)
    if (+a.minutes !== +b.minutes && b.minutes != null) out.push(`${label(b)}: ${a.minutes} min en vez de ${b.minutes}`)
    if (+a.restRound !== +b.restRound && b.restRound != null) rests++
    for (const it of b.items) {
      const x = a.items.find((y) => (it._k ? y._k === it._k : y.exercise_id === it.exercise_id))
      if (!x) { out.push(`Quitado: ${name(it)}`); continue }
      if (+x.sets !== +it.sets) out.push(`${name(it)}: ${x.sets} series en vez de ${it.sets}`)
      if (+x.rest !== +it.rest) rests++
    }
  }
  if (rests) out.push(`Descansos más cortos en ${rests} ${rests === 1 ? 'sitio' : 'sitios'}`)
  return out
}
