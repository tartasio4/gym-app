// Cola de programas y rutinas activos (lógica en queue.js): lo que se ve en Inicio y al acabar una sesión
import { useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import { go } from '../nav'
import { MUSCLES } from '../data'
import { initRota, pendingOf, programOfTemplate, queueDays, queueEntries, rankEntries, skipRota } from '../queue'
import { recentLoad } from '../recovery'
import { cycleInfo, cycleLabel } from '../cycle'
import { tplMinutes } from '../views/Program'
import Cover, { tplCover } from './Cover'

const real = (history) => history.filter((s) => s.source !== 'rapido')

// Entradas activas ordenadas por sugerencia
export function useQueue(loc) {
  const { templates, programs, history, exMap } = useStore()
  const h = real(history)
  const entries = queueEntries(templates, programs, h)
  const ranked = rankEntries(entries, h, exMap, loc)
  const hadRecent = recentLoad(h, exMap).sessions.length > 0
  return { entries, ranked, hadRecent }
}

const nEx = (n) => `${n} ejercicio${n === 1 ? '' : 's'}`
export const musclesText = (ms) => ms.map((m) => (MUSCLES[m] || m).toLowerCase()).join(' y ')

// Programa · Sesión 2 de 4 · Vuelta 3 de 6 · ≈ 50 min · 1 sin material
export function entryMeta(e, { exMap, pace, loc }) {
  const c = e.p && cycleInfo(e.p)
  return [
    e.p ? `Sesión ${e.pos} de ${e.days.length}` : 'Rutina suelta',
    c ? cycleLabel(c) : e.p ? `vuelta ${e.rota.round}` : '',
    `≈ ${tplMinutes(e.next, exMap, pace)} min`,
    e.missing && loc ? `${e.missing} sin material en ${loc.name}` : '',
  ].filter(Boolean).join(' · ')
}

// Saltar la siguiente rutina de un programa (pasa al final de la vuelta), con deshacer
export function useSkip() {
  const { saveProgram } = useStore()
  const [undo, setUndo] = useState(null)
  const skip = (e) => {
    saveProgram({ id: e.p.id, rota: skipRota(e.rota, e.days) })
    setUndo({ id: e.p.id, rota: e.p.rota ?? e.rota, name: e.next.name })
  }
  const note = undo && (
    <div className="card row gap q-undo small" role="status">
      <span className="grow">«{undo.name}» pasa al final de la vuelta.</span>
      <button className="link" onClick={() => { saveProgram({ id: undo.id, rota: undo.rota }); setUndo(null) }}><Icon n="undo" /> Deshacer</button>
    </div>
  )
  return { skip, note }
}

// Días del programa con cómo van en esta vuelta; se puede preparar cualquiera
export function DaysModal({ e, onClose, onPick }) {
  const { exMap, pace, saveProgram } = useStore()
  const [rota, setRota] = useState(e.rota) // copia local: el modal sigue abierto al desmarcar
  const nextId = pendingOf(e.days, rota)[0]?.id
  const unmark = (d) => {
    const r = { ...rota, done: rota.done.filter((x) => x !== d.id) }
    setRota(r); saveProgram({ id: e.p.id, rota: r })
  }
  return (
    <Modal title={`«${e.p.name}» · vuelta ${rota.round}`} onClose={onClose}>
      <p className="muted small">Puedes hacer cualquier sesión. Cuenta como hecha en esta vuelta y el resto sigue en su orden. Una sesión hecha se puede repetir o desmarcar (vuelve a quedar pendiente).</p>
      <div className="list">
        {e.days.map((d, i) => {
          const done = rota.done.includes(d.id), skipped = rota.skipped.includes(d.id), next = d.id === nextId
          return (
            <div key={d.id} className={'item q-day' + (done ? ' q-done' : '')}>
              <div className="grow">
                <div className="muted small">Sesión {i + 1}{next ? ' · siguiente' : done ? ' · hecha' : skipped ? ' · saltada' : ''}</div>
                <b>{done && <span className="ok"><Icon n="check" /> </span>}{d.name}</b>
                <div className="muted small">{nEx(d.items.length)} · ≈ {tplMinutes(d, exMap, pace)} min</div>
              </div>
              {done ? (
                <div className="q-day-acts">
                  <button className="btn small" onClick={() => onPick(d)}><Icon n="redo" /> Repetir</button>
                  <button className="btn small" onClick={() => unmark(d)}><Icon n="undo" /> Desmarcar</button>
                </div>
              ) : <button className={'btn' + (next ? ' primary' : '')} onClick={() => onPick(d)}>Preparar</button>}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

// Elegir qué programas y rutinas sueltas están activos
export function ActiveModal({ onClose }) {
  const { templates, programs, history, saveProgram, saveTemplate } = useStore()
  const [all, setAll] = useState(false)
  const progs = programs.filter((p) => !p.archived).map((p) => ({ p, days: queueDays(templates, p.id) })).filter((x) => x.days.length)
  const loose = templates.filter((t) => !t.program_id && !t.archived && t.items.length && !programOfTemplate(t, templates)).sort((a, b) => (!!b.active - !!a.active) || (!!b.fav - !!a.fav) || a.name.localeCompare(b.name))
  const shown = all ? loose : loose.slice(0, 8)
  const toggleProg = (p, days, on) => saveProgram({ id: p.id, active: on, ...(on && !p.rota ? { rota: initRota(days, real(history)) } : {}) })
  return (
    <Modal title="Qué estás entrenando" onClose={onClose}>
      <p className="muted small">De cada programa activo, Inicio te enseña la siguiente rutina sin hacer. Las rutinas sueltas activas salen siempre.</p>
      <h3>Programas</h3>
      {progs.length ? (
        <div className="list">
          {progs.map(({ p, days }) => (
            <label key={p.id} className="item check q-pick">
              <input type="checkbox" checked={!!p.active} onChange={(ev) => toggleProg(p, days, ev.target.checked)} />
              <div className="grow"><b>{p.name}</b><div className="muted small">{days.length} {days.length === 1 ? 'sesión' : 'sesiones'}{p.active && p.rota ? ` · vuelta ${p.rota.round || 1}` : ''}</div></div>
            </label>
          ))}
        </div>
      ) : <p className="muted small">Aún no tienes programas. <button className="link" onClick={() => go('programa', 'nuevo')}>Crear un programa</button></p>}
      <h3>Rutinas sueltas</h3>
      {loose.length ? (
        <div className="list">
          {shown.map((t) => (
            <label key={t.id} className="item check q-pick">
              <input type="checkbox" checked={!!t.active} onChange={(ev) => saveTemplate({ id: t.id, active: ev.target.checked })} />
              <div className="grow"><b>{t.name}</b><div className="muted small">{nEx(t.items.length)}</div></div>
            </label>
          ))}
          {loose.length > 8 && <button className="btn block" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver las ${loose.length}`}</button>}
        </div>
      ) : <p className="muted small">No tienes rutinas sueltas.</p>}
      <button className="btn primary block" onClick={onClose}>Hecho</button>
    </Modal>
  )
}

// Lista compacta de entradas (las que no son la sugerencia, o las de «¿Seguimos?» al acabar)
export function QueueList({ list, loc, onPrepare, onSkip, onDays, showRepeats }) {
  const { exMap, pace } = useStore()
  return (
    <div className="list">
      {list.map((e) => (
        <div key={e.key} className="item q-item">
          <Cover c={tplCover(e.next, exMap)} size="thumb" />
          <div className="grow">
            <div className="muted small ellip"><Icon n={e.p ? 'layers' : 'routines'} /> {e.p ? e.p.name : 'Rutina suelta'}</div>
            <b>{e.next.name}</b>
            <div className="muted small">{entryMeta(e, { exMap, pace, loc }).replace(/^Rutina suelta · /, '')}</div>
            {showRepeats && e.repeats?.length > 0 && <div className="warn small"><Icon n="warn" /> Repite {musclesText(e.repeats)}</div>}
            {(onSkip && e.canSkip) || (onDays && e.p && e.days.length > 1) ? (
              <div className="row gap q-links">
                {onSkip && e.canSkip && <button className="link small" onClick={() => onSkip(e)}><Icon n="redo" /> Saltar</button>}
                {onDays && e.p && e.days.length > 1 && <button className="link small" onClick={() => onDays(e)}><Icon n="layers" /> Otra sesión</button>}
              </div>
            ) : null}
          </div>
          <button className="btn" onClick={() => onPrepare(e.next)}>Preparar</button>
        </div>
      ))}
    </div>
  )
}
