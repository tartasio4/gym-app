// Listas de la compra (tabla `shopping_lists`): { id, name, items: [{ id, name, done, src? }], position }.
// Los productos van dentro de la lista (jsonb): cada cambio guarda la lista entera, así funciona sin cobertura
// con la cola del store. `src` dirá de dónde viene un producto ('receta' si viene de una receta o del menú semanal).
import { uid } from './data'
import { ingKey, qtyText } from './recipes'

export const LIM = { list: 80, item: 120, perAdd: 60 }
const clean = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '')
// Mismo producto aunque cambien mayúsculas o tildes
// (y en singular: «Cebollas» = «cebolla»; un producto que vino de una receta se compara por su ingrediente)
export const itemKey = (s) => ingKey(clean(s, LIM.item))
const keyOf = (i) => itemKey(i.ing?.name || i.name)

// Añade productos (uno por línea). Los que ya están por comprar no se repiten; si ya estaban en el carro, vuelven a «por comprar».
export function addItems(list, lines) {
  const names = [...new Map((Array.isArray(lines) ? lines : [lines]).map((l) => clean(l, LIM.item)).filter(Boolean).map((n) => [itemKey(n), n])).values()].slice(0, LIM.perAdd)
  const byKey = new Map(list.items.map((i) => [keyOf(i), i]))
  const back = new Set(), added = [], already = []
  for (const n of names) {
    const ya = byKey.get(itemKey(n))
    if (!ya) added.push({ id: uid(), name: n, done: false })
    else if (ya.done) back.add(ya.id)
    else already.push(ya.name)
  }
  const items = [...list.items.map((i) => (back.has(i.id) ? { ...i, done: false } : i)), ...added]
  return { list: { ...list, items }, added: added.length + back.size, already }
}

// En «Todo», marcar o desmarcar vale para todas sus recetas
const full = (i, done) => (i.ing?.from?.length ? { ...i, done, ing: { ...i.ing, got: done ? [...i.ing.from] : [] }, name: ingItemName(i.ing) } : { ...i, done })
export const setDone = (list, id, done) => ({ ...list, items: list.items.map((i) => (i.id === id ? full(i, done) : i)) })
export const renameItem = (list, id, name) => {
  const n = clean(name, LIM.item)
  // corregido a mano, deja de llevar la cantidad de las recetas
  return n ? { ...list, items: list.items.map((i) => (i.id === id ? { id: i.id, name: n, done: i.done } : i)) } : list
}

// Ingredientes de recetas: { name, qty, unit, from (nombre de la receta o lista de nombres), by? }. Se suman al mismo producto si ya está
// por comprar (también con otras unidades: «Cebolla (2 + 100 g)»); si estaba en el carro vuelve a «por comprar».
// item.ing = { name, q: { [unidad]: cantidad }, from: [recetas], by: { [receta]: { q, w?, o? } }, got: [recetas] }
// `by` es lo que necesita cada receta (`w` = cuándo se cocina, «lunes cena»; `o` = orden) y `got` las recetas para las que ya
// está comprado: el nombre del producto dice solo lo que falta y queda en el carro cuando todas sus recetas están cubiertas.
// `by` de entrada: [{ from, qty, unit, w?, o? }]; sin él, con una sola receta en `from`, es todo para esa receta.
export const ingItemName = (ing) => {
  const q = Object.entries(ing.q || {}).map(([u, n]) => qtyText(n, u)).filter(Boolean)
  return clean(ing.name + (q.length ? ` (${q.join(' + ')})` : ''), LIM.item)
}
// Cantidad que falta (sin lo ya comprado para algunas recetas)
export const leftQ = (ing) => {
  const q = { ...(ing.q || {}) }
  for (const r of ing.got || []) for (const [u, n] of Object.entries(ing.by?.[r]?.q || {})) q[u] = (q[u] || 0) - n
  return Object.fromEntries(Object.entries(q).filter(([, n]) => n > 1e-6))
}
const withGot = (i, got) => {
  const ing = { ...i.ing, got: [...new Set(got)].filter((r) => i.ing.from?.includes(r)) }
  const done = !!ing.from?.length && ing.from.every((r) => ing.got.includes(r))
  return { ...i, ing, done, name: ingItemName(done || !ing.got.length ? ing : { ...ing, q: leftQ(ing) }) }
}
export function addIngredients(list, ings) {
  let items = [...list.items]
  let added = 0
  for (const g of ings) {
    const name = clean(g.name, 80)
    if (!name) continue
    const k = itemKey(name)
    const idx = items.findIndex((i) => keyOf(i) === k && !i.done)
    const at = idx >= 0 ? idx : items.findIndex((i) => keyOf(i) === k)
    const prev = at >= 0 ? items[at] : null
    const base = prev?.ing && idx >= 0 ? prev.ing : { name: prev?.ing?.name || name, q: {}, from: [] }
    const q = { ...base.q }
    if (g.qty > 0) q[g.unit || 'ud'] = (q[g.unit || 'ud'] || 0) + g.qty
    const from = g.from ? [].concat(g.from) : []
    const parts = g.by || (from.length === 1 ? [{ from: from[0], qty: g.qty, unit: g.unit }] : [])
    const by = { ...(base.by || {}) }
    for (const p of parts) {
      if (!p.from) continue
      const b = { ...(by[p.from] || {}), q: { ...(by[p.from]?.q || {}) } }
      if (p.qty > 0) b.q[p.unit || 'ud'] = (b.q[p.unit || 'ud'] || 0) + p.qty
      if (p.w) b.w = p.w
      if (p.o != null) b.o = p.o
      by[p.from] = b
    }
    const ing = { name: base.name, q, from: [...new Set([...(base.from || []), ...from, ...parts.map((p) => p.from).filter(Boolean)])], by }
    // lo que se vuelve a pedir para una receta deja de estar comprado para ella
    const got = (base.got || []).filter((r) => !from.includes(r) && !parts.some((p) => p.from === r))
    const item = withGot({ id: prev?.id || uid(), name, done: false, src: 'receta', ing }, got)
    if (prev) items[at] = item
    else items = [...items, item]
    added++
  }
  return { list: { ...list, items }, added }
}
// Marcar un producto solo para una receta
export const setGot = (list, id, recipe, on) => ({
  ...list,
  items: list.items.map((i) => {
    if (i.id !== id || !i.ing?.from?.length) return i
    const got = i.done ? [...i.ing.from] : i.ing.got || []
    return withGot(i, on ? [...got, recipe] : got.filter((r) => r !== recipe))
  }),
})
// ¿Está comprado para esta receta?
export const gotFor = (i, recipe) => i.done || !!i.ing?.got?.includes(recipe)

// Lo de la lista agrupado por receta: [{ key (null = Otros), name, w, o, rows: [{ i, need, got, others }], done, total }]
// Un producto de varias recetas sale en cada una con lo que necesita esa (`need`, null si no se sabe) y en `others` las demás que aún lo esperan.
export function recipeGroups(list) {
  const groups = new Map()
  const get = (key) => {
    if (!groups.has(key)) groups.set(key, { key, name: key || 'Otros', w: null, o: null, rows: [] })
    return groups.get(key)
  }
  for (const i of list.items) {
    const from = i.ing?.from || []
    if (!from.length) { get(null).rows.push({ i, need: null, got: i.done, others: [] }); continue }
    for (const r of from) {
      const g = get(r), b = i.ing.by?.[r]
      if (b?.w && !g.w) g.w = b.w
      if (b?.o != null && (g.o == null || b.o < g.o)) g.o = b.o
      const need = b ? Object.entries(b.q || {}).map(([u, n]) => qtyText(n, u)).filter(Boolean).join(' + ') : from.length === 1 ? Object.entries(i.ing.q || {}).map(([u, n]) => qtyText(n, u)).filter(Boolean).join(' + ') : null
      get(r).rows.push({ i, need, got: gotFor(i, r), others: from.filter((x) => x !== r && !gotFor(i, x)) })
    }
  }
  const out = [...groups.values()].map((g) => ({ ...g, rows: [...g.rows.filter((x) => !x.got), ...g.rows.filter((x) => x.got)], done: g.rows.filter((x) => x.got).length, total: g.rows.length }))
  const rank = (g) => (g.key === null ? 1 : 0)
  return out.sort((a, b) => (a.done === a.total) - (b.done === b.total) || rank(a) - rank(b) || String(a.o ?? '~').localeCompare(String(b.o ?? '~')) || a.name.localeCompare(b.name, 'es'))
}
export const hasRecipes = (list) => list.items.some((i) => i.ing?.from?.length)
export const removeItem = (list, id) => ({ ...list, items: list.items.filter((i) => i.id !== id) })
export const uncheckAll = (list) => ({ ...list, items: list.items.map((i) => (i.done || i.ing?.got?.length ? full(i, false) : i)) })
export const removeDone = (list) => ({ ...list, items: list.items.filter((i) => !i.done) })
export const cleanName = (s) => clean(s, LIM.list)

export function listStatus(l) {
  const done = l.items.filter((i) => i.done).length, left = l.items.length - done
  if (!l.items.length) return 'Vacía'
  if (!left) return 'Todo comprado'
  return `${left} por comprar${done ? ` · ${done} en el carro` : ''}`
}

// Texto para enviar o copiar: lo que falta por comprar
export const listText = (l) => [l.name, ...l.items.filter((i) => !i.done).map((i) => '- ' + i.name)].join('\n')
