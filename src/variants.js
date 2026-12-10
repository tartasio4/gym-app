// Duplicar rutinas y crear variantes (la misma rutina para otro lugar u otro material)
import { isAvailable } from './data'
import { similarExercises, swapItem } from './components/AiBlocks'

// Copia suelta de una rutina (sin programa ni día de la semana). `extra` sobrescribe campos.
export const copyOf = (t, extra = {}) => ({
  name: `${t.name} (copia)`, location_id: t.location_id || null, notes: t.notes || null, bag: t.bag || null, tags: t.tags || null,
  items: (t.items || []).map((it) => ({ ...it, wk: undefined })), ...extra,
})

// Rutina original de una familia de variantes
export const rootId = (t) => t.variant_of || t.id

// La rutina y sus variantes (la original primero)
export function familyOf(t, templates) {
  const r = rootId(t)
  return templates.filter((x) => x.id === r || x.variant_of === r).sort((a, b) => (a.id === r ? -1 : b.id === r ? 1 : a.name.localeCompare(b.name, 'es')))
}

// Adapta los ejercicios al material de un lugar: primero su plan B, si no uno parecido.
// El ejercicio original pasa a ser plan B de la variante. No arrastra el peso (otro aparato).
export function adaptTo(items, loc, exMap, exercises) {
  const changes = [], missing = []
  const used = new Set(items.map((i) => i.exercise_id))
  const out = items.map((it) => {
    const ex = exMap[it.exercise_id]
    if (!loc || !ex || isAvailable(ex, loc)) return it
    const planB = (it.alts || []).map((id) => exMap[id]).find((e) => e && isAvailable(e, loc) && !used.has(e.id))
    const to = planB || similarExercises(ex, exercises, loc, used, 1)[0]
    if (!to) { missing.push(ex); return it }
    used.add(to.id)
    changes.push({ from: ex, to, planB: !!planB })
    const n = swapItem(it, ex, to)
    n.weight = undefined
    n.alts = [ex.id, ...(it.alts || []).filter((id) => id !== to.id && id !== ex.id)].slice(0, 2)
    return n
  })
  return { items: out, changes, missing }
}
