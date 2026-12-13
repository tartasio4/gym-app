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

export const setDone = (list, id, done) => ({ ...list, items: list.items.map((i) => (i.id === id ? { ...i, done } : i)) })
export const renameItem = (list, id, name) => {
  const n = clean(name, LIM.item)
  // corregido a mano, deja de llevar la cantidad de las recetas
  return n ? { ...list, items: list.items.map((i) => (i.id === id ? { id: i.id, name: n, done: i.done } : i)) } : list
}

// Ingredientes de recetas: { name, qty, unit, from (nombre de la receta o lista de nombres) }. Se suman al mismo producto si ya está
// por comprar (también con otras unidades: «Cebolla (2 + 100 g)»); si estaba en el carro vuelve a «por comprar».
// item.ing = { name, q: { [unidad]: cantidad }, from: [recetas] }
export const ingItemName = (ing) => {
  const q = Object.entries(ing.q || {}).map(([u, n]) => qtyText(n, u)).filter(Boolean)
  return clean(ing.name + (q.length ? ` (${q.join(' + ')})` : ''), LIM.item)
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
    const ing = { name: base.name, q, from: [...new Set([...(base.from || []), ...(g.from ? [].concat(g.from) : [])])] }
    const item = { id: prev?.id || uid(), name: ingItemName(ing), done: false, src: 'receta', ing }
    if (prev) items[at] = item
    else items = [...items, item]
    added++
  }
  return { list: { ...list, items }, added }
}
export const removeItem = (list, id) => ({ ...list, items: list.items.filter((i) => i.id !== id) })
export const uncheckAll = (list) => ({ ...list, items: list.items.map((i) => (i.done ? { ...i, done: false } : i)) })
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
