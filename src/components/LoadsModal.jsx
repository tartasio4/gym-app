// «¿Qué pesos hay?»: los pesos que existen de verdad para un ejercicio en un lugar (placas de máquina o polea)
// o, para mancuernas y kettlebells, para todo el lugar. Las propuestas de peso usan esta lista (loads.js).
import { useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import { DEFAULT_RANGE, LOAD_KINDS, loadsFor, loadsSource, loadsText, parseLoads, range } from '../loads'

export default function LoadsModal({ ex, loc, onClose }) {
  const { getSetting, saveSetting, saveLocation, settings, exMap } = useStore()
  const setting = getSetting(ex.id, loc.id)
  const kind = LOAD_KINDS.find(([k]) => ex.equipment?.includes(k))
  const [txt, setTxt] = useState(() => loadsText(setting._kg))
  const [gen, setGen] = useState({ from: '', to: '', step: '' })
  const [rng, setRng] = useState(() => (kind ? { ...DEFAULT_RANGE[kind[0]], ...(loc.loads?.[kind[0]] || {}) } : null))
  const own = parseLoads(txt)
  // otras listas de este lugar (la misma polea sirve para varios ejercicios)
  const others = settings.filter((s) => s.location_id === loc.id && s.exercise_id !== ex.id && Array.isArray(s.values?._kg) && s.values._kg.length && exMap[s.exercise_id])
  const src = loadsSource(ex, loc, setting)
  const now = loadsFor(ex, loc, setting)

  const save = () => {
    const { _kg, ...rest } = setting // eslint-disable-line no-unused-vars
    saveSetting(ex.id, loc.id, own.length ? { ...rest, _kg: own } : rest)
    if (kind && rng && !own.length) saveLocation({ id: loc.id, loads: { ...(loc.loads || {}), [kind[0]]: { from: +rng.from, to: +rng.to, step: +rng.step } } })
    onClose()
  }
  const fill = () => { const l = range(gen); if (l.length) setTxt(loadsText(l)) }

  return (
    <Modal title={`Pesos que hay · ${ex.name}`} onClose={onClose}>
      <div className="col gap loads-modal">
        <p className="muted small">Las propuestas de peso, las vueltas del programa y las series de aproximación usarán solo estos pesos{now ? '' : '. Ahora mismo no lo sé y redondeo de 2,5 en 2,5 kg (de 1 en 1 en mancuernas)'}.</p>
        {now && <div className="small"><b>Ahora:</b> {loadsText(now.slice(0, 18))}{now.length > 18 ? '…' : ''} kg <span className="muted">({src === 'own' ? 'de este ejercicio aquí' : src === 'discos' ? 'barra y discos de este lugar' : `${src} de ${loc.name}`})</span></div>}

        {kind && (
          <div className="card loads-range">
            <div className="lbl"><Icon n="plates" /> {kind[1]} de {loc.name}</div>
            <div className="row gap loads-gen">
              <label>De<input type="number" inputMode="decimal" value={rng.from} onChange={(e) => setRng({ ...rng, from: e.target.value })} /></label>
              <label>a<input type="number" inputMode="decimal" value={rng.to} onChange={(e) => setRng({ ...rng, to: e.target.value })} /></label>
              <label>de … en …<input type="number" inputMode="decimal" value={rng.step} onChange={(e) => setRng({ ...rng, step: e.target.value })} /></label>
            </div>
            <div className="muted small">{loadsText(range(rng).slice(0, 12))}{range(rng).length > 12 ? '…' : ''} kg · vale para todos los ejercicios con {kind[1].toLowerCase()} aquí.</div>
          </div>
        )}

        <div className="card">
          <div className="lbl"><Icon n="machine" /> {kind ? 'O solo para este ejercicio' : 'Placa de la máquina o polea'}</div>
          <label>Pesos, separados por comas
            <input value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="5, 12, 19, 26, 33, 40, 47, 57, 67…" />
          </label>
          <div className="row gap loads-gen">
            <label>De<input type="number" inputMode="decimal" value={gen.from} onChange={(e) => setGen({ ...gen, from: e.target.value })} /></label>
            <label>a<input type="number" inputMode="decimal" value={gen.to} onChange={(e) => setGen({ ...gen, to: e.target.value })} /></label>
            <label>de … en …<input type="number" inputMode="decimal" value={gen.step} onChange={(e) => setGen({ ...gen, step: e.target.value })} /></label>
          </div>
          <button className="btn small" onClick={fill} disabled={!range(gen).length}><Icon n="refresh" /> Rellenar la lista</button>
          <p className="muted small">Si la placa no va siempre igual (de 7 en 7 y luego de 10 en 10), escríbelos tal cual.</p>
          {others.length > 0 && (
            <div className="chips">
              <span className="muted small">Igual que:</span>
              {others.map((s) => <button key={s.exercise_id} className="chip" onClick={() => setTxt(loadsText(s.values._kg))}>{exMap[s.exercise_id].name}</button>)}
            </div>
          )}
          {own.length > 0 && <div className="small muted">{own.length} pesos: {loadsText(own.slice(0, 14))}{own.length > 14 ? '…' : ''} kg</div>}
        </div>

        <div className="row gap">
          <button className="btn grow" onClick={onClose}>Cancelar</button>
          <button className="btn primary grow" onClick={save}><Icon n="check" /> Guardar</button>
        </div>
      </div>
    </Modal>
  )
}
