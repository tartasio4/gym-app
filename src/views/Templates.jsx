import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { defaultTarget, isAvailable, suggestProgression } from '../data'
import { ExerciseInfo, ExercisePicker, LocationSelect, Modal, Thumb, muscles } from '../components/ui'

export default function Templates({ param }) {
  const { templates, locations, saveTemplate, deleteTemplate, startSession, lastLocation, active } = useStore()
  const editing = param === 'nueva' ? { name: '', location_id: lastLocation || locations[0]?.id || null, items: [] } : templates.find((t) => t.id === param)
  if (editing) return (
    <Editor key={param} tpl={editing}
      onSave={(t) => { saveTemplate(t); go('rutinas') }}
      onStart={(t) => {
        if (active && !confirm('Ya tienes una sesión en curso. ¿Descartarla y empezar esta?')) return
        const saved = saveTemplate(t); startSession({ template: saved, locationId: t.location_id || lastLocation }); go('sesion')
      }}
      onDelete={editing.id ? () => { if (confirm('¿Borrar esta rutina?')) { deleteTemplate(editing.id); go('rutinas') } } : null} />
  )
  const locName = (id) => locations.find((l) => l.id === id)?.name
  return (
    <div className="page">
      <header className="top"><h1>Rutinas</h1><div className="row gap"><button className="btn" onClick={() => go('biblioteca')}><Icon n="book" /> Biblioteca</button><button className="btn primary" onClick={() => go('rutinas', 'nueva')}><Icon n="plus" /> Nueva</button></div></header>
      <p className="muted">Prepara tus sesiones con antelación: ejercicios, series, repeticiones y descanso.</p>
      <div className="list">
        {templates.map((t) => (
          <button key={t.id} className="item" onClick={() => go('rutinas', t.id)}>
            <div className="grow"><b>{t.name}</b><div className="muted small">{t.items.length} ejercicios{locName(t.location_id) ? ' · ' + locName(t.location_id) : ''}</div></div>
            <span className="muted"><Icon n="next" /></span>
          </button>
        ))}
        {!templates.length && <p className="muted center">Aún no tienes rutinas.</p>}
      </div>
    </div>
  )
}

function Editor({ tpl, onSave, onDelete, onStart }) {
  const { exMap, locations, lastPerf } = useStore()
  const [t, setT] = useState(tpl)
  const [picker, setPicker] = useState(false)
  const [info, setInfo] = useState(null)
  const loc = locations.find((l) => l.id === t.location_id)
  const setItem = (i, patch) => setT({ ...t, items: t.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const move = (i, d) => {
    const items = [...t.items]; const j = i + d
    if (j < 0 || j >= items.length) return
    ;[items[i], items[j]] = [items[j], items[i]]
    setT({ ...t, items })
  }
  const join = (i) => {
    const cid = t.items[i - 1].circuit || 'c' + Math.random().toString(36).slice(2, 6)
    setT({ ...t, items: t.items.map((x, j) => (j === i || j === i - 1 ? { ...x, circuit: cid } : x)) })
  }
  const separate = (i) => setT({ ...t, items: t.items.map((x, j) => {
    if (j !== i) return x
    const { circuit, ...rest } = x; return rest
  }) })
  const setScheme = (i, text) => {
    const scheme = text.split(/[-,\s]+/).map(Number).filter((n) => n > 0)
    setItem(i, scheme.length > 1 ? { scheme, sets: scheme.length, reps: scheme[0] } : { scheme: undefined })
  }
  const sugg = (it) => suggestProgression(lastPerf(it.exercise_id), it, exMap[it.exercise_id])
  const applySuggestions = () => setT({ ...t, items: t.items.map((it) => { const g = sugg(it); return g ? { ...it, weight: g.w } : it }) })
  const anySugg = t.items.some((it) => { const g = sugg(it); return g && g.w !== it.weight })
  const valid = t.name.trim() && t.items.length
  const totalMin = Math.round(t.items.reduce((a, i) => a + (+i.sets || 0) * (40 + (+i.rest || 0)), 0) / 60)
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('rutinas')}><Icon n="back" /> Rutinas</button></header>
      <h1>{tpl.id ? 'Editar rutina' : 'Nueva rutina'}</h1>
      <div className="card">
        <label>Nombre<input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="Ej.: Torso A, Pierna, WOD…" /></label>
        <label>Lugar habitual<LocationSelect allowNone value={t.location_id} onChange={(v) => setT({ ...t, location_id: v })} /></label>
      </div>
      <h2>Ejercicios <span className="muted small">· ≈ {totalMin} min</span></h2>
      <div className="list">
        {t.items.map((it, i) => {
          const ex = exMap[it.exercise_id]
          const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
          return (
            <div key={i} className="item col">
              <div className="row gap">
                <button className="link-row row gap grow" onClick={() => ex && setInfo(ex)} aria-label="Ver ficha del ejercicio">
                <Thumb ex={ex} />
                <div className="grow">
                  <b>{i + 1}. {ex?.name || it.exercise_id} <span className="muted small">ⓘ</span></b>
                  <div className="muted small">{ex && muscles(ex.primary_muscles)}{loc && ex && !isAvailable(ex, loc) ? <span className="warn"> · <Icon n="warn" /> no disponible en {loc.name}</span> : ''}</div>
                </div>
                </button>
                <div className="col tight">
                  <button className="icon" onClick={() => move(i, -1)} aria-label="Subir"><Icon n="up" /></button>
                  <button className="icon" onClick={() => move(i, 1)} aria-label="Bajar"><Icon n="down" /></button>
                </div>
              </div>
              <div className="nums">
                <label>{it.circuit ? 'Rondas' : 'Series'}<input type="number" inputMode="numeric" min="1" value={it.sets} onChange={(e) => setItem(i, { sets: +e.target.value })} /></label>
                <label>{timed ? 'Segundos' : 'Reps'}<input type="number" inputMode="numeric" min="1" value={it.reps} onChange={(e) => setItem(i, { reps: +e.target.value })} /></label>
                {!timed && <label>Kg (opc.)<input type="number" inputMode="decimal" step="0.5" value={it.weight ?? ''} onChange={(e) => setItem(i, { weight: e.target.value === '' ? undefined : +e.target.value })} /></label>}
                <label>Descanso (s)<input type="number" inputMode="numeric" step="15" value={it.rest} onChange={(e) => setItem(i, { rest: +e.target.value })} /></label>
                <button className="icon danger" onClick={() => setT({ ...t, items: t.items.filter((_, j) => j !== i) })} aria-label="Quitar"><Icon n="trash" /></button>
              </div>
              <div className="row gap wrap small">
                <label>Esquema de reps (ej. 21-15-9)<input key={(it.scheme || []).join('-')} defaultValue={(it.scheme || []).join('-')} placeholder="opcional" onBlur={(e) => setScheme(i, e.target.value)} /></label>
                {i > 0 && (it.circuit && it.circuit === t.items[i - 1].circuit
                  ? <button className="chip" onClick={() => separate(i)}><Icon n="link" /> En circuito con el anterior · separar</button>
                  : <button className="chip" onClick={() => join(i)}><Icon n="link" /> Unir en circuito con el anterior</button>)}
              </div>
              {(() => { const g = sugg(it); return g && g.w !== it.weight ? (
                <div className="small ai-note"><Icon n="trend" /> {g.text} <button className="link" onClick={() => setItem(i, { weight: g.w })}>Usar {g.w} kg</button></div>) : null })()}
              {it.circuit && <div className="muted small">Circuito: se hacen seguidos, ronda a ronda. El descanso del último ejercicio es el descanso entre rondas.</div>}
            </div>
          )
        })}
      </div>
      {anySugg && <button className="btn block" onClick={applySuggestions}><Icon n="trend" /> Aplicar pesos sugeridos según tu historial</button>}
      <button className="btn block" onClick={() => setPicker(true)}><Icon n="plus" /> Añadir ejercicio</button>
      {info && <Modal title={info.name} onClose={() => setInfo(null)}><ExerciseInfo ex={info} /></Modal>}
      {picker && (
        <ExercisePicker location={loc} onClose={() => setPicker(false)}
          onPick={(ex) => { setT({ ...t, items: [...t.items, { exercise_id: ex.id, ...defaultTarget(ex) }] }); setPicker(false) }} />
      )}
      <div className="row gap sticky-actions">
        {onDelete && <button className="btn danger" onClick={onDelete}>Borrar</button>}
        <button className="btn grow" disabled={!valid} onClick={() => onSave({ ...t, name: t.name.trim() })}>Guardar</button>
        <button className="btn primary grow" disabled={!valid} onClick={() => onStart({ ...t, name: t.name.trim() })}>Guardar y empezar</button>
      </div>
    </div>
  )
}
