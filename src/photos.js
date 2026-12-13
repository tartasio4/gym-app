// Fotos para ejercicios nuevos sin foto: las de un ejercicio parecido del catálogo
const STOP = new Set(['de', 'del', 'con', 'en', 'la', 'el', 'los', 'las', 'al', 'a', 'y', 'o', 'por', 'para', 'sobre', 'un', 'una', 'tu'])
const words = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5))

const hasPhoto = (e) => e.images?.length > 0

// Devuelve el ejercicio cuya foto se puede usar para `ex` (o null): primero los parecidos que dio la IA, luego por nombre, músculos y material
export function photoSource(ex, exercises) {
  if (!ex || hasPhoto(ex)) return null
  const byId = new Map(exercises.map((e) => [e.id, e]))
  for (const id of ex.similar_ids || []) { const e = byId.get(id); if (e && hasPhoto(e)) return e }
  const name = new Set(words(ex.name))
  const prim = new Set(ex.primary_muscles || []), eq = new Set(ex.equipment || [])
  let best = null, bestS = 0
  for (const e of exercises) {
    if (e.id === ex.id || !hasPhoto(e)) continue
    const nm = words(e.name).filter((w) => name.has(w)).length
    let mus = 0
    for (const m of e.primary_muscles || []) if (prim.has(m)) mus += 2
    const eqs = (e.equipment || []).filter((k) => eq.has(k)).length
    if (!nm && !(mus && eqs)) continue
    let s = nm * 3 + mus + eqs * 2
    if (e.metric === ex.metric) s += 1
    if (e.category === ex.category) s += 1
    if (!e.created_by) s += 0.5
    if (s > bestS) { bestS = s; best = e }
  }
  return bestS >= 6 ? best : null
}

// El ejercicio con las fotos del parecido (si las hay)
export function withPhotos(ex, exercises) {
  const src = photoSource(ex, exercises)
  return src ? { ...ex, images: [...src.images] } : ex
}
