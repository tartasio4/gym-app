// Listas de la compra (tabla `shopping_lists`): { id, name, items: [{ id, name, done, src? }], position }.
// Los productos van dentro de la lista (jsonb): cada cambio guarda la lista entera, así funciona sin cobertura
// con la cola del store. `src` dirá de dónde viene un producto ('menu' cuando se genere desde el menú semanal).
import { uid } from './data'

export const LIM = { list: 80, item: 120, perAdd: 60 }
const clean = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '')
// Mismo producto aunque cambien mayúsculas o tildes
export const itemKey = (s) => clean(s, LIM.item).toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '')

// Añade productos (uno por línea). Los que ya están por comprar no se repiten; si ya estaban en el carro, vuelven a «por comprar».
export function addItems(list, lines) {
  const names = [...new Map((Array.isArray(lines) ? lines : [lines]).map((l) => clean(l, LIM.item)).filter(Boolean).map((n) => [itemKey(n), n])).values()].slice(0, LIM.perAdd)
  const byKey = new Map(list.items.map((i) => [itemKey(i.name), i]))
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
  return n ? { ...list, items: list.items.map((i) => (i.id === id ? { ...i, name: n } : i)) } : list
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
