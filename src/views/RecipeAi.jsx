import { useRef, useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import Icon from '../components/Icon'
import Cover from '../components/Cover'
import { aiImportRecipe, aiRecipeIdeas } from '../ai'
import { imageForAi } from '../images'
import { cleanRecipe, DEFAULT_SERVINGS, qtyText, recipeCover } from '../recipes'
import { KitchenTabs, recipeMeta } from './Recipes'

// `#/receta-ia/importar` (enlace, texto o fotos) y `#/receta-ia/proponer` (ideas nuevas)
export default function RecipeAi({ param }) {
  const mode = param === 'proponer' ? 'proponer' : 'importar'
  return (
    <div className="page rec-ai">
      <KitchenTabs on="recetas" />
      <div className="top"><button className="link rec-back" onClick={() => go('recetas')}><Icon n="back" /> Recetas</button></div>
      <div className="seg rec-ai-tabs">
        <button className={mode === 'importar' ? 'on' : ''} onClick={() => location.replace('#/receta-ia/importar')}><Icon n="download" /> Importar</button>
        <button className={mode === 'proponer' ? 'on' : ''} onClick={() => location.replace('#/receta-ia/proponer')}><Icon n="chef" /> Proponer</button>
      </div>
      {mode === 'importar' ? <ImportRecipe /> : <ProposeRecipes />}
    </div>
  )
}

function ImportRecipe() {
  const { online } = useStore()
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [notes, setNotes] = useState('')
  const [imgs, setImgs] = useState([]) // { name, img }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState(null)
  const file = useRef()
  const addImgs = async (files) => {
    setErr('')
    try {
      const out = []
      for (const f of [...files].slice(0, 8 - imgs.length)) out.push({ name: f.name, img: await imageForAi(f) })
      setImgs((l) => [...l, ...out])
    } catch (e) { setErr(e.message) }
  }
  const run = async () => {
    setBusy(true); setErr(''); setRes(null)
    try {
      const r = await aiImportRecipe({ url: url.trim() || undefined, text: text.trim() || undefined, notes: notes.trim() || undefined, images: imgs.map((x) => x.img) })
      if (!r.recipes?.length) setErr(r.message || 'No he encontrado ninguna receta ahí.')
      else setRes(r)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <>
      <p className="muted small">Pega el enlace de una web, un vídeo o una publicación, el texto de la receta o fotos (de un libro, una captura…). La IA la pasa a la app y luego puedes retocarla.</p>
      <label>Enlace<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></label>
      <label>O el texto<textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ingredientes y pasos…" /></label>
      <div className="lbl small">O fotos</div>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { addImgs(e.target.files || []); e.target.value = '' }} />
      <div className="row gap wrap rec-ai-imgs">
        {imgs.map((x, k) => (
          <span key={k} className="chip">{x.name || 'Foto ' + (k + 1)} <button className="icon" onClick={() => setImgs((l) => l.filter((_, j) => j !== k))} aria-label="Quitar la foto"><Icon n="close" /></button></span>
        ))}
        {imgs.length < 8 && <button className="btn small" onClick={() => file.current.click()}><Icon n="camera" /> {imgs.length ? 'Otra foto' : 'Hacer o elegir fotos'}</button>}
      </div>
      <label>Indicaciones (opcional)<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Solo la segunda receta, pásala a 4 raciones…" /></label>
      {!online && <p className="warn small">Necesitas conexión para usar la IA.</p>}
      <button className="btn primary block" disabled={busy || !online || (!url.trim() && !text.trim() && !imgs.length)} onClick={run}>
        <Icon n="download" /> {busy ? 'Leyendo la receta…' : 'Pasar a la app'}
      </button>
      {err && <p className="warn">{err}</p>}
      {res && <Results res={res} source={res.source || url.trim() || null} />}
    </>
  )
}

const MEALS = [['almuerzo', 'Almuerzo'], ['cena', 'Cena'], ['', 'Cualquiera']]
const TIMES = [20, 30, 45, 60, 90]

function ProposeRecipes() {
  const { online, recipes } = useStore()
  const [meal, setMeal] = useState('')
  const [minutes, setMinutes] = useState(45)
  const [servings, setServings] = useState(DEFAULT_SERVINGS)
  const [want, setWant] = useState('')
  const [have, setHave] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState(null)
  const run = async () => {
    setBusy(true); setErr('')
    try {
      const avoid = [...recipes.map((r) => r.name), ...(res?.recipes || []).map((r) => r.name)].slice(0, 120)
      setRes(await aiRecipeIdeas({ want: want.trim(), have: have.trim(), meal, minutes, servings, count: 3, avoid }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <>
      <p className="muted small">Recetas caseras y sanas, con buena proteína, para 2 personas y que sobre para otra comida.</p>
      <div className="lbl small">Para</div>
      <div className="chips">{MEALS.map(([k, t]) => <button key={k} className={'chip' + (meal === k ? ' on' : '')} onClick={() => setMeal(k)}>{t}</button>)}</div>
      <div className="lbl small">Tiempo máximo</div>
      <div className="chips">{TIMES.map((m) => <button key={m} className={'chip' + (minutes === m ? ' on' : '')} onClick={() => setMinutes(m)}>{m} min</button>)}</div>
      <div className="rec-serv">
        <Icon n="users" /><span className="grow">Raciones</span>
        <button className="icon" onClick={() => setServings(Math.max(1, servings - 1))} aria-label="Menos raciones"><Icon n="minus" /></button>
        <b>{servings}</b>
        <button className="icon" onClick={() => setServings(Math.min(12, servings + 1))} aria-label="Más raciones"><Icon n="plus" /></button>
      </div>
      <label>¿Qué te apetece? (opcional)<input value={want} onChange={(e) => setWant(e.target.value)} placeholder="Legumbres, pescado al horno, algo de cuchara…" /></label>
      <label>¿Qué tienes en casa para aprovechar? (opcional)<input value={have} onChange={(e) => setHave(e.target.value)} placeholder="Calabacín, garbanzos, huevos…" /></label>
      {!online && <p className="warn small">Necesitas conexión para usar la IA.</p>}
      <button className="btn primary block" disabled={busy || !online} onClick={run}>
        <Icon n="chef" /> {busy ? 'Pensando recetas…' : res ? 'Otras 3 ideas' : 'Proponer 3 recetas'}
      </button>
      {err && <p className="warn">{err}</p>}
      {res && <Results res={res} />}
    </>
  )
}

// Recetas devueltas por la IA: se ven enteras y se guardan una a una
function Results({ res, source }) {
  const { saveRecipe } = useStore()
  const [saved, setSaved] = useState({}) // índice → id guardado
  const save = (r, k) => {
    const row = saveRecipe(cleanRecipe({ ...r, notes: r.summary || null, source: source || null, tags: r.tags?.length ? r.tags : null }))
    setSaved((s) => ({ ...s, [k]: row.id }))
  }
  return (
    <div className="rec-results">
      {res.message && <p className="muted">{res.message}</p>}
      {(res.warnings || []).map((w, k) => <p key={k} className="warn small">{w}</p>)}
      {res.recipes.length > 1 && <button className="btn small" disabled={res.recipes.every((_, k) => saved[k])} onClick={() => res.recipes.forEach((r, k) => !saved[k] && save(r, k))}><Icon n="check" /> Guardar todas</button>}
      {res.recipes.map((r, k) => (
        <div key={k} className="card rec-prop">
          <div className="row gap">
            <Cover c={recipeCover(r)} size="thumb" />
            <div className="grow"><b>{r.name}</b><div className="small muted">{recipeMeta(r)}</div></div>
          </div>
          {r.summary && <p className="small">{r.summary}</p>}
          <details>
            <summary className="small">Ingredientes ({r.ingredients.length}) y pasos ({r.steps.length})</summary>
            <ul className="rec-ings small">{r.ingredients.map((i, j) => <li key={j}><span className="rec-q">{qtyText(i.qty, i.unit)}</span><span className="grow">{i.name}{i.note && <span className="muted">, {i.note}</span>}</span></li>)}</ul>
            <ol className="small rec-prop-steps">{r.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
          </details>
          {saved[k]
            ? <div className="row gap"><span className="ok small"><Icon n="check" /> Guardada</span><button className="btn small" onClick={() => go('receta', saved[k])}>Abrir</button></div>
            : <button className="btn small primary" onClick={() => save(r, k)}><Icon n="plus" /> Guardar en mis recetas</button>}
        </div>
      ))}
    </div>
  )
}
