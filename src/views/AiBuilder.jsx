import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { aiGenerateSession } from '../ai'
import { LocationSelect } from '../components/ui'
import AiBlocks, { aiMinutes } from '../components/AiBlocks'
import { fromAiBlocks } from '../blocks'

const GOALS = [['hipertrofia', 'Hipertrofia'], ['fuerza', 'Fuerza'], ['resistencia', 'Resistencia'], ['crossfit', 'CrossFit'], ['general', 'General']]
const TIMES = [30, 45, 60, 75, 90]
const FORMATS = [['auto', 'Lo que convenga'], ['clasico', 'Series clásicas'], ['intervalos', 'Con circuitos o intervalos']]
const FOCUS = ['Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Glúteos', 'Core', 'Cuerpo completo']

const ss = {
  get: (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? d } catch { return d } },
  set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* nada */ } },
}

export default function AiBuilder({ embed, onCreated }) {
  const { locations, lastLocation, online, exMap, pace, active, startSession, saveTemplate, makeItem } = useStore()
  const [form, setFormState] = useState(() => ss.get('gym:ai:form', {
    locationId: lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : locations[0]?.id || null,
    goal: 'hipertrofia', minutes: 60, focus: [], notes: '', format: 'auto',
  }))
  const [plan, setPlanState] = useState(() => { const p = ss.get('gym:ai:plan', null); return p?.blocks ? p : null })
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

  const flat = () => fromAiBlocks(plan.blocks, exMap)
  const start = () => {
    if (active && !confirm('Ya tienes una sesión en curso. ¿Descartarla y empezar esta?')) return
    startSession({ name: plan.name, locationId: plan.locationId, source: 'ai', items: flat().map((i) => makeItem(i.exercise_id, i)) })
    setPlan(null)
    go('sesion')
  }
  const save = () => {
    const t = saveTemplate({ name: plan.name, location_id: plan.locationId, items: flat() })
    setPlan(null)
    if (onCreated) onCreated([t]); else go('rutinas', t.id)
  }
  const planLoc = plan && locations.find((l) => l.id === plan.locationId)
  const empty = !plan?.blocks.some((b) => b.items.length)

  if (plan) {
    return (
      <div className={embed ? 'embed' : 'page'}>
        <header className="top"><button className="link" onClick={() => setPlan(null)}><Icon n="back" /> Cambiar petición</button></header>
        <h1><Icon n="sparkles" /> {plan.name}</h1>
        {plan.summary && <p className="muted">{plan.summary}</p>}
        <h2>Bloques <span className="muted small">· ≈ {aiMinutes(plan.blocks, exMap, pace)} min</span></h2>
        <p className="muted small">Toca un ejercicio para ver su ficha, cambiarlo por otro o quitarlo.</p>
        <AiBlocks blocks={plan.blocks} loc={planLoc} onChange={(blocks) => setPlan({ ...plan, blocks })} />
        {error && <p className="error">{error}</p>}
        <div className="row gap sticky-actions">
          <button className="btn" disabled={loading || !online} onClick={generate}>{loading ? 'Generando…' : <><Icon n="refresh" /> Otra</>}</button>
          <button className={'btn grow' + (embed ? ' primary' : '')} disabled={empty} onClick={save}>Guardar rutina</button>
          {!embed && <button className="btn primary grow" disabled={empty} onClick={start}>Empezar</button>}
        </div>
      </div>
    )
  }

  return (
    <div className={embed ? 'embed' : 'page'}>
      {!embed && <header className="top"><button className="link" onClick={() => go('planificar')}><Icon n="back" /> Planificar</button></header>}
      <h1><Icon n="sparkles" /> {embed ? 'Rutina con IA' : 'Sesión con IA'}</h1>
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
        <div className="field">
          <span>Formato</span>
          <div className="chips">
            {FORMATS.map(([k, l]) => <button key={k} className={'chip' + ((form.format || 'auto') === k ? ' on' : '')} onClick={() => setForm({ format: k })}>{l}</button>)}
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
