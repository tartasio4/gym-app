import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { isAvailable } from '../data'
import { toBlocks } from '../blocks'
import { estMinutes } from '../pace'
import { GOALS, LEVELS, ORIGEN, PROGRAMS } from '../library'
import { ExerciseInfo, LocationSelect, Modal, Thumb, muscles } from '../components/ui'

const tplName = (p, s) => `${p.name} · ${s.name}`
const minutes = (items, exMap, pace) => Math.round(pace ? estMinutes(toBlocks(items), exMap, pace) : items.reduce((a, i) => a + i.sets * (40 + i.rest), 0) / 60)

export default function SessionLibrary({ param }) {
  const program = PROGRAMS.find((p) => p.id === param)
  return program ? <Program p={program} /> : <Browse />
}

function Browse() {
  const [goal, setGoal] = useState('')
  const [level, setLevel] = useState('')
  const [q, setQ] = useState('')
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const list = PROGRAMS.filter((p) => (!goal || p.goal === goal) && (!level || p.level === level) &&
    (!q || norm(p.name + ' ' + p.sessions.map((s) => s.name).join(' ')).includes(norm(q))))
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('planificar')}><Icon n="back" /> Planificar</button></header>
      <h1><Icon n="book" /> Biblioteca de sesiones</h1>
      <p className="muted">{PROGRAMS.length} programas y {PROGRAMS.reduce((a, p) => a + p.sessions.length, 0)} sesiones listas. Añádelas a tus rutinas o empieza directamente.</p>
      <div className="filters">
        <input placeholder="Buscar (Fran, pierna, HIIT…)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={goal} onChange={(e) => setGoal(e.target.value)}>
          <option value="">Todos los objetivos</option>
          {Object.entries(GOALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">Todos los niveles</option>
          {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="list">
        {list.map((p) => (
          <button key={p.id} className="item col" onClick={() => go('biblioteca', p.id)}>
            <div className="row gap"><b className="grow">{p.name}</b><span className="muted"><Icon n="next" /></span></div>
            <div className="tags">
              <span className="tag hi">{GOALS[p.goal]}</span><span className="tag">{LEVELS[p.level]}</span>
              <span className="tag">{p.sessions.length} sesiones</span><span className="tag">{p.days} d/sem</span><span className="tag">≈ {p.minutes} min</span>
            </div>
            <div className="muted small">{p.desc}</div>
          </button>
        ))}
        {!list.length && <p className="muted center">Nada con esos filtros.</p>}
      </div>
    </div>
  )
}

function Program({ p }) {
  const { exMap, pace, locations, templates, programs, saveProgram, saveTemplate, lastLocation, setLastLocation } = useStore()
  const [locId, setLocId] = useState(lastLocation || locations[0]?.id || null)
  const [open, setOpen] = useState(null)
  const [msg, setMsg] = useState('')
  const [info, setInfo] = useState(null)
  const loc = locations.find((l) => l.id === locId)
  const has = (s) => templates.some((t) => t.name === tplName(p, s))
  const missing = (s) => s.items.filter((i) => loc && !isAvailable(exMap[i.exercise_id], loc)).length
  const add = (s) => {
    if (has(s)) return false
    saveTemplate({ name: tplName(p, s), location_id: locId, items: s.items.map((i) => ({ ...i })) })
    return true
  }
  // Todas las sesiones como un programa (las que ya tuvieras sueltas se meten en él)
  const mine = programs.find((x) => x.name === p.name)
  const addAll = () => {
    if (mine) { go('programa', mine.id); return }
    const prog = saveProgram({ name: p.name, notes: p.desc })
    p.sessions.forEach((s, i) => {
      const old = templates.find((t) => t.name === tplName(p, s) && !t.program_id)
      if (old) saveTemplate({ id: old.id, program_id: prog.id, program_day: i + 1 })
      else saveTemplate({ name: tplName(p, s), location_id: locId, items: s.items.map((it) => ({ ...it })), program_id: prog.id, program_day: i + 1 })
    })
    setMsg('')
    go('programa', prog.id)
  }
  const start = (s) => {
    const t = saveTemplate({ name: tplName(p, s), location_id: locId, items: s.items.map((i) => ({ ...i })) })
    if (locId) setLastLocation(locId)
    go('preparar', t.id)
  }
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('biblioteca')}><Icon n="back" /> Biblioteca</button></header>
      <h1>{p.name}</h1>
      <div className="tags">
        <span className="tag hi">{GOALS[p.goal]}</span><span className="tag">{LEVELS[p.level]}</span><span className="tag">{p.days} d/sem</span>
      </div>
      <p>{p.desc}</p>
      <p className="muted small">Origen: {ORIGEN[p.origen]} · {p.source}</p>
      <div className="card">
        <label>Lugar donde entrenarás<LocationSelect allowNone value={locId} onChange={setLocId} /></label>
        <button className="btn block" onClick={addAll}><Icon n="layers" /> {mine ? 'Ver el programa en mis rutinas' : `Añadir como programa (${p.sessions.length} sesiones)`}</button>
        {msg && <p className="ok small">{msg}</p>}
      </div>
      <div className="list">
        {p.sessions.map((s, idx) => {
          const m = missing(s), isOpen = open === idx
          return (
            <div key={idx} className="item col">
              <button className="link-row row gap" onClick={() => setOpen(isOpen ? null : idx)}>
                <div className="grow">
                  <b>{s.name}</b>
                  <div className="muted small">{s.items.length} ejercicios · ≈ {minutes(s.items, exMap, pace)} min{has(s) ? <> · <Icon n="check" /> en tus rutinas</> : ''}{m ? <span className="warn"> · <Icon n="warn" /> {m} no disponible(s) en {loc.name}</span> : ''}</div>
                </div>
                <span className="muted">{isOpen ? <Icon n="down" /> : <Icon n="right" />}</span>
              </button>
              {isOpen && (
                <>
                  <div className="list">
                    {s.items.map((i, j) => {
                      const ex = exMap[i.exercise_id]
                      const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
                      return (
                        <div key={j} className="item clickable" onClick={() => ex && setInfo(ex)}>
                          <Thumb ex={ex} />
                          <div className="grow">
                            <b>{ex?.name || i.exercise_id} <span className="muted small">ⓘ</span></b>
                            <div className="muted small">{i.circuit ? 'Circuito · ' : ''}{i.scheme ? i.scheme.join('-') : `${i.sets}×${i.reps}`}{timed ? ' s' : ''}{i.rest ? ` · descanso ${i.rest}s` : ''}{ex ? ' · ' + muscles(ex.primary_muscles) : ''}</div>
                            {i.note && <div className="small"><Icon n="note" /> {i.note}</div>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div className="row gap">
                    <button className="btn grow" disabled={has(s)} onClick={() => { add(s); setMsg(`"${s.name}" añadida a Rutinas.`) }}>{has(s) ? 'Ya añadida' : 'Añadir a rutinas'}</button>
                    <button className="btn primary grow" onClick={() => start(s)}>Empezar ahora</button>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
      {info && <Modal title={info.name} onClose={() => setInfo(null)}><ExerciseInfo ex={info} /></Modal>}
    </div>
  )
}
