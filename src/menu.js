// Menú semanal (tabla `meal_plans`, una fila por semana: week = lunes YYYY-MM-DD, people, meals).
// meals: [{ id, day: 1-7, meal: 'almuerzo' | 'cena', ...una de estas }]
//   cocinar:  { recipe_id, name, servings, listed? }   (servings = raciones que se cocinan)
//   sobras:   { from: id de la comida cocinada, name }
//   otra cosa: { text }                                 («Cena fuera», «Bocadillo»…)
// Una comida cocinada da para floor(servings / people) comidas: la de ese día y sus sobras.
import { uid } from './data'
import { ingKey, isPantry, scaleQty } from './recipes'

export const MEALS = [['almuerzo', 'Almuerzo'], ['cena', 'Cena']]
export const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const DAYS_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const mondayOf = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x) }
export const addWeeks = (week, n) => { const d = parseDay(week); d.setDate(d.getDate() + 7 * n); return ymd(d) }
export const dateOf = (week, day) => { const d = parseDay(week); d.setDate(d.getDate() + day - 1); return d }
export const isWeek = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && mondayOf(parseDay(s)) === s

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
export function weekLabel(week, today = mondayOf()) {
  const diff = Math.round((parseDay(week) - parseDay(today)) / (7 * 864e5))
  if (diff === 0) return 'Esta semana'
  if (diff === 1) return 'La semana que viene'
  if (diff === -1) return 'La semana pasada'
  const a = dateOf(week, 1), b = dateOf(week, 7)
  return a.getMonth() === b.getMonth() ? `${a.getDate()}-${b.getDate()} ${MONTHS[b.getMonth()]}` : `${a.getDate()} ${MONTHS[a.getMonth()]} - ${b.getDate()} ${MONTHS[b.getMonth()]}`
}

// Orden de los huecos: lunes almuerzo = 0, lunes cena = 1…
export const slotN = (day, meal) => (day - 1) * 2 + (meal === 'cena' ? 1 : 0)
export const slotOf = (n) => ({ day: Math.floor(n / 2) + 1, meal: n % 2 ? 'cena' : 'almuerzo' })
export const slotText = (day, meal, long) => `${(long ? DAYS : DAYS_SHORT)[day - 1]} · ${meal === 'cena' ? 'cena' : 'almuerzo'}`
export const entryAt = (meals, day, meal) => meals.find((m) => m.day === day && m.meal === meal)

export const isCook = (m) => !!m?.recipe_id
export const leftoversOf = (meals, cook) => meals.filter((m) => m.from === cook.id)
export const portions = (servings, people) => Math.max(1, Math.floor((servings || 1) / (people || 2)))
// Cuántas comidas más (sobras) quedan sin colocar
export const spare = (meals, cook, people) => portions(cook.servings, people) - 1 - leftoversOf(meals, cook).length

// Huecos libres desde el siguiente a `from` (n = slotN), hasta el domingo
export const freeSlots = (meals, from = -1) => {
  const out = []
  for (let n = from + 1; n < 14; n++) { const s = slotOf(n); if (!entryAt(meals, s.day, s.meal)) out.push(s) }
  return out
}

export function addCook(meals, { day, meal, recipe, servings, leftovers = [] }) {
  const cook = { id: uid(), day, meal, recipe_id: recipe.id, name: recipe.name, servings }
  const rest = meals.filter((m) => !(m.day === day && m.meal === meal) && !leftovers.some((s) => s.day === m.day && s.meal === m.meal))
  return [...rest, cook, ...leftovers.map((s) => ({ id: uid(), day: s.day, meal: s.meal, from: cook.id, name: recipe.name }))]
}
export const addLeftover = (meals, cook, slot) => [...meals.filter((m) => !(m.day === slot.day && m.meal === slot.meal)), { id: uid(), ...slot, from: cook.id, name: cook.name }]
export const addText = (meals, slot, text) => [...meals.filter((m) => !(m.day === slot.day && m.meal === slot.meal)), { id: uid(), ...slot, text: String(text).trim().slice(0, 80) }]
// Quitar una comida cocinada quita también sus sobras
export const removeEntry = (meals, id) => meals.filter((m) => m.id !== id && m.from !== id)
export const updateEntry = (meals, id, patch) => meals.map((m) => (m.id === id ? { ...m, ...patch } : m))
// Mover a otro hueco; si está ocupado, se intercambian
export function moveEntry(meals, id, to) {
  const e = meals.find((m) => m.id === id)
  if (!e) return meals
  const other = entryAt(meals, to.day, to.meal)
  return meals.map((m) => (m.id === id ? { ...m, ...to } : other && m.id === other.id ? { ...m, day: e.day, meal: e.meal } : m))
}
// Sobras de una comida que ya no existe (borrada desde otra semana o desde otro dispositivo): fuera
export const tidy = (meals) => meals.filter((m) => !m.from || meals.some((c) => c.id === m.from))

// Ingredientes de las comidas cocinadas elegidas, sumados por ingrediente y unidad
export function menuIngredients(meals, recipes, ids, week = '') {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const out = new Map()
  for (const m of meals) {
    if (!isCook(m) || !ids.has(m.id)) continue
    const r = byId.get(m.recipe_id)
    if (!r) continue
    for (const i of r.ingredients || []) {
      const k = ingKey(i.name) + '|' + (i.qty > 0 ? i.unit || 'ud' : '')
      const g = out.get(k) || { key: k, name: i.name, qty: null, unit: i.qty > 0 ? i.unit || 'ud' : '', pantry: i.pantry ?? isPantry(i.name), from: [], by: [] }
      const q = scaleQty(i.qty, r.servings, m.servings)
      if (q > 0) g.qty = (g.qty || 0) + q
      if (!g.from.includes(r.name)) g.from.push(r.name)
      // lo de cada receta, con cuándo se cocina (para la lista «Por receta»)
      const w = DAYS[m.day - 1].toLowerCase() + ' ' + (m.meal === 'cena' ? 'cena' : 'almuerzo')
      const o = week + '#' + String(slotN(m.day, m.meal)).padStart(2, '0')
      const p = g.by.find((x) => x.from === r.name)
      if (!p) g.by.push({ from: r.name, qty: q > 0 ? q : null, unit: g.unit, w, o })
      else { if (q > 0) p.qty = (p.qty || 0) + q; if (o < p.o) { p.o = o; p.w = w } }
      out.set(k, g)
    }
  }
  return [...out.values()].sort((a, b) => a.pantry - b.pantry || a.name.localeCompare(b.name, 'es'))
}

// Recetas que más se repiten en los menús (para sugerirlas primero)
export function usedCount(plans) {
  const c = new Map()
  for (const p of plans) for (const m of p.meals || []) if (isCook(m)) c.set(m.recipe_id, (c.get(m.recipe_id) || 0) + 1)
  return c
}
