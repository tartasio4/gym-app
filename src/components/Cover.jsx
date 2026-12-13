// Portadas de rutinas y programas (`templates.image`, `programs.image`):
//   una URL (foto subida a Supabase Storage), 'cover:<clave>' (galería de la app) o null (automática:
//   mosaico con las fotos de sus primeros ejercicios o, si no hay, la portada de su tipo)
import { useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { Modal } from './ui'
import { imgSrc } from '../data'
import { shrinkImage } from '../images'
import { GUIDE_ONLY } from '../blocks'
import { tplKind } from '../tplmeta'

export const COVERS = {
  fuerza: { name: 'Fuerza', bg: ['#ff7a1a', '#b3261e'], icon: 'plates' },
  musculo: { name: 'Músculo', bg: ['#f5a524', '#d9480f'], icon: 'muscle' },
  metcon: { name: 'Metcon', bg: ['#e8590c', '#862e9c'], icon: 'fire' },
  cardio: { name: 'Cardio', bg: ['#e03131', '#c2255c'], icon: 'bolt' },
  resistencia: { name: 'Resistencia', bg: ['#1971c2', '#0b7285'], icon: 'stopwatch' },
  core: { name: 'Core', bg: ['#2f9e44', '#087f5b'], icon: 'layers' },
  movilidad: { name: 'Movilidad', bg: ['#7048e8', '#1c7ed6'], icon: 'sparkles' },
  reto: { name: 'Reto', bg: ['#f08c00', '#c92a2a'], icon: 'trophy' },
  progreso: { name: 'Progreso', bg: ['#5f3dc4', '#c2255c'], icon: 'trend' },
  casa: { name: 'Casa', bg: ['#495057', '#1b1e22'], icon: 'home' },
  viaje: { name: 'Viaje', bg: ['#0c8599', '#364fc7'], icon: 'bag' },
  agua: { name: 'Agua', bg: ['#228be6', '#15aabf'], icon: 'water' },
}
// Portadas de recetas (recipes.js: `recipeCover`, la automática sale de `recipeKind`)
export const FOOD_COVERS = {
  cocina: { name: 'Cocina', bg: ['#ff7a1a', '#c2255c'], icon: 'utensils' },
  verdura: { name: 'Verdura', bg: ['#2f9e44', '#087f5b'], icon: 'broccoli' },
  ensalada: { name: 'Ensalada', bg: ['#66a80f', '#2b8a3e'], icon: 'salad' },
  legumbres: { name: 'Legumbres', bg: ['#e67700', '#a61e4d'], icon: 'pot' },
  sopa: { name: 'Sopa y crema', bg: ['#f08c00', '#e8590c'], icon: 'soup' },
  pescado: { name: 'Pescado', bg: ['#1971c2', '#0b7285'], icon: 'fish' },
  marisco: { name: 'Marisco', bg: ['#f76707', '#c92a2a'], icon: 'shrimp' },
  pollo: { name: 'Pollo', bg: ['#f59f00', '#d9480f'], icon: 'drumstick' },
  carne: { name: 'Carne', bg: ['#c92a2a', '#5f3dc4'], icon: 'steak' },
  arroz: { name: 'Arroz y pasta', bg: ['#e0a100', '#b35900'], icon: 'rice' },
  huevos: { name: 'Huevos', bg: ['#fab005', '#e67700'], icon: 'egg' },
  fruta: { name: 'Fruta', bg: ['#e64980', '#f08c00'], icon: 'apple' },
  sarten: { name: 'Sartén', bg: ['#495057', '#1b1e22'], icon: 'pan' },
  pan: { name: 'Pan', bg: ['#b35900', '#5c3d1e'], icon: 'wheat' },
}
const ALL_COVERS = { ...COVERS, ...FOOD_COVERS }
const KIND_COVER = { fuerza: 'fuerza', metcon: 'metcon', cardio: 'cardio' }

const firstPhotos = (items, exMap, n = 3) => {
  const out = []
  for (const it of items || []) {
    if (it.block && GUIDE_ONLY.has(it.block.type)) continue
    const src = exMap[it.exercise_id]?.images?.[0]
    if (src && !out.includes(src)) out.push(src)
    if (out.length >= n) break
  }
  return out
}

// Datos de la portada de una rutina o de un programa (con sus días)
export const tplCover = (t, exMap) => ({ image: t?.image || null, photos: firstPhotos(t?.items, exMap), kind: KIND_COVER[tplKind(t || {}, exMap)] || 'fuerza' })
export const progCover = (p, days, exMap) => ({
  image: p?.image || null,
  photos: days.map((d) => firstPhotos(d.items, exMap, 1)[0]).filter(Boolean).slice(0, 3),
  kind: KIND_COVER[tplKind({ items: days.flatMap((d) => d.items) }, exMap)] || 'fuerza',
})

// size: 'thumb' (cuadrada pequeña), 'card' o 'hero' (banda ancha); children va encima (título, botones)
export default function Cover({ c, size = 'card', className = '', children }) {
  const key = c?.image?.startsWith('cover:') ? c.image.slice(6) : null
  const url = c?.image && !key ? c.image : null
  const g = ALL_COVERS[key || (!url && !c?.photos?.length ? c?.kind : null)]
  return (
    <div className={`cover cover-${size} ${className}`} style={g ? { background: `linear-gradient(135deg, ${g.bg[0]}, ${g.bg[1]})` } : undefined}>
      {url ? <img src={imgSrc(url)} alt="" loading="lazy" />
        : g ? <span className="cover-ico"><Icon n={g.icon} /></span>
          : <div className={'cover-mosaic n' + c.photos.length}>{c.photos.map((p) => <img key={p} src={imgSrc(p)} alt="" loading="lazy" />)}</div>}
      {children}
    </div>
  )
}

// Elegir la portada: tu foto, la galería o automática
export function CoverPicker({ title, c, onPick, onClose, gallery = COVERS, autoText = 'La automática usa las fotos de sus primeros ejercicios (o el color de su tipo si no tienen).' }) {
  const { uploadExerciseImage, removeExerciseImage, online } = useStore()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const file = useRef()
  const own = c.image && !c.image.startsWith('cover:') ? c.image : null
  const pick = (v) => { if (own && v !== own) removeExerciseImage(own); onPick(v); onClose() }
  const upload = async (f) => {
    if (!f) return
    setBusy(true); setErr('')
    try { pick(await uploadExerciseImage(await shrinkImage(f, 1400))) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="cover-pick">
        <div className="lbl small">Tu foto</div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <button className="btn block" disabled={busy || !online} onClick={() => file.current.click()}><Icon n="camera" /> {busy ? 'Subiendo…' : own ? 'Cambiar la foto' : 'Hacer o elegir una foto'}</button>
        {!online && <p className="muted small">Sin conexión no se pueden subir fotos. Puedes elegir una de la galería.</p>}
        {err && <p className="warn small">{err}</p>}
        <div className="lbl small">Galería</div>
        <div className="cover-grid">
          <button className={'cover-opt' + (!c.image ? ' on' : '')} onClick={() => pick(null)}>
            <Cover c={{ ...c, image: null }} size="card" /><span>Automática</span>
          </button>
          {Object.entries(gallery).map(([k, g]) => (
            <button key={k} className={'cover-opt' + (c.image === 'cover:' + k ? ' on' : '')} onClick={() => pick('cover:' + k)}>
              <Cover c={{ image: 'cover:' + k }} size="card" /><span>{g.name}</span>
            </button>
          ))}
        </div>
        <p className="muted small">{autoText}</p>
      </div>
    </Modal>
  )
}
