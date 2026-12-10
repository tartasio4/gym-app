// Calculadora de discos: qué poner a cada lado de la barra para un peso total.
// Configuración por lugar en locations.plates = { bar: kg de la barra, sizes: [kg de los discos que hay] }.
export const ALL_SIZES = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5]
export const DEFAULT_SIZES = [25, 20, 15, 10, 5, 2.5, 1.25]
export const BARS = [20, 15, 10, 7, 0]
export const usesPlates = (ex) => !!ex?.equipment?.some((k) => k === 'barra' || k === 'smith')
export const plateCfg = (loc) => ({ bar: loc?.plates?.bar ?? 20, sizes: loc?.plates?.sizes?.length ? loc.plates.sizes : DEFAULT_SIZES })
export const kgTxt = (w) => String(Math.round(w * 100) / 100).replace('.', ',')

// Reparte (peso - barra) / 2 por lado, de mayor a menor disco, sin pasarse.
export function loadBar(total, { bar, sizes }) {
  const t = +total || 0
  let rest = (t - bar) / 2
  const side = []
  if (rest > 0) for (const s of [...sizes].sort((a, b) => b - a)) while (rest >= s - 1e-9) { side.push(s); rest -= s }
  const got = Math.round((bar + 2 * side.reduce((a, b) => a + b, 0)) * 100) / 100
  return { side, got, exact: Math.abs(got - t) < 1e-6, under: t < bar }
}

// Colores habituales de los discos de competición (los pequeños, metálicos)
export const PLATE_COLOR = { 25: '#e2463b', 20: '#2f6fe0', 15: '#f2c230', 10: '#3aa655', 5: '#e8e8e8', 2.5: '#c9372d', 2: '#2f6fe0', 1.25: '#b9bcc2', 1: '#3aa655', 0.5: '#e8e8e8' }
