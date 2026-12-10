import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { Modal } from '../components/ui'
import { blockMinutes, toBlocks } from '../blocks'
import { WD_SHORT, WEEKDAYS, programDays, programToday, weekdayFromName } from '../programs'

export const tplMinutes = (t, exMap) => Math.round(toBlocks(t.items).reduce((a, b) => a + blockMinutes(b, exMap), 0))

export default function Program({ param }) {
  const { programs } = useStore()
  if (param === 'nuevo') return <NewProgram />
  const p = programs.find((x) => x.id === param)
  if (!p) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('rutinas')}><Icon n="back" /> Rutinas</button></header>
      <p className="muted center">Este programa ya no existe.</p>
    </div>
  )
  return <ProgramView key={p.id} p={p} />
}

// ---------- Crear: nombre y, si quieres, rutinas sueltas que ya tengas ----------
function NewProgram() {
  const { templates, saveProgram, saveTemplate } = useStore()
  const loose = templates.filter((t) => !t.program_id)
  const [name, setName] = useState('')
  const [sel, setSel] = useState([])
  const [empty, setEmpty] = useState(0)
  const create = () => {
    const p = saveProgram({ name: name.trim() })
    sel.forEach((id, i) => {
      const t = templates.find((x) => x.id === id)
      saveTemplate({ id, program_id: p.id, program_day: i + 1, weekday: t?.weekday || weekdayFromName(t?.name) })
    })
    for (let i = 0; i < empty; i++) saveTemplate({ name: `Día ${sel.length + i + 1}`, items: [], program_id: p.id, program_day: sel.length + i + 1 })
    go('programa', p.id)
  }
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('rutinas')}><Icon n="back" /> Rutinas</button></header>
      <h1><Icon n="layers" /> Nuevo programa</h1>
      <p className="muted">Un programa agrupa varias rutinas, una por día: por ejemplo, una semana de 5 días.</p>
      <div className="card">
        <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Semana torso / pierna" autoFocus /></label>
        <label>Días nuevos vacíos
          <select value={empty} onChange={(e) => setEmpty(+e.target.value)}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 0 ? 'Ninguno' : n}</option>)}
          </select>
        </label>
      </div>
      {loose.length > 0 && (
        <>
          <h2>Añadir rutinas que ya tienes</h2>
          <p className="muted small">Se añaden en el orden en que las marques.</p>
          <div className="list">
            {loose.map((t) => {
              const n = sel.indexOf(t.id)
              return (
                <button key={t.id} className={'item' + (n >= 0 ? ' sel' : '')} onClick={() => toggle(t.id)}>
                  <span className={'day-num' + (n >= 0 ? ' on' : '')}>{n >= 0 ? n + 1 : <Icon n="plus" />}</span>
                  <div className="grow"><b>{t.name}</b><div className="muted small">{t.items.length} ejercicios</div></div>
                </button>
              )
            })}
          </div>
        </>
      )}
      <div className="row gap sticky-actions">
        <button className="btn grow" onClick={() => go('rutinas')}>Cancelar</button>
        <button className="btn primary grow" disabled={!name.trim()} onClick={create}>Crear programa{sel.length + empty ? ` (${sel.length + empty} días)` : ''}</button>
      </div>
    </div>
  )
}

// ---------- Ver y organizar un programa ----------
function ProgramView({ p }) {
  const { templates, history, exMap, saveProgram, deleteProgram, saveTemplate, startSession, lastLocation, active } = useStore()
  const days = programDays(templates, p.id)
  const loose = templates.filter((t) => !t.program_id)
  const [name, setName] = useState(p.name)
  const [notes, setNotes] = useState(p.notes || '')
  const [adding, setAdding] = useState(false)
  const today = programToday(days, history)

  // Guarda el orden 1..n tras cualquier cambio
  const renumber = (list) => list.forEach((t, i) => { if (t.program_day !== i + 1) saveTemplate({ id: t.id, program_day: i + 1 }) })
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= days.length) return; const n = [...days]; [n[i], n[j]] = [n[j], n[i]]; renumber(n) }
  const setWeekday = (t, wd) => saveTemplate({ id: t.id, weekday: wd || null })
  const release = (t) => { if (!confirm(`¿Sacar «${t.name}» del programa? Seguirá en tus rutinas como rutina suelta.`)) return; saveTemplate({ id: t.id, program_id: null, program_day: null, weekday: null }); renumber(days.filter((x) => x.id !== t.id)) }
  const newDay = () => { const t = saveTemplate({ name: `Día ${days.length + 1}`, items: [], program_id: p.id, program_day: days.length + 1 }); go('rutinas', t.id) }
  const addExisting = (t) => { saveTemplate({ id: t.id, program_id: p.id, program_day: days.length + 1, weekday: t.weekday || weekdayFromName(t.name) }); setAdding(false) }
  const start = (t) => {
    if (!t.items.length) { go('rutinas', t.id); return }
    if (active && !confirm('Ya tienes una sesión en curso. ¿Descartarla y empezar esta?')) return
    startSession({ template: t, locationId: t.location_id || lastLocation }); go('sesion')
  }
  const saveMeta = () => { if (name.trim() && (name.trim() !== p.name || (notes || null) !== (p.notes || null))) saveProgram({ ...p, name: name.trim(), notes }) }
  const duplicate = () => {
    const copy = saveProgram({ name: `${p.name} (copia)`, notes: p.notes })
    days.forEach((t, i) => saveTemplate({ name: t.name, location_id: t.location_id, items: t.items.map((it) => ({ ...it })), notes: t.notes, program_id: copy.id, program_day: i + 1, weekday: t.weekday }))
    go('programa', copy.id)
  }
  const remove = () => {
    if (!confirm(`¿Borrar el programa «${p.name}»?`)) return
    const withDays = days.length > 0 && confirm(`¿Borrar también sus ${days.length} rutinas?\n\nAceptar: se borran.\nCancelar: se quedan en tus rutinas como rutinas sueltas.`)
    deleteProgram(p.id, withDays); go('rutinas')
  }

  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('rutinas')}><Icon n="back" /> Rutinas</button></header>
      <div className="card">
        <label>Programa<input className="prog-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveMeta} /></label>
        <label>Notas<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveMeta} placeholder="Objetivo, cómo progresar, de dónde sale…" /></label>
      </div>

      {today && (
        <div className="card today-card">
          <div className="grow">
            <div className="muted small"><Icon n="calendar" /> {today.mode === 'descanso' ? `Hoy (${WEEKDAYS[new Date().getDay() || 7].toLowerCase()}) no hay nada asignado · Próximo, el ${WEEKDAYS[today.day.weekday].toLowerCase()}` : today.done ? 'Hoy ya has entrenado' : 'Hoy toca'}</div>
            <b>{today.done && today.next ? `Siguiente: ${today.next.name}` : today.day.name}</b>
          </div>
          {!today.done && today.mode !== 'descanso' && <button className="btn primary" onClick={() => start(today.day)}><Icon n="play" /> Empezar</button>}
          {today.done && <span className="ok"><Icon n="check" /></span>}
        </div>
      )}

      <h2>Días</h2>
      <div className="list">
        {days.map((t, i) => (
          <div key={t.id} className="item prog-day">
            <span className="day-num on">{i + 1}</span>
            <button className="link-row grow" onClick={() => go('rutinas', t.id)}>
              <b>{t.name}</b>
              <div className="muted small">{t.items.length ? `${t.items.length} ejercicios · ≈ ${tplMinutes(t, exMap)} min` : 'Vacía: toca para añadir ejercicios'}</div>
            </button>
            <select className="wd-select" value={t.weekday || ''} onChange={(e) => setWeekday(t, +e.target.value)} aria-label="Día de la semana">
              <option value="">Sin día</option>
              {WD_SHORT.slice(1).map((d, k) => <option key={k} value={k + 1}>{d}</option>)}
            </select>
            <div className="prog-tools">
              <button className="icon" disabled={!i} onClick={() => move(i, -1)} aria-label="Subir"><Icon n="up" /></button>
              <button className="icon" disabled={i === days.length - 1} onClick={() => move(i, 1)} aria-label="Bajar"><Icon n="down" /></button>
              <button className="icon" onClick={() => release(t)} aria-label="Sacar del programa"><Icon n="close" /></button>
              <button className="icon acc" onClick={() => start(t)} aria-label="Empezar"><Icon n="play" /></button>
            </div>
          </div>
        ))}
        {!days.length && <p className="muted center">Aún no hay días. Añade uno nuevo o una rutina que ya tengas.</p>}
      </div>
      <div className="row gap wrap prog-add">
        <button className="btn grow" onClick={newDay}><Icon n="plus" /> Nuevo día</button>
        {loose.length > 0 && <button className="btn grow" onClick={() => setAdding(true)}><Icon n="routines" /> Añadir rutina existente</button>}
      </div>
      <p className="muted small">Si asignas días de la semana, Inicio te dirá qué rutina toca cada día. Si no, te propondrá la siguiente a la última que hiciste.</p>

      <div className="row gap wrap prog-foot">
        <button className="btn grow" onClick={duplicate}><Icon n="copy" /> Duplicar programa</button>
        <button className="btn danger grow" onClick={remove}><Icon n="trash" /> Borrar programa</button>
      </div>

      {adding && (
        <Modal title="Añadir rutina al programa" onClose={() => setAdding(false)}>
          <div className="list">
            {loose.map((t) => (
              <button key={t.id} className="item" onClick={() => addExisting(t)}>
                <div className="grow"><b>{t.name}</b><div className="muted small">{t.items.length} ejercicios</div></div>
                <Icon n="plus" />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}
