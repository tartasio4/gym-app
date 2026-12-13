import { useRef, useState } from 'react'
import { useStore } from '../store'
import { CATEGORIES, EQUIPMENT_GROUPS, METRICS, MUSCLES, imgSrc } from '../data'
import { aiDescribeExercise } from '../ai'
import { blobToBase64, shrinkImage } from '../images'
import Icon from './Icon'
import { Modal } from './ui'
import { photoSource } from '../photos'

const lines = (s) => s.split('\n').map((x) => x.replace(/^\s*(\d+[.)-]|[-•*])\s*/, '').trim()).filter(Boolean)
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const MAX_PHOTOS = 4

// Crear o editar un ejercicio propio (con fotos). `initial` puede traer solo el nombre o una ficha sugerida por la IA.
export default function ExerciseForm({ initial = {}, onSaved, onClose, title }) {
  const { exercises, online, saveExercise, uploadExerciseImage, removeExerciseImage } = useStore()
  const editing = !!initial.id
  // Sin fotos, uno nuevo toma las de un ejercicio parecido del catálogo (se pueden quitar o cambiar por las tuyas)
  const [borrowed, setBorrowed] = useState(() => (editing || initial.images?.length ? null : photoSource(initial, exercises)))
  const cleared = useRef(false) // se han quitado las fotos prestadas: no volver a ponerlas
  const [f, setF] = useState(() => ({
    name: initial.name || '', category: initial.category || 'fuerza', metric: initial.metric || 'reps', level: initial.level || 'intermedio',
    primary_muscles: initial.primary_muscles || [], secondary_muscles: initial.secondary_muscles || [], equipment: initial.equipment || [],
    instructions: (initial.instructions || []).join('\n'), tips: (initial.tips || []).join('\n'), errors: (initial.errors || []).join('\n'),
    images: initial.images?.length ? initial.images : borrowed ? [...borrowed.images] : [],
  }))
  const [busy, setBusy] = useState(0) // fotos subiéndose
  const [ai, setAi] = useState(false)
  const [err, setErr] = useState(null)
  const fresh = useRef([]) // fotos subidas en este formulario (se borran si se cancela)
  const removed = useRef([]) // fotos que había y se han quitado (se borran al guardar)
  const firstFile = useRef(null)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const toggle = (k, v) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }))

  const dropBorrowed = () => { if (borrowed) { setBorrowed(null); setF((x) => ({ ...x, images: x.images.filter((u) => !borrowed.images.includes(u)) })) } }
  const addPhotos = async (files) => {
    setErr(null)
    const list = [...files].slice(0, MAX_PHOTOS - f.images.length + (borrowed ? borrowed.images.length : 0))
    if (!list.length) return
    if (!online) { setErr('Necesitas conexión para subir fotos.'); return }
    if (borrowed) { dropBorrowed(); cleared.current = true } // tu foto sustituye a la prestada
    if (!firstFile.current) firstFile.current = list[0]
    setBusy((n) => n + list.length)
    for (const file of list) {
      try {
        const url = await uploadExerciseImage(await shrinkImage(file, 1000))
        fresh.current.push(url)
        setF((x) => ({ ...x, images: [...x.images, url] }))
      } catch (e) { setErr(e.message) }
      finally { setBusy((n) => n - 1) }
    }
  }
  const removePhoto = (url) => {
    if (borrowed?.images.includes(url)) { dropBorrowed(); cleared.current = true; return }
    setF((x) => ({ ...x, images: x.images.filter((u) => u !== url) }))
    if (fresh.current.includes(url)) { removeExerciseImage(url); fresh.current = fresh.current.filter((u) => u !== url) }
    else removed.current.push(url)
  }
  const movePhoto = (i) => setF((x) => { const im = [...x.images]; [im[i - 1], im[i]] = [im[i], im[i - 1]]; return { ...x, images: im } })

  const fillWithAi = async () => {
    setAi(true); setErr(null)
    try {
      const images = firstFile.current ? [{ media_type: 'image/jpeg', data: await blobToBase64(await shrinkImage(firstFile.current, 1000)) }] : []
      const d = await aiDescribeExercise({ name: f.name, images })
      set({
        name: d.name || f.name, category: d.category, metric: d.metric, level: d.level, primary_muscles: d.primary_muscles, secondary_muscles: d.secondary_muscles,
        equipment: d.equipment, instructions: d.instructions.join('\n'), tips: d.tips.join('\n'), errors: d.errors.join('\n'),
      })
      // con la ficha completa se encuentra mejor un parecido
      if (!editing && !cleared.current && (borrowed || !f.images.length)) {
        const src = photoSource({ ...d, id: initial.id }, exercises)
        if (src && src.id !== borrowed?.id) {
          setF((x) => ({ ...x, images: [...x.images.filter((u) => !borrowed?.images.includes(u)), ...src.images].slice(0, MAX_PHOTOS) }))
          setBorrowed(src)
        }
      }
    } catch (e) { setErr(e.message) }
    finally { setAi(false) }
  }

  const close = () => { fresh.current.forEach(removeExerciseImage); onClose() }
  const save = () => {
    const name = f.name.trim()
    if (!name) return
    const dup = exercises.find((e) => e.id !== initial.id && norm(e.name) === norm(name))
    if (dup && !confirm(`Ya hay un ejercicio llamado «${dup.name}». ¿Crear otro igualmente?`)) return
    removed.current.forEach(removeExerciseImage)
    let images = f.images
    if (!editing && !images.length && !cleared.current) {
      const src = photoSource({ ...f, name, instructions: [] }, exercises)
      if (src) images = [...src.images]
    }
    const row = saveExercise({
      ...(editing ? initial : {}), name, category: f.category, metric: f.metric, level: f.level,
      primary_muscles: f.primary_muscles, secondary_muscles: f.secondary_muscles.filter((m) => !f.primary_muscles.includes(m)), equipment: f.equipment,
      instructions: lines(f.instructions), tips: lines(f.tips), errors: lines(f.errors), images,
    })
    fresh.current = []
    onSaved?.(row)
  }

  return (
    <Modal title={title || (editing ? 'Editar ejercicio' : 'Nuevo ejercicio')} onClose={close}>
      <div className="exform">
        <label>Nombre<input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej.: Burpee con salto al cajón" autoFocus={!f.name} /></label>

        <div className="field">
          <span>Fotos <span className="muted small">(opcional, hasta {MAX_PHOTOS}; si hay dos, se alternan como animación)</span></span>
          <div className="photos">
            {f.images.map((u, i) => (
              <div key={u} className="photo">
                <img src={imgSrc(u)} alt="" />
                <div className="photo-tools">
                  {i > 0 && <button className="icon" onClick={() => movePhoto(i)} aria-label="Mover antes"><Icon n="back" /></button>}
                  <button className="icon danger" onClick={() => removePhoto(u)} aria-label="Quitar foto"><Icon n="trash" /></button>
                </div>
              </div>
            ))}
            {Array.from({ length: busy }, (_, i) => <div key={'b' + i} className="photo loading"><span className="muted small">Subiendo…</span></div>)}
            {f.images.length + busy < MAX_PHOTOS && (
              <label className="photo add">
                <Icon n="plus" /><span className="small">Añadir foto</span>
                <input type="file" accept="image/*" multiple onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
              </label>
            )}
          </div>
          {borrowed && <p className="muted small">Foto de un ejercicio parecido: «{borrowed.name}». Quítala o añade la tuya si no encaja.</p>}
        </div>

        <button className="btn block ai-btn" disabled={!f.name.trim() || ai || !online} onClick={fillWithAi}>
          <Icon n="sparkles" /> {ai ? 'Rellenando la ficha…' : 'Completar la ficha con IA'}
        </button>
        <p className="muted small">La IA rellena el tipo, los músculos, el material y cómo se hace a partir del nombre{f.images.length && !borrowed ? ' y la primera foto' : ''}. Luego puedes cambiar lo que quieras.</p>

        <div className="row gap">
          <label className="grow">Tipo
            <select value={f.category} onChange={(e) => set({ category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="grow">Se registra por
            <select value={f.metric} onChange={(e) => set({ metric: e.target.value })}>
              {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
        </div>

        <div className="field">
          <span>Músculos principales</span>
          <div className="chips">
            {Object.entries(MUSCLES).map(([k, v]) => <button key={k} className={'chip' + (f.primary_muscles.includes(k) ? ' on' : '')} onClick={() => toggle('primary_muscles', k)}>{v}</button>)}
          </div>
        </div>

        <details className="sec" open={f.equipment.length > 0}>
          <summary>Material {f.equipment.length ? `(${f.equipment.length})` : <span className="muted small">· sin material</span>}</summary>
          {EQUIPMENT_GROUPS.map(([g, l]) => (
            <div key={g} className="field">
              <span className="small">{g}</span>
              <div className="chips">
                {l.map(([k, v]) => <button key={k} className={'chip' + (f.equipment.includes(k) ? ' on' : '')} onClick={() => toggle('equipment', k)}>{v}</button>)}
              </div>
            </div>
          ))}
        </details>

        <label>Cómo se hace <span className="muted small">(un paso por línea, opcional)</span>
          <textarea rows="4" value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} />
        </label>

        <details className="sec">
          <summary>Más detalles</summary>
          <div className="field">
            <span>Músculos secundarios</span>
            <div className="chips">
              {Object.entries(MUSCLES).filter(([k]) => !f.primary_muscles.includes(k)).map(([k, v]) => <button key={k} className={'chip' + (f.secondary_muscles.includes(k) ? ' on' : '')} onClick={() => toggle('secondary_muscles', k)}>{v}</button>)}
            </div>
          </div>
          <label>Nivel
            <select value={f.level} onChange={(e) => set({ level: e.target.value })}>
              <option value="principiante">Principiante</option><option value="intermedio">Intermedio</option><option value="avanzado">Avanzado</option>
            </select>
          </label>
          <label>Consejos <span className="muted small">(uno por línea)</span><textarea rows="3" value={f.tips} onChange={(e) => set({ tips: e.target.value })} /></label>
          <label>Errores típicos <span className="muted small">(uno por línea)</span><textarea rows="3" value={f.errors} onChange={(e) => set({ errors: e.target.value })} /></label>
        </details>

        {err && <p className="error">{err}</p>}
        <div className="row gap sticky-actions">
          <button className="btn grow" onClick={close}>Cancelar</button>
          <button className="btn primary grow" disabled={!f.name.trim() || busy > 0} onClick={save}>{editing ? 'Guardar cambios' : 'Guardar en la biblioteca'}</button>
        </div>
      </div>
    </Modal>
  )
}
