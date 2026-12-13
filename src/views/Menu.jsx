import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import Icon from '../components/Icon'
import Cover from '../components/Cover'
import { Modal } from '../components/ui'
import { KitchenTabs } from './Recipes'
import { norm, qtyText, recipeCover, recipeText } from '../recipes'
import { addIngredients } from '../shopping'
import {
  DAYS, MEALS, addCook, addLeftover, addText, addWeeks, dateOf, entryAt, freeSlots, isCook, isWeek, leftoversOf, menuIngredients, mondayOf,
  moveEntry, portions, removeEntry, slotN, slotText, spare, tidy, updateEntry, usedCount, weekLabel,
} from '../menu'

const todayN = () => slotN(((new Date().getDay() + 6) % 7) + 1, 'almuerzo')

// Datos y guardado de una semana del menú
function useWeek(week) {
  const { mealPlans, saveMealPlan } = useStore()
  const row = mealPlans.find((p) => p.week === week)
  const people = row?.people ?? [...mealPlans].sort((a, b) => (a.week < b.week ? 1 : -1))[0]?.people ?? 2
  const meals = useMemo(() => tidy(row?.meals || []), [row])
  const save = (m, p = people) => saveMealPlan(week, { meals: tidy(m), people: p })
  return { meals, people, save }
}

export default function Menu({ param }) {
  const { recipes } = useStore()
  const week = isWeek(param) ? param : mondayOf()
  const thisWeek = mondayOf()
  const { meals, people, save } = useWeek(week)
  const [adding, setAdding] = useState(null) // hueco { day, meal }
  const [open, setOpen] = useState(null) // id de la comida
  const [gen, setGen] = useState(false)
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes])
  const entry = open && meals.find((m) => m.id === open)
  const cooks = meals.filter(isCook)
  const nowN = week === thisWeek ? todayN() : week < thisWeek ? 14 : -1
  const goWeek = (n) => go('menu', addWeeks(week, n))

  const cell = (day, meal) => {
    const e = entryAt(meals, day, meal)
    const label = MEALS.find((m) => m[0] === meal)[1]
    if (!e) return (
      <button key={meal} className="menu-slot empty" onClick={() => setAdding({ day, meal })}>
        <span className="menu-ml">{label}</span><span className="muted"><Icon n="plus" /> Añadir</span>
      </button>
    )
    const r = byId.get(e.recipe_id || meals.find((c) => c.id === e.from)?.recipe_id)
    const left = isCook(e) ? spare(meals, e, people) : 0
    return (
      <button key={meal} className={'menu-slot' + (e.from ? ' leftover' : e.text ? ' other' : '')} onClick={() => setOpen(e.id)}>
        <span className="menu-ml">{label}</span>
        {r && !e.from ? <Cover c={recipeCover(r)} size="thumb" /> : <span className="menu-ico"><Icon n={e.from ? 'refresh' : 'note'} /></span>}
        <span className="menu-txt">
          <b>{e.from ? `Sobras: ${e.name}` : e.text || e.name}</b>
          {isCook(e) && (
            <span className="small muted">
              {e.servings} raciones{leftoversOf(meals, e).length ? ` · sobras ${leftoversOf(meals, e).map((s) => slotText(s.day, s.meal)).join(', ')}` : ''}
              {left > 0 ? ` · da para ${left} más` : ''}{e.listed ? ' · en la lista' : ''}
            </span>
          )}
        </span>
      </button>
    )
  }

  return (
    <div className="page menu-page">
      <KitchenTabs on="menu" />
      <div className="top">
        <h1>Menú</h1>
        <button className="btn small" disabled={!cooks.length} onClick={() => setGen(true)}><Icon n="cart" /> <span className="lbl-wide">Lista de la compra</span><span className="lbl-narrow">Compra</span></button>
      </div>
      <div className="menu-nav">
        <button className="icon" onClick={() => goWeek(-1)} aria-label="Semana anterior"><Icon n="back" /></button>
        <button className="link menu-week" onClick={() => go('menu')} disabled={week === thisWeek}><b>{weekLabel(week, thisWeek)}</b></button>
        <button className="icon" onClick={() => goWeek(1)} aria-label="Semana siguiente"><Icon n="next" /></button>
      </div>
      <div className="menu-people">
        <Icon n="users" /><span className="grow">Coméis {people}</span>
        <button className="icon" disabled={people <= 1} onClick={() => save(meals, people - 1)} aria-label="Menos personas"><Icon n="minus" /></button>
        <button className="icon" disabled={people >= 8} onClick={() => save(meals, people + 1)} aria-label="Más personas"><Icon n="plus" /></button>
      </div>
      {!recipes.length && <p className="muted small">Primero guarda alguna receta en «Recetas»; también puedes apuntar otras comidas a mano.</p>}
      {DAYS.map((d, i) => {
        const day = i + 1
        const date = dateOf(week, day)
        const past = slotN(day, 'cena') < nowN
        return (
          <section key={day} className={'menu-day' + (slotN(day, 'almuerzo') === nowN ? ' today' : '') + (past ? ' past' : '')}>
            <h3>{d} <span className="muted">{date.getDate()}</span>{slotN(day, 'almuerzo') === nowN && <span className="chip small-chip">Hoy</span>}</h3>
            {MEALS.map(([m]) => cell(day, m))}
          </section>
        )
      })}
      {adding && <AddModal slot={adding} meals={meals} people={people} onClose={() => setAdding(null)} onSave={(m) => { save(m); setAdding(null) }} />}
      {entry && (
        <EntryModal e={entry} meals={meals} people={people} recipe={byId.get(entry.recipe_id || meals.find((c) => c.id === entry.from)?.recipe_id)}
          onClose={() => setOpen(null)} onSave={save}
          onChange={() => { setOpen(null); setAdding({ day: entry.day, meal: entry.meal }) }} />
      )}
      {gen && <ShopModal week={week} meals={meals} nowN={nowN} onClose={() => setGen(false)} onSave={save} />}
    </div>
  )
}

// Recetas para elegir: las más usadas en los menús, luego favoritas y por nombre
function useRecipeChoices(q) {
  const { recipes, mealPlans } = useStore()
  const used = useMemo(() => usedCount(mealPlans), [mealPlans])
  const nq = norm(q)
  return recipes.filter((r) => !r.archived && (!nq || recipeText(r).includes(nq)))
    .sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || b.fav - a.fav || a.name.localeCompare(b.name, 'es'))
}

function AddModal({ slot, meals, people, onSave, onClose }) {
  const [q, setQ] = useState('')
  const [recipe, setRecipe] = useState(null)
  const [text, setText] = useState('')
  const list = useRecipeChoices(q)
  const n = slotN(slot.day, slot.meal)
  // Sobras que aún no tienen sitio, de comidas anteriores de la semana
  const lefts = meals.filter((c) => isCook(c) && slotN(c.day, c.meal) < n && spare(meals, c, people) > 0)
  const title = slotText(slot.day, slot.meal, true)
  if (recipe) return (
    <Modal title={title} onClose={onClose}>
      <CookStep recipe={recipe} slot={slot} meals={meals} people={people} onBack={() => setRecipe(null)} onDone={onSave} />
    </Modal>
  )
  return (
    <Modal title={title} onClose={onClose}>
      {lefts.length > 0 && (
        <div className="col gap">
          <h3 className="menu-h">Sobras</h3>
          {lefts.map((c) => (
            <button key={c.id} className="btn menu-pick" onClick={() => onSave(addLeftover(meals, c, slot))}>
              <Icon n="refresh" /><span className="grow">{c.name}</span><span className="small muted">del {slotText(c.day, c.meal)}</span>
            </button>
          ))}
        </div>
      )}
      <h3 className="menu-h">Cocinar una receta</h3>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar receta o ingrediente…" />
      <div className="menu-recs">
        {list.map((r) => (
          <button key={r.id} className="menu-rec" onClick={() => setRecipe(r)}>
            <Cover c={recipeCover(r)} size="thumb" /><span className="grow"><b>{r.name}</b><span className="small muted">{r.minutes ? `${r.minutes} min · ` : ''}{r.servings} raciones</span></span>
            {r.fav && <Icon n="star" className="muted" />}
          </button>
        ))}
        {!list.length && <p className="muted small">{q ? 'Ninguna receta coincide.' : 'Aún no tienes recetas.'}</p>}
      </div>
      <h3 className="menu-h">Otra cosa</h3>
      <div className="chips">
        {['Comer fuera', 'Libre', 'Bocadillo', 'Cena ligera'].map((t) => <button key={t} className="chip" onClick={() => onSave(addText(meals, slot, t))}>{t}</button>)}
      </div>
      <form className="row gap menu-other" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSave(addText(meals, slot, text)) }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe lo que sea" maxLength={80} />
        <button className="btn" disabled={!text.trim()}><Icon n="check" /> Poner</button>
      </form>
    </Modal>
  )
}

// Raciones que se cocinan y en qué comidas se toman las sobras
function CookStep({ recipe, slot, meals, people, onBack, onDone }) {
  const [servings, setServings] = useState(recipe.servings || 4)
  const free = freeSlots(meals, slotN(slot.day, slot.meal))
  const p = portions(servings, people)
  const [sel, setSel] = useState(() => free.slice(0, portions(recipe.servings || 4, people) - 1))
  const has = (s) => sel.some((x) => x.day === s.day && x.meal === s.meal)
  const toggle = (s) => setSel((l) => (has(s) ? l.filter((x) => !(x.day === s.day && x.meal === s.meal)) : l.length < p - 1 ? [...l, s] : l))
  const setN = (n) => { setServings(n); const max = portions(n, people) - 1; setSel((l) => (l.length > max ? l.slice(0, max) : l.length < max ? [...l, ...free.filter((s) => !l.some((x) => x.day === s.day && x.meal === s.meal)).slice(0, max - l.length)] : l)) }
  return (
    <div className="col gap">
      <div className="row gap menu-cook-h"><Cover c={recipeCover(recipe)} size="thumb" /><b className="grow">{recipe.name}</b></div>
      <div className="rec-serv">
        <Icon n="users" /><span className="grow">Raciones <span className="muted small">(para {people}: {p === 1 ? 'una comida' : `${p} comidas`})</span></span>
        <button className="icon" onClick={() => setN(Math.max(1, servings - 1))} aria-label="Menos raciones"><Icon n="minus" /></button>
        <b>{servings}</b>
        <button className="icon" onClick={() => setN(Math.min(20, servings + 1))} aria-label="Más raciones"><Icon n="plus" /></button>
      </div>
      {p > 1 && (
        <div>
          <p className="small">¿Cuándo os coméis las sobras? <span className="muted">({sel.length} de {p - 1})</span></p>
          {free.length ? (
            <div className="chips slot-chips">
              {free.slice(0, 8).map((s) => <button key={slotN(s.day, s.meal)} className={'chip' + (has(s) ? ' on' : '')} onClick={() => toggle(s)}>{slotText(s.day, s.meal)}</button>)}
            </div>
          ) : <p className="muted small">No quedan huecos libres esta semana; las sobras podrás colocarlas luego.</p>}
        </div>
      )}
      <div className="row gap wrap">
        {onBack && <button className="btn" onClick={onBack}><Icon n="back" /> Otra</button>}
        <button className="btn primary grow" onClick={() => onDone(addCook(meals, { ...slot, recipe, servings, leftovers: sel }))}><Icon n="check" /> Añadir al menú</button>
      </div>
    </div>
  )
}

function EntryModal({ e, meals, people, recipe, onSave, onClose, onChange }) {
  const [moving, setMoving] = useState(false)
  const cook = isCook(e) ? e : e.from ? meals.find((c) => c.id === e.from) : null
  const lefts = isCook(e) ? leftoversOf(meals, e) : []
  const sp = isCook(e) ? spare(meals, e, people) : 0
  const free = isCook(e) ? freeSlots(meals, slotN(e.day, e.meal)) : []
  return (
    <Modal title={slotText(e.day, e.meal, true)} onClose={onClose}>
      <div className="col gap">
        <div className="row gap menu-cook-h">
          {recipe && <Cover c={recipeCover(recipe)} size="thumb" />}
          <span className="grow"><b>{e.from ? `Sobras: ${e.name}` : e.text || e.name}</b>
            {e.from && cook && <span className="small muted"><br />Cocinado el {slotText(cook.day, cook.meal)}</span>}
            {isCook(e) && !recipe && <span className="small muted"><br />La receta ya no existe</span>}</span>
        </div>
        {recipe && <button className="btn" onClick={() => { onClose(); go('receta', recipe.id) }}><Icon n="book" /> Ver la receta</button>}
        {isCook(e) && (
          <>
            <div className="rec-serv">
              <Icon n="users" /><span className="grow">Raciones <span className="muted small">(para {people}: {portions(e.servings, people)} {portions(e.servings, people) === 1 ? 'comida' : 'comidas'})</span></span>
              <button className="icon" onClick={() => onSave(updateEntry(meals, e.id, { servings: Math.max(1, e.servings - 1) }))} aria-label="Menos raciones"><Icon n="minus" /></button>
              <b>{e.servings}</b>
              <button className="icon" onClick={() => onSave(updateEntry(meals, e.id, { servings: Math.min(20, e.servings + 1) }))} aria-label="Más raciones"><Icon n="plus" /></button>
            </div>
            {sp < 0 && <p className="warn small"><Icon n="warn" /> Con {e.servings} raciones no hay para todas las sobras que has puesto.</p>}
            {lefts.length > 0 && (
              <div className="col">
                <p className="small">Sobras</p>
                {lefts.map((s) => (
                  <div key={s.id} className="row gap menu-left-row">
                    <Icon n="refresh" /><span className="grow">{slotText(s.day, s.meal, true)}</span>
                    <button className="icon" onClick={() => onSave(removeEntry(meals, s.id))} aria-label="Quitar estas sobras"><Icon n="trash" /></button>
                  </div>
                ))}
              </div>
            )}
            {sp > 0 && free.length > 0 && (
              <div>
                <p className="small">Da para {sp === 1 ? 'una comida más' : `${sp} comidas más`}: ¿cuándo?</p>
                <div className="chips slot-chips">
                  {free.slice(0, 8).map((s) => <button key={slotN(s.day, s.meal)} className="chip" onClick={() => onSave(addLeftover(meals, e, s))}>{slotText(s.day, s.meal)}</button>)}
                </div>
              </div>
            )}
          </>
        )}
        <div className="row gap wrap">
          <button className="btn small" onClick={() => setMoving((v) => !v)}><Icon n="swap" /> Mover</button>
          <button className="btn small" onClick={onChange}><Icon n="refresh" /> Cambiar</button>
          <button className="btn small danger" onClick={() => { onSave(removeEntry(meals, e.id)); onClose() }}><Icon n="trash" /> Quitar{lefts.length ? ' (y sus sobras)' : ''}</button>
        </div>
        {moving && (
          <div className="menu-move">
            <p className="small muted">Elige dónde. Si está ocupado, se intercambian.</p>
            {DAYS.map((d, i) => (
              <div key={d} className="menu-move-row">
                <span className="small">{d}</span>
                {MEALS.map(([m, l]) => {
                  const o = entryAt(meals, i + 1, m)
                  const here = o?.id === e.id
                  return (
                    <button key={m} className={'chip' + (here ? ' on' : '')} disabled={here} onClick={() => { onSave(moveEntry(meals, e.id, { day: i + 1, meal: m })); onClose() }}>
                      {l}{o && !here ? <span className="muted"> · {o.from ? 'sobras' : (o.text || o.name).slice(0, 14)}</span> : ''}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

// Lista de la compra de la semana: comidas a cocinar y sus ingredientes sumados
function ShopModal({ week, meals, nowN, onSave, onClose }) {
  const { recipes, shopping, saveList } = useStore()
  const cooks = meals.filter(isCook).sort((a, b) => slotN(a.day, a.meal) - slotN(b.day, b.meal))
  const [ids, setIds] = useState(() => new Set(cooks.filter((c) => !c.listed && slotN(c.day, c.meal) >= Math.min(nowN, 13)).map((c) => c.id)))
  const [flip, setFlip] = useState(() => new Set()) // ingredientes cambiados a mano (los de despensa empiezan desmarcados)
  const [listId, setListId] = useState(shopping[0]?.id || '')
  const [done, setDone] = useState(null)
  const ings = useMemo(() => menuIngredients(meals, recipes, ids, week), [meals, recipes, ids, week])
  const on = (g) => g.pantry === flip.has(g.key)
  const chosen = ings.filter(on)
  const tog = (set, k) => set((s) => { const x = new Set(s); x.has(k) ? x.delete(k) : x.add(k); return x })
  const add = () => {
    const list = shopping.find((l) => l.id === listId)
    const base = list || { name: 'Compra', items: [] }
    const res = addIngredients(base, chosen.map((g) => ({ name: g.name, qty: g.qty, unit: g.unit, from: g.from, by: g.by })))
    const row = saveList({ id: list?.id, name: base.name, items: res.list.items })
    onSave(meals.map((m) => (ids.has(m.id) ? { ...m, listed: true } : m)))
    setDone({ id: row.id, name: row.name, count: res.added })
  }
  if (done) return (
    <Modal title="Añadido a la lista" onClose={onClose}>
      <p><Icon n="check" className="ok" /> {done.count === 1 ? '1 producto añadido' : `${done.count} productos añadidos`} a «{done.name}». Si ya estaban, se suman las cantidades.</p>
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => go('compra', done.id)}><Icon n="cart" /> Ver la lista</button>
        <button className="btn" onClick={onClose}>Volver al menú</button>
      </div>
    </Modal>
  )
  return (
    <Modal title={`Compra: ${weekLabel(week).toLowerCase()}`} onClose={onClose}>
      <h3 className="menu-h">Qué vas a cocinar</h3>
      <div className="rec-pick">
        {cooks.map((c) => (
          <label key={c.id} className="rec-pick-row">
            <input type="checkbox" checked={ids.has(c.id)} onChange={() => tog(setIds, c.id)} />
            <span className="grow">{c.name}<span className="muted small"> · {slotText(c.day, c.meal)} · {c.servings} rac.{c.listed ? ' · ya en la lista' : ''}</span></span>
          </label>
        ))}
      </div>
      {ings.length > 0 && (
        <>
          <h3 className="menu-h">Ingredientes</h3>
          <p className="muted small">Sumados para las raciones de cada comida. Los básicos de despensa van desmarcados.</p>
          <div className="rec-pick">
            {ings.map((g) => (
              <label key={g.key} className="rec-pick-row">
                <input type="checkbox" checked={on(g)} onChange={() => tog(setFlip, g.key)} />
                <span className="grow">{g.name}{g.pantry && <span className="muted small"> · despensa</span>}{g.from.length > 1 && <span className="muted small"> · {g.from.length} recetas</span>}</span>
                <span className="muted small">{qtyText(g.qty, g.unit)}</span>
              </label>
            ))}
          </div>
        </>
      )}
      {shopping.length > 1 && <label>Lista<select value={listId} onChange={(e) => setListId(e.target.value)}>{shopping.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
      {!shopping.length && <p className="muted small">Se creará la lista «Compra».</p>}
      <button className="btn primary block" disabled={!chosen.length} onClick={add}><Icon n="cart" /> Añadir {chosen.length} {chosen.length === 1 ? 'producto' : 'productos'}</button>
    </Modal>
  )
}

// Desde una receta: elegir semana y hueco, y luego raciones y sobras
export function AddToMenuModal({ recipe, onClose }) {
  const thisWeek = mondayOf()
  const [week, setWeek] = useState(thisWeek)
  const [slot, setSlot] = useState(null)
  const { meals, people, save } = useWeek(week)
  const [saved, setSaved] = useState(false)
  const free = freeSlots(meals, week === thisWeek ? todayN() - 1 : -1)
  if (saved) return (
    <Modal title="En el menú" onClose={onClose}>
      <p><Icon n="check" className="ok" /> «{recipe.name}» está en el menú: {slotText(slot.day, slot.meal, true).toLowerCase()} ({weekLabel(week, thisWeek).toLowerCase()}).</p>
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => go('menu', week === thisWeek ? undefined : week)}><Icon n="calendar" /> Ver el menú</button>
        <button className="btn" onClick={onClose}>Seguir en la receta</button>
      </div>
    </Modal>
  )
  return (
    <Modal title="Añadir al menú" onClose={onClose}>
      {slot ? (
        <CookStep recipe={recipe} slot={slot} meals={meals} people={people} onBack={() => setSlot(null)} onDone={(m) => { save(m); setSaved(true) }} />
      ) : (
        <div className="col gap">
          <div className="seg menu-weeks">
            {[thisWeek, addWeeks(thisWeek, 1)].map((w, i) => <button key={w} className={week === w ? 'on' : ''} onClick={() => setWeek(w)}>{i ? 'La que viene' : 'Esta semana'}</button>)}
          </div>
          <p className="small">¿Cuándo la cocinas?</p>
          {free.length ? (
            <div className="chips slot-chips">
              {free.map((s) => <button key={slotN(s.day, s.meal)} className="chip" onClick={() => setSlot(s)}>{slotText(s.day, s.meal)}</button>)}
            </div>
          ) : <p className="muted small">No quedan huecos libres esa semana.</p>}
        </div>
      )}
    </Modal>
  )
}
