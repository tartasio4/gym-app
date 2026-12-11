import { useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { ExerciseInfo, Modal, Thumb, normName } from './ui'
import ExerciseForm from './ExerciseForm'
import PlanGrid, { useFitSize } from './PlanGrid'
import { EQUIPMENT, imgSrc } from '../data'
import { imageForAi, shrinkImage } from '../images'
import { aiMachine } from '../ai'
import { machineZone } from '../plan'

// Alta o edición de un aparato: foto → la IA propone nombre, material y ejercicios → casilla del plano
export default function MachineForm({ loc, initial, onClose }) {
  const { exercises, exMap, machines, saveMachine, deleteMachine, saveLocation, uploadExerciseImage, removeExerciseImage, online } = useStore()
  const [m, setM] = useState(() => ({ name: '', equipment: [], exercise_ids: [], x: null, y: null, image: null, notes: '', ...initial, location_id: loc.id }))
  const [photoFile, setPhotoFile] = useState(null)
  const [busy, setBusy] = useState(null) // 'foto' | 'ia'
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState('')
  const [suggest, setSuggest] = useState([]) // ejercicios nuevos que propone la IA
  const [creating, setCreating] = useState(null)
  const [search, setSearch] = useState('')
  const [info, setInfo] = useState(null) // ficha del ejercicio que se mira
  const uploaded = useRef([]) // fotos subidas en esta edición (se borran si se cancela)
  const fileRef = useRef(null)
  const box = useRef(null)
  const cs = useFitSize(box, loc.plan, 1, 22)
  const set = (patch) => setM((x) => ({ ...x, ...patch }))
  const zone = machineZone(loc.plan, m)

  const recognize = async (file = photoFile) => {
    if (!online) { setError('Necesitas conexión a internet para usar la IA.'); return }
    setBusy('ia'); setError(null)
    try {
      const images = file ? [await imageForAi(file, 1200)] : []
      const r = await aiMachine({ name: m.name, notes: m.notes, images })
      setM((x) => ({
        ...x, name: x.name.trim() ? x.name : r.name,
        equipment: [...new Set([...x.equipment, ...r.equipment])],
        exercise_ids: [...new Set([...x.exercise_ids, ...r.exercise_ids.filter((id) => exMap[id])])],
      }))
      setSuggest(r.new_exercises || [])
      setMsg(r.message || '')
    } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  const pickPhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('foto'); setError(null)
    try {
      const url = await uploadExerciseImage(await shrinkImage(file, 1000))
      uploaded.current.push(url)
      set({ image: url }); setPhotoFile(file)
      setBusy(null)
      if (!m.name.trim() && online) recognize(file) // con la foto recién hecha, la IA reconoce el aparato sola
    } catch (err) { setError(err.message); setBusy(null) }
  }
  const toggle = (k, list) => set({ [list]: m[list].includes(k) ? m[list].filter((x) => x !== k) : [...m[list], k] })

  const close = () => { uploaded.current.filter((u) => u !== initial?.image).forEach(removeExerciseImage); onClose() }
  const save = () => {
    if (initial?.image && initial.image !== m.image) removeExerciseImage(initial.image)
    uploaded.current.filter((u) => u !== m.image).forEach(removeExerciseImage)
    saveMachine({ ...m, name: m.name.trim() })
    // El material del aparato pasa a estar disponible en el lugar
    const missing = m.equipment.filter((k) => !loc.equipment.includes(k))
    if (missing.length) saveLocation({ id: loc.id, equipment: [...loc.equipment, ...missing] })
    onClose()
  }
  const remove = () => {
    if (!confirm(`¿Borrar el aparato «${m.name}»?`)) return
    deleteMachine(m.id); onClose()
  }

  const found = search.trim() ? exercises.filter((e) => normName(e.name).includes(normName(search)) && !m.exercise_ids.includes(e.id)).slice(0, 8) : []
  const others = machines.filter((x) => x.location_id === loc.id && x.id !== m.id)

  return (
    <>
    <Modal title={initial?.id ? 'Editar aparato' : 'Nuevo aparato'} onClose={close}>
      <div className="col gap mform">
        <div className="mf-photo">
          {m.image ? <img src={imgSrc(m.image)} alt="" /> : <div className="mf-empty"><Icon n="camera" /></div>}
          <div className="col gap grow">
            <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} />
            <button className="btn" disabled={!!busy} onClick={() => fileRef.current.click()}>{busy === 'foto' ? <><span className="spin" /> Subiendo…</> : <><Icon n="camera" /> {m.image ? 'Cambiar foto' : 'Hacer foto'}</>}</button>
            <button className="btn" disabled={!!busy || (!photoFile && !m.name.trim())} onClick={() => recognize()}>
              {busy === 'ia' ? <><span className="spin" /> Reconociendo…</> : <><Icon n="sparkles" /> Reconocer con IA</>}
            </button>
          </div>
        </div>
        {error && <p className="error small">{error}</p>}
        {msg && <div className="alert small"><Icon n="info" /> {msg}</div>}
        <label>Nombre<input value={m.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej.: Prensa de piernas 45°" /></label>

        <div>
          <div className="lbl">¿Dónde está? Toca su casilla en el plano{zone ? <> · <span className="zone-dot" style={{ background: zone.color }} /> {zone.name}</> : ''}</div>
          {loc.plan ? (
            <div ref={box} className="pg-wrap small-plan">
              <PlanGrid plan={loc.plan} size={cs} onCell={(x, y) => set({ x, y })} machines={others} marker={m.x != null ? { x: m.x, y: m.y } : null} />
            </div>
          ) : <p className="muted small">Este lugar aún no tiene plano. Puedes guardar el aparato y colocarlo cuando lo dibujes.</p>}
        </div>

        <div>
          <div className="lbl">Material</div>
          <div className="chips">
            {m.equipment.map((k) => <button key={k} className="chip on" onClick={() => toggle(k, 'equipment')}>{EQUIPMENT[k] || k} <Icon n="close" /></button>)}
            <select className="chip-select" value="" onChange={(e) => e.target.value && toggle(e.target.value, 'equipment')}>
              <option value="">+ Añadir</option>
              {Object.entries(EQUIPMENT).filter(([k]) => !m.equipment.includes(k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        </div>

        <div>
          <div className="lbl">Ejercicios con este aparato ({m.exercise_ids.length})</div>
          <div className="list">
            {m.exercise_ids.map((id) => exMap[id] && (
              <div key={id} className="item">
                <button className="link-row mf-ex" onClick={() => setInfo(exMap[id])} title="Ver la ficha">
                  <Thumb ex={exMap[id]} /><div className="grow"><b>{exMap[id].name}</b><div className="muted small">Ver la ficha</div></div>
                </button>
                <button className="icon" onClick={() => toggle(id, 'exercise_ids')} aria-label="Quitar"><Icon n="close" /></button>
              </div>
            ))}
          </div>
          {suggest.length > 0 && (
            <div className="card hint mf-suggest">
              <b className="small">La IA propone crear:</b>
              {suggest.map((s) => (
                <div key={s.name} className="row gap">
                  <span className="grow small">{s.name}</span>
                  <button className="btn small" onClick={() => setCreating(s)}><Icon n="plus" /> Crear</button>
                </div>
              ))}
            </div>
          )}
          <input className="mf-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar ejercicio para añadir…" />
          {found.map((e) => <button key={e.id} className="item" onClick={() => { toggle(e.id, 'exercise_ids'); setSearch('') }}><Thumb ex={e} /><div className="grow">{e.name}</div><Icon n="plus" /></button>)}
        </div>

        <label>Notas<input value={m.notes || ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Ajustes, número de la máquina…" /></label>

        <div className="row gap sticky-actions">
          {initial?.id && <button className="btn danger" onClick={remove}><Icon n="trash" /></button>}
          <button className="btn grow" onClick={close}>Cancelar</button>
          <button className="btn primary grow" disabled={!m.name.trim() || !!busy} onClick={save}>Guardar</button>
        </div>
      </div>
    </Modal>
      {info && <Modal title={info.name} onClose={() => setInfo(null)}><ExerciseInfo ex={info} /></Modal>}
      {creating && (
        <ExerciseForm initial={{ ...creating, similar_ids: undefined }} title="Nuevo ejercicio" onClose={() => setCreating(null)}
          onSaved={(ex) => { set({ exercise_ids: [...m.exercise_ids, ex.id] }); setSuggest((l) => l.filter((x) => x !== creating)); setCreating(null) }} />
      )}
    </>
  )
}
