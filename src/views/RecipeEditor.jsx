import { useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import { uid } from '../data'
import Icon from '../components/Icon'
import Cover, { CoverPicker, FOOD_COVERS } from '../components/Cover'
import { Modal } from '../components/ui'
import { TagsEditor } from './Templates'
import { cleanRecipe, DEFAULT_SERVINGS, isPantry, parseIngredient, recipeCover, recipeTags, UNITS } from '../recipes'

const fmtQ = (q) => (q == null ? '' : String(Math.round(q * 100) / 100).replace('.', ','))
const readQ = (s) => { const t = String(s).trim().replace(',', '.'); if (!t) return null; const f = /^(\d+)\/(\d+)$/.exec(t); const n = f ? +f[1] / +f[2] : Number(t); return Number.isFinite(n) && n > 0 ? n : null }
const blankIng = () => ({ id: uid(), name: '', qty: null, unit: '', note: '', pantry: false, q: '' })

// Editor de recetas: `#/receta-editar/<id|nueva>`
export default function RecipeEditor({ param }) {
  const { recipes, saveRecipe, deleteRecipe } = useStore()
  const orig = param !== 'nueva' ? recipes.find((x) => x.id === param) : null
  const [r, setR] = useState(() => {
    const base = orig || { name: '', servings: DEFAULT_SERVINGS, minutes: null, ingredients: [], steps: [], notes: '', tags: null, image: null, source: '', fav: false }
    return { ...base, ingredients: base.ingredients.length ? base.ingredients.map((i) => ({ ...i, q: fmtQ(i.qty) })) : [blankIng()], steps: base.steps.length ? base.steps : [''] }
  })
  const [cover, setCover] = useState(false)
  const [paste, setPaste] = useState(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [err, setErr] = useState('')
  const set = (patch) => setR((x) => ({ ...x, ...patch }))
  const setIng = (id, patch) => set({ ingredients: r.ingredients.map((i) => (i.id === id ? { ...i, ...patch } : i)) })
  const setStep = (k, v) => set({ steps: r.steps.map((s, j) => (j === k ? v : s)) })

  const save = () => {
    if (!r.name.trim()) { setErr('Ponle un nombre a la receta.'); return }
    const clean = cleanRecipe({ ...r, ingredients: r.ingredients.map(({ q, ...i }) => ({ ...i, qty: readQ(q) })) })
    const row = saveRecipe({ ...clean, id: orig?.id, notes: r.notes?.trim() || null, source: r.source?.trim() || null })
    go('receta', row.id)
  }
  const addPasted = () => {
    const ings = (paste || '').split(/\r?\n/).map(parseIngredient).filter(Boolean).map((i) => ({ ...i, q: fmtQ(i.qty) }))
    set({ ingredients: [...r.ingredients.filter((i) => i.name.trim() || i.q), ...ings] })
    setPaste(null)
  }
  // Pegar varias líneas en un paso: un paso por línea
  const pasteSteps = (k, e) => {
    const t = e.clipboardData.getData('text')
    const lines = t.split(/\r?\n/).map((x) => x.replace(/^\s*(\d+[.)-]|paso \d+:?|[-•*])\s*/i, '').trim()).filter(Boolean)
    if (lines.length < 2) return
    e.preventDefault()
    set({ steps: [...r.steps.slice(0, k), ...(r.steps[k]?.trim() ? [r.steps[k]] : []), ...lines, ...r.steps.slice(k + 1)] })
  }

  return (
    <div className="page rec-edit">
      <div className="top">
        <button className="link rec-back" onClick={() => (orig ? go('receta', orig.id) : go('recetas'))}><Icon n="back" /> {orig ? 'Volver' : 'Recetas'}</button>
        <button className="btn small primary" onClick={save}><Icon n="check" /> Guardar</button>
      </div>
      <h1>{orig ? 'Editar receta' : 'Nueva receta'}</h1>
      <Cover c={recipeCover(r)} size="hero"><button className="btn small cover-change" onClick={() => setCover(true)}><Icon n="camera" /> Imagen</button></Cover>
      <label>Nombre<input value={r.name} onChange={(e) => set({ name: e.target.value })} placeholder="Lentejas con verduras" maxLength={80} /></label>
      <div className="row gap">
        <label className="grow">Tiempo (min)<input inputMode="numeric" value={r.minutes ?? ''} onChange={(e) => set({ minutes: e.target.value.replace(/\D/g, '') || null })} placeholder="45" /></label>
        <label className="grow">Raciones<input inputMode="numeric" value={r.servings ?? ''} onChange={(e) => set({ servings: e.target.value.replace(/\D/g, '') })} placeholder="4" /></label>
      </div>
      <p className="muted small rec-hint">Las cantidades son para esas raciones; al verla puedes cambiar las raciones y se recalculan.</p>

      <div className="rec-sec-h"><h2>Ingredientes</h2><button className="btn small" onClick={() => setPaste('')}><Icon n="copy" /> Pegar varios</button></div>
      <div className="rec-ing-ed">
        {r.ingredients.map((i) => (
          <div key={i.id} className="rec-ing-row">
            <input className="rec-ing-n" value={i.name} onChange={(e) => setIng(i.id, { name: e.target.value, pantry: isPantry(e.target.value) })} placeholder="Ingrediente" aria-label="Ingrediente" />
            <button className="icon" onClick={() => set({ ingredients: r.ingredients.filter((x) => x.id !== i.id) })} aria-label={'Quitar ' + (i.name || 'ingrediente')}><Icon n="close" /></button>
            <input className="rec-ing-q" inputMode="decimal" value={i.q} onChange={(e) => setIng(i.id, { q: e.target.value })} placeholder="Cant." aria-label="Cantidad" />
            <select className="rec-ing-u" value={i.unit} onChange={(e) => setIng(i.id, { unit: e.target.value })} aria-label="Unidad">
              {UNITS.map((u) => <option key={u} value={u}>{u || '—'}</option>)}
            </select>
            <input className="rec-ing-note" value={i.note || ''} onChange={(e) => setIng(i.id, { note: e.target.value })} placeholder="Nota (picada, opcional…)" aria-label="Nota" />
          </div>
        ))}
      </div>
      <button className="btn small" onClick={() => set({ ingredients: [...r.ingredients, blankIng()] })}><Icon n="plus" /> Ingrediente</button>

      <h2>Preparación</h2>
      <ol className="rec-step-ed">
        {r.steps.map((s, k) => (
          <li key={k}>
            <span className="rec-step-n">{k + 1}</span>
            <textarea rows={2} value={s} onChange={(e) => setStep(k, e.target.value)} onPaste={(e) => pasteSteps(k, e)} placeholder={k ? 'Siguiente paso…' : 'Pica la cebolla y el ajo… (si pegas varios pasos, uno por línea)'} />
            <button className="icon" onClick={() => set({ steps: r.steps.length > 1 ? r.steps.filter((_, j) => j !== k) : [''] })} aria-label={'Quitar el paso ' + (k + 1)}><Icon n="close" /></button>
          </li>
        ))}
      </ol>
      <button className="btn small" onClick={() => set({ steps: [...r.steps, ''] })}><Icon n="plus" /> Paso</button>

      <h2>Más</h2>
      <TagsEditor value={r.tags || []} all={recipeTags(recipes)} onChange={(tags) => set({ tags: tags.length ? tags : null })} hint="(opcional: «legumbres», «rápida», «horno»…)" />
      <label>Notas<textarea rows={3} value={r.notes || ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Trucos, cómo se conserva, con qué acompañarla…" /></label>
      <label>Enlace de la receta original<input type="url" value={r.source || ''} onChange={(e) => set({ source: e.target.value })} placeholder="https://…" /></label>
      <label className="row gap rec-check"><input type="checkbox" checked={!!r.fav} onChange={(e) => set({ fav: e.target.checked })} /> Favorita</label>

      {err && <p className="warn">{err}</p>}
      <div className="rec-foot">
        <button className="btn primary" onClick={save}><Icon n="check" /> Guardar</button>
        {orig && <button className="btn" onClick={() => { saveRecipe({ id: orig.id, archived: !orig.archived }); go('recetas') }}><Icon n="bookmark" /> {orig.archived ? 'Recuperar' : 'Archivar'}</button>}
        {orig && <button className="btn danger" onClick={() => setConfirmDel(true)} aria-label="Borrar la receta"><Icon n="trash" /></button>}
      </div>

      {cover && <CoverPicker title="Imagen de la receta" c={recipeCover(r)} gallery={FOOD_COVERS} autoText="La automática elige un dibujo según lo que lleva la receta."
        onPick={(v) => { set({ image: v }); if (orig) saveRecipe({ id: orig.id, image: v }) }} onClose={() => setCover(false)} />}
      {paste !== null && (
        <Modal title="Pegar ingredientes" onClose={() => setPaste(null)}>
          <p className="muted small">Uno por línea, como vengan: «200 g de arroz», «2 cebollas», «1 cucharada de pimentón», «sal».</p>
          <textarea autoFocus rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn primary block" disabled={!paste.trim()} onClick={addPasted}>Añadir</button>
        </Modal>
      )}
      {confirmDel && (
        <Modal title="Borrar la receta" onClose={() => setConfirmDel(false)}>
          <p>¿Borrar «{orig.name}»? No se puede deshacer. Si solo quieres quitarla de la lista, mejor archívala.</p>
          <div className="row gap">
            <button className="btn danger" onClick={() => { deleteRecipe(orig.id); go('recetas') }}><Icon n="trash" /> Borrar</button>
            <button className="btn" onClick={() => setConfirmDel(false)}>Cancelar</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
