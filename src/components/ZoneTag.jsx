import { useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import PlanGrid, { useFitSize } from './PlanGrid'
import { exerciseSpots } from '../plan'
import { imgSrc } from '../data'

// Marca discreta con la zona del gimnasio donde se hace un ejercicio (según los aparatos fotografiados).
// Al tocarla se ve el plano con la zona y el aparato resaltados.
// still: solo la marca, sin abrir el plano (en listas donde tocar la fila elige el ejercicio)
export default function ZoneTag({ ex, loc: locProp, prefix = ' · ', still }) {
  const { machines, active, locations } = useStore()
  const loc = locProp !== undefined ? locProp : locations.find((l) => l.id === active?.location_id)
  const [open, setOpen] = useState(false)
  const spots = exerciseSpots(ex, loc, machines)
  if (!spots.length) return null
  const first = spots[0]
  const label = first.zone?.name || first.machine.name
  const show = (e) => { e.stopPropagation(); e.preventDefault(); setOpen(true) }
  if (still) return <>{prefix}<span className="zone-tag still"><span className="zone-dot" style={{ background: first.zone?.color || 'var(--mut)' }} /><span className="zt-l">{label}</span></span></>
  return (
    <>
      {prefix}<span className="zone-tag" role="button" tabIndex={0} onClick={show} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Enter' && show(e)} title="Ver en el plano">
        <span className="zone-dot" style={{ background: first.zone?.color || 'var(--mut)' }} /><span className="zt-l">{label}</span>{spots.length > 1 ? ` +${spots.length - 1}` : ''}
      </span>
      {open && <SpotModal ex={ex} loc={loc} spots={spots} onClose={() => setOpen(false)} />}
    </>
  )
}

function SpotModal({ ex, loc, spots, onClose }) {
  const { machines } = useStore()
  const [i, setI] = useState(0)
  const box = useRef(null)
  const s = spots[i]
  const cs = useFitSize(box, loc.plan, 1, 24)
  return (
    <Modal title={ex.name} onClose={onClose}>
      <div className="col gap" onClick={(e) => e.stopPropagation()}>
        {spots.length > 1 && (
          <div className="chips">{spots.map((x, k) => <button key={k} className={'chip' + (k === i ? ' on' : '')} onClick={() => setI(k)}>{x.zone?.name || x.machine.name}</button>)}</div>
        )}
        <div className="row gap spot-head">
          {s.machine.image && <img className="spot-img" src={imgSrc(s.machine.image)} alt="" />}
          <div className="grow">
            <b>{s.machine.name}</b>
            <div className="muted small">{s.zone ? <><span className="zone-dot" style={{ background: s.zone.color }} /> {s.zone.name}</> : 'Sin colocar en el plano'}</div>
          </div>
        </div>
        {loc.plan && (
          <div ref={box} className="pg-wrap small-plan">
            <PlanGrid plan={loc.plan} size={cs} machines={machines.filter((m) => m.location_id === loc.id)} highlight={new Set([s.machine.id])} highlightZone={s.zone?.id} />
          </div>
        )}
      </div>
    </Modal>
  )
}
