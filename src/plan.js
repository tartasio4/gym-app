// Plano del gimnasio: cuadrícula de casillas pintadas con zonas o elementos fijos.
// location.plan = { w, h, cells: [valor | null], zones: [{ id, name, color }], labels: [{ x, y, text }] }
// Valor de una casilla: id de zona ('z…') o clave de elemento fijo (FIXED).
import { uid } from './data'

export const FIXED = {
  wall: { label: 'Pared', icon: 'wall', color: '#4a4f5c' },
  column: { label: 'Columna', icon: 'column', color: '#8a909c' },
  reception: { label: 'Recepción', icon: 'reception', color: '#5b7cfa' },
  door: { label: 'Puerta / entrada', icon: 'door', color: '#2fb47c' },
  lockers: { label: 'Vestuarios', icon: 'lockers', color: '#9b6cf0' },
  water: { label: 'Agua', icon: 'water', color: '#3aa9e0' },
  other: { label: 'Otro', icon: 'label', color: '#b8962a' },
}

export const ZONE_COLORS = ['#ff7a1a', '#e2557a', '#3ccf8e', '#ffc24b', '#4cc3ff', '#b07cff', '#ff5d5d', '#8bd450', '#f0a3ff', '#5ee0d0']

export const SIZES = [['Pequeño', 16, 12], ['Mediano', 24, 16], ['Grande', 32, 22], ['Muy grande', 40, 28]]

export function newPlan(w = 24, h = 16) {
  return {
    w, h, cells: Array(w * h).fill(null), labels: [],
    zones: [['Peso libre', 0], ['Máquinas', 1], ['Cardio', 2]].map(([name, c]) => ({ id: 'z' + uid().slice(0, 6), name, color: ZONE_COLORS[c] })),
  }
}

// Cambia el tamaño conservando lo dibujado (y recorta lo que quede fuera)
export function resizePlan(p, w, h) {
  const cells = Array(w * h).fill(null)
  for (let y = 0; y < Math.min(h, p.h); y++) for (let x = 0; x < Math.min(w, p.w); x++) cells[y * w + x] = p.cells[y * p.w + x]
  return { ...p, w, h, cells, labels: (p.labels || []).filter((l) => l.x < w && l.y < h) }
}

export const cellAt = (p, x, y) => (p && x != null && y != null && x >= 0 && y >= 0 && x < p.w && y < p.h ? p.cells[y * p.w + x] : null)
export const zoneById = (p, id) => p?.zones?.find((z) => z.id === id) || null
export const cellColor = (p, v) => (!v ? null : FIXED[v]?.color || zoneById(p, v)?.color || null)

// Zona en la que está un aparato (según la casilla donde se ha colocado)
export const machineZone = (p, m) => zoneById(p, cellAt(p, m?.x, m?.y))

// Centro aproximado de cada zona (para escribir su nombre en el plano)
export function zoneCenters(p) {
  const acc = {}
  p.cells.forEach((v, i) => {
    if (!v || FIXED[v]) return
    const x = i % p.w, y = Math.floor(i / p.w)
    const a = (acc[v] ||= { n: 0, sx: 0, sy: 0, cells: new Set() })
    a.n++; a.sx += x; a.sy += y; a.cells.add(i)
  })
  return Object.entries(acc).map(([id, a]) => {
    // la casilla de la zona más cercana al centro (por si la zona tiene forma de L)
    const cx = a.sx / a.n, cy = a.sy / a.n
    let best = null, bd = Infinity
    for (const i of a.cells) { const d = (i % p.w - cx) ** 2 + (Math.floor(i / p.w) - cy) ** 2; if (d < bd) { bd = d; best = i } }
    return { id, x: best % p.w, y: Math.floor(best / p.w), n: a.n }
  })
}

// ¿En qué zonas (y con qué aparatos) se puede hacer un ejercicio en un lugar?
// 1) aparatos a los que se ha asociado el ejercicio; 2) si no, aparatos con el material que pide.
export function exerciseSpots(ex, loc, machines) {
  if (!ex || !loc) return []
  const here = machines.filter((m) => m.location_id === loc.id)
  let list = here.filter((m) => (m.exercise_ids || []).includes(ex.id))
  if (!list.length && ex.equipment?.length) list = here.filter((m) => (m.equipment || []).some((k) => ex.equipment.includes(k)))
  const seen = new Set()
  return list.map((m) => ({ machine: m, zone: machineZone(loc.plan, m) }))
    .filter((s) => { const k = s.zone?.id || 'm' + s.machine.id; if (seen.has(k)) return false; seen.add(k); return true })
}

// Alternativas ordenadas por cercanía: primero las que se hacen en la misma zona del plano que el ejercicio original
// (sin plano o sin zona conocida, se deja el orden recibido)
export function byZone(ex, list, loc, machines) {
  if (!loc?.plan || !ex) return list
  const zones = (e) => exerciseSpots(e, loc, machines).map((s) => s.zone?.id).filter(Boolean)
  const mine = new Set(zones(ex))
  if (!mine.size) return list
  const same = list.filter((o) => zones(o).some((z) => mine.has(z)))
  return [...same, ...list.filter((o) => !same.includes(o))]
}

// ---- Recorrido de una sesión por las zonas del gimnasio
const zoneIds = (ex, loc, machines) => [...new Set(exerciseSpots(ex, loc, machines).map((s) => s.zone?.id).filter(Boolean))]

// Zonas por las que pasa la sesión, en orden (sin repetir seguidas). Si un ejercicio se puede hacer
// en varias zonas, se elige la de antes si coincide. Los ejercicios sin zona conocida no cuentan.
export function zoneRoute(blocks, exMap, loc, machines) {
  if (!loc?.plan) return []
  const steps = []
  for (const b of blocks) {
    for (const it of b.items) {
      const c = zoneIds(exMap[it.exercise_id], loc, machines)
      if (!c.length) continue
      const prev = steps[steps.length - 1]
      if (prev && c.includes(prev.zone.id)) { prev.n++; continue }
      steps.push({ zone: zoneById(loc.plan, c[0]), n: 1 })
    }
  }
  return steps
}

// «Ordenar para moverme menos»: dentro de cada bloque de series, agrupa los ejercicios de la misma zona.
// Las zonas van en el orden en que aparecen (así el primer ejercicio, el básico, sigue el primero) y,
// dentro de cada zona, se respeta el orden original. Los ejercicios sin zona siguen al de antes.
// Circuitos, EMOM, calentamiento, etc. no se tocan.
export function orderByZone(blocks, exMap, loc, machines) {
  if (!loc?.plan) return blocks
  return blocks.map((b) => {
    if (b.type !== 'normal' || b.items.length < 3) return b
    const groups = []
    for (const it of b.items) {
      const c = zoneIds(exMap[it.exercise_id], loc, machines)
      const g = c.length ? groups.find((x) => x.zone && c.includes(x.zone)) : groups[groups.length - 1]
      if (g) g.items.push(it)
      else groups.push({ zone: c[0] || null, items: [it] })
    }
    const items = groups.flatMap((g) => g.items)
    return items.every((it, i) => it === b.items[i]) ? b : { ...b, items }
  })
}
