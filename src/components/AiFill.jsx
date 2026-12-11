// «Proponer con IA» en una sesión vacía del planificador: la IA diseña la sesión teniendo en cuenta
// lo que ya cargan las demás sesiones del programa (fillContext en planner.js) y se guarda como pieza.
import { useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import AiBlocks, { aiMinutes } from './AiBlocks'
import { aiGenerateSession } from '../ai'
import { fromAiBlocks } from '../blocks'
import { MUSCLES } from '../data'
import { asPiece, fillContext, focusFromName, sessionPatch } from '../planner'
import { tplMinutes } from '../views/Program'

const GOALS = [['hipertrofia', 'Hipertrofia'], ['fuerza', 'Fuerza'], ['resistencia', 'Resistencia'], ['general', 'General']]
const TIMES = [30, 45, 60, 75, 90]
const FOCUS = ['Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Glúteos', 'Core', 'Cuerpo completo']

export default function AiFill({ p, days, i, onClose, onDone }) {
  const { locations, lastLocation, exMap, pace, online, saveTemplate } = useStore()
  const t = days[i]
  const others = days.filter((d, k) => k !== i && d.items.length)
  const avg = others.length ? others.reduce((a, d) => a + tplMinutes(d, exMap, pace), 0) / others.length : 60
  const [form, setForm] = useState(() => ({
    locationId: t.location_id || others[0]?.location_id || lastLocation || locations[0]?.id || null,
    goal: 'hipertrofia',
    minutes: TIMES.reduce((a, b) => (Math.abs(b - avg) < Math.abs(a - avg) ? b : a), 60),
    focus: focusFromName(t.name),
    notes: '',
  }))
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const ctx = fillContext(p, days, i, exMap, MUSCLES)
  const set = (o) => setForm({ ...form, ...o })
  const toggle = (f) => set({ focus: form.focus.includes(f) ? form.focus.filter((x) => x !== f) : [...form.focus, f] })
  const loc = locations.find((l) => l.id === form.locationId)

  const generate = async () => {
    setBusy(true); setError(null)
    try {
      const notes = [form.notes.trim().slice(0, 500 - ctx.length - 2), ctx].filter(Boolean).join('\n')
      setPlan(await aiGenerateSession({ ...form, notes, format: 'auto' }))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const use = () => {
    const items = fromAiBlocks(plan.blocks, exMap)
    if (!items.length) return
    const src = { name: plan.name, items, location_id: form.locationId }
    saveTemplate({ ...sessionPatch(t, [...(t.items || []), ...asPiece(src)], src), ...(plan.summary && !t.notes ? { notes: plan.summary } : {}) })
    onDone?.(`«${plan.name}» en la sesión ${i + 1}`)
    onClose()
  }

  if (plan) return (
    <Modal title={plan.name} onClose={onClose}>
      <div className="col gap aifill">
        {plan.summary && <p className="muted small">{plan.summary}</p>}
        <div className="muted small"><Icon n="stopwatch" /> ≈ {aiMinutes(plan.blocks, exMap, pace)} min{loc ? ` · ${loc.name}` : ''}</div>
        <AiBlocks blocks={plan.blocks} onChange={(blocks) => setPlan({ ...plan, blocks })} loc={loc} />
        <div className="row gap wrap">
          <button className="btn grow" onClick={() => setPlan(null)}><Icon n="back" /> Cambiar petición</button>
          <button className="btn grow" onClick={generate} disabled={busy}><Icon n="refresh" /> {busy ? 'Pensando…' : 'Otra propuesta'}</button>
          <button className="btn primary grow" onClick={use} disabled={!plan.blocks.some((b) => b.items.length)}><Icon n="check" /> Usar en la sesión {i + 1}</button>
        </div>
        {error && <p className="error small"><Icon n="warn" /> {error}</p>}
      </div>
    </Modal>
  )

  return (
    <Modal title={`Proponer con IA · ${t.name}`} onClose={onClose}>
      <div className="col gap aifill">
        {ctx && <div className="aifill-ctx small"><b><Icon n="info" /> Lo que tendrá en cuenta</b><p>{ctx}</p></div>}
        <label>Lugar
          <select value={form.locationId || ''} onChange={(e) => set({ locationId: e.target.value || null })}>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <div className="row gap wrap">
          <label className="grow">Objetivo
            <select value={form.goal} onChange={(e) => set({ goal: e.target.value })}>
              {GOALS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className="grow">Duración
            <select value={form.minutes} onChange={(e) => set({ minutes: +e.target.value })}>
              {TIMES.map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
        </div>
        <div className="field">
          <span>Zonas</span>
          <div className="chips">{FOCUS.map((f) => <button key={f} className={'chip' + (form.focus.includes(f) ? ' on' : '')} onClick={() => toggle(f)}>{f}</button>)}</div>
        </div>
        <label>Algo más (opcional)
          <textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Sin saltos, con algo de cardio al final…" />
        </label>
        {error && <p className="error small"><Icon n="warn" /> {error}</p>}
        <button className="btn primary block" onClick={generate} disabled={busy || !online}><Icon n="sparkles" /> {busy ? 'Pensando…' : online ? 'Proponer sesión' : 'Sin conexión'}</button>
      </div>
    </Modal>
  )
}
