import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import Icon from '../components/Icon'
import Cover from '../components/Cover'
import { Modal } from '../components/ui'
import { useAwake } from '../components/useAwake'
import { norm, qtyText, recipeCover, recipeTags, recipeText, scaleQty } from '../recipes'
import { addIngredients } from '../shopping'
import { AddToMenuModal } from './Menu'

const LAST_TAB = 'gym:kitchenTab'
// Pestañas de la sección Cocina (Menú / Recetas / Lista de la compra); `#/cocina` abre la última usada
export function KitchenTabs({ on }) {
  useEffect(() => { try { localStorage.setItem(LAST_TAB, on) } catch { /* nada */ } }, [on])
  return (
    <div className="seg kitchen-tabs">
      <button className={on === 'menu' ? 'on' : ''} onClick={() => go('menu')}><Icon n="calendar" /> Menú</button>
      <button className={on === 'recetas' ? 'on' : ''} onClick={() => go('recetas')}><Icon n="utensils" /> Recetas</button>
      <button className={on === 'compra' ? 'on' : ''} onClick={() => go('compra')}><Icon n="cart" /> <span className="lbl-wide">Lista de la compra</span><span className="lbl-narrow">Compra</span></button>
    </div>
  )
}
export function GoKitchen() {
  useEffect(() => { let t = 'menu'; try { t = localStorage.getItem(LAST_TAB) || t } catch { /* nada */ } location.replace('#/' + (['compra', 'recetas'].includes(t) ? t : 'menu')) }, [])
  return null
}

export const recipeMeta = (r) => [r.minutes ? `${r.minutes} min` : null, `${r.servings} ${r.servings === 1 ? 'ración' : 'raciones'}`].filter(Boolean).join(' · ')

export default function Recipes() {
  const { recipes, saveRecipe } = useStore()
  const [q, setQ] = useState('')
  const [tag, setTag] = useState(null) // null | 'fav' | etiqueta
  const [adding, setAdding] = useState(false)
  const [showArch, setShowArch] = useState(false)
  const tags = useMemo(() => recipeTags(recipes.filter((r) => !r.archived)), [recipes])
  const nq = norm(q)
  const match = (r) => (!nq || recipeText(r).includes(nq)) && (!tag || (tag === 'fav' ? r.fav : (r.tags || []).includes(tag)))
  const sorted = [...recipes].sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name, 'es'))
  const live = sorted.filter((r) => !r.archived && match(r))
  const arch = sorted.filter((r) => r.archived)

  const card = (r) => (
    <div key={r.id} className="rec-card">
      <button className="rec-card-main" onClick={() => go('receta', r.id)}>
        <Cover c={recipeCover(r)} size="card" />
        <span className="rec-card-body"><b>{r.name}</b><span className="small muted">{recipeMeta(r)}</span></span>
      </button>
      <button className={'icon rec-fav' + (r.fav ? ' on' : '')} onClick={() => saveRecipe({ id: r.id, fav: !r.fav })} aria-label={r.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}><Icon n="star" /></button>
    </div>
  )

  return (
    <div className="page rec-home">
      <KitchenTabs on="recetas" />
      <div className="top">
        <h1>Recetas</h1>
        <button className="btn small primary" onClick={() => setAdding(true)}><Icon n="plus" /> Nueva</button>
      </div>
      {recipes.length > 0 && (
        <>
          <input className="rec-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, ingrediente o etiqueta…" />
          {(tags.length > 0 || recipes.some((r) => r.fav)) && (
            <div className="chips rec-chips">
              <button className={'chip' + (tag === 'fav' ? ' on' : '')} onClick={() => setTag(tag === 'fav' ? null : 'fav')}><Icon n="star" /> Favoritas</button>
              {tags.map((t) => <button key={t} className={'chip' + (tag === t ? ' on' : '')} onClick={() => setTag(tag === t ? null : t)}>{t}</button>)}
            </div>
          )}
        </>
      )}
      {!recipes.length && (
        <div className="card rec-empty">
          <p>Aquí guardarás tus recetas sanas para planificar el menú y sacar la lista de la compra.</p>
          <NewOptions onClose={() => {}} />
        </div>
      )}
      {recipes.length > 0 && !live.length && <p className="muted">No hay recetas con ese filtro.</p>}
      <div className="rec-grid">{live.map(card)}</div>
      {arch.length > 0 && (
        <div className="rec-arch">
          <button className="link" onClick={() => setShowArch((v) => !v)}><Icon n={showArch ? 'down' : 'right'} /> Archivadas ({arch.length})</button>
          {showArch && <div className="rec-grid">{arch.map(card)}</div>}
        </div>
      )}
      {adding && <Modal title="Nueva receta" onClose={() => setAdding(false)}><NewOptions onClose={() => setAdding(false)} /></Modal>}
    </div>
  )
}

function NewOptions({ onClose }) {
  const opt = (icon, title, text, to) => (
    <button className="btn rec-new-opt" onClick={() => { onClose(); location.hash = to }}>
      <Icon n={icon} /><span><b>{title}</b><span className="small muted">{text}</span></span>
    </button>
  )
  return (
    <div className="col gap">
      {opt('download', 'Importar', 'De un enlace, un texto o fotos (libro, captura…). La IA la pasa a la app.', '#/receta-ia/importar')}
      {opt('chef', 'Proponer con IA', 'Recetas sanas para 2 con sobras, según lo que te apetezca y el tiempo que tengas.', '#/receta-ia/proponer')}
      {opt('edit', 'Escribirla', 'Desde cero; puedes pegar los ingredientes de golpe.', '#/receta-editar/nueva')}
    </div>
  )
}

// Ficha de una receta: raciones (escala las cantidades), ingredientes, pasos y «a la lista de la compra»
export function RecipeView({ param }) {
  const { recipes, saveRecipe } = useStore()
  const r = recipes.find((x) => x.id === param)
  const [n, setN] = useState(() => r?.servings || 4)
  const [done, setDone] = useState(() => new Set())
  const [toList, setToList] = useState(false)
  const [toMenu, setToMenu] = useState(false)
  const awake = useAwake('gym:cookAwake')
  useEffect(() => { if (!r) location.replace('#/recetas') }, [r])
  if (!r) return null
  const toggleStep = (i) => setDone((s) => { const x = new Set(s); x.has(i) ? x.delete(i) : x.add(i); return x })
  return (
    <div className="page rec-page">
      <div className="top">
        <button className="link rec-back" onClick={() => go('recetas')}><Icon n="back" /> Recetas</button>
        <div className="row gap">
          <button className={'icon rec-fav' + (r.fav ? ' on' : '')} onClick={() => saveRecipe({ id: r.id, fav: !r.fav })} aria-label={r.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}><Icon n="star" /></button>
          <button className="btn small" onClick={() => go('receta-editar', r.id)}><Icon n="edit" /> Editar</button>
        </div>
      </div>
      <Cover c={recipeCover(r)} size="hero" />
      <h1 className="rec-title">{r.name}</h1>
      <div className="rec-sub">
        {r.minutes && <span className="muted"><Icon n="clock" /> {r.minutes} min</span>}
        {(r.tags || []).map((t) => <span key={t} className="chip small-chip">{t}</span>)}
        {r.archived && <span className="chip small-chip">archivada</span>}
      </div>

      <div className="rec-serv">
        <Icon n="users" /><span className="grow">Raciones{n !== r.servings && <span className="muted small"> (la receta es para {r.servings})</span>}</span>
        <button className="icon" onClick={() => setN(Math.max(1, n - 1))} aria-label="Menos raciones"><Icon n="minus" /></button>
        <b>{n}</b>
        <button className="icon" onClick={() => setN(Math.min(20, n + 1))} aria-label="Más raciones"><Icon n="plus" /></button>
      </div>

      <h2>Ingredientes</h2>
      {r.ingredients.length ? (
        <ul className="rec-ings">
          {r.ingredients.map((i) => (
            <li key={i.id}>
              <span className="rec-q">{qtyText(scaleQty(i.qty, r.servings, n), i.unit)}</span>
              <span className="grow">{i.name}{i.note && <span className="muted">, {i.note}</span>}</span>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Sin ingredientes.</p>}
      <div className="rec-acts">
        <button className="btn" onClick={() => setToMenu(true)}><Icon n="calendar" /> Al menú</button>
        {r.ingredients.length > 0 && <button className="btn" onClick={() => setToList(true)}><Icon n="cart" /> A la compra</button>}
      </div>

      <div className="rec-steps-h">
        <h2>Preparación</h2>
        {r.steps.length > 0 && (
          <button className={'chip' + (awake.on ? ' on' : '')} onClick={() => (awake.on ? awake.off() : awake.start(90))}>
            <Icon n="mobile" /> {awake.on ? 'Pantalla encendida' : 'Mantener pantalla encendida'}
          </button>
        )}
      </div>
      {awake.error && <p className="warn small">{awake.error}</p>}
      {r.steps.length ? (
        <ol className="rec-steps">
          {r.steps.map((s, i) => (
            <li key={i} className={done.has(i) ? 'done' : ''}>
              <button onClick={() => toggleStep(i)}><span className="rec-step-n">{done.has(i) ? <Icon n="check" /> : i + 1}</span><span className="grow">{s}</span></button>
            </li>
          ))}
        </ol>
      ) : <p className="muted">Sin pasos.</p>}
      {r.steps.length > 1 && <p className="muted small">Toca un paso para marcarlo como hecho.</p>}

      {r.notes && <><h2>Notas</h2><p className="rec-notes">{r.notes}</p></>}
      {r.source && <p className="small"><Icon n="link" /> <a href={r.source} target="_blank" rel="noreferrer">Receta original</a></p>}
      <div className="rec-foot">
        <button className="btn small" onClick={() => saveRecipe({ id: r.id, archived: !r.archived })}><Icon n="bookmark" /> {r.archived ? 'Recuperar' : 'Archivar'}</button>
        <button className="btn small" onClick={() => { const c = saveRecipe({ ...r, id: undefined, name: r.name + ' (copia)', image: r.image?.startsWith('cover:') ? r.image : null, fav: false, archived: false, created_at: undefined }); go('receta-editar', c.id) }}><Icon n="copy" /> Duplicar</button>
      </div>
      {toList && <ToListModal r={r} n={n} onClose={() => setToList(false)} />}
      {toMenu && <AddToMenuModal recipe={r} onClose={() => setToMenu(false)} />}
    </div>
  )
}

// Elegir qué ingredientes van a la lista (los de despensa, desmarcados) y a qué lista
function ToListModal({ r, n, onClose }) {
  const { shopping, saveList } = useStore()
  const [listId, setListId] = useState(shopping[0]?.id || '')
  const [pick, setPick] = useState(() => new Set(r.ingredients.filter((i) => !i.pantry).map((i) => i.id)))
  const [done, setDone] = useState(null)
  const list = shopping.find((l) => l.id === listId)
  const add = () => {
    const ings = r.ingredients.filter((i) => pick.has(i.id)).map((i) => ({ name: i.name, qty: scaleQty(i.qty, r.servings, n), unit: i.unit, from: r.name }))
    const base = list || { name: 'Compra', items: [] }
    const res = addIngredients(base, ings)
    const row = saveList({ id: list?.id, name: base.name, items: res.list.items })
    setDone({ id: row.id, name: row.name, count: res.added })
  }
  if (done) return (
    <Modal title="Añadido a la lista" onClose={onClose}>
      <p><Icon n="check" className="ok" /> {done.count === 1 ? '1 producto añadido' : `${done.count} productos añadidos`} a «{done.name}». Si ya estaban, se suman las cantidades.</p>
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => go('compra', done.id)}><Icon n="cart" /> Ver la lista</button>
        <button className="btn" onClick={onClose}>Seguir en la receta</button>
      </div>
    </Modal>
  )
  return (
    <Modal title="Añadir a la lista de la compra" onClose={onClose}>
      {shopping.length > 1 && (
        <label>Lista<select value={listId} onChange={(e) => setListId(e.target.value)}>{shopping.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      )}
      {!shopping.length && <p className="muted small">Se creará la lista «Compra».</p>}
      <p className="muted small">Para {n} {n === 1 ? 'ración' : 'raciones'}. Los básicos de despensa van desmarcados.</p>
      <div className="rec-pick">
        {r.ingredients.map((i) => (
          <label key={i.id} className="rec-pick-row">
            <input type="checkbox" checked={pick.has(i.id)} onChange={() => setPick((s) => { const x = new Set(s); x.has(i.id) ? x.delete(i.id) : x.add(i.id); return x })} />
            <span className="grow">{i.name}{i.pantry && <span className="muted small"> · despensa</span>}</span>
            <span className="muted small">{qtyText(scaleQty(i.qty, r.servings, n), i.unit)}</span>
          </label>
        ))}
      </div>
      <button className="btn primary block" disabled={!pick.size} onClick={add}><Icon n="cart" /> Añadir {pick.size} {pick.size === 1 ? 'producto' : 'productos'}</button>
    </Modal>
  )
}
