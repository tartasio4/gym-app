import { useEffect, useState } from 'react'
import { CATEGORIES, EQUIPMENT, MUSCLES, imgSrc, isAvailable } from '../data'
import { useStore } from '../store'
import Icon from './Icon'
import ExerciseForm from './ExerciseForm'

// Animación sencilla: alterna posición inicial y final del ejercicio
export function ExerciseAnim({ ex, size = 'md' }) {
  const [f, setF] = useState(0)
  const imgs = ex?.images || []
  useEffect(() => {
    if (imgs.length < 2) return
    const t = setInterval(() => setF((x) => (x + 1) % imgs.length), 1100)
    return () => clearInterval(t)
  }, [imgs.length])
  if (!imgs.length) return <div className={'anim empty ' + size}><Icon n={exIcon(ex)} /></div>
  return (
    <div className={'anim ' + size}>
      {imgs.map((src, i) => <img key={src} src={imgSrc(src)} alt="" loading="lazy" className={i === f ? 'on' : ''} />)}
    </div>
  )
}

// Icono para un ejercicio sin foto, según cómo se hace
const MACHINE = /^(maquina_|polea$|jalon$|smith$|banco_lumbar$)/
export function exIcon(ex) {
  const eq = ex?.equipment || []
  if (ex?.metric === 'cardio' || ex?.category === 'cardio') return 'fire'
  if (ex?.metric === 'tiempo') return 'stopwatch'
  if (eq.some((k) => MACHINE.test(k))) return 'machine'
  if (eq.includes('barra')) return 'plates'
  if (ex?.category === 'crossfit') return 'bolt'
  return 'muscle'
}

export function Thumb({ ex }) {
  if (!ex?.images?.length) return <div className="thumb empty"><Icon n={exIcon(ex)} /></div>
  return <img className="thumb" src={imgSrc(ex.images[0])} alt="" loading="lazy" />
}

export const muscles = (l) => l.map((m) => MUSCLES[m] || m).join(', ')
export const equipment = (l) => (l.length ? l.map((k) => EQUIPMENT[k] || k).join(', ') : 'Sin material')

export function ExerciseInfo({ ex, compact }) {
  const { lastPerf } = useStore()
  if (!ex) return null
  const last = lastPerf(ex.id)
  return (
    <div className="exinfo">
      <ExerciseAnim ex={ex} size={compact ? 'md' : 'lg'} />
      <div className="tags">
        <span className="tag">{CATEGORIES[ex.category] || ex.category}</span>
        {ex.level && <span className="tag">{ex.level}</span>}
        {ex.created_by && <span className="tag mine">Tuyo</span>}
        {ex.primary_muscles.map((m) => <span key={m} className="tag hi">{MUSCLES[m] || m}</span>)}
      </div>
      <p className="muted small">Secundarios: {muscles(ex.secondary_muscles) || '—'} · Material: {equipment(ex.equipment)}</p>
      {last && (
        <p className="small">Última vez ({new Date(last.date).toLocaleDateString('es-ES')}): {last.sets.map((s) => (s.w ? `${s.w}kg×${s.r}` : s.r || (s.t ? s.t + 's' : ''))).join(' · ')}</p>
      )}
      <Section title="Cómo se hace" items={ex.instructions} ordered />
      <Section title="Reglas de correcta ejecución" items={ex.rules} icon={<Icon n="check" />} cls="rules" />
      <Section title="Errores típicos" items={ex.errors} icon={<Icon n="close" />} cls="errors" />
      <Section title="Consejos" items={ex.tips} icon={<Icon n="bulb" />} />
    </div>
  )
}
function Section({ title, items, ordered, icon, cls }) {
  if (!items?.length) return null
  const L = ordered ? 'ol' : 'ul'
  return (
    <details open className={'sec ' + (cls || '')}>
      <summary>{title}</summary>
      <L>{items.map((t, i) => <li key={i}>{icon && <span className="ic">{icon}</span>}{t}</li>)}</L>
    </details>
  )
}

// Selector de ejercicios con búsqueda y filtros
export const normName = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
export const catMatch = (e, cat) => !cat || (cat === 'mine' ? !!e.created_by : e.category === cat)
export function CategoryOptions({ all = 'Todas las categorías' }) {
  return (
    <>
      <option value="">{all}</option>
      {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      <option value="mine">Mis ejercicios</option>
    </>
  )
}
// Botón «Crear ejercicio» al final de una lista: con el texto buscado como nombre
export function CreateExerciseButton({ q, onClick }) {
  return (
    <button className="item create-ex" onClick={onClick}>
      <div className="thumb empty"><Icon n="plus" /></div>
      <div className="grow">
        <b>{q.trim() ? `Crear «${q.trim()}»` : 'Crear un ejercicio nuevo'}</b>
        <div className="muted small">Se guarda en tu biblioteca, con foto si quieres</div>
      </div>
    </button>
  )
}

export function ExercisePicker({ location, onPick, onClose, title = 'Añadir ejercicio', only }) {
  const { exercises } = useStore()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [cat, setCat] = useState('')
  const [onlyAvail, setOnlyAvail] = useState(!!location)
  const [creating, setCreating] = useState(null)
  const list = (only || exercises).filter((e) =>
    (!q || normName(e.name).includes(normName(q))) && (!muscle || e.primary_muscles.includes(muscle) || e.secondary_muscles.includes(muscle)) &&
    catMatch(e, cat) && (!onlyAvail || isAvailable(e, location)))
  if (creating) return <ExerciseForm initial={{ name: creating.name }} onClose={() => setCreating(null)} onSaved={(ex) => { setCreating(null); onPick(ex) }} />
  return (
    <Modal title={title} onClose={onClose}>
      {!only && (
        <div className="filters">
          <input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            <option value="">Todos los músculos</option>
            {Object.entries(MUSCLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={cat} onChange={(e) => setCat(e.target.value)}><CategoryOptions /></select>
          {location && <label className="check"><input type="checkbox" checked={onlyAvail} onChange={(e) => setOnlyAvail(e.target.checked)} /> Solo disponibles en {location.name}</label>}
        </div>
      )}
      <div className="list">
        {list.map((e) => (
          <button key={e.id} className="item" onClick={() => onPick(e)}>
            <Thumb ex={e} />
            <div className="grow">
              <b>{e.name}</b>
              <div className="muted small">{muscles(e.primary_muscles)}{location && !isAvailable(e, location) ? <span className="warn"> · <Icon n="warn" /> no disponible aquí</span> : ''}</div>
            </div>
          </button>
        ))}
        {!list.length && <p className="muted center">No hay ejercicios con esos filtros.</p>}
        {!only && <CreateExerciseButton q={q} onClick={() => setCreating({ name: q.trim() })} />}
      </div>
    </Modal>
  )
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.classList.add('noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll') }
  }, [onClose])
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className={'modal' + (wide ? ' wide' : '')} onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Cerrar"><Icon n="close" /></button></header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function ProgressRing({ done, total, size = 120, label }) {
  const r = size / 2 - 10, c = 2 * Math.PI * r, p = total ? done / total : 0
  return (
    <svg width={size} height={size} className="ring" viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="48%" textAnchor="middle" className="ring-num">{done}/{total}</text>
      <text x="50%" y="66%" textAnchor="middle" className="ring-lbl">{label || 'ejercicios'}</text>
    </svg>
  )
}

export function LocationSelect({ value, onChange, allowNone }) {
  const { locations } = useStore()
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">Sin lugar concreto</option>}
      {!allowNone && !value && <option value="">Elige un lugar…</option>}
      {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  )
}
