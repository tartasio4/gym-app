import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { Modal } from '../components/ui'
import PlanGrid, { useFitSize } from '../components/PlanGrid'
import MachineForm from '../components/MachineForm'
import { FIXED, SIZES, ZONE_COLORS, machineZone, newPlan, resizePlan } from '../plan'
import { imgSrc, uid } from '../data'

const TOOLS = [['paint', 'Pincel', 'brush'], ['rect', 'Rectángulo', 'rect'], ['erase', 'Goma', 'eraser'], ['label', 'Texto', 'label'], ['pan', 'Mover', 'hand']]

export default function GymPlan({ param }) {
  const { locations } = useStore()
  const loc = locations.find((l) => l.id === param)
  if (!loc) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('lugares')}><Icon n="back" /> Lugares</button></header>
      <p className="muted center">Este lugar ya no existe.</p>
    </div>
  )
  return <PlanView key={loc.id} loc={loc} />
}

function PlanView({ loc }) {
  const { machines, saveLocation } = useStore()
  const [plan, setPlanState] = useState(loc.plan)
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])
  const [tool, setTool] = useState('paint')
  const [value, setValue] = useState(loc.plan?.zones?.[0]?.id || 'wall')
  const [zoom, setZoom] = useState(1)
  const [editZone, setEditZone] = useState(null)
  const [machine, setMachine] = useState(null) // aparato que se edita ({} = nuevo)
  const [resizing, setResizing] = useState(false)
  const box = useRef(null)
  const cs = useFitSize(box, plan, zoom, 34)
  const mine = machines.filter((m) => m.location_id === loc.id)

  // Guardado automático (un poco después del último cambio)
  const timer = useRef()
  useEffect(() => {
    if (plan === loc.plan) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => saveLocation({ id: loc.id, plan }), 600)
    return () => clearTimeout(timer.current)
  }, [plan]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { clearTimeout(timer.current) }, [])
  const flush = () => { clearTimeout(timer.current); if (plan !== loc.plan) saveLocation({ id: loc.id, plan }) }

  const setPlan = (p) => { setPast((h) => [...h.slice(-49), plan]); setFuture([]); setPlanState(p) }
  const undo = () => { if (!past.length) return; setFuture((f) => [plan, ...f]); setPlanState(past[past.length - 1]); setPast((h) => h.slice(0, -1)) }
  const redo = () => { if (!future.length) return; setPast((h) => [...h, plan]); setPlanState(future[0]); setFuture((f) => f.slice(1)) }

  if (!plan) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('lugares', loc.id)}><Icon n="back" /> {loc.name}</button></header>
      <h1><Icon n="map" /> Plano de {loc.name}</h1>
      <p className="muted">Dibuja el gimnasio en una cuadrícula: pinta las zonas (peso libre, máquinas, cardio…) y marca paredes, columnas, recepción o la entrada. Después, haz una foto a cada aparato y colócalo en su sitio.</p>
      <div className="card">
        <div className="lbl">Tamaño de la cuadrícula (se puede cambiar después)</div>
        <div className="col gap">
          {SIZES.map(([n, w, h]) => <button key={n} className="btn" onClick={() => { const p = newPlan(w, h); setPlanState(p); setValue(p.zones[0].id) }}>{n} · {w} × {h} casillas</button>)}
        </div>
      </div>
    </div>
  )

  const addZone = () => {
    const name = prompt('Nombre de la zona (p. ej. «Peso libre», «Poleas», «Funcional»)')
    if (!name?.trim()) return
    const z = { id: 'z' + uid().slice(0, 6), name: name.trim().slice(0, 30), color: ZONE_COLORS[plan.zones.length % ZONE_COLORS.length] }
    setPlan({ ...plan, zones: [...plan.zones, z] }); setValue(z.id); if (tool !== 'rect') setTool('paint')
  }
  const pick = (v) => { setValue(v); if (tool === 'erase' || tool === 'pan' || tool === 'label') setTool('paint') }

  return (
    <div className="page plan-page">
      <header className="top"><button className="link" onClick={() => { flush(); go('lugares', loc.id) }}><Icon n="back" /> {loc.name}</button></header>
      <h1><Icon n="map" /> Plano</h1>

      <div className="plan-tools">
        <div className="seg">
          {TOOLS.map(([k, l, ic]) => <button key={k} className={tool === k ? 'on' : ''} onClick={() => setTool(k)} title={l}><Icon n={ic} /><span className="seg-l">{l}</span></button>)}
        </div>
        <div className="seg">
          <button disabled={!past.length} onClick={undo} title="Deshacer"><Icon n="undo" /></button>
          <button disabled={!future.length} onClick={redo} title="Rehacer"><Icon n="redo2" /></button>
          <button disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title="Alejar"><Icon n="zoomout" /></button>
          <button disabled={zoom >= 3} onClick={() => setZoom((z) => Math.min(3, z + 0.25))} title="Acercar"><Icon n="zoomin" /></button>
        </div>
      </div>

      <div className="plan-palette">
        <span className="lbl">Zonas</span>
        {plan.zones.map((z) => (
          <button key={z.id} className={'pchip' + (value === z.id && tool !== 'erase' ? ' on' : '')} onClick={() => pick(z.id)} onDoubleClick={() => setEditZone(z)}>
            <span className="zone-dot" style={{ background: z.color }} /> {z.name}
            {value === z.id && <span className="pchip-edit" onClick={(e) => { e.stopPropagation(); setEditZone(z) }}><Icon n="edit" /></span>}
          </button>
        ))}
        <button className="pchip add" onClick={addZone}><Icon n="plus" /> Zona</button>
      </div>
      <div className="plan-palette">
        <span className="lbl">Elementos</span>
        {Object.entries(FIXED).filter(([k]) => k !== 'other').map(([k, f]) => (
          <button key={k} className={'pchip' + (value === k && tool !== 'erase' ? ' on' : '')} onClick={() => pick(k)}>
            <span className="zone-dot sq" style={{ background: f.color }} /> <Icon n={f.icon} /> {f.label}
          </button>
        ))}
      </div>
      <p className="muted small plan-hint">
        {tool === 'paint' ? 'Pinta arrastrando el dedo o el ratón.' : tool === 'rect' ? 'Arrastra de una esquina a la otra para rellenar un rectángulo.' : tool === 'erase' ? 'Arrastra para borrar casillas.' : tool === 'label' ? 'Toca una casilla para escribir un texto (sacos, espejo, rocódromo…).' : 'Desliza para moverte por el plano. Toca un aparato para ver su ficha.'}
      </p>

      <div ref={box} className="pg-wrap">
        <PlanGrid plan={plan} size={cs} onChange={setPlan} tool={tool} value={value} machines={mine} onMachine={tool === 'pan' ? setMachine : undefined} />
      </div>
      <div className="row gap wrap plan-foot">
        <button className="link small" onClick={() => setResizing(true)}>Tamaño: {plan.w} × {plan.h}</button>
      </div>

      <div className="row prog-head"><h2 className="grow">Aparatos ({mine.length})</h2><button className="btn small primary" onClick={() => { flush(); setMachine({}) }}><Icon n="camera" /> Añadir aparato</button></div>
      {!mine.length && <p className="muted small">Haz una foto a cada máquina: la IA la reconoce, te propone sus ejercicios y la colocas en el plano. Así, en tus rutinas verás en qué zona se hace cada ejercicio.</p>}
      <div className="list">
        {mine.map((m) => {
          const z = machineZone(plan, m)
          return (
            <button key={m.id} className="item" onClick={() => { flush(); setMachine(m) }}>
              {m.image ? <img className="thumb" src={imgSrc(m.image)} alt="" /> : <div className="thumb empty"><Icon n="machine" /></div>}
              <div className="grow"><b>{m.name}</b>
                <div className="muted small">{z ? <><span className="zone-dot" style={{ background: z.color }} /> {z.name}</> : 'Sin colocar en el plano'} · {m.exercise_ids.length} ejercicios</div>
              </div>
              <span className="muted"><Icon n="next" /></span>
            </button>
          )
        })}
      </div>

      {machine && <MachineForm loc={{ ...loc, plan }} initial={machine.id ? machine : null} onClose={() => setMachine(null)} />}
      {editZone && <ZoneModal zone={editZone} onClose={() => setEditZone(null)}
        onSave={(z) => { setPlan({ ...plan, zones: plan.zones.map((x) => (x.id === z.id ? z : x)) }); setEditZone(null) }}
        onDelete={() => {
          if (!confirm(`¿Quitar la zona «${editZone.name}»? Sus casillas quedarán vacías.`)) return
          const zones = plan.zones.filter((x) => x.id !== editZone.id)
          setPlan({ ...plan, zones, cells: plan.cells.map((v) => (v === editZone.id ? null : v)) })
          setValue(zones[0]?.id || 'wall'); setEditZone(null)
        }} />}
      {resizing && (
        <Modal title="Tamaño del plano" onClose={() => setResizing(false)}>
          <p className="muted small">Se conserva lo dibujado; si lo haces más pequeño, se recorta por la derecha y por abajo.</p>
          <div className="col gap">
            {SIZES.map(([n, w, h]) => <button key={n} className={'btn' + (plan.w === w && plan.h === h ? ' primary' : '')} onClick={() => { setPlan(resizePlan(plan, w, h)); setResizing(false) }}>{n} · {w} × {h}</button>)}
          </div>
          <SizeCustom plan={plan} onApply={(w, h) => { setPlan(resizePlan(plan, w, h)); setResizing(false) }} />
        </Modal>
      )}
    </div>
  )
}

function SizeCustom({ plan, onApply }) {
  const [w, setW] = useState(plan.w), [h, setH] = useState(plan.h)
  const ok = w >= 6 && w <= 60 && h >= 6 && h <= 60
  return (
    <div className="row gap size-custom">
      <label>Ancho<input type="number" inputMode="numeric" min={6} max={60} value={w} onChange={(e) => setW(+e.target.value)} /></label>
      <label>Alto<input type="number" inputMode="numeric" min={6} max={60} value={h} onChange={(e) => setH(+e.target.value)} /></label>
      <button className="btn" disabled={!ok} onClick={() => onApply(w, h)}>Aplicar</button>
    </div>
  )
}

function ZoneModal({ zone, onSave, onDelete, onClose }) {
  const [z, setZ] = useState(zone)
  return (
    <Modal title="Zona" onClose={onClose}>
      <div className="col gap">
        <label>Nombre<input value={z.name} onChange={(e) => setZ({ ...z, name: e.target.value })} /></label>
        <div>
          <div className="lbl">Color</div>
          <div className="chips">{ZONE_COLORS.map((c) => <button key={c} className={'color-dot' + (z.color === c ? ' on' : '')} style={{ background: c }} onClick={() => setZ({ ...z, color: c })} aria-label={c} />)}</div>
        </div>
        <div className="row gap">
          <button className="btn danger" onClick={onDelete}><Icon n="trash" /> Quitar</button>
          <button className="btn primary grow" disabled={!z.name.trim()} onClick={() => onSave({ ...z, name: z.name.trim().slice(0, 30) })}>Guardar</button>
        </div>
      </div>
    </Modal>
  )
}
