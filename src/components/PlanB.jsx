// Plan B por ejercicio: uno o dos sustitutos guardados en la rutina (item.alts = [exercise_id]),
// para cambiar con un toque si la máquina está ocupada.
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import Icon from './Icon'
import ZoneTag from './ZoneTag'
import { ExercisePicker, Modal, Thumb, muscles } from './ui'
import { substitutes } from '../data'
import { byZone } from '../plan'

export const MAX_ALTS = 2

// Fila bajo el ejercicio en el editor
export function PlanBRow({ alts = [], onChange, onAdd }) {
  const { exMap } = useStore()
  const list = alts.filter((id) => exMap[id])
  return (
    <div className="planb small">
      <span className="muted"><Icon n="swap" /> Plan B:</span>
      {list.map((id) => (
        <span key={id} className="chip static planb-chip">{exMap[id].name}
          <button className="icon" aria-label={'Quitar ' + exMap[id].name} onClick={() => onChange(alts.filter((x) => x !== id))}><Icon n="close" /></button>
        </span>
      ))}
      {list.length < MAX_ALTS && <button className="link small" onClick={onAdd}><Icon n="plus" /> {list.length ? 'Otro' : 'Añadir sustituto'}</button>}
    </div>
  )
}

// Elegir un sustituto: parecidos (primero los de la misma zona del plano) o cualquiera de la biblioteca
export function PlanBPicker({ ex, alts = [], loc, onPick, onClose }) {
  const { exercises, machines } = useStore()
  const [lib, setLib] = useState(false)
  const opts = byZone(ex, substitutes(ex, exercises, loc, [ex?.id, ...alts]), loc, machines).slice(0, 6)
  if (lib || !opts.length) return createPortal(<ExercisePicker title={'Plan B para ' + (ex?.name || '')} location={loc || undefined} onPick={onPick} onClose={onClose} />, document.body)
  return createPortal(
    <Modal title={'Plan B para ' + (ex?.name || '')} onClose={onClose}>
      <p className="muted small">Por si {ex?.equipment?.length ? 'la máquina o el material está ocupado' : 'no puedes hacerlo'}. En la sesión te lo ofreceremos primero al pulsar Sustituir.</p>
      <div className="list">
        {opts.map((e) => (
          <button key={e.id} className="item" onClick={() => onPick(e)}>
            <Thumb ex={e} />
            <div className="grow"><b>{e.name}</b><div className="muted small">{muscles(e.primary_muscles)}<ZoneTag ex={e} loc={loc || null} still /></div></div>
            <Icon n="plus" />
          </button>
        ))}
      </div>
      <button className="btn block" onClick={() => setLib(true)}><Icon n="search" /> Buscar en la biblioteca</button>
    </Modal>,
    document.body,
  )
}
