import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { Modal } from '../components/ui'
import { blockMinutes, toBlocks } from '../blocks'
import { estMinutes } from '../pace'
import { WD_SHORT, WEEKDAYS, programDays, programToday, weekdayFromName } from '../programs'
import { initRota, queueDays, queueEntries, skipRota } from '../queue'
import Cover, { CoverPicker, progCover, tplCover } from '../components/Cover'
import { DragGhost, useDnd } from '../components/dnd'
import { useWide } from '../components/useWide'
import { CYCLE_MODES, DEFAULT_CYCLE, cycleInfo, cycleLabel, programRound, raiseBase, stepFor, ymdToday } from '../cycle'

export const nEj = (n) => `${n} ejercicio${n === 1 ? '' : 's'}`
export const tplMinutes = (t, exMap, pace) => Math.round(pace ? estMinutes(toBlocks(t.items), exMap, pace) : toBlocks(t.items).reduce((a, b) => a + blockMinutes(b, exMap), 0))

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
  const loose = templates.filter((t) => !t.program_id && !t.archived)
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
                  <div className="grow"><b>{t.name}</b><div className="muted small">{nEj(t.items.length)}</div></div>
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
  const { templates, history, exMap, pace, saveProgram, deleteProgram, saveTemplate } = useStore()
  const days = programDays(templates, p.id)
  const loose = templates.filter((t) => !t.program_id && !t.archived)
  const wide = useWide()
  const [picking, setPicking] = useState(false)
  const [name, setName] = useState(p.name)
  const [notes, setNotes] = useState(p.notes || '')
  const [adding, setAdding] = useState(false)
  const today = programToday(days, history)
  // programa activo: su siguiente rutina en la vuelta (queue.js); la de días fijos queda para «Tu semana»
  const real = history.filter((h) => h.source !== 'rapido')
  const qe = p.active ? queueEntries(templates, [p], real)[0] : null
  const setActive = (on) => { const qd = queueDays(templates, p.id); saveProgram({ id: p.id, active: on, ...(on && !p.rota ? { rota: initRota(qd, real) } : {}) }) }

  // Guarda el orden 1..n tras cualquier cambio
  const renumber = (list) => list.forEach((t, i) => { if (t.program_day !== i + 1) saveTemplate({ id: t.id, program_day: i + 1 }) })
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= days.length) return; const n = [...days]; [n[i], n[j]] = [n[j], n[i]]; renumber(n) }
  const setWeekday = (t, wd) => saveTemplate({ id: t.id, weekday: wd || null })
  const release = (t) => { if (!confirm(`¿Sacar «${t.name}» del programa? Seguirá en tus rutinas como rutina suelta.`)) return; saveTemplate({ id: t.id, program_id: null, program_day: null, weekday: null }); renumber(days.filter((x) => x.id !== t.id)) }
  const newDay = () => { const t = saveTemplate({ name: `Día ${days.length + 1}`, items: [], program_id: p.id, program_day: days.length + 1 }); go('rutinas', t.id) }
  const addExisting = (t, at = days.length) => {
    const n = [...days]; n.splice(Math.min(at, n.length), 0, t)
    n.forEach((x, i) => { if (x.id === t.id) saveTemplate({ id: t.id, program_id: p.id, program_day: i + 1, weekday: t.weekday || weekdayFromName(t.name) }); else if (x.program_day !== i + 1) saveTemplate({ id: x.id, program_day: i + 1 }) })
    setAdding(false)
  }
  // Arrastrar: reordenar días o soltar una rutina del panel lateral (ordenador)
  const onDrop = (pl, over) => {
    if (pl.kind === 'pday') {
      const n = [...days]; const [d] = n.splice(pl.i, 1)
      const to = Math.min(over.i, days.length)
      n.splice(to > pl.i ? to - 1 : to, 0, d); renumber(n)
    } else if (pl.kind === 'ptpl') { const t = templates.find((x) => x.id === pl.id); if (t) addExisting(t, over.i) }
  }
  const { drag, start: dragStart, clickGuard } = useDnd(onDrop)
  const dropAt = drag?.over ? drag.over.i : null
  const start = (t) => {
    if (!t.items.length) { go('rutinas', t.id); return }
    go('preparar', t.id)
  }
  const saveMeta = () => { if (name.trim() && (name.trim() !== p.name || (notes || null) !== (p.notes || null))) saveProgram({ ...p, name: name.trim(), notes }) }
  const duplicate = () => {
    const copy = saveProgram({ name: `${p.name} (copia)`, notes: p.notes, image: p.image || null })
    days.forEach((t, i) => saveTemplate({ name: t.name, location_id: t.location_id, items: t.items.map((it) => ({ ...it })), notes: t.notes, program_id: copy.id, program_day: i + 1, weekday: t.weekday }))
    go('programa', copy.id)
  }
  const remove = () => {
    if (!confirm(`¿Borrar el programa «${p.name}»?`)) return
    const withDays = days.length > 0 && confirm(`¿Borrar también sus ${days.length} rutinas?\n\nAceptar: se borran.\nCancelar: se quedan en tus rutinas como rutinas sueltas.`)
    deleteProgram(p.id, withDays); go('rutinas')
  }

  const archive = () => { saveProgram({ id: p.id, archived: !p.archived, ...(!p.archived ? { active: false } : {}) }); if (!p.archived) go('rutinas') }
  const c = progCover(p, days, exMap)

  return (
    <div className={'page program-page' + (wide ? ' prog-wide' : '')}>
      <div className="prog-main">
      <header className="top"><button className="link" onClick={() => go('rutinas')}><Icon n="back" /> Rutinas</button></header>
      <Cover c={c} size="hero" className="prog-hero">
        <button className="cover-btn" onClick={() => setPicking(true)}><Icon n="camera" /> Imagen</button>
        <div className="cover-over"><div className="grow"><b className="prog-title">{p.name}</b><div className="small muted">{days.length} {days.length === 1 ? 'día' : 'días'}{p.active ? ` · activo · vuelta ${p.rota?.round || 1}` : ''}{p.archived ? ' · archivado' : ''}</div></div></div>
      </Cover>
      {picking && <CoverPicker title={`Imagen de «${p.name}»`} c={c} onPick={(v) => saveProgram({ id: p.id, image: v })} onClose={() => setPicking(false)} />}
      <div className="card">
        <label>Programa<input className="prog-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveMeta} /></label>
        <label>Notas<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveMeta} placeholder="Objetivo, cómo progresar, de dónde sale…" /></label>
        <label className="check"><input type="checkbox" checked={!!p.active} onChange={(e) => setActive(e.target.checked)} /> Activo: Inicio te enseña su siguiente rutina</label>
      </div>

      <CycleCard p={p} days={days} />

      {qe && (
        <div className="card today-card">
          <div className="grow">
            <div className="muted small"><Icon n="layers" /> Siguiente · vuelta {qe.rota.round} · día {qe.pos} de {qe.days.length}</div>
            <b>{qe.next.name}</b>
            {qe.canSkip && <div><button className="link small" onClick={() => saveProgram({ id: p.id, rota: skipRota(qe.rota, qe.days) })}><Icon n="redo" /> Saltar, pasa al final</button></div>}
          </div>
          <button className="btn primary" onClick={() => start(qe.next)}><Icon n="play" /> Preparar</button>
        </div>
      )}
      {!qe && today && (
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
      {wide && <p className="muted small">Arrastra los días por el asa para cambiar el orden, o una rutina del panel de la derecha para añadirla.</p>}
      <div className="list">
        {days.map((t, i) => (
          <div key={t.id} className={'item prog-day' + (dropAt === i ? ' drop-before' : '') + (dropAt === i + 1 && i === days.length - 1 ? ' drop-after' : '')} data-drop-pday={i}>
            {wide && <span className="grip" onPointerDown={(e) => dragStart(e, { kind: 'pday', i }, t.name)} aria-hidden="true"><Icon n="grip" /></span>}
            <Cover c={tplCover(t, exMap)} size="thumb" />
            <span className="day-num on">{i + 1}</span>
            <button className="link-row grow" onClick={clickGuard(() => go('rutinas', t.id))}>
              <b>{t.name}</b>
              <div className="muted small">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min` : 'Vacía: toca para añadir ejercicios'}</div>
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
        {wide && <div className={'prog-drop-end' + (dropAt === Infinity || (dropAt === days.length && drag?.payload.kind === 'ptpl') ? ' over' : '')} data-drop-pend="">{drag ? 'Suelta aquí para ponerla al final' : 'Suelta aquí una rutina para añadirla como día nuevo'}</div>}
      </div>
      <div className="row gap wrap prog-add">
        <button className="btn grow" onClick={newDay}><Icon n="plus" /> Nuevo día</button>
        {loose.length > 0 && <button className="btn grow" onClick={() => setAdding(true)}><Icon n="routines" /> Añadir rutina existente</button>}
      </div>
      <p className="muted small">Márcalo como activo y Inicio te propondrá la siguiente rutina sin hacer de esta vuelta. Los días de la semana solo cuentan en «Tu semana» (se activa en Ajustes).</p>

      <div className="row gap wrap prog-foot">
        <button className="btn grow" onClick={duplicate}><Icon n="copy" /> Duplicar programa</button>
        <button className="btn grow" onClick={archive}><Icon n={p.archived ? 'undo' : 'bookmark'} /> {p.archived ? 'Recuperar programa' : 'Archivar programa'}</button>
        <button className="btn danger grow" onClick={remove}><Icon n="trash" /> Borrar programa</button>
      </div>
      </div>

      {wide && <ProgSide loose={loose} start={dragStart} clickGuard={clickGuard} onAdd={(t) => addExisting(t)} onNew={newDay} />}
      <DragGhost drag={drag} />

      {adding && (
        <Modal title="Añadir rutina al programa" onClose={() => setAdding(false)}>
          <div className="list">
            {loose.map((t) => (
              <button key={t.id} className="item" onClick={() => addExisting(t)}>
                <div className="grow"><b>{t.name}</b><div className="muted small">{nEj(t.items.length)}</div></div>
                <Icon n="plus" />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}

// ---------- Panel lateral (ordenador): tus rutinas sueltas para añadir al programa ----------
function ProgSide({ loose, start, clickGuard, onAdd, onNew }) {
  const { exMap, pace } = useStore()
  const [q, setQ] = useState('')
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const list = loose.filter((t) => !q || norm(t.name + ' ' + (t.tags || []).join(' ')).includes(norm(q)))
  return (
    <aside className="prog-side">
      <div className="ed-lib-in">
        <h3><Icon n="routines" /> Tus rutinas</h3>
        <div className="search"><Icon n="search" /><input placeholder="Buscar rutina…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="muted small">Arrastra una rutina a los días, o pulsa <Icon n="plus" /> para ponerla al final. Solo salen las sueltas (las de otros programas siguen en el suyo).</div>
        <div className="lib-list">
          {list.map((t) => (
            <div key={t.id} className="lib-row" onPointerDown={(ev) => start(ev, { kind: 'ptpl', id: t.id }, t.name)}>
              <Cover c={tplCover(t, exMap)} size="thumb" />
              <button className="link-row grow" onClick={clickGuard(() => go('rutinas', t.id))}>
                <b>{t.name}</b>
                <div className="muted small">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min` : 'Vacía'}</div>
              </button>
              <button className="icon add" onClick={clickGuard(() => onAdd(t))} aria-label={'Añadir ' + t.name}><Icon n="plus" /></button>
            </div>
          ))}
          {!list.length && <p className="muted center small">{loose.length ? 'Ninguna coincide.' : 'No tienes rutinas sueltas.'}</p>}
        </div>
        <button className="btn block" onClick={onNew}><Icon n="plus" /> Nueva rutina para este programa</button>
      </div>
    </aside>
  )
}

// ---------- Vueltas y progresión del programa ----------
const kgTxt = (w) => String(w).replace('.', ',')

function CycleCard({ p, days }) {
  const { saveProgram, saveTemplate, exMap } = useStore()
  const info = cycleInfo(p)
  const round = programRound(p)
  const [edit, setEdit] = useState(null) // borrador de la configuración
  const [raise, setRaise] = useState(true)
  const open = () => setEdit({ ...DEFAULT_CYCLE, ...(p.cycle || {}), when: p.cycle?.startRound > round ? 'next' : 'now' })
  const save = () => {
    // un ciclo ya empezado mantiene su vuelta de inicio salvo que se cambie
    const startRound = edit.when === 'next' ? round + 1 : p.cycle?.startRound && p.cycle.startRound <= round ? p.cycle.startRound : round
    saveProgram({ ...p, cycle: { weeks: +edit.weeks, startRound, start: p.cycle?.start || ymdToday(), mode: edit.mode, step: +edit.step, repStep: +edit.repStep, deload: !!edit.deload } })
    setEdit(null)
  }
  const remove = () => { if (confirm('¿Quitar las vueltas? Las rutinas se quedan como están.')) { saveProgram({ ...p, cycle: null }); setEdit(null) } }
  const restart = () => {
    if (raise && info.mode === 'peso') for (const t of days) saveTemplate({ id: t.id, items: raiseBase(t.items, exMap, info.step) })
    saveProgram({ ...p, cycle: { ...p.cycle, startRound: round, start: ymdToday() } })
  }

  if (edit) return (
    <div className="card col gap cycle-form">
      <div className="lbl"><Icon n="refresh" /> Vueltas y progresión</div>
      <p className="muted small">Una vuelta es hacer todos los días del programa, sin importar en cuántos días de calendario.</p>
      <div className="row gap wrap">
        <label className="grow">Vueltas
          <select value={edit.weeks} onChange={(e) => setEdit({ ...edit, weeks: +e.target.value })}>
            {[3, 4, 5, 6, 7, 8, 10, 12].map((n) => <option key={n} value={n}>{n} vueltas</option>)}
          </select>
        </label>
        <label className="grow">Empieza
          <select value={edit.when} onChange={(e) => setEdit({ ...edit, when: e.target.value })}>
            <option value="now">{p.cycle && !info?.upcoming ? 'Como estaba' : 'En esta vuelta'}</option>
            <option value="next">En la próxima vuelta</option>
          </select>
        </label>
      </div>
      <label>Progresión
        <select value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value })}>
          {Object.entries(CYCLE_MODES).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </select>
      </label>
      {edit.mode === 'peso' && (
        <label>Cuánto sube cada vuelta
          <select value={edit.step} onChange={(e) => setEdit({ ...edit, step: +e.target.value })}>
            {[1, 2.5, 5].map((n) => <option key={n} value={n}>+{kgTxt(n)} kg (mancuernas: +{stepFor({ equipment: ['mancuernas'] }, n)} kg)</option>)}
          </select>
        </label>
      )}
      {edit.mode === 'reps' && (
        <label>Cuánto sube cada vuelta
          <select value={edit.repStep} onChange={(e) => setEdit({ ...edit, repStep: +e.target.value })}>
            {[1, 2].map((n) => <option key={n} value={n}>+{n} rep{n > 1 ? 's' : ''} por serie (+5 s en los de tiempo)</option>)}
          </select>
        </label>
      )}
      <p className="muted small">{edit.mode === 'peso' ? 'La vuelta 1 usa el peso de cada rutina; los ejercicios sin peso toman como base lo que hagas la primera vez.' : edit.mode === 'reps' ? 'La vuelta 1 usa las repeticiones de cada rutina.' : 'Sin cambios programados: cada día se propone el peso según lo que hiciste.'}</p>
      <label className="check"><input type="checkbox" checked={!!edit.deload} onChange={(e) => setEdit({ ...edit, deload: e.target.checked })} /> La última vuelta, de descarga (mitad de series y 80 % del peso)</label>
      <div className="row gap wrap">
        {p.cycle && <button className="btn danger" onClick={remove}>Quitar vueltas</button>}
        <button className="btn grow" onClick={() => setEdit(null)}>Cancelar</button>
        <button className="btn primary grow" onClick={save}>Guardar</button>
      </div>
    </div>
  )

  if (!info) return (
    <div className="card row gap cycle-empty">
      <div className="grow"><b>Organizar por vueltas</b><div className="muted small">Un ciclo de 4 a 8 vueltas al programa con más peso o repeticiones en cada vuelta y descarga al final.</div></div>
      <button className="btn" onClick={open}><Icon n="refresh" /> Configurar</button>
    </div>
  )

  const n = +info.weeks
  return (
    <div className={'card col gap cycle-card' + (info.deloadNow ? ' deload' : '')}>
      <div className="row between">
        <div className="lbl"><Icon n="trend" /> {cycleLabel(info)}</div>
        <button className="link small" onClick={open}><Icon n="edit" /> Cambiar</button>
      </div>
      <div className="cycle-weeks" role="list">
        {Array.from({ length: n }, (_, i) => i + 1).map((w) => (
          <span key={w} role="listitem" className={'cw' + (w === info.week ? ' now' : '') + (w < info.week ? ' past done' : '') + (info.deload && w === n ? ' dl' : '')}
            title={info.deload && w === n ? 'Descarga' : `Vuelta ${w}`}>{info.deload && w === n ? 'D' : w}</span>
        ))}
      </div>
      <div className="muted small">
        {CYCLE_MODES[info.mode]?.label}{info.mode === 'peso' ? ` · +${kgTxt(info.step)} kg` : info.mode === 'reps' ? ` · +${info.repStep} rep${info.repStep > 1 ? 's' : ''}` : ''}{info.deload ? ' · descarga la última vuelta' : ''}
      </div>
      {info.ended && (
        <div className="col gap">
          {info.mode === 'peso' && <label className="check"><input type="checkbox" checked={raise} onChange={(e) => setRaise(e.target.checked)} /> Subir la base: +{kgTxt(info.step * 2)} kg ({stepFor({ equipment: ['mancuernas'] }, info.step) * 2} en mancuernas) en las rutinas</label>}
          <button className="btn primary" onClick={restart}><Icon n="refresh" /> Empezar otro ciclo ahora</button>
        </div>
      )}
    </div>
  )
}
