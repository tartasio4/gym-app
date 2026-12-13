import { createClient } from '@supabase/supabase-js'
import { loadsFor } from './loads'
import { computePace } from './pace'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { defaultTarget, uid } from './data'
import { GUIDE_ONLY } from './blocks'
import { sessionTplIds } from './programs'
import { advanceRota, programOfTemplate, queueDays, rotaOf } from './queue'

const URL = import.meta.env.VITE_SUPABASE_URL || 'https://ksmpvpuprxylrzhnxjcm.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_NW7pmguNLto9k0SV88wDIA_-ppZqUJ7'
export const supabase = createClient(URL, KEY)

const EX_BUCKET = 'exercise-images'
// Ruta dentro del almacén a partir de la dirección pública de una foto subida por el usuario
const storagePath = (url) => (typeof url === 'string' && url.includes(`/object/public/${EX_BUCKET}/`) ? decodeURIComponent(url.split(`/object/public/${EX_BUCKET}/`)[1]) : null)

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* lleno */ } },
}

export function StoreProvider({ children }) {
  const [auth, setAuth] = useState(undefined)
  const [exercises, setExercises] = useState(() => ls.get('gym:exercises', []))
  const [locations, setLocations] = useState(() => ls.get('gym:locations', []))
  const [templates, setTemplates] = useState(() => ls.get('gym:templates', []))
  const [programs, setPrograms] = useState(() => ls.get('gym:programs', []))
  const [machines, setMachines] = useState(() => ls.get('gym:machines', []))
  const [history, setHistory] = useState(() => ls.get('gym:history', []))
  const [weekPlans, setWeekPlans] = useState(() => ls.get('gym:weekPlans', []))
  const [plan, setPlan] = useState(() => ls.get('gym:plannedSession', null))
  const [shopping, setShopping] = useState(() => ls.get('gym:shopping', []))
  const [recipes, setRecipes] = useState(() => ls.get('gym:recipes', []))
  const [mealPlans, setMealPlans] = useState(() => ls.get('gym:mealPlans', []))
  const [settings, setSettings] = useState(() => ls.get('gym:settings', []))
  const [active, setActive] = useState(() => ls.get('gym:active', null))
  const [pending, setPending] = useState(() => ls.get('gym:pending', []))
  const [online, setOnline] = useState(navigator.onLine)
  const [lastLoc, setLastLocationState] = useState(() => ls.get('gym:lastLocation', null))
  const [locToday, setLocToday] = useState(() => ls.get('gym:locToday', null)) // { day, id }: lugar cambiado a mano, solo para hoy
  const userId = auth?.user?.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuth(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s))
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { data.subscription.unsubscribe(); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  // Persistencia local
  useEffect(() => ls.set('gym:exercises', exercises), [exercises])
  useEffect(() => ls.set('gym:locations', locations), [locations])
  useEffect(() => ls.set('gym:templates', templates), [templates])
  useEffect(() => ls.set('gym:programs', programs), [programs])
  useEffect(() => ls.set('gym:machines', machines), [machines])
  useEffect(() => ls.set('gym:history', history), [history])
  useEffect(() => ls.set('gym:weekPlans', weekPlans), [weekPlans])
  useEffect(() => ls.set('gym:plannedSession', plan), [plan])
  useEffect(() => ls.set('gym:shopping', shopping), [shopping])
  useEffect(() => ls.set('gym:recipes', recipes), [recipes])
  useEffect(() => ls.set('gym:mealPlans', mealPlans), [mealPlans])
  useEffect(() => ls.set('gym:settings', settings), [settings])
  useEffect(() => ls.set('gym:active', active), [active])
  useEffect(() => ls.set('gym:pending', pending), [pending])

  // Cambios locales durante una recarga: no deben perderse al llegar los datos del servidor
  const dirtyRef = useRef(new Map())
  const reload = useCallback(async () => {
    if (!userId) return
    dirtyRef.current = new Map()
    const since = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10)
    const [ex, lo, te, hi, se, pr, ma, wp, ps, sh, rc, mp] = await Promise.all([
      supabase.from('exercises').select('*').order('name'),
      supabase.from('locations').select('*').order('created_at'),
      supabase.from('templates').select('*').order('updated_at', { ascending: false }),
      supabase.from('sessions').select('*').not('finished_at', 'is', null).order('started_at', { ascending: false }).limit(100),
      supabase.from('machine_settings').select('*'),
      supabase.from('programs').select('*').order('created_at'),
      supabase.from('machines').select('*').order('created_at'),
      supabase.from('week_plans').select('*').gte('week', since),
      supabase.from('planned_sessions').select('*'),
      supabase.from('shopping_lists').select('*').order('position').order('created_at'),
      supabase.from('recipes').select('*').order('updated_at', { ascending: false }),
      supabase.from('meal_plans').select('*').order('week', { ascending: false }).limit(60),
    ])
    const touched = new Map(dirtyRef.current)
    for (const op of pendingRef.current) touched.set(op.table + ':' + (op.match?.id || op.row?.id || op.key), op.type)
    const merge = (table, server, local, keyOf = (r) => r.id) => {
      const out = server.filter((r) => !touched.has(table + ':' + keyOf(r)))
      for (const r of local) if (touched.get(table + ':' + keyOf(r)) === 'upsert') out.push(r)
      return out
    }
    const skey = (r) => [r.exercise_id, r.location_id]
    if (ex.data) setExercises((l) => merge('exercises', ex.data, l).sort((a, b) => a.name.localeCompare(b.name, 'es')))
    if (lo.data) setLocations((l) => merge('locations', lo.data, l))
    if (te.data) setTemplates((l) => merge('templates', te.data, l))
    if (hi.data) setHistory((l) => merge('sessions', hi.data, l).sort((a, b) => (a.started_at < b.started_at ? 1 : -1)))
    if (se.data) setSettings((l) => merge('machine_settings', se.data, l, skey))
    if (pr.data) setPrograms((l) => merge('programs', pr.data, l))
    if (ma.data) setMachines((l) => merge('machines', ma.data, l))
    if (wp.data) setWeekPlans((l) => merge('week_plans', wp.data, l, (r) => r.week))
    if (sh.data) setShopping((l) => merge('shopping_lists', sh.data, l).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.created_at < b.created_at ? -1 : 1)))
    if (rc.data) setRecipes((l) => merge('recipes', rc.data, l))
    if (mp.data) setMealPlans((l) => merge('meal_plans', mp.data, l, (r) => r.week))
    if (ps.data && !touched.has('planned_sessions:plan')) setPlan(ps.data[0]?.plan?.parts?.length ? ps.data[0].plan : null)
  }, [userId])

  useEffect(() => {
    if (!userId) return
    const prev = ls.get('gym:user', null)
    if (prev && prev !== userId) { // otro usuario en este dispositivo: limpiar caché
      setLocations([]); setTemplates([]); setPrograms([]); setMachines([]); setWeekPlans([]); setPlan(null); setShopping([]); setRecipes([]); setMealPlans([]); setHistory([]); setSettings([]); setActive(null); setPending([])
    }
    ls.set('gym:user', userId)
    reload()
  }, [userId, reload])

  // Cola de escritura para funcionar sin conexión
  const pendingRef = useRef(pending)
  const flushing = useRef(false)
  const flush = useCallback(async () => {
    if (flushing.current || !userId || !navigator.onLine) return
    flushing.current = true
    try {
      for (;;) {
        const op = pendingRef.current[0]
        if (!op) break
        let res
        try {
          if (op.type === 'upsert') res = await supabase.from(op.table).upsert(op.row, op.onConflict ? { onConflict: op.onConflict } : undefined)
          else res = await supabase.from(op.table).delete().match(op.match)
        } catch (e) { res = { error: e } }
        if (res?.error) {
          if (/fetch|network|Failed/i.test(res.error.message || '')) break
          console.error('Error de sincronización', res.error) // error permanente: descartar
        }
        pendingRef.current = pendingRef.current.filter((o) => o._id !== op._id)
        setPending(pendingRef.current)
      }
    } finally { flushing.current = false }
  }, [userId])
  useEffect(() => { if (online) flush() }, [online, flush, pending])
  useEffect(() => {
    const t = setInterval(() => { if (pendingRef.current.length) flush() }, 20000)
    return () => clearInterval(t)
  }, [flush])

  const enqueue = useCallback((op) => {
    // compacta: solo la última versión de cada fila
    const key = op.table + ':' + JSON.stringify(op.match?.id || op.key || op.row?.id) + ':' + op.type
    const nq = [...pendingRef.current.filter((o) => o._k !== key), { ...op, _k: key, _id: uid() }]
    pendingRef.current = nq
    setPending(nq)
    dirtyRef.current.set(op.table + ':' + (op.match?.id || op.row?.id || op.key), op.type)
  }, [])

  // ---- Lugares
  const locRef = useRef(locations)
  locRef.current = locations
  // El plano, los discos y la lista de qué llevar se conservan si no se indican
  const saveLocation = (loc) => {
    const prev = loc.id ? locRef.current.find((x) => x.id === loc.id) : null
    const row = {
      id: loc.id || crypto.randomUUID(), user_id: userId, name: loc.name ?? prev?.name, equipment: loc.equipment ?? prev?.equipment ?? [],
      notes: loc.notes !== undefined ? loc.notes || null : prev?.notes || null, plan: loc.plan !== undefined ? loc.plan : prev?.plan ?? null,
      plates: loc.plates !== undefined ? loc.plates : prev?.plates ?? null,
      is_default: loc.is_default !== undefined ? !!loc.is_default : !!prev?.is_default,
      bag: loc.bag !== undefined ? loc.bag : prev?.bag ?? null,
      loads: loc.loads !== undefined ? loc.loads : prev?.loads ?? null,
    }
    locRef.current = locRef.current.some((x) => x.id === row.id) ? locRef.current.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...locRef.current, row]
    setLocations(locRef.current)
    enqueue({ type: 'upsert', table: 'locations', row })
    return row
  }
  const deleteLocation = (id) => {
    setLocations((l) => l.filter((x) => x.id !== id))
    enqueue({ type: 'delete', table: 'locations', match: { id } })
    for (const m of machines.filter((x) => x.location_id === id)) deleteMachine(m.id)
  }

  // ---- Aparatos fotografiados en un lugar (con su posición en el plano)
  const saveMachine = (m) => {
    const row = {
      id: m.id || crypto.randomUUID(), user_id: userId, location_id: m.location_id, name: m.name, image: m.image || null,
      equipment: m.equipment || [], exercise_ids: m.exercise_ids || [], x: m.x ?? null, y: m.y ?? null, notes: m.notes || null, updated_at: new Date().toISOString(),
    }
    setMachines((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...l, row]))
    enqueue({ type: 'upsert', table: 'machines', row })
    return row
  }
  const deleteMachine = (id) => {
    const m = machines.find((x) => x.id === id)
    if (m?.image) removeExerciseImage(m.image)
    setMachines((l) => l.filter((x) => x.id !== id))
    enqueue({ type: 'delete', table: 'machines', match: { id } })
  }

  // ---- Rutinas
  // Los campos del programa (program_id, program_day, weekday) se conservan si no se indican
  const tplRef = useRef(templates)
  tplRef.current = templates
  const saveTemplate = (t) => {
    const prev = t.id ? tplRef.current.find((x) => x.id === t.id) : null
    const keep = (k) => (t[k] !== undefined ? t[k] : prev?.[k] ?? null)
    const row = {
      id: t.id || crypto.randomUUID(), user_id: userId, name: t.name ?? prev?.name, location_id: t.location_id !== undefined ? t.location_id || null : prev?.location_id || null,
      items: t.items ?? prev?.items ?? [], notes: t.notes !== undefined ? t.notes || null : prev?.notes || null,
      program_id: keep('program_id'), program_day: keep('program_day'), weekday: keep('weekday'), bag: keep('bag'), fav: !!keep('fav'), tags: keep('tags'), variant_of: keep('variant_of'), active: !!keep('active'), image: keep('image'), archived: !!keep('archived'), updated_at: new Date().toISOString(),
    }
    tplRef.current = [row, ...tplRef.current.filter((x) => x.id !== row.id)]
    setTemplates(tplRef.current)
    enqueue({ type: 'upsert', table: 'templates', row })
    return row
  }
  const deleteTemplate = (id) => {
    tplRef.current = tplRef.current.filter((x) => x.id !== id)
    setTemplates(tplRef.current)
    enqueue({ type: 'delete', table: 'templates', match: { id } })
  }

  // ---- Programas (varias rutinas, una por día)
  const progRef = useRef(programs)
  progRef.current = programs
  const saveProgram = (p) => {
    const prev = p.id ? progRef.current.find((x) => x.id === p.id) : null
    // cycle: vueltas y progresión (cycle.js); active/rota: programa activo y su vuelta (queue.js); image/archived: portada y archivado; se conservan si no se pasan
    const row = { id: p.id || crypto.randomUUID(), user_id: userId, name: p.name ?? prev?.name, notes: p.notes !== undefined ? p.notes || null : prev?.notes || null, cycle: p.cycle !== undefined ? p.cycle : prev?.cycle ?? null, active: p.active !== undefined ? !!p.active : !!prev?.active, rota: p.rota !== undefined ? p.rota : prev?.rota ?? null, image: p.image !== undefined ? p.image : prev?.image ?? null, archived: p.archived !== undefined ? !!p.archived : !!prev?.archived, updated_at: new Date().toISOString() }
    setPrograms((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...l, { ...row, created_at: row.updated_at }]))
    enqueue({ type: 'upsert', table: 'programs', row })
    return row
  }
  // withDays: borra también sus rutinas; si no, se quedan como rutinas sueltas
  const deleteProgram = (id, withDays) => {
    for (const t of tplRef.current.filter((x) => x.program_id === id)) {
      if (withDays) deleteTemplate(t.id)
      else saveTemplate({ id: t.id, program_id: null, program_day: null, weekday: null })
    }
    setPrograms((l) => l.filter((x) => x.id !== id))
    enqueue({ type: 'delete', table: 'programs', match: { id } })
  }

  // ---- Cambios de la semana en el planificador: { [tplId]: día 1-7, o 0 = esta semana no } (una fila por semana)
  const saveWeekPlan = (week, moves) => {
    const row = { user_id: userId, week, moves, updated_at: new Date().toISOString() }
    setWeekPlans((l) => [...l.filter((x) => x.week !== week), row])
    enqueue({ type: 'upsert', table: 'week_plans', row, onConflict: 'user_id,week', key: week })
  }

  // ---- Sesión preparada para luego (solo una): { name, location_id, parts: [{ tpl_id, name }], items, saved_at }
  const savePlan = (p) => {
    const row = { user_id: userId, plan: { ...p, saved_at: new Date().toISOString() }, updated_at: new Date().toISOString() }
    setPlan(row.plan)
    enqueue({ type: 'upsert', table: 'planned_sessions', row, onConflict: 'user_id', key: 'plan' })
  }
  const deletePlan = () => {
    setPlan(null)
    enqueue({ type: 'delete', table: 'planned_sessions', match: { user_id: userId }, key: 'plan' })
  }

  // ---- Listas de la compra (shopping.js): cada cambio guarda la lista entera, también sin cobertura
  const shopRef = useRef(shopping)
  shopRef.current = shopping
  const saveList = (l) => {
    const prev = l.id ? shopRef.current.find((x) => x.id === l.id) : null
    const now = new Date().toISOString()
    const row = {
      id: l.id || crypto.randomUUID(), user_id: userId, name: l.name ?? prev?.name, items: l.items ?? prev?.items ?? [],
      position: l.position ?? prev?.position ?? Math.max(-1, ...shopRef.current.map((x) => x.position ?? 0)) + 1, created_at: prev?.created_at || now, updated_at: now,
    }
    shopRef.current = prev ? shopRef.current.map((x) => (x.id === row.id ? row : x)) : [...shopRef.current, row]
    setShopping(shopRef.current)
    enqueue({ type: 'upsert', table: 'shopping_lists', row })
    return row
  }
  const deleteList = (id) => {
    shopRef.current = shopRef.current.filter((x) => x.id !== id)
    setShopping(shopRef.current)
    enqueue({ type: 'delete', table: 'shopping_lists', match: { id } })
  }

  // ---- Menú semanal (menu.js): una fila por semana (lunes), { people, meals: [...] }; lo que no se pasa se conserva
  const mealRef = useRef(mealPlans)
  mealRef.current = mealPlans
  const saveMealPlan = (week, patch) => {
    const prev = mealRef.current.find((x) => x.week === week)
    const row = { user_id: userId, week, people: patch.people ?? prev?.people ?? 2, meals: patch.meals ?? prev?.meals ?? [], updated_at: new Date().toISOString() }
    mealRef.current = [row, ...mealRef.current.filter((x) => x.week !== week)]
    setMealPlans(mealRef.current)
    enqueue({ type: 'upsert', table: 'meal_plans', row, onConflict: 'user_id,week', key: week })
    return row
  }

  // ---- Recetas (recipes.js): los campos que no se pasan se conservan
  const recRef = useRef(recipes)
  recRef.current = recipes
  const saveRecipe = (r) => {
    const prev = r.id ? recRef.current.find((x) => x.id === r.id) : null
    const keep = (k, d = null) => (r[k] !== undefined ? r[k] : prev?.[k] ?? d)
    const now = new Date().toISOString()
    const row = {
      id: r.id || crypto.randomUUID(), user_id: userId, name: keep('name', 'Receta'), servings: keep('servings', 4), minutes: keep('minutes'),
      ingredients: keep('ingredients', []), steps: keep('steps', []), notes: keep('notes') || null, tags: keep('tags'), image: keep('image'), source: keep('source') || null,
      fav: !!keep('fav'), archived: !!keep('archived'), created_at: prev?.created_at || now, updated_at: now,
    }
    recRef.current = [row, ...recRef.current.filter((x) => x.id !== row.id)]
    setRecipes(recRef.current)
    enqueue({ type: 'upsert', table: 'recipes', row })
    return row
  }
  const deleteRecipe = (id) => {
    const r = recRef.current.find((x) => x.id === id)
    if (r?.image && !r.image.startsWith('cover:')) removeExerciseImage(r.image)
    recRef.current = recRef.current.filter((x) => x.id !== id)
    setRecipes(recRef.current)
    enqueue({ type: 'delete', table: 'recipes', match: { id } })
  }

  // ---- Ejercicios propios (los comunes no se pueden cambiar)
  const saveExercise = (ex) => {
    const row = {
      id: ex.id || 'u_' + uid(), created_by: userId, name: ex.name.trim(), category: ex.category || 'fuerza', metric: ex.metric || 'reps',
      level: ex.level || 'intermedio', primary_muscles: ex.primary_muscles || [], secondary_muscles: ex.secondary_muscles || [],
      equipment: ex.equipment || [], instructions: ex.instructions || [], tips: ex.tips || [], rules: ex.rules || [], errors: ex.errors || [],
      images: ex.images || [], settings_fields: ex.settings_fields || [],
    }
    setExercises((l) => [...l.filter((x) => x.id !== row.id), row].sort((a, b) => a.name.localeCompare(b.name, 'es')))
    enqueue({ type: 'upsert', table: 'exercises', row })
    return row
  }
  const deleteExercise = (id) => {
    const ex = exercises.find((e) => e.id === id)
    if (!ex || ex.created_by !== userId) return
    setExercises((l) => l.filter((x) => x.id !== id))
    enqueue({ type: 'delete', table: 'exercises', match: { id } })
    const files = (ex.images || []).map(storagePath).filter(Boolean)
    if (files.length && navigator.onLine) supabase.storage.from(EX_BUCKET).remove(files).catch(() => {})
  }
  // Sube una foto (ya reducida) y devuelve su dirección pública
  const uploadExerciseImage = async (blob) => {
    const path = `${userId}/${crypto.randomUUID()}.jpg`
    const { error } = await supabase.storage.from(EX_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
    if (error) throw new Error('No se pudo subir la foto. ¿Tienes conexión?')
    return supabase.storage.from(EX_BUCKET).getPublicUrl(path).data.publicUrl
  }
  const removeExerciseImage = (url) => {
    const p = storagePath(url)
    if (p) supabase.storage.from(EX_BUCKET).remove([p]).catch(() => {})
  }

  // ---- Ajustes de máquina
  const getSetting = (exId, locId) => settings.find((s) => s.exercise_id === exId && s.location_id === locId)?.values || {}
  // Pesos que hay para un ejercicio en un lugar (loads.js), o null
  const loadsOf = (ex, loc) => (ex && loc ? loadsFor(ex, loc, getSetting(ex.id, loc.id)) : null)
  const saveSetting = (exId, locId, values) => {
    if (!locId) return
    const row = { user_id: userId, exercise_id: exId, location_id: locId, values, updated_at: new Date().toISOString() }
    setSettings((l) => [...l.filter((s) => !(s.exercise_id === exId && s.location_id === locId)), row])
    enqueue({ type: 'upsert', table: 'machine_settings', row, onConflict: 'user_id,exercise_id,location_id', key: [exId, locId] })
  }

  // ---- Última vez que hiciste un ejercicio
  const lastPerf = useCallback((exId) => {
    for (const s of history) {
      const it = s.items.find((i) => i.exercise_id === exId && i.sets.some((x) => x.done))
      if (it) return { date: s.started_at, sets: it.sets.filter((x) => x.done) }
    }
    return null
  }, [history])

  // ---- Sesión activa
  // Lugar de hoy: el elegido a mano hoy; si no, el lugar por defecto (locations.is_default); si no hay, el último usado
  const todayKey = new Date().toDateString()
  const hasLoc = (id) => !!id && locations.some((l) => l.id === id)
  const defaultLocation = locations.find((l) => l.is_default)?.id || null
  const lastLocation = locToday?.day === todayKey && hasLoc(locToday.id) ? locToday.id : defaultLocation || (hasLoc(lastLoc) ? lastLoc : locations[0]?.id || null)
  const setLastLocation = (id) => {
    setLastLocationState(id); ls.set('gym:lastLocation', id)
    const v = id && id !== defaultLocation ? { day: new Date().toDateString(), id } : null
    setLocToday(v); ls.set('gym:locToday', v)
  }
  const setDefaultLocation = (id) => {
    for (const l of locRef.current) if (!!l.is_default !== (l.id === id)) saveLocation({ id: l.id, is_default: l.id === id })
    setLocToday(null); ls.set('gym:locToday', null)
  }
  const makeItem = (exId, target) => {
    const ex = exercises.find((e) => e.id === exId)
    const t = { ...defaultTarget(ex), ...(target || {}) }
    const last = lastPerf(exId)
    const scheme = Array.isArray(t.scheme) && t.scheme.length ? t.scheme.map(Number) : null
    if (scheme) t.sets = scheme.length
    const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
    const sets = Array.from({ length: t.sets }, (_, i) => {
      const prev = last?.sets[i] || last?.sets[last.sets.length - 1]
      const reps = scheme ? scheme[i] : t.reps
      return { w: t.weight ?? prev?.w ?? '', r: reps ?? prev?.r ?? '', t: timed ? reps : '', d: t.dist ?? prev?.d ?? '', done: false }
    })
    return { uid: uid(), exercise_id: exId, status: 'pending', postponed: 0, target: t, sets, note: t.note || '', circuit: t.circuit || null }
  }
  const pushActive = (s) => enqueue({ type: 'upsert', table: 'sessions', row: { ...s, updated_at: new Date().toISOString() } })

  const startSession = ({ template, locationId, name, items, source }) => {
    const s = {
      id: crypto.randomUUID(), user_id: userId, name: name || template?.name || 'Sesión libre',
      location_id: locationId || null, template_id: template?.id || null, source: source || (template ? 'template' : 'manual'),
      started_at: new Date().toISOString(), finished_at: null, notes: null,
      items: items || (template?.items || []).map((i) => makeItem(i.exercise_id, i)),
    }
    if (locationId) setLastLocation(locationId)
    setActive(s); pushActive(s)
    return s
  }
  const syncTimer = useRef()
  const updateActive = (fn) => {
    setActive((s) => {
      if (!s) return s
      const ns = typeof fn === 'function' ? fn(s) : { ...s, ...fn }
      clearTimeout(syncTimer.current)
      syncTimer.current = setTimeout(() => pushActive(ns), 1500)
      return ns
    })
  }
  // count: false = no cuenta como hecho en el programa (p. ej. una prueba de pocos segundos)
  const finishSession = ({ count = true } = {}) => {
    if (!active) return
    clearTimeout(syncTimer.current)
    // el calentamiento y el estiramiento son solo una guía: no se guardan
    const s = { ...active, finished_at: new Date().toISOString(), items: active.items.filter((i) => !GUIDE_ONLY.has(i.target?.block?.type)) }
    // si es un día de un programa (o una variante suya), cuenta como hecho en su vuelta
    // y lo mismo con las rutinas añadidas en Preparar (`target.src`)
    const rotas = {}
    for (const id of count ? sessionTplIds(s) : []) {
      const day = programOfTemplate(tplRef.current.find((t) => t.id === id), tplRef.current)
      const prog = day && progRef.current.find((p) => p.id === day.program_id)
      if (!prog) continue
      const days = queueDays(tplRef.current, prog.id)
      if (days.some((d) => d.id === day.id)) rotas[prog.id] = advanceRota(rotas[prog.id] || rotaOf(prog, days, history), days, day.id)
    }
    for (const [id, rota] of Object.entries(rotas)) saveProgram({ id, rota })
    setHistory((h) => [s, ...h])
    pushActive(s); setActive(null)
    return s
  }
  const discardSession = () => {
    if (!active) return
    clearTimeout(syncTimer.current)
    enqueue({ type: 'delete', table: 'sessions', match: { id: active.id } })
    setActive(null)
  }
  // ---- Registro rápido: suma repeticiones (o segundos) de un ejercicio sin sesión completa
  const logQuick = (exId, n, date = new Date()) => {
    const ex = exercises.find((e) => e.id === exId)
    const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
    const set = { w: '', r: timed ? '' : +n, t: timed ? +n : '', d: '', done: true }
    const day = date.toDateString()
    const ex0 = history.find((h) => h.source === 'rapido' && h.items[0]?.exercise_id === exId && new Date(h.started_at).toDateString() === day)
    let row
    if (ex0) {
      row = { ...ex0, items: [{ ...ex0.items[0], sets: [...ex0.items[0].sets, set] }] }
      setHistory((h) => h.map((x) => (x.id === row.id ? row : x)))
    } else {
      row = {
        id: crypto.randomUUID(), user_id: userId, name: 'Registro rápido · ' + (ex?.name || exId), location_id: null, template_id: null, source: 'rapido',
        started_at: date.toISOString(), finished_at: date.toISOString(), notes: null,
        items: [{ uid: uid(), exercise_id: exId, status: 'done', postponed: 0, target: { sets: 1, reps: +n, rest: 0 }, sets: [set], note: '' }],
      }
      setHistory((h) => [row, ...h].sort((a, b) => (a.started_at < b.started_at ? 1 : -1)))
    }
    enqueue({ type: 'upsert', table: 'sessions', row: { ...row, updated_at: new Date().toISOString() } })
    return row
  }
  // Borrar una sesión deshace su marca en la vuelta de su programa
  const deleteSession = (id) => {
    const s = history.find((x) => x.id === id)
    if (s && s.source !== 'rapido') {
      for (const tid of sessionTplIds(s)) {
        const day = programOfTemplate(tplRef.current.find((t) => t.id === tid), tplRef.current)
        const prog = day && progRef.current.find((p) => p.id === day.program_id)
        // solo si es la última vez que se hizo ese día (si no, la marca es de una sesión más reciente)
        const newer = history.some((h) => h.id !== id && h.finished_at && h.started_at > s.started_at && sessionTplIds(h).some((x) => programOfTemplate(tplRef.current.find((t) => t.id === x), tplRef.current)?.id === day.id))
        if (!newer && prog?.rota?.done?.includes(day.id)) saveProgram({ id: prog.id, rota: { ...prog.rota, done: prog.rota.done.filter((x) => x !== day.id) } })
      }
    }
    setHistory((h) => h.filter((s) => s.id !== id))
    enqueue({ type: 'delete', table: 'sessions', match: { id } })
  }

  const exMap = useMemo(() => Object.fromEntries(exercises.map((e) => [e.id, e])), [exercises])
  const pace = useMemo(() => computePace(history, templates, exMap), [history, templates, exMap])

  const value = {
    auth, userId, online, pending, exercises, exMap, pace, locations, machines, templates, programs, weekPlans, saveWeekPlan, plan, savePlan, deletePlan, shopping, saveList, deleteList, recipes, saveRecipe, deleteRecipe, mealPlans, saveMealPlan, history, active, lastLocation, settings,
    reload, saveExercise, deleteExercise, uploadExerciseImage, removeExerciseImage, saveLocation, deleteLocation, saveMachine, deleteMachine, saveTemplate, deleteTemplate, saveProgram, deleteProgram, getSetting, saveSetting, loadsOf, lastPerf,
    makeItem, logQuick, startSession, updateActive, finishSession, discardSession, deleteSession, setLastLocation, defaultLocation, setDefaultLocation,
    signOut: async () => { await supabase.auth.signOut(); localStorage.clear() },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
