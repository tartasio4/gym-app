// Pesos que hay de verdad en el gimnasio, para que las propuestas no pidan 17 kg si las mancuernas van de 2 en 2
// o 22,5 kg si la placa de la máquina salta de 20 a 25.
// - Por ejercicio y lugar (placas de máquina / polea): machine_settings.values._kg = [5, 12, 19, …] (getSetting)
// - Por lugar: locations.loads = { mancuernas: { from, to, step }, kettlebell: { from, to, step } }
// - Barra/Smith con discos configurados (locations.plates): barra + saltos de 2 × el disco más pequeño
import { usesPlates, plateCfg } from './plates'

export const LOAD_KINDS = [['mancuernas', 'Mancuernas'], ['kettlebell', 'Kettlebells']]
export const DEFAULT_RANGE = { mancuernas: { from: 2, to: 40, step: 2 }, kettlebell: { from: 4, to: 32, step: 4 } }

const r2 = (x) => Math.round(x * 100) / 100
export const range = ({ from, to, step }) => {
  const out = []
  if (!(+step > 0) || !(+to >= +from)) return out
  for (let w = +from; w <= +to + 1e-9 && out.length < 400; w += +step) out.push(r2(w))
  return out
}
// «5, 12, 19» o «5 12 19» → [5, 12, 19]; «12,5» o «1,25» son decimales (coma pegada y ,5 ,25 ,75)
export const parseLoads = (txt) => [...new Set(String(txt || '').replace(/(\d),(5|25|75)(?!\d)/g, '$1.$2').split(/[\s;,]+/).map(Number).filter((n) => n > 0))].sort((a, b) => a - b)
export const loadsText = (list) => (list || []).map((w) => String(w).replace('.', ',')).join(', ')

// Lista de pesos posibles (ordenada) o null si no se sabe. setting = getSetting(ex.id, loc.id)
export function loadsFor(ex, loc, setting) {
  if (!ex) return null
  const own = setting?._kg
  if (Array.isArray(own) && own.length) return [...own].map(Number).sort((a, b) => a - b)
  for (const [k] of LOAD_KINDS) if (ex.equipment?.includes(k) && loc?.loads?.[k]) { const l = range(loc.loads[k]); if (l.length) return l }
  if (usesPlates(ex) && loc?.plates) {
    const { bar, sizes } = plateCfg(loc)
    const min = Math.min(...sizes)
    if (min > 0) return range({ from: bar || 0, to: 400, step: 2 * min })
  }
  return null
}
// De dónde sale la lista (para explicarlo)
export function loadsSource(ex, loc, setting) {
  if (Array.isArray(setting?._kg) && setting._kg.length) return 'own'
  for (const [k, label] of LOAD_KINDS) if (ex?.equipment?.includes(k) && loc?.loads?.[k]) return label.toLowerCase()
  if (usesPlates(ex) && loc?.plates) return 'discos'
  return null
}

const EPS = 1e-6
// El primero por encima de w (o el más alto si no hay)
export const nextUp = (list, w) => list.find((x) => x > +w + EPS) ?? list[list.length - 1]
// El más cercano (a igual distancia, el de abajo)
export const nearest = (list, w) => list.reduce((a, x) => (Math.abs(x - w) < Math.abs(a - w) - EPS ? x : a), list[0])
// n posiciones por encima del más cercano a base
export const stepsUp = (list, base, n) => {
  const i = list.indexOf(nearest(list, base))
  return list[Math.min(list.length - 1, Math.max(0, i + n))]
}
// Ajusta un peso calculado a uno que exista (sin lista, tal cual)
export const snap = (list, w) => (list?.length && +w > 0 ? nearest(list, +w) : w)
