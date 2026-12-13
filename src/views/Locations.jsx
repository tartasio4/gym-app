import { useState } from 'react'
import { DEFAULT_RANGE, LOAD_KINDS, loadsText, range } from '../loads'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { ALL_SIZES, BARS, kgTxt, plateCfg } from '../plates'
import { BagEditor } from '../components/BagList'
import { go } from '../nav'
import { EQUIPMENT_GROUPS, isAvailable } from '../data'

const PRESETS = {
  'Gimnasio completo': EQUIPMENT_GROUPS.flatMap(([, l]) => l.map(([k]) => k)),
  'Box de CrossFit': ['barra', 'mancuernas', 'kettlebell', 'banco', 'rack', 'balon_medicinal', 'barra_dominadas', 'anillas', 'cajon', 'comba', 'cuerda_trepa', 'remo_ergometro', 'bici_aire', 'trineo', 'paralelas', 'rueda_abdominal'],
  'Casa (mancuernas)': ['mancuernas', 'banco', 'comba'],
  'Sin material': [],
}

export default function Locations({ param }) {
  const { locations, exercises, machines, saveLocation, deleteLocation, defaultLocation, setDefaultLocation } = useStore()
  const editing = param === 'nuevo' ? { name: '', equipment: [], notes: '' } : locations.find((l) => l.id === param)
  if (editing) return <Editor key={param} loc={editing} onSave={(l) => { const row = saveLocation({ id: l.id, name: l.name, equipment: l.equipment, notes: l.notes, plates: l.plates ?? null, bag: l.bag ?? null, loads: l.loads ?? null }); if (l.makeDefault !== undefined && l.makeDefault !== (defaultLocation === row.id)) setDefaultLocation(l.makeDefault ? row.id : null); go('lugares') }} onDelete={editing.id ? () => { if (confirm('¿Borrar este lugar?')) { deleteLocation(editing.id); go('lugares') } } : null} />
  return (
    <div className="page">
      <header className="top"><h1>Lugares</h1><button className="btn primary" onClick={() => go('lugares', 'nuevo')}><Icon n="plus" /> Nuevo</button></header>
      <p className="muted">Define dónde entrenas y con qué material. Las sesiones y las sustituciones se adaptan a cada lugar, y los ajustes de máquina (altura del asiento…) se guardan por lugar.</p>
      {locations.length > 1 && <p className="muted small">Toca la estrella para elegir tu lugar por defecto: se elige siempre, salvo el día que lo cambies en Inicio o al preparar.</p>}
      <div className="list">
        {locations.map((l) => (
          <div key={l.id} className={'item loc-item' + (l.id === defaultLocation ? ' def' : '')}>
            <button className={'icon fav-btn' + (l.id === defaultLocation ? ' on' : '')} onClick={() => setDefaultLocation(l.id === defaultLocation ? null : l.id)}
              aria-pressed={l.id === defaultLocation} aria-label={l.id === defaultLocation ? `Quitar «${l.name}» como lugar por defecto` : `Usar «${l.name}» por defecto`} title={l.id === defaultLocation ? 'Lugar por defecto' : 'Usar por defecto'}><Icon n="star" /></button>
            <button className="link-row grow" onClick={() => go('lugares', l.id)}>
            <b>{l.name}</b>{l.id === defaultLocation && <span className="badge-def">Por defecto</span>}<div className="muted small">{l.equipment.length} tipos de material · {exercises.filter((e) => isAvailable(e, l)).length} ejercicios posibles{l.plan ? ' · con plano' : ''}{machines.some((m) => m.location_id === l.id) ? ` · ${machines.filter((m) => m.location_id === l.id).length} aparatos` : ''}</div>
            </button>
            <span className="muted"><Icon n="next" /></span>
          </div>
        ))}
        {!locations.length && <p className="muted center">Aún no tienes lugares.</p>}
      </div>
    </div>
  )
}

function Editor({ loc, onSave, onDelete }) {
  const { exercises, machines, saveLocation, defaultLocation, locations } = useStore()
  const [l, setL] = useState(() => ({ ...loc, makeDefault: loc.id ? loc.id === defaultLocation : !locations.length }))
  const nMachines = machines.filter((m) => m.location_id === loc.id).length
  // Guarda lo que se haya cambiado aquí antes de ir al plano
  const openPlan = () => { if (l.name.trim()) saveLocation({ id: loc.id, name: l.name.trim(), equipment: l.equipment, notes: l.notes, plates: l.plates ?? null, bag: l.bag ?? null, loads: l.loads ?? null }); go('plano', loc.id) }
  const toggle = (k) => setL({ ...l, equipment: l.equipment.includes(k) ? l.equipment.filter((x) => x !== k) : [...l.equipment, k] })
  const n = exercises.filter((e) => isAvailable(e, l)).length
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('lugares')}><Icon n="back" /> Lugares</button></header>
      <h1>{loc.id ? 'Editar lugar' : 'Nuevo lugar'}</h1>
      <div className="card">
        <label>Nombre<input value={l.name} onChange={(e) => setL({ ...l, name: e.target.value })} placeholder="Ej.: Gimnasio del barrio" /></label>
        <label>Notas<input value={l.notes || ''} onChange={(e) => setL({ ...l, notes: e.target.value })} placeholder="Horario, mancuernas hasta 30 kg…" /></label>
        <label className="check"><input type="checkbox" checked={!!l.makeDefault} onChange={(e) => setL({ ...l, makeDefault: e.target.checked })} /> <Icon n="star" /> Lugar por defecto <span className="muted small">(se elige siempre, salvo el día que lo cambies)</span></label>
      </div>
      {loc.id && (
        <button className="item plan-entry" onClick={openPlan}>
          <span className="prog-ico"><Icon n="map" /></span>
          <div className="grow"><b>Plano y aparatos</b><div className="muted small">{loc.plan ? `${loc.plan.zones.length} zonas` : 'Dibuja el gimnasio por zonas'} · {nMachines ? `${nMachines} aparatos con foto` : 'fotografía cada máquina'}</div></div>
          <span className="muted"><Icon n="next" /></span>
        </button>
      )}
      <div className="row wrap gap">
        <span className="muted small">Plantillas:</span>
        {Object.entries(PRESETS).map(([k, v]) => <button key={k} className="chip" onClick={() => setL({ ...l, equipment: [...v] })}>{k}</button>)}
      </div>
      {EQUIPMENT_GROUPS.map(([g, items]) => (
        <div key={g} className="card">
          <h3>{g}</h3>
          <div className="checks">
            {items.map(([k, label]) => (
              <label key={k} className={'check' + (l.equipment.includes(k) ? ' on' : '')}>
                <input type="checkbox" checked={l.equipment.includes(k)} onChange={() => toggle(k)} /> {label}
              </label>
            ))}
          </div>
        </div>
      ))}
      {LOAD_KINDS.some(([k]) => l.equipment.includes(k)) && <LoadsConfig kinds={LOAD_KINDS.filter(([k]) => l.equipment.includes(k))} value={l.loads} onChange={(loads) => setL({ ...l, loads })} />}
      {(l.equipment.includes('barra') || l.equipment.includes('smith')) && <PlatesConfig value={l.plates} onChange={(plates) => setL({ ...l, plates })} />}
      <div className="card"><BagEditor value={l.bag} onChange={(bag) => setL({ ...l, bag })} hint="Lo verás al preparar cada sesión aquí, con casillas para marcar." /></div>
      <p className="muted small center">Con este material puedes hacer {n} de {exercises.length} ejercicios.</p>
      <div className="row gap sticky-actions">
        {onDelete && <button className="btn danger" onClick={onDelete}>Borrar</button>}
        <button className="btn primary grow" disabled={!l.name.trim()} onClick={() => onSave({ ...l, name: l.name.trim() })}>Guardar</button>
      </div>
    </div>
  )
}

// Mancuernas y kettlebells que hay (de cuánto a cuánto y de cuánto en cuánto): las propuestas de peso solo usan esos
function LoadsConfig({ kinds, value, onChange }) {
  const get = (k) => ({ ...DEFAULT_RANGE[k], ...(value?.[k] || {}) })
  const set = (k, patch) => onChange({ ...(value || {}), [k]: { ...get(k), ...patch } })
  return (
    <div className="card loads-cfg">
      <h3><Icon n="plates" /> Pesos que hay</h3>
      <p className="muted small">Para que las propuestas de peso no pidan uno que no existe. Las placas de cada máquina se ponen en la sesión, en «¿Qué pesos hay?».</p>
      {kinds.map(([k, label]) => {
        const r = get(k)
        return (
          <div key={k} className="col">
            <div className="lbl">{label}{!value?.[k] && <span className="muted small"> · sin indicar</span>}</div>
            <div className="row gap loads-gen">
              <label>De<input type="number" inputMode="decimal" value={r.from} onChange={(e) => set(k, { from: +e.target.value })} /></label>
              <label>a<input type="number" inputMode="decimal" value={r.to} onChange={(e) => set(k, { to: +e.target.value })} /></label>
              <label>de … en …<input type="number" inputMode="decimal" value={r.step} onChange={(e) => set(k, { step: +e.target.value })} /></label>
            </div>
            <div className="muted small">{loadsText(range(r).slice(0, 12))}{range(r).length > 12 ? '…' : ''} kg</div>
          </div>
        )
      })}
    </div>
  )
}

// Barra y discos del lugar, para la calculadora de discos
function PlatesConfig({ value, onChange }) {
  const cfg = plateCfg({ plates: value })
  const set = (patch) => onChange({ ...cfg, ...patch })
  const toggle = (w) => set({ sizes: cfg.sizes.includes(w) ? cfg.sizes.filter((x) => x !== w) : [...cfg.sizes, w].sort((a, b) => b - a) })
  return (
    <div className="card plates-cfg">
      <h3><Icon n="plates" /> Barra y discos</h3>
      <p className="muted small">Para la calculadora de discos de la sesión.</p>
      <label>Barra
        <select value={cfg.bar} onChange={(e) => set({ bar: +e.target.value })}>
          {BARS.filter((b) => b).map((b) => <option key={b} value={b}>{kgTxt(b)} kg</option>)}
        </select>
      </label>
      <div className="lbl">Discos que hay (kg)</div>
      <div className="chips">{ALL_SIZES.map((w) => <button key={w} className={'chip' + (cfg.sizes.includes(w) ? ' on' : '')} onClick={() => toggle(w)}>{kgTxt(w)}</button>)}</div>
    </div>
  )
}
