// Uso sin conexión: descargar por adelantado las fotos de los ejercicios de una rutina (las fichas ya
// están guardadas en el móvil con el catálogo). Se guardan en la caché 'gym-img', la misma que usa public/sw.js.
import { imgSrc } from './data'

export const IMG_CACHE = 'gym-img'
const DONE_KEY = 'gym:offlineDone' // { tplId: 'AAAA-MM-DD' } rutinas ya descargadas hoy
const today = () => new Date().toISOString().slice(0, 10)
export const canCache = () => typeof caches !== 'undefined'

// Ejercicios de una rutina, sus planes B y los aparatos del lugar que se usan con ellos
export function routineExercises(t, exMap) {
  const ids = new Set()
  for (const it of t?.items || []) { ids.add(it.exercise_id); for (const a of it.alts || []) ids.add(a) }
  return [...ids].map((id) => exMap[id]).filter(Boolean)
}
export function routineImages(t, exMap, machines = []) {
  const exs = routineExercises(t, exMap)
  const urls = exs.flatMap((e) => (e.images || []).map(imgSrc))
  const ids = new Set(exs.map((e) => e.id))
  for (const m of machines) if (m.image && (!t.location_id || m.location_id === t.location_id) && (m.exercise_ids || []).some((id) => ids.has(id))) urls.push(imgSrc(m.image))
  if (t.image && !t.image.startsWith('cover:')) urls.push(imgSrc(t.image)) // portada
  return [...new Set(urls.filter((u) => /^https?:/.test(u)))]
}

// Cuántas están ya guardadas
export async function cachedCount(urls) {
  if (!canCache() || !urls.length) return 0
  const c = await caches.open(IMG_CACHE)
  const hits = await Promise.all(urls.map((u) => c.match(u, { ignoreVary: true })))
  return hits.filter(Boolean).length
}

// Descarga las que falten (de 4 en 4). onProgress(hechas, total). Devuelve { ok, failed, total }
export async function prefetch(urls, onProgress) {
  if (!canCache()) return { ok: 0, failed: urls.length, total: urls.length }
  const c = await caches.open(IMG_CACHE)
  let ok = 0, failed = 0, i = 0
  const one = async (u) => {
    try {
      if (!(await c.match(u, { ignoreVary: true }))) {
        const r = await fetch(u, { mode: 'cors' })
        if (!r.ok) throw new Error(r.status)
        await c.put(u, r)
      }
      ok++
    } catch { failed++ }
    onProgress?.(ok + failed, urls.length)
  }
  const worker = async () => { while (i < urls.length) await one(urls[i++]) }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { ok, failed, total: urls.length }
}

// Descarga en segundo plano la rutina de hoy (una vez al día por rutina, solo con conexión)
export async function prefetchRoutine(t, exMap, machines) {
  if (!t || !canCache() || !navigator.onLine) return null
  let done = {}
  try { done = JSON.parse(localStorage.getItem(DONE_KEY)) || {} } catch { /* nada */ }
  if (done[t.id] === today()) return null
  const r = await prefetch(routineImages(t, exMap, machines))
  if (!r.failed) {
    const d = today()
    done = Object.fromEntries(Object.entries({ ...done, [t.id]: d }).filter(([, v]) => v === d))
    try { localStorage.setItem(DONE_KEY, JSON.stringify(done)) } catch { /* lleno */ }
  }
  return r
}
