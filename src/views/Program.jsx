import { useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { Modal } from '../components/ui'
import { MUSCLES } from '../data'
import { tplMuscles } from '../tplmeta'
import PlanSources from '../components/PlanSources'
import AiFill from '../components/AiFill'
import { addPiece, asPiece, hasPieces, libSession, movePiece, piecesOf, programBalance, removePiece, sessionPatch } from '../planner'
import { blockMinutes, toBlocks } from '../blocks'
import { estMinutes } from '../pace'
import { WD_SHORT, WEEKDAYS, programDays, programToday, weekdayFromName } from '../programs'
import { initRota, queueDays, queueEntries, skipRota } from '../queue'
import Cover, { CoverPicker, progCover, tplCover } from '../components/Cover'
import { DragGhost, useDnd } from '../components/dnd'
import { useWide } from '../components/useWide'
import { CYCLE_MODES, DEFAULT_CYCLE, PROG_RULES, cycleInfo, cycleLabel, cyclePlan, isSetItem, programRound, raiseBase, raisesWeight, ruleFor, ruleMax, stepFor, ymdToday } from '../cycle'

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

// ---------- Crear: nombre y sesiones vacías; luego se rellenan en el planificador ----------
// Esquemas para empezar: sesiones vacías con nombre (la IA y el balance usan ese nombre)
export const SCHEMES = [
  { id: 'vacio', name: 'Sesiones vacías', desc: 'Tú decides cuántas y qué llevan' },
  { id: 'full', name: 'Cuerpo completo 3 días', desc: 'Todo el cuerpo en cada sesión', days: ['Cuerpo completo A', 'Cuerpo completo B', 'Cuerpo completo C'] },
  { id: 'tp', name: 'Torso / Pierna 4 días', desc: 'Dos de torso y dos de pierna, alternas', days: ['Torso A', 'Pierna A', 'Torso B', 'Pierna B'] },
  { id: 'ppl', name: 'Empuje / Tirón / Pierna', desc: 'Pecho, hombros y tríceps; espalda y bíceps; pierna', days: ['Empuje', 'Tirón', 'Pierna'] },
]
function NewProgram() {
  const { saveProgram, saveTemplate } = useStore()
  const [name, setName] = useState('')
  const [empty, setEmpty] = useState(3)
  const [scheme, setScheme] = useState('vacio')
  const sc = SCHEMES.find((x) => x.id === scheme)
  const names = sc.days || Array.from({ length: empty }, (_, i) => `Sesión ${i + 1}`)
  const create = () => {
    const p = saveProgram({ name: name.trim() || sc.name })
    names.forEach((n, i) => saveTemplate({ name: n, items: [], program_id: p.id, program_day: i + 1 }))
    go('programa', p.id)
  }
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('planificar')}><Icon n="back" /> Planificar</button></header>
      <h1><Icon n="layers" /> Nuevo programa</h1>
      <p className="muted">Un programa son varias sesiones que se hacen por turnos. Después, rellena cada sesión arrastrando tus rutinas (o pulsando +, o con la IA) y decide cuántas vueltas dura.</p>
      <div className="card">
        <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} placeholder={scheme === 'vacio' ? 'Ej.: Fuerza otoño' : sc.name} autoFocus /></label>
        <div className="field">
          <span>Para empezar</span>
          <div className="scheme-list" role="radiogroup">
            {SCHEMES.map((x) => (
              <button key={x.id} role="radio" aria-checked={scheme === x.id} className={'scheme' + (scheme === x.id ? ' on' : '')} onClick={() => setScheme(x.id)}>
                <b>{x.name}</b><span className="muted small">{x.desc}</span>
                {x.days && <span className="scheme-days">{x.days.map((d) => <span key={d} className="chip">{d}</span>)}</span>}
              </button>
            ))}
          </div>
        </div>
        {scheme === 'vacio' && (
          <label>Sesiones
            <select value={empty} onChange={(e) => setEmpty(+e.target.value)}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 0 ? 'Ninguna (las creo al soltar rutinas)' : `${n} vacías`}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="row gap sticky-actions">
        <button className="btn grow" onClick={() => go('planificar')}>Cancelar</button>
        <button className="btn primary grow" disabled={!name.trim() && scheme === 'vacio'} onClick={create}>Crear programa</button>
      </div>
    </div>
  )
}

// Rutinas recién creadas desde el planificador (se ven arriba en «Mis rutinas»)
const ssRecent = {
  get: () => { try { return JSON.parse(sessionStorage.getItem('gym:planRecent')) || [] } catch { return [] } },
  set: (v) => { try { sessionStorage.setItem('gym:planRecent', JSON.stringify(v)) } catch { /* nada */ } },
}
function useRecent() {
  const [recent, setRecent] = useState(ssRecent.get)
  const add = (list) => { const v = [...list.map((t) => t.id), ...recent.filter((id) => !list.some((t) => t.id === id))].slice(0, 8); setRecent(v); ssRecent.set(v) }
  return [recent, add]
}

// ---------- #/planificar: elegir o crear programa (y crear rutinas sueltas) ----------
export function PlannerHome() {
  const { programs, templates, exMap } = useStore()
  const wide = useWide()
  const [recent, addRecent] = useRecent()
  const list = programs.filter((p) => !p.archived).sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.name.localeCompare(b.name, 'es'))
  const right = (
    <div className="plan-right">
      <h1><Icon n="calendar" /> Planificar</h1>
      <p className="muted">Monta un programa con varias sesiones: cada sesión se hace con tus rutinas (se copian, las originales no cambian). {wide ? 'A la izquierda tienes tus rutinas y lo necesario para crear o importar otras.' : 'Debajo puedes crear o importar rutinas.'}</p>
      <button className="btn primary block" onClick={() => go('programa', 'nuevo')}><Icon n="plus" /> Nuevo programa</button>
      {list.length > 0 && <h2>Tus programas</h2>}
      <div className="list">
        {list.map((p) => {
          const days = programDays(templates, p.id)
          return (
            <button key={p.id} className="item" onClick={() => go('programa', p.id)}>
              <Cover c={progCover(p, days, exMap)} size="thumb" />
              <div className="grow"><b>{p.name}</b><div className="muted small">{days.length} {days.length === 1 ? 'sesión' : 'sesiones'}{p.active ? ' · activo' : ''}{p.cycle ? ` · ${p.cycle.weeks} vueltas` : ''}</div></div>
              <Icon n="next" />
            </button>
          )
        })}
      </div>
    </div>
  )
  const sources = <PlanSources wide={wide} recent={recent} onCreated={addRecent} />
  return wide
    ? <div className="page program-page planner plan-wide"><aside className="plan-left">{sources}</aside>{right}</div>
    : <div className="page program-page planner">{right}<h2>Crear o importar rutinas</h2>{sources}</div>
}

// ---------- Planificador de un programa: piezas a la izquierda, sesiones a la derecha ----------
function ProgramView({ p }) {
  const { templates, history, exMap, pace, locations, lastLocation, saveProgram, deleteProgram, saveTemplate, deleteTemplate } = useStore()
  const days = programDays(templates, p.id)
  const wide = useWide()
  const [picking, setPicking] = useState(false)
  const [name, setName] = useState(p.name)
  const [notes, setNotes] = useState(p.notes || '')
  const [pane, setPane] = useState('sesiones') // móvil: 'sesiones' | 'piezas'
  const [target, setTarget] = useState(null) // pieza que espera a que elijas sesión
  const [quitting, setQuitting] = useState(null)
  const [aiFor, setAiFor] = useState(null) // índice de la sesión que rellena la IA
  const [flash, setFlash] = useState(null)
  const flashT = useRef()
  const [recent, addRecent] = useRecent()
  const loc = locations.find((l) => l.id === lastLocation)
  const today = programToday(days, history)
  // programa activo: su siguiente rutina en la vuelta (queue.js); la de días fijos queda para «Tu semana»
  const real = history.filter((h) => h.source !== 'rapido')
  const qe = p.active ? queueEntries(templates, [p], real)[0] : null
  const setActive = (on) => { const qd = queueDays(templates, p.id); saveProgram({ id: p.id, active: on, ...(on && !p.rota ? { rota: initRota(qd, real) } : {}) }) }
  const say = (m) => { setFlash(m); clearTimeout(flashT.current); flashT.current = setTimeout(() => setFlash(null), 2600) }

  // Guarda el orden 1..n tras cualquier cambio
  const renumber = (list) => list.forEach((t, i) => { if (t.program_day !== i + 1) saveTemplate({ id: t.id, program_day: i + 1 }) })
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= days.length) return; const n = [...days]; [n[i], n[j]] = [n[j], n[i]]; renumber(n) }
  const setWeekday = (t, wd) => saveTemplate({ id: t.id, weekday: wd || null })
  const newSession = () => { saveTemplate({ name: `Sesión ${days.length + 1}`, items: [], program_id: p.id, program_day: days.length + 1 }); say(`Sesión ${days.length + 1} creada: suelta rutinas en ella`) }

  // Añadir una pieza (copia de una rutina o de la biblioteca) a una sesión o como sesión nueva
  const srcOf = (pl) => (pl.lib ? libSession(pl.lib) : templates.find((t) => t.id === pl.id))
  const addTo = (pl, si) => {
    const src = srcOf(pl)
    if (!src) return
    if (si === 'new' || si >= days.length) {
      saveTemplate({ name: src.name, location_id: src.location_id || null, notes: src.notes || null, bag: src.bag || null, items: asPiece(src), program_id: p.id, program_day: days.length + 1, weekday: weekdayFromName(src.name) || null })
      say(`«${src.name}» es ahora la sesión ${days.length + 1}`)
    } else {
      const t = days[si]
      saveTemplate(sessionPatch(t, addPiece(t.items, src), src))
      say(`«${src.name}» añadida a la sesión ${si + 1}`)
    }
  }
  const onDrop = (pl, over) => {
    if (pl.kind === 'pday') {
      const n = [...days]; const [d] = n.splice(pl.i, 1)
      const to = Math.min(over.i ?? days.length, days.length)
      n.splice(to > pl.i ? to - 1 : to, 0, d); renumber(n)
    } else if (pl.kind === 'ptpl') addTo(pl, over.s ?? 'new')
  }
  const { drag, start: dragStart, clickGuard } = useDnd(onDrop)
  const dropS = drag?.payload.kind === 'ptpl' ? drag?.over?.s ?? null : null
  const dropI = drag?.payload.kind === 'pday' ? drag?.over?.i ?? null : null
  const overNew = drag?.payload.kind === 'ptpl' && drag?.over?.i === Infinity
  const start = (t) => { if (!t.items.length) { go('rutinas', t.id); return } go('preparar', t.id) }
  const saveMeta = () => { if (name.trim() && (name.trim() !== p.name || (notes || null) !== (p.notes || null))) saveProgram({ ...p, name: name.trim(), notes }) }
  const duplicate = () => {
    const copy = saveProgram({ name: `${p.name} (copia)`, notes: p.notes, image: p.image || null, cycle: p.cycle || null })
    days.forEach((t, i) => saveTemplate({ name: t.name, location_id: t.location_id, items: t.items.map((it) => ({ ...it })), notes: t.notes, bag: t.bag || null, program_id: copy.id, program_day: i + 1, weekday: t.weekday }))
    go('programa', copy.id)
  }
  const remove = () => {
    if (!confirm(`¿Borrar el programa «${p.name}»?`)) return
    const withDays = days.length > 0 && confirm(`¿Borrar también sus ${days.length} sesiones?\n\nAceptar: se borran.\nCancelar: se quedan en tus rutinas como rutinas sueltas.`)
    deleteProgram(p.id, withDays); go('planificar')
  }
  const archive = () => { saveProgram({ id: p.id, archived: !p.archived, ...(!p.archived ? { active: false } : {}) }); if (!p.archived) go('planificar') }
  const c = progCover(p, days, exMap)

  const sources = (
    <PlanSources progId={p.id} wide={wide} start={dragStart} clickGuard={clickGuard} recent={recent} onCreated={addRecent}
      onAdd={(pl) => (days.length ? setTarget(pl) : addTo(pl, 'new'))} onEmpty={newSession} />
  )
  const sessions = (
    <>
      <div className="row between psess-head"><h2>Sesiones <span className="muted small">· {days.length}</span></h2></div>
      {wide && <p className="muted small">Suelta una rutina en una sesión para añadirla (se copia) o en «Nueva sesión». Arrastra las sesiones por el asa para cambiar el orden.</p>}
      <div className="psess-grid">
        {days.map((t, i) => (
          <SessionCard key={t.id} t={t} i={i} n={days.length} wide={wide} over={dropS === i} before={dropI === i} after={dropI === i + 1 && i === days.length - 1}
            onGrip={(e) => dragStart(e, { kind: 'pday', i }, t.name)} clickGuard={clickGuard} onStart={() => start(t)} onMove={(d) => move(i, d)}
            onWeekday={(wd) => setWeekday(t, wd)} onQuit={() => setQuitting(t)} onAddHere={() => { setPane('piezas'); say(`Elige una rutina y pulsa + para la sesión ${i + 1}`) }} onAi={() => setAiFor(i)} />
        ))}
      </div>
      <button className={'prog-drop-end psess-new' + (overNew ? ' over' : '')} data-drop-pend="" onClick={clickGuard(newSession)}>
        <Icon n="plus" /> {drag?.payload.kind === 'ptpl' ? 'Suelta aquí para crear una sesión nueva' : 'Nueva sesión'}
      </button>
      {days.some((t) => t.items.length) && <ProgramBalance days={days} loc={loc} />}
    </>
  )

  return (
    <div className={'page program-page planner' + (wide ? ' plan-wide' : '')}>
      {wide && <aside className="plan-left">{sources}</aside>}
      <div className="plan-right">
        <header className="top"><button className="link" onClick={() => go('planificar')}><Icon n="back" /> Planificar</button></header>
        <Cover c={c} size="hero" className="prog-hero">
          <button className="cover-btn" onClick={() => setPicking(true)}><Icon n="camera" /> Imagen</button>
          <div className="cover-over"><div className="grow"><b className="prog-title">{p.name}</b><div className="small muted">{days.length} {days.length === 1 ? 'sesión' : 'sesiones'}{p.active ? ` · activo · vuelta ${p.rota?.round || 1}` : ''}{p.archived ? ' · archivado' : ''}</div></div></div>
        </Cover>
        {picking && <CoverPicker title={`Imagen de «${p.name}»`} c={c} onPick={(v) => saveProgram({ id: p.id, image: v })} onClose={() => setPicking(false)} />}
        <div className="card">
          <label>Programa<input className="prog-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveMeta} /></label>
          <label>Notas<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveMeta} placeholder="Objetivo, cómo progresar, de dónde sale…" /></label>
          <label className="check"><input type="checkbox" checked={!!p.active} onChange={(e) => setActive(e.target.checked)} /> Activo: Inicio te enseña su siguiente sesión</label>
        </div>

        <CycleCard p={p} days={days} />

        {qe && (
          <div className="card today-card">
            <div className="grow">
              <div className="muted small"><Icon n="layers" /> Siguiente · vuelta {qe.rota.round} · sesión {qe.pos} de {qe.days.length}</div>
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

        {!wide && (
          <div className="seg plan-switch">
            <button className={pane === 'sesiones' ? 'on' : ''} onClick={() => setPane('sesiones')}><Icon n="layers" /> Sesiones</button>
            <button className={pane === 'piezas' ? 'on' : ''} onClick={() => setPane('piezas')}><Icon n="plus" /> Añadir rutinas</button>
          </div>
        )}
        {!wide && pane === 'piezas' ? sources : sessions}

        <p className="muted small">Márcalo como activo y Inicio te propondrá la siguiente sesión sin hacer de esta vuelta. Los días de la semana solo cuentan en «Tu semana» (se activa en Ajustes).</p>
        <div className="row gap wrap prog-foot">
          <button className="btn grow" onClick={duplicate}><Icon n="copy" /> Duplicar programa</button>
          <button className="btn grow" onClick={archive}><Icon n={p.archived ? 'undo' : 'bookmark'} /> {p.archived ? 'Recuperar programa' : 'Archivar programa'}</button>
          <button className="btn danger grow" onClick={remove}><Icon n="trash" /> Borrar programa</button>
        </div>
      </div>
      <DragGhost drag={drag} />
      {flash && <div className="plan-flash" role="status"><Icon n="check" /> {flash}</div>}

      {target && (
        <Modal title="¿Dónde la añado?" onClose={() => setTarget(null)}>
          <div className="list">
            {days.map((t, i) => (
              <button key={t.id} className="item" onClick={() => { addTo(target, i); setTarget(null) }}>
                <span className="day-num on">{i + 1}</span>
                <div className="grow"><b>{t.name}</b><div className="muted small">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min` : 'Vacía'}</div></div>
                <Icon n="plus" />
              </button>
            ))}
          </div>
          <button className="btn primary block" onClick={() => { addTo(target, 'new'); setTarget(null) }}><Icon n="plus" /> Sesión nueva ({days.length + 1})</button>
        </Modal>
      )}
      {aiFor !== null && days[aiFor] && <AiFill p={p} days={days} i={aiFor} onClose={() => setAiFor(null)} onDone={say} />}
      {quitting && (
        <Modal title={`Quitar «${quitting.name}»`} onClose={() => setQuitting(null)}>
          <p className="muted small">Las rutinas de las que salió no cambian: solo se quita esta sesión del programa.</p>
          <div className="col gap">
            <button className="btn danger block" onClick={() => { deleteTemplate(quitting.id); renumber(days.filter((x) => x.id !== quitting.id)); setQuitting(null) }}><Icon n="trash" /> Borrar la sesión</button>
            <button className="btn block" onClick={() => { saveTemplate({ id: quitting.id, program_id: null, program_day: null, weekday: null }); renumber(days.filter((x) => x.id !== quitting.id)); setQuitting(null) }}><Icon n="routines" /> Dejarla como rutina suelta</button>
            <button className="btn block" onClick={() => setQuitting(null)}>Cancelar</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// Una sesión del programa: nombre, duración, músculos y sus piezas (las rutinas copiadas en ella)
function SessionCard({ t, i, n, wide, over, before, after, onGrip, clickGuard, onStart, onMove, onWeekday, onQuit, onAddHere, onAi }) {
  const { exMap, pace, saveTemplate } = useStore()
  const all = hasPieces(t.items) ? piecesOf(t.items) : []
  const groups = all.length === 1 && all[0].pc?.name === t.name ? [] : all // una sola pieza con el mismo nombre: nada que enseñar
  const mus = tplMuscles(t, exMap, 3).map((m) => MUSCLES[m] || m).join(', ')
  const setItems = (items) => saveTemplate(sessionPatch(t, items))
  return (
    <div className={'card psess' + (over ? ' over' : '') + (before ? ' drop-before' : '') + (after ? ' drop-after' : '') + (!t.items.length ? ' empty' : '')} data-drop-pcard={i}>
      <div className="psess-h">
        {wide && <span className="grip" onPointerDown={onGrip} aria-hidden="true"><Icon n="grip" /></span>}
        <span className="day-num on">{i + 1}</span>
        <button className="link-row grow" onClick={clickGuard(() => go('rutinas', t.id))} title="Abrir en el editor">
          <b>{t.name}</b>
          <div className="muted small">{t.items.length ? `≈ ${tplMinutes(t, exMap, pace)} min · ${nEj(t.items.length)}` : 'Vacía'}</div>
        </button>
        {t.items.length > 0 && <button className="icon acc" onClick={onStart} aria-label="Preparar" title="Preparar"><Icon n="play" /></button>}
      </div>
      {mus && <div className="small psess-mus"><Icon n="muscle" /> {mus}</div>}
      {groups.length > 0 && (
        <ul className="psess-pieces">
          {groups.map((g, gi) => (
            <li key={gi}>
              <span className="grow ellip">{g.pc ? g.pc.name : 'Añadido en el editor'}</span>
              {groups.length > 1 && <>
                <button className="icon" disabled={!gi} onClick={() => setItems(movePiece(t.items, gi, -1))} aria-label="Subir"><Icon n="up" /></button>
                <button className="icon" disabled={gi === groups.length - 1} onClick={() => setItems(movePiece(t.items, gi, 1))} aria-label="Bajar"><Icon n="down" /></button>
              </>}
              <button className="icon" onClick={() => { if (confirm(`¿Quitar «${g.pc?.name || 'lo añadido en el editor'}» de esta sesión?`)) setItems(removePiece(t.items, gi)) }} aria-label="Quitar"><Icon n="close" /></button>
            </li>
          ))}
        </ul>
      )}
      {!t.items.length && (
        <div className="psess-empty-acts">
          {wide ? <div className="psess-empty">Suelta aquí una rutina</div> : <button className="btn small grow" onClick={onAddHere}><Icon n="plus" /> Añadir rutinas</button>}
          <button className="btn small grow" onClick={clickGuard(onAi)}><Icon n="sparkles" /> Proponer con IA</button>
        </div>
      )}
      {over && <div className="psess-drop">Suelta para añadirla a esta sesión</div>}
      <div className="psess-foot">
        <select className="wd-select" value={t.weekday || ''} onChange={(e) => onWeekday(+e.target.value)} aria-label="Día de la semana">
          <option value="">Sin día</option>
          {WD_SHORT.slice(1).map((d, k) => <option key={k} value={k + 1}>{d}</option>)}
        </select>
        <span className="grow" />
        {!wide && <>
          <button className="icon" disabled={!i} onClick={() => onMove(-1)} aria-label="Subir"><Icon n="up" /></button>
          <button className="icon" disabled={i === n - 1} onClick={() => onMove(1)} aria-label="Bajar"><Icon n="down" /></button>
        </>}
        <button className="icon" onClick={onQuit} aria-label="Quitar sesión" title="Quitar sesión"><Icon n="trash" /></button>
      </div>
    </div>
  )
}

// Balance de una vuelta: series por músculo, sesiones seguidas que cargan lo mismo y material que falta
function ProgramBalance({ days, loc }) {
  const { exMap, pace } = useStore()
  const b = programBalance(days, exMap, loc)
  const load = Object.entries(b.total).sort((x, y) => y[1] - x[1])
  const max = load[0]?.[1] || 1
  const mins = days.reduce((a, t) => a + (t.items.length ? tplMinutes(t, exMap, pace) : 0), 0)
  const fmt = (x) => String(Math.round(x * 2) / 2).replace('.', ',')
  const names = (l) => l.map((m) => (MUSCLES[m] || m).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' y $1')
  return (
    <div className="card pbal">
      <div className="lbl"><Icon n="chart" /> Balance de una vuelta</div>
      <div className="ed-sum-kpis">
        <div><b>{days.length}</b><span className="muted small">sesiones</span></div>
        <div><b>≈ {mins}</b><span className="muted small">min en total</span></div>
        <div><b>{b.sets}</b><span className="muted small">series</span></div>
      </div>
      {(b.overlaps.length > 0 || b.missing.length > 0) && (
        <ul className="pbal-warn">
          {b.overlaps.map((o) => <li key={'o' + o.a}><Icon n="warn" /> Las sesiones {o.a + 1} y {o.b + 1}{o.b < o.a ? ' (al empezar la vuelta siguiente)' : ''} van seguidas y las dos cargan {names(o.muscles)}.</li>)}
          {b.missing.map((m) => <li key={'m' + m.i}><Icon n="warn" /> Sesión {m.i + 1}: en {loc.name} no hay material para {m.ex.map((e) => e.name).join(', ')}.</li>)}
        </ul>
      )}
      <h4>Series por músculo en cada vuelta</h4>
      <div className="ed-bars">
        {load.map(([m, v]) => (
          <div key={m} className="ed-bar"><span className="ed-bar-l">{MUSCLES[m] || m}</span><span className="ed-bar-t"><span style={{ width: `${(v / max) * 100}%` }} /></span><span className="ed-bar-v">{fmt(v)}</span></div>
        ))}
      </div>
      <p className="muted small">Principal = 1 serie, secundario = media. Sin calentamiento ni estiramiento. Para ganar músculo se suelen recomendar de 10 a 20 series por músculo a la semana (si haces una vuelta por semana, es esta cuenta).</p>
    </div>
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
  const canRaise = !!info && raisesWeight(days, exMap, info)
  const open = () => setEdit({ ...DEFAULT_CYCLE, ...(p.cycle || {}), when: p.cycle?.startRound > round ? 'next' : 'now' })
  const save = () => {
    // un ciclo ya empezado mantiene su vuelta de inicio salvo que se cambie
    const startRound = edit.when === 'next' ? round + 1 : p.cycle?.startRound && p.cycle.startRound <= round ? p.cycle.startRound : round
    saveProgram({ ...p, cycle: { weeks: +edit.weeks, startRound, start: p.cycle?.start || ymdToday(), mode: edit.mode, step: +edit.step, repStep: +edit.repStep, deload: !!edit.deload } })
    setEdit(null)
  }
  const remove = () => { if (confirm('¿Quitar las vueltas? Las rutinas se quedan como están.')) { saveProgram({ ...p, cycle: null }); setEdit(null) } }
  const restart = () => {
    if (raise && canRaise) for (const t of days) saveTemplate({ id: t.id, items: raiseBase(t.items, exMap, info) })
    saveProgram({ ...p, cycle: { ...p.cycle, startRound: round, start: ymdToday() } })
  }

  if (edit) return (
    <div className="card col gap cycle-form">
      <div className="lbl"><Icon n="refresh" /> Vueltas y progresión</div>
      <p className="muted small">Una vuelta es hacer todas las sesiones del programa, sin importar en cuántos días de calendario.</p>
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
      {(edit.mode === 'peso' || edit.mode === 'mixto') && (
        <label>{edit.mode === 'mixto' ? 'Cuánto sube el peso' : 'Cuánto sube cada vuelta'}
          <select value={edit.step} onChange={(e) => setEdit({ ...edit, step: +e.target.value })}>
            {[1, 2.5, 5].map((n) => <option key={n} value={n}>+{kgTxt(n)} kg (mancuernas: +{stepFor({ equipment: ['mancuernas'] }, n)} kg)</option>)}
          </select>
        </label>
      )}
      {(edit.mode === 'reps' || edit.mode === 'mixto') && (
        <label>{edit.mode === 'mixto' ? 'Cuánto suben las reps' : 'Cuánto sube cada vuelta'}
          <select value={edit.repStep} onChange={(e) => setEdit({ ...edit, repStep: +e.target.value })}>
            {[1, 2].map((n) => <option key={n} value={n}>+{n} rep{n > 1 ? 's' : ''} por serie (+5 s en los de tiempo)</option>)}
          </select>
        </label>
      )}
      <p className="muted small">{edit.mode === 'peso' ? 'La vuelta 1 usa el peso de cada rutina; los ejercicios sin peso toman como base lo que hagas la primera vez.' : edit.mode === 'reps' ? 'La vuelta 1 usa las repeticiones de cada rutina.' : edit.mode === 'mixto' ? 'Con barra, más peso; otros ejercicios con peso, doble progresión (más reps hasta el tope y luego más peso); sin peso, más reps. Cada ejercicio se puede cambiar en el plan de abajo.' : 'Sin cambios programados salvo en los ejercicios con su propia regla: cada día se propone el peso según lo que hiciste.'}</p>
      <label className="check"><input type="checkbox" checked={!!edit.deload} onChange={(e) => setEdit({ ...edit, deload: e.target.checked })} /> La última vuelta, de descarga (mitad de series y 80 % del peso)</label>
      <CyclePlan days={days} cycle={edit} />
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
        {CYCLE_MODES[info.mode]?.label}{info.mode === 'peso' || info.mode === 'mixto' ? ` · +${kgTxt(info.step)} kg` : ''}{info.mode === 'reps' || info.mode === 'mixto' ? ` · +${info.repStep} rep${info.repStep > 1 ? 's' : ''}` : ''}{info.deload ? ' · descarga la última vuelta' : ''}
      </div>
      <CyclePlan days={days} cycle={info} now={info.ended || info.upcoming ? 0 : info.week} />
      {info.ended && (
        <div className="col gap">
          {canRaise && <label className="check"><input type="checkbox" checked={raise} onChange={(e) => setRaise(e.target.checked)} /> Subir la base: +{kgTxt(info.step * 2)} kg ({stepFor({ equipment: ['mancuernas'] }, info.step) * 2} en mancuernas) en los ejercicios que suben de peso</label>}
          <button className="btn primary" onClick={restart}><Icon n="refresh" /> Empezar otro ciclo ahora</button>
        </div>
      )}
    </div>
  )
}

// ---------- Plan vuelta a vuelta: qué toca en cada vuelta a cada ejercicio y su regla ----------
const cellTxt = (c) => {
  const sr = c.sets && c.reps !== null && c.reps !== undefined && c.reps !== '' ? `${c.sets}×${c.reps}${c.timed ? ' s' : ''}` : c.sets ? `${c.sets} series` : ''
  const w = c.weight ? `${kgTxt(c.weight)} kg` : c.dw ? `+${kgTxt(c.dw)} kg` : ''
  return [sr, w]
}
function CyclePlan({ days, cycle, now = 0 }) {
  const { exMap, saveTemplate, loadsOf, locations, lastLocation } = useStore()
  const here = locations.find((l) => l.id === lastLocation) || null
  const rows = days.map((t, di) => ({
    t, di,
    list: (t.items || []).map((it, i) => ({ it, i, ex: exMap[it.exercise_id] }))
      .filter(({ it, ex }) => ex && isSetItem(it) && ex.metric !== 'cardio' && ex.metric !== 'distancia'),
  })).filter((r) => r.list.length)
  if (!rows.length) return null
  const N = +cycle.weeks || 0
  const setProg = (t, i, prog) => saveTemplate({ id: t.id, items: t.items.map((x, k) => {
    if (k !== i) return x
    const { prog: _old, ...rest } = x
    return prog ? { ...rest, prog } : rest
  }) })
  const rulesFor = (it, ex) => Object.keys(PROG_RULES).filter((r) => r === 'fijo' || ruleFor({ ...it, prog: { type: r } }, ex, cycle.mode) === r)
  return (
    <details className="cplan">
      <summary className="lbl"><Icon n="chart" /> Plan vuelta a vuelta</summary>
      <p className="muted small">Lo que toca en cada vuelta. Cambia la regla de cualquier ejercicio; «+2,5 kg» = sobre lo que hagas la primera vez (no tiene peso en la rutina).</p>
      <div className="cplan-scroll">
        <table className="cplan-t">
          <thead><tr><th className="cplan-ex">Ejercicio y regla</th>{Array.from({ length: N }, (_, k) => <th key={k} className={k + 1 === now ? 'now' : ''}>{cycle.deload && k + 1 === N && N > 1 ? 'D' : k + 1}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ t, di, list }) => [
              <tr key={t.id} className="cplan-sess"><td colSpan={N + 1}>Sesión {di + 1} · {t.name}</td></tr>,
              ...list.map(({ it, i, ex }) => {
                const rule = ruleFor(it, ex, cycle.mode)
                const plan = cyclePlan(it, ex, cycle, loadsOf(ex, locations.find((l) => l.id === t.location_id) || here))
                const own = it.prog?.type
                return (
                  <tr key={t.id + ':' + i}>
                    <td className="cplan-ex">
                      <div className="cplan-name">{ex.name}</div>
                      <select aria-label={`Regla de ${ex.name}`} value={own || ''} onChange={(e) => setProg(t, i, e.target.value ? { type: e.target.value, ...(it.prog?.max && e.target.value === own ? { max: it.prog.max } : {}) } : null)}>
                        <option value="">Programa: {PROG_RULES[ruleFor({ ...it, prog: undefined }, ex, cycle.mode)]?.label.toLowerCase()}</option>
                        {rulesFor(it, ex).map((r) => <option key={r} value={r}>{PROG_RULES[r].label}</option>)}
                      </select>
                      {(rule === 'doble' || rule === 'series') && (
                        <label className="cplan-max">hasta
                          <input type="number" inputMode="numeric" min="1" value={ruleMax(it, rule, cycle.repStep) || ''}
                            onChange={(e) => +e.target.value > 0 && setProg(t, i, { type: own || rule, max: +e.target.value })} />
                          {rule === 'doble' ? (ex.metric === 'tiempo' ? 's' : 'reps') : 'series'}
                        </label>
                      )}
                    </td>
                    {plan.map((c, k) => {
                      const [a, b] = cellTxt(c)
                      const prev = k > 0 && !c.deload ? cellTxt(plan[k - 1]) : null
                      return (
                        <td key={k} className={'cplan-c' + (c.n === now ? ' now' : '') + (c.deload ? ' dl' : '')}>
                          <span className={prev && prev[0] !== a ? 'up' : ''}>{a}</span>
                          {b && <span className={'w' + (prev && prev[1] !== b ? ' up' : '')}>{b}</span>}
                        </td>
                      )
                    })}
                  </tr>
                )
              }),
            ])}
          </tbody>
        </table>
      </div>
    </details>
  )
}
