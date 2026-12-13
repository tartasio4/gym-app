// Recetas (tabla `recipes`): { id, name, servings, minutes, ingredients: [{ id, name, qty, unit, note?, pantry? }],
// steps: [texto], notes, tags, image, source, fav, archived }.
// Las cantidades se guardan para `servings` raciones; al verlas se escalan a las raciones elegidas.
// Unidades normalizadas (kg → g, l → ml…) para que la lista de la compra pueda sumarlas.
import { uid } from './data'

export const DEFAULT_SERVINGS = 4 // 2 personas, con sobras para otra comida

export const UNITS = ['', 'g', 'ml', 'ud', 'cda', 'cdta', 'diente', 'lata', 'rebanada', 'manojo', 'pizca', 'vaso', 'taza', 'sobre', 'paquete']
const PLURAL = { diente: 'dientes', lata: 'latas', rebanada: 'rebanadas', manojo: 'manojos', pizca: 'pizcas', vaso: 'vasos', taza: 'tazas', sobre: 'sobres', paquete: 'paquetes' }
// Palabras que se escriben para cada unidad (y cuánto multiplican)
const UNIT_WORDS = [
  [/^(kg|kilo|kilos|kilogramos?)$/, 'g', 1000], [/^(g|gr|grs|gramos?)$/, 'g', 1],
  [/^(l|litros?)$/, 'ml', 1000], [/^(cl)$/, 'ml', 10], [/^(ml|mililitros?)$/, 'ml', 1],
  [/^(ud|uds|u|unidad|unidades)$/, 'ud', 1],
  [/^(cda|cdas|cucharadas?)$/, 'cda', 1], [/^(cdta|cdtas|cucharaditas?)$/, 'cdta', 1],
  [/^(dientes?)$/, 'diente', 1], [/^(latas?|botes?)$/, 'lata', 1], [/^(rebanadas?)$/, 'rebanada', 1],
  [/^(manojos?)$/, 'manojo', 1], [/^(pizcas?)$/, 'pizca', 1], [/^(vasos?)$/, 'vaso', 1], [/^(tazas?)$/, 'taza', 1],
  [/^(sobres?)$/, 'sobre', 1], [/^(paquetes?)$/, 'paquete', 1],
]
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }
// Básicos que se suelen tener en casa: no van a la lista de la compra salvo que se elijan
const PANTRY = /^(sal|pimienta( negra)?|aceite( de oliva)?( virgen)?( extra)?|agua|vinagre|azucar|pimenton|comino|oregano|especias|laurel|perejil seco)$/

export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
// Clave de un ingrediente: sin tildes ni mayúsculas y en singular («Cebollas» = «cebolla»)
export const ingKey = (s) => norm(s).replace(/\s+/g, ' ').split(' ').map((w) => (w.length > 4 && /[lnr]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)).join(' ')
export const isPantry = (name) => PANTRY.test(norm(name))

const num = (s) => {
  if (s == null || s === '') return null
  if (FRACTIONS[s] != null) return FRACTIONS[s]
  const f = /^(\d+)\s*\/\s*(\d+)$/.exec(s)
  if (f) return +f[2] ? +f[1] / +f[2] : null
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// «200 g de arroz», «2 cebollas», «1/2 limón», «3 dientes de ajo», «sal al gusto»
export function parseIngredient(line) {
  let t = String(line || '').replace(/^[\s\-•*·–]+/, '').replace(/\s+/g, ' ').trim()
  if (!t) return null
  let qty = null, unit = ''
  const m = /^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|[½¼¾⅓⅔])\s*(.*)$/.exec(t)
  if (m) {
    qty = num(m[1].replace(/\s/g, '')); t = m[2]
    const w = /^([a-záéíóúñ.]+)\b\.?\s*(.*)$/i.exec(t)
    const u = w && UNIT_WORDS.find(([re]) => re.test(norm(w[1]).replace(/\.$/, '')))
    if (u) { unit = u[1]; qty = qty != null ? qty * u[2] : null; t = w[2] }
    else if (qty != null) unit = 'ud'
    t = t.replace(/^(de|del)\s+/i, '')
  }
  let note = ''
  const g = /\s*(,\s*)?\(?(al gusto|opcional)\)?\s*$/i.exec(t)
  if (g && g.index > 0) { note = g[2].toLowerCase(); t = t.slice(0, g.index) }
  const name = t.trim().replace(/^./, (c) => c.toUpperCase())
  return name ? { id: uid(), name, qty, unit, note, pantry: isPantry(name) } : null
}

const round = (n, unit) => {
  if (unit === 'g' || unit === 'ml') return n >= 100 ? Math.round(n / 5) * 5 : Math.round(n)
  return Math.abs(n * 4 - Math.round(n * 4)) < 0.15 ? Math.round(n * 4) / 4 : Math.round(n * 10) / 10 // ½, ¼… si se acerca
}
const fmtNum = (n) => {
  const i = Math.floor(n), f = n - i
  const fr = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round(f * 100) / 100]
  if (fr) return (i ? i + ' ' : '') + fr
  return String(Math.round(n * 10) / 10).replace('.', ',')
}
// «200 g», «1,2 kg», «2», «3 dientes», «½ lata»
export function qtyText(qty, unit) {
  if (qty == null || !(qty > 0)) return ''
  const n = round(qty, unit)
  const dec = (x) => String(Math.round(x / 100) / 10).replace('.', ',')
  if (unit === 'g' && n >= 1000) return dec(n) + ' kg'
  if (unit === 'ml' && n >= 1000) return dec(n) + ' l'
  if (!unit || unit === 'ud') return fmtNum(n)
  return fmtNum(n) + ' ' + (n > 1 && PLURAL[unit] ? PLURAL[unit] : unit)
}
export const scaleQty = (qty, from, to) => (qty == null ? null : (qty * to) / (from || 1))

// Una receta nueva o arreglada: todos los campos con su forma
export function cleanRecipe(r) {
  const ings = (r.ingredients || []).map((i) => ({
    id: i.id || uid(), name: String(i.name || '').trim().slice(0, 80), qty: i.qty == null || i.qty === '' ? null : Number(i.qty) || null,
    unit: UNITS.includes(i.unit) ? i.unit : '', note: String(i.note || '').trim().slice(0, 60), pantry: i.pantry ?? isPantry(i.name),
  })).filter((i) => i.name)
  return {
    ...r, name: String(r.name || '').trim().slice(0, 80) || 'Receta', servings: Math.max(1, Math.min(20, Math.round(Number(r.servings) || DEFAULT_SERVINGS))),
    minutes: r.minutes ? Math.max(1, Math.min(600, Math.round(Number(r.minutes)))) : null, ingredients: ings,
    steps: (r.steps || []).map((s) => String(s).trim()).filter(Boolean),
  }
}

export const recipeText = (r) => norm([r.name, r.notes, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.name)].join(' '))
export const recipeTags = (recipes) => [...new Map(recipes.flatMap((r) => r.tags || []).map((x) => [x.toLowerCase(), x])).values()].sort((a, b) => a.localeCompare(b, 'es'))

// Portada automática según lo que lleva (claves de FOOD_COVERS en Cover.jsx)
const KINDS = [
  ['ensalada', /ensalad/], ['sopa', /\b(sopa|crema|caldo|pure|gazpacho|salmorejo)\b/], ['legumbres', /\b(lenteja|garbanzo|alubia|judion|frijol|hummus)/],
  ['pescado', /\b(pescado|merluza|salmon|atun|bacalao|dorada|lubina|sardina|gamba|langostino|calamar|mejillon|sepia|pulpo)/],
  ['pollo', /\b(pollo|pavo)\b/], ['carne', /\b(ternera|cerdo|lomo|cordero|carne|solomillo|hamburguesa)/],
  ['arroz', /\b(arroz|pasta|espagueti|macarron|quinoa|cuscus|fideo|risotto|paella)/], ['huevos', /\b(huevo|tortilla|revuelto)/],
  ['verdura', /\b(verdura|brocoli|calabacin|berenjena|espinaca|coliflor|pisto|alcachofa|judia verde)/], ['fruta', /\b(fruta|manzana|platano|fresa|yogur)/],
]
export const recipeKind = (r) => {
  const name = norm(r?.name)
  const all = norm([r?.name, ...(r?.ingredients || []).map((i) => i.name)].join(' '))
  return (KINDS.find(([, re]) => re.test(name)) || KINDS.find(([, re]) => re.test(all)))?.[0] || 'cocina'
}
export const recipeCover = (r) => ({ image: r?.image || null, photos: [], kind: recipeKind(r) })
