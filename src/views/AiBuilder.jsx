import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { aiGenerateSession } from '../ai'
import { LocationSelect, Thumb, muscles } from '../components/ui'

const GOALS = [['hipertrofia', 'Hipertrofia'], ['fuerza', 'Fuerza'], ['resistencia', 'Resistencia'], ['crossfit', 'CrossFit'], ['general', 'General']]
const TIMES = [30, 45, 60, 75, 90]
const FOCUS = ['Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Glúteos', 'Core', 'Cuerpo completo']

const ss = {
  get: (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? d } catch { return d } },
  set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* nada */ } },
}

export default function AiBuilder() {
  const { locations, lastLocation, online, exMap, active, startSession, saveTemplate, makeItem } = useStore()
  const [form, setFormState] = useState(() => ss.get('gym:ai:form', {
    locationId: lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : locations[0]?.id || null,
    goal: 'hipertrofia', minutes: 60, focus: [], notes: '',
  }))
  const [plan, setPlanState] = useState(() => ss.get('gym:ai:plan', null))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const setForm = (p) => { const f = { ...form, ...p }; setFormState(f); ss.set('gym:ai:form', f) }
  const setPlan = (p) => { setPlanState(p); ss.set('gym:ai:plan', p) }
  const toggleFocus = (f) => setForm({ focus: form.focus.includes(f) ? form.focus.filter((x) => x !== f) : [...form.focus, f] })

  const generate = async () => {
    setLoading(true); setError(null)
    try { setPlan({ ...(await aiGenerateSession(form)), locationId: form.locationId }) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  const targetOf = (i) => ({ sets: i.sets, reps: i.reps, weight: i.weight ?? undefined, rest: i.rest, hint: i.note || undefined })
  const start = () => {
    if (active && !confirm('Ya tienes una sesión en curso. ¿Descartarla y empezar esta?')) return
    startSession({ name: plan.name, locationId: plan.locationId, source: 'ai', items: plan.items.map((i) => makeItem(i.exercise_id, targetOf(i))) })
    setPlan(null)
    go('sesion')
  }
  const save = () => {
    const t = saveTemplate({ name: plan.name, location_id: plan.locationId, items: plan.items.map((i) => ({ exercise_id: i.exercise_id, ...targetOf(i) })) })
    setPlan(null)
    go('rutinas', t.id)
  }
  const removeItem = (n) => setPlan({ ...plan, items: plan.items.filter((_, j) => j !== n) })

  if (plan) {
    const totalMin = Math.round(plan.items.reduce((a, i) => a + i.sets * (40 + i.rest), 0) / 60)
    return (
      <div className="page">
        <header className="top"><button className="link" onClick={() => setPlan(null)}><Icon n="back" /> Cambiar petición</button></header>
        <h1><Icon n="sparkles" /> {plan.name}</h1>
        {plan.summary && <p className="muted">{plan.summary}</p>}
        <h2>Ejercicios <span className="muted small">· ≈ {totalMin} min</span></h2>
        <div className="list">
          {plan.items.map((i, n) => {
            const ex = exMap[i.exercise_id]
            const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
            return (
              <div key={i.exercise_id} className="item">
                <Thumb ex={ex} />
                <div className="grow">
                  <b>{n + 1}. {ex?.name || i.exercise_id}</b>
                  <div className="muted small">
                    {i.sets}×{i.reps}{timed ? ' s' : ''}{i.weight ? ` · ${i.weight} kg` : ''} · descanso {i.rest}s
                    {ex ? ' · ' + muscles(ex.primary_muscles) : ''}
                  </div>
                  {i.note && <div className="small ai-note">{i.note}</div>}
                </div>
                <button className="icon danger" onClick={() => removeItem(n)} aria-label="Quitar"><Icon n="close" /></button>
              </div>
            )
          })}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="row gap sticky-actions">
          <button className="btn" disabled={loading || !online} onClick={generate}>{loading ? 'Generando…' : <><Icon n="refresh" /> Otra</>}</button>
          <button className="btn grow" disabled={!plan.items.length} onClick={save}>Guardar rutina</button>
          <button className="btn primary grow" disabled={!plan.items.length} onClick={start}>Empezar</button>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('inicio')}><Icon n="back" /> Inicio</button></header>
      <h1><Icon n="sparkles" /> Sesión con IA</h1>
      <p className="muted">Cuéntale qué quieres y la IA diseñará la sesión con el material de tu lugar y teniendo en cuenta lo que has entrenado últimamente.</p>
      <div className="card">
        <label>¿Dónde entrenas?<LocationSelect allowNone value={form.locationId} onChange={(v) => setForm({ locationId: v })} /></label>
        <div className="field">
          <span>Objetivo</span>
          <div className="chips">
            {GOALS.map(([k, l]) => <button key={k} className={'chip' + (form.goal === k ? ' on' : '')} onClick={() => setForm({ goal: k })}>{l}</button>)}
          </div>
        </div>
        <div className="field">
          <span>Tiempo disponible</span>
          <div className="chips">
            {TIMES.map((m) => <button key={m} className={'chip' + (form.minutes === m ? ' on' : '')} onClick={() => setForm({ minutes: m })}>{m} min</button>)}
          </div>
        </div>
        <div className="field">
          <span>Priorizar <span className="muted small">(opcional)</span></span>
          <div className="chips">
            {FOCUS.map((f) => <button key={f} className={'chip' + (form.focus.includes(f) ? ' on' : '')} onClick={() => toggleFocus(f)}>{f}</button>)}
          </div>
        </div>
        <label>Notas <span className="muted small">(opcional)</span>
          <textarea rows="3" maxLength={500} value={form.notes} onChange={(e) => setForm({ notes: e.target.value })}
            placeholder="Ej.: me molesta el hombro derecho, quiero acabar con algo de cardio…" />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {!online && <p className="warn small">Necesitas conexión para usar la IA.</p>}
      <button className="btn primary block" disabled={loading || !online} onClick={generate}>
        {loading ? 'Diseñando tu sesión… (puede tardar unos segundos)' : 'Generar sesión'}
      </button>
    </div>
  )
}
