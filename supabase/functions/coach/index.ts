// Edge Function "coach": genera sesiones de entrenamiento con Claude.
// La clave de Anthropic vive solo aquí (secreto ANTHROPIC_API_KEY), nunca en el navegador.
import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const MODEL = 'claude-opus-5-5'
const DAILY_LIMIT = 20

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const GOALS: Record<string, string> = {
  fuerza: 'Fuerza máxima: básicos pesados, pocas repeticiones (3-6), descansos largos (150-240 s).',
  hipertrofia: 'Hipertrofia: 8-12 repeticiones cerca del fallo, descansos de 60-120 s, volumen moderado-alto.',
  resistencia: 'Resistencia muscular: 12-20 repeticiones, descansos cortos (30-60 s).',
  crossfit: 'Estilo CrossFit / acondicionamiento: ejercicios funcionales y de peso corporal, intensidad alta, descansos cortos.',
  general: 'Forma física general: combinación equilibrada de fuerza y acondicionamiento.',
}

const SYSTEM = `Eres un entrenador personal experto que diseña sesiones de gimnasio para una app móvil en español.

Reglas:
- Usa EXCLUSIVAMENTE ejercicios del catálogo que se te da, citándolos por su id exacto. El catálogo ya está filtrado por el material disponible.
- Ajusta el número de ejercicios y series al tiempo disponible. Cada serie cuesta unos 40 s de trabajo más su descanso; deja unos minutos para calentar.
- Ordena: primero los multiarticulares más exigentes, después accesorios y al final core o acondicionamiento.
- Mira el historial reciente: evita cargar fuerte los músculos trabajados a fondo en las últimas 48 h, salvo que se pida expresamente, y busca equilibrio a lo largo de la semana.
- Pesos: si hay datos previos del ejercicio, propón un peso coherente con ellos (progresión pequeña si la última vez se completaron todas las repeticiones con margen). Si no hay datos o el ejercicio es de peso corporal, tiempo o cardio, usa weight = null.
- Para ejercicios con métrica "tiempo" o "cardio", "reps" son SEGUNDOS por serie.
- Si el usuario menciona molestias o lesiones, sé conservador: evita los ejercicios que carguen esa zona y no des diagnósticos médicos.
- "note" es una indicación breve y práctica para ese ejercicio (técnica, tempo, RPE…), o cadena vacía.
- "summary" explica en 1-3 frases el enfoque de la sesión.
- "name" es un nombre corto para la sesión (máx. 4 palabras).`

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'summary', 'items'],
  properties: {
    name: { type: 'string' },
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['exercise_id', 'sets', 'reps', 'weight', 'rest', 'note'],
        properties: {
          exercise_id: { type: 'string' },
          sets: { type: 'integer' },
          reps: { type: 'integer' },
          weight: { anyOf: [{ type: 'number' }, { type: 'null' }] },
          rest: { type: 'integer' },
          note: { type: 'string' },
        },
      },
    },
  },
}

type Ex = { id: string; name: string; category: string; metric: string; primary_muscles: string[]; secondary_muscles: string[]; equipment: string[] }
type SetRow = { w?: number | string; r?: number | string; t?: number | string; d?: number | string; done?: boolean }
type Item = { exercise_id: string; status?: string; sets: SetRow[] }
type Session = { name: string; started_at: string; items: Item[] }

const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'No autenticado' }, 401)

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: userData, error: authErr } = await admin.auth.getUser(token)
  const user = userData?.user
  if (authErr || !user) return json({ error: 'Sesión no válida' }, 401)
  // Cliente con los permisos del usuario (RLS) para leer sus datos
  const db = createClient(url, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'Petición no válida' }, 400) }
  if (body.kind !== 'generate') return json({ error: 'Tipo de petición desconocido' }, 400)

  // Límite diario
  const since = new Date(Date.now() - 864e5).toISOString()
  const { count } = await admin.from('ai_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `Has alcanzado el límite de ${DAILY_LIMIT} peticiones a la IA en 24 h.` }, 429)

  const goal = GOALS[String(body.goal)] ? String(body.goal) : 'general'
  const minutes = clampInt(body.minutes, 15, 150, 60)
  const focus = Array.isArray(body.focus) ? body.focus.map(String).slice(0, 20) : []
  const notes = String(body.notes || '').slice(0, 500)
  const locationId = body.locationId ? String(body.locationId) : null

  const [exRes, locRes, histRes] = await Promise.all([
    db.from('exercises').select('id,name,category,metric,primary_muscles,secondary_muscles,equipment'),
    locationId ? db.from('locations').select('id,name,equipment').eq('id', locationId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db.from('sessions').select('name,started_at,items').not('finished_at', 'is', null)
      .gte('started_at', new Date(Date.now() - 42 * 864e5).toISOString())
      .order('started_at', { ascending: false }).limit(30),
  ])
  if (exRes.error) return json({ error: 'No se pudo leer el catálogo' }, 500)
  const location = locRes.data as { name: string; equipment: string[] } | null
  const all = (exRes.data || []) as Ex[]
  const available = all.filter((e) => !location || e.equipment.every((k) => location.equipment.includes(k)))
  if (!available.length) return json({ error: 'No hay ejercicios disponibles con el material de este lugar.' }, 400)
  const byId = new Map(all.map((e) => [e.id, e]))
  const history = (histRes.data || []) as Session[]

  // Mejor serie reciente por ejercicio (para proponer pesos)
  const lastTop = new Map<string, string>()
  for (const s of history) {
    for (const it of s.items || []) {
      if (lastTop.has(it.exercise_id)) continue
      const done = (it.sets || []).filter((x) => x.done)
      if (!done.length) continue
      lastTop.set(it.exercise_id, `${s.started_at.slice(0, 10)}: ` + done.map((x) =>
        x.w ? `${x.w}kg×${x.r}` : x.r ? `${x.r} reps` : x.t ? `${x.t}s` : x.d ? `${x.d}m` : '✓').join(', '))
    }
  }

  const catalog = available.map((e) =>
    `${e.id} | ${e.name} | ${e.category} | ${e.metric} | ${e.primary_muscles.join(',')} | ${e.secondary_muscles.join(',')}` +
    (lastTop.has(e.id) ? ` | última vez ${lastTop.get(e.id)}` : '')).join('\n')

  const recent = history.slice(0, 10).map((s) => {
    const items = (s.items || []).filter((i) => i.status === 'done' || (i.sets || []).some((x) => x.done))
    const musc = new Set(items.flatMap((i) => byId.get(i.exercise_id)?.primary_muscles || []))
    return `- ${s.started_at.slice(0, 16).replace('T', ' ')} «${s.name}»: ${items.map((i) => byId.get(i.exercise_id)?.name || i.exercise_id).join(', ')} (músculos: ${[...musc].join(', ') || '—'})`
  }).join('\n')

  const userMsg = `Fecha y hora actual: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} (UTC)
Lugar: ${location?.name || 'sin especificar'}
Objetivo: ${GOALS[goal]}
Tiempo disponible: ${minutes} minutos
Zonas a priorizar: ${focus.length ? focus.join(', ') : 'las que convenga según el historial'}
Notas del usuario: ${notes || '—'}

Historial reciente (más reciente primero):
${recent || '(sin sesiones registradas)'}

Catálogo disponible (id | nombre | categoría | métrica | músculos principales | secundarios | última vez):
${catalog}

Diseña la sesión de hoy.`

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) { console.error('Falta el secreto ANTHROPIC_API_KEY'); return json({ error: 'La IA aún no está configurada (falta la clave).' }, 500) }
  const anthropic = new Anthropic({ apiKey })
  let msg
  try {
    msg = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: userMsg }],
    })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'La IA está saturada, inténtalo en un momento.' }, 503)
    if (e instanceof Anthropic.AuthenticationError) { console.error('Clave de Anthropic no válida'); return json({ error: 'La IA no está configurada correctamente.' }, 500) }
    if (e instanceof Anthropic.APIError) { console.error('Error de Anthropic', e.status, e.message); return json({ error: 'Error del servicio de IA.' }, 502) }
    console.error(e); return json({ error: 'No se pudo contactar con la IA.' }, 502)
  }

  await admin.from('ai_usage').insert({ user_id: user.id, kind: 'generate', input_tokens: msg.usage.input_tokens, output_tokens: msg.usage.output_tokens })

  if (msg.stop_reason === 'refusal') return json({ error: 'La IA no ha podido generar esta sesión. Prueba a reformular las notas.' }, 422)
  if (msg.stop_reason === 'max_tokens') return json({ error: 'La respuesta de la IA quedó incompleta. Inténtalo de nuevo.' }, 502)
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  let plan: { name: string; summary: string; items: { exercise_id: string; sets: number; reps: number; weight: number | null; rest: number; note: string }[] }
  try { plan = JSON.parse(text) } catch { return json({ error: 'Respuesta de la IA no válida.' }, 502) }

  // Validación: solo ejercicios reales y disponibles, valores razonables, sin duplicados
  const availIds = new Set(available.map((e) => e.id))
  const seen = new Set<string>()
  const items = plan.items.filter((i) => availIds.has(i.exercise_id) && !seen.has(i.exercise_id) && seen.add(i.exercise_id)).map((i) => {
    const timed = ['tiempo', 'cardio'].includes(byId.get(i.exercise_id)!.metric)
    return {
      exercise_id: i.exercise_id,
      sets: clampInt(i.sets, 1, 10, 3),
      reps: clampInt(i.reps, 1, timed ? 3600 : 100, timed ? 30 : 10),
      weight: typeof i.weight === 'number' && i.weight > 0 && i.weight < 1000 ? Math.round(i.weight * 2) / 2 : null,
      rest: clampInt(i.rest, 0, 600, 90),
      note: String(i.note || '').slice(0, 200),
    }
  })
  if (!items.length) return json({ error: 'La IA no propuso ejercicios válidos. Inténtalo de nuevo.' }, 502)

  return json({ name: String(plan.name || 'Sesión IA').slice(0, 60), summary: String(plan.summary || '').slice(0, 600), items, model: msg.model })
})
