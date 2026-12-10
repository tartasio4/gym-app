import { useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import { aiExtendSession } from '../ai'
import { BLOCK_TYPES, GROUPED, GUIDE_ONLY, blockMinutes, blockSummary, newBlock } from '../blocks'

const TIMES = [5, 10, 15, 20, 30]
const FOCUS = [['auto', 'Lo que convenga', 'sparkles'], ['cardio', 'Cardio', 'fire'], ['fuerza', 'Fuerza', 'muscle'], ['core', 'Core', 'bolt'], ['movilidad', 'Movilidad', 'refresh']]
const KEY = 'gym:extend'
const load = () => { try { return { minutes: 10, focus: 'auto', ...JSON.parse(localStorage.getItem(KEY)) } } catch { return { minutes: 10, focus: 'auto' } } }

// Resumen de lo hecho en cada ejercicio, para que la IA no repita ni sobrecargue
const doneInfo = (items) => items.filter((i) => i.status === 'done' || i.sets.some((s) => s.done)).map((i) => ({
  exercise_id: i.exercise_id,
  info: i.sets.filter((s) => s.done).map((s) => (s.w ? `${s.w}kg×${s.r}` : s.r ? `${s.r} reps` : s.t ? `${s.t}s` : s.d ? `${s.d}m` : 'hecho')).join(', '),
}))

// Ventana «Ampliar sesión con IA»: tiempo, tipo y notas → propuesta → añadir a la sesión
export default function ExtendSession({ active, onClose, onAdd }) {
  const { exMap, online } = useStore()
  const [opt, setOpt] = useState(load)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [plan, setPlan] = useState(null)
  const set = (patch) => { const o = { ...opt, ...patch }; setOpt(o); try { localStorage.setItem(KEY, JSON.stringify(o)) } catch { /* lleno */ } }

  const ask = async () => {
    setBusy(true); setError(null)
    try {
      const r = await aiExtendSession({ minutes: opt.minutes, focus: opt.focus, notes, locationId: active.location_id, done: doneInfo(active.items) })
      setPlan(r)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const fullBlock = (b) => ({ ...newBlock(b.type), ...Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && v !== null && k !== 'items')), items: b.items })
  const total = plan ? Math.round(plan.blocks.reduce((a, b) => a + blockMinutes(fullBlock(b), exMap), 0)) : 0
  const line = (it, b) => {
    const ex = exMap[it.exercise_id]
    const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
    const reps = (it.scheme ? it.scheme.join('-') : it.reps) + (timed ? ' s' : ' reps')
    const grouped = GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type)
    return [grouped ? reps : `${it.sets} × ${reps}`, it.dist ? `${it.dist} m` : '', it.weight ? `${it.weight} kg` : ''].filter(Boolean).join(' · ')
  }

  return (
    <Modal title="Ampliar sesión con IA" onClose={onClose}>
      {!plan ? (
        <div className="col gap ext-form">
          <div>
            <div className="lbl">¿Cuánto tiempo más?</div>
            <div className="chips">{TIMES.map((t) => <button key={t} className={'chip' + (opt.minutes === t ? ' on' : '')} onClick={() => set({ minutes: t })}>{t} min</button>)}</div>
          </div>
          <div>
            <div className="lbl">¿De qué tipo?</div>
            <div className="chips">{FOCUS.map(([k, l, ic]) => <button key={k} className={'chip' + (opt.focus === k ? ' on' : '')} onClick={() => set({ focus: k })}><Icon n={ic} /> {l}</button>)}</div>
          </div>
          <label>Notas (opcional)<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: sin saltos, solo mancuernas…" /></label>
          {error && <p className="error small">{error}</p>}
          {!online && <p className="warn small">Necesitas conexión a internet para usar la IA.</p>}
          <button className="btn primary block" disabled={busy || !online} onClick={ask}>
            {busy ? <><span className="spin" /> Pensando la ampliación…</> : <><Icon n="sparkles" /> Proponer ejercicios</>}
          </button>
          <p className="muted small">La IA tiene en cuenta lo que ya has hecho hoy y el material del lugar. Cuenta como una petición de tu límite diario.</p>
        </div>
      ) : (
        <div className="col gap">
          {plan.message && <p className="small">{plan.message}</p>}
          <p className="muted small">≈ {total} min</p>
          {plan.blocks.map((b, k) => (
            <div key={k} className={'imp-block blk-' + b.type}>
              <div className="imp-bh"><span className={'blk-ico t-' + b.type}><Icon n={BLOCK_TYPES[b.type]?.icon || 'muscle'} /></span><b>{b.name || BLOCK_TYPES[b.type]?.label}</b>
                <span className="muted small">{blockSummary(fullBlock(b))}</span></div>
              <div className="list">
                {b.items.map((it, j) => (
                  <div key={j} className="item col">
                    <b>{exMap[it.exercise_id]?.name || it.exercise_id}</b>
                    <div className="muted small">{line(it, b)}</div>
                    {it.note && <div className="small ai-note">{it.note}</div>}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {error && <p className="error small">{error}</p>}
          <div className="row gap sticky-actions">
            <button className="btn grow" disabled={busy} onClick={ask}>{busy ? <span className="spin" /> : <Icon n="refresh" />} Otra propuesta</button>
            <button className="btn primary grow" disabled={busy} onClick={() => onAdd(plan.blocks)}><Icon n="plus" /> Añadir a la sesión</button>
          </div>
          <button className="link center" onClick={() => setPlan(null)}>Cambiar tiempo o tipo</button>
        </div>
      )}
    </Modal>
  )
}
