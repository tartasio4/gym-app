import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import Icon from '../components/Icon'
import { useAwake } from '../components/useAwake'
import { KitchenTabs } from './Recipes'
import { addItems, cleanName, hasRecipes, listStatus, listText, recipeGroups, removeDone, removeItem, renameItem, setDone, setGot, uncheckAll, LIM } from '../shopping'

const VIEW = 'gym:shopView'

// Lista de la compra: `#/compra` (todas las listas) y `#/compra/<id>` (una lista a pantalla completa, «modo supermercado»)
export default function Shopping({ param }) {
  const { shopping } = useStore()
  const list = param ? shopping.find((l) => l.id === param) : null
  useEffect(() => { if (param && !list) location.replace('#/compra') }, [param, list])
  return list ? <ListView key={list.id} l={list} /> : <Lists />
}

function Lists() {
  const { shopping, saveList } = useStore()
  const [name, setName] = useState(() => (shopping.length ? null : 'Compra'))
  const create = (e) => {
    e.preventDefault()
    const n = cleanName(name)
    if (!n) return
    const row = saveList({ name: n, items: [] })
    setName(null)
    go('compra', row.id)
  }
  return (
    <div className="page shop-home">
      <KitchenTabs on="compra" />
      <div className="top">
        <h1>Lista de la compra</h1>
        {name === null && <button className="btn small" onClick={() => setName('')}><Icon n="plus" /> Nueva lista</button>}
      </div>
      {name !== null && (
        <form className="shop-new" onSubmit={create}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre (Compra, Mercadona, Frutería…)" maxLength={LIM.list} enterKeyHint="done" />
          <div className="row gap">
            <button className="btn primary" disabled={!name.trim()}>Crear</button>
            {shopping.length > 0 && <button type="button" className="link" onClick={() => setName(null)}>Cancelar</button>}
          </div>
        </form>
      )}
      {!shopping.length && name === null && <p className="muted">Aún no tienes listas.</p>}
      <div className="list">
        {shopping.map((l) => (
          <button key={l.id} className="item shop-card" onClick={() => go('compra', l.id)}>
            <span className="shop-card-ico"><Icon n="cart" /></span>
            <span className="grow">
              <b>{l.name}</b>
              <span className={'small ' + (l.items.length && l.items.every((i) => i.done) ? 'ok' : 'muted')}>{listStatus(l)}</span>
            </span>
            <Icon n="next" className="muted" />
          </button>
        ))}
      </div>
    </div>
  )
}

function ListView({ l }) {
  const { saveList, deleteList, online, pending } = useStore()
  const [text, setText] = useState('')
  const [showCart, setShowCart] = useState(false)
  const [menu, setMenu] = useState(null) // null | 'main' | 'awake' | 'delete'
  const [renaming, setRenaming] = useState(null)
  const [editing, setEditing] = useState(null) // { id, text }
  const [note, setNote] = useState(null) // { text, undo? }
  const [view, setView] = useState(null) // parte visible con el teclado abierto (iPhone)
  const awake = useAwake('gym:shopAwake')
  const [mode, setMode] = useState(() => localStorage.getItem(VIEW) || 'todo') // 'todo' | 'receta'
  const [only, setOnly] = useState(null) // «Solo esta receta»: su nombre (null = Otros)
  const [fold, setFold] = useState(() => ({})) // secciones plegadas o abiertas a mano
  const byRecipe = hasRecipes(l) && mode === 'receta'
  const setView2 = (m) => { setMode(m); localStorage.setItem(VIEW, m); setOnly(null) }
  const box = useRef(null)
  const end = useRef(null)
  const toBottom = useRef(false)
  const noteTimer = useRef()

  const left = l.items.filter((i) => !i.done)
  const cart = l.items.filter((i) => i.done)
  const save = (next) => saveList({ id: l.id, items: next.items, name: next.name })
  const flash = (text, undoItems) => {
    clearTimeout(noteTimer.current)
    setNote({ text, undo: undoItems })
    noteTimer.current = setTimeout(() => setNote(null), 5000)
  }
  useEffect(() => () => clearTimeout(noteTimer.current), [])
  // Deshacer: vuelve lo de antes, sin perder lo añadido mientras tanto
  const undo = () => {
    const prev = note?.undo
    if (!prev) return
    const ids = new Set(prev.map((i) => i.id))
    save({ items: [...prev, ...l.items.filter((i) => !ids.has(i.id))] })
    setNote(null)
  }

  // Con la lista abierta la página de detrás no se mueve
  useEffect(() => {
    document.body.classList.add('noscroll')
    return () => document.body.classList.remove('noscroll')
  }, [])
  // Con el teclado abierto la pantalla visible se encoge: la lista se ajusta y la caja queda pegada al teclado
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => setView(Math.abs(vv.height - window.innerHeight) < 2 && vv.offsetTop === 0 ? null : { top: vv.offsetTop, h: vv.height })
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) }
  }, [])
  // Lo último que se añade queda a la vista
  useEffect(() => {
    if (!toBottom.current) return
    toBottom.current = false
    end.current?.scrollIntoView({ block: 'end' })
  }, [left.length])

  const add = (lines) => {
    box.current?.focus() // el teclado sigue abierto para el siguiente producto
    const r = addItems(l, lines)
    setText('')
    if (r.added) { toBottom.current = true; save(r.list) }
    if (r.already.length) flash(r.already.length === 1 ? `«${r.already[0]}» ya está en la lista` : `Ya estaban en la lista: ${r.already.join(', ')}`)
  }
  const toggle = (i) => save(setDone(l, i.id, !i.done))
  const remove = (i) => { save(removeItem(l, i.id)); flash(`Quitado: ${i.name}`, l.items) }
  const saveEdit = (i) => {
    const e = editing
    setEditing(null)
    if (e?.id === i.id && e.text.trim() && e.text.trim() !== i.name) save(renameItem(l, i.id, e.text))
  }
  const rename = (e) => {
    e?.preventDefault()
    const n = cleanName(renaming)
    setRenaming(null)
    if (n && n !== l.name) saveList({ id: l.id, name: n })
  }
  const send = async () => {
    setMenu(null)
    const t = listText(l)
    try {
      if (navigator.share) { await navigator.share({ title: l.name, text: t }); return }
      await navigator.clipboard.writeText(t); flash('Lista copiada')
    } catch { /* cancelado */ }
  }
  const opt = (label, icon, f, danger) => (
    <button className={'shop-opt' + (danger ? ' danger' : '')} onClick={f}><Icon n={icon} /> {label}</button>
  )

  const row = (i) => (
    <div key={i.id} className={'shop-row' + (i.done ? ' done' : '')}>
      <button className="shop-check" onClick={() => toggle(i)} aria-label={(i.done ? 'Desmarcar: ' : 'Marcar: ') + i.name}>
        <span className="shop-box">{i.done && <Icon n="check" />}</span>
      </button>
      {editing?.id === i.id ? (
        <form className="grow" onSubmit={(e) => { e.preventDefault(); saveEdit(i) }}>
          <input autoFocus className="shop-edit" value={editing.text} maxLength={LIM.item} enterKeyHint="done"
            onChange={(e) => setEditing({ id: i.id, text: e.target.value })} onBlur={() => saveEdit(i)} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} />
        </form>
      ) : (
        <button className="shop-name" onClick={() => setEditing({ id: i.id, text: i.name })} aria-label={'Corregir: ' + i.name}>{i.name}</button>
      )}
      <button className="icon shop-del" onClick={() => remove(i)} aria-label={'Quitar de la lista: ' + i.name}><Icon n="close" /></button>
    </div>
  )

  return (
    <div className="shop" role="dialog" aria-label={'Lista: ' + l.name} style={view ? { top: view.top, height: view.h, bottom: 'auto' } : undefined}>
      <header className="shop-head">
        <button className="link shop-back" onClick={() => go('compra')}><Icon n="back" /> Listas</button>
        <div className="shop-title">
          {renaming === null ? <b>{l.name}</b> : (
            <form onSubmit={rename}><input autoFocus value={renaming} maxLength={LIM.list} onChange={(e) => setRenaming(e.target.value)} onBlur={rename} enterKeyHint="done" /></form>
          )}
          <span className="small muted">{cart.length} de {l.items.length} en el carro</span>
        </div>
        <button className="icon shop-more" onClick={() => setMenu(menu ? null : 'main')} aria-label="Más opciones" aria-expanded={!!menu}><Icon n="dots" /></button>
      </header>
      {menu && (
        <>
          <div className="shop-menu-bg" onClick={() => setMenu(null)} />
          <div className="shop-menu">
            {menu === 'delete' ? (
              <>
                <p className="muted small">¿Borrar la lista «{l.name}» con todos sus productos?</p>
                {opt('Sí, borrarla', 'trash', () => { setMenu(null); deleteList(l.id); go('compra') }, true)}
                {opt('No', 'back', () => setMenu('main'))}
              </>
            ) : menu === 'awake' ? (
              <>
                <p className="muted small">Mantener la pantalla encendida durante:</p>
                {[['15 minutos', 15], ['30 minutos', 30], ['1 hora', 60], ['Hasta que la apague', null]].map(([t, m]) => (
                  <div key={t}>{opt(t, 'stopwatch', () => { setMenu(null); awake.start(m) })}</div>
                ))}
                {opt('Cancelar', 'back', () => setMenu('main'))}
              </>
            ) : (
              <>
                {awake.on
                  ? opt(`Apagar «pantalla encendida»${awake.left ? ` (quedan ${awake.left})` : ''}`, 'mobile', () => { setMenu(null); awake.off() })
                  : opt('Mantener pantalla encendida…', 'mobile', () => setMenu('awake'))}
                {cart.length > 0 && opt('Desmarcar todo (volver a usarla)', 'refresh', () => { setMenu(null); save(uncheckAll(l)); flash('Todo vuelve a estar por comprar', l.items) })}
                {cart.length > 0 && opt('Quitar los marcados', 'eraser', () => { setMenu(null); save(removeDone(l)); flash(cart.length === 1 ? 'Quitado 1 producto del carro' : `Quitados ${cart.length} productos del carro`, l.items) })}
                {left.length > 0 && opt('Enviar la lista', 'share', send)}
                {opt('Cambiar el nombre', 'edit', () => { setMenu(null); setRenaming(l.name) })}
                {opt('Borrar la lista', 'trash', () => setMenu('delete'), true)}
              </>
            )}
          </div>
        </>
      )}
      {(awake.on || awake.error) && (
        <button className={'shop-strip' + (awake.on ? '' : ' bad')} onClick={() => (awake.on ? awake.off() : awake.clearError())}>
          {awake.on ? `Pantalla encendida${awake.left ? ` · quedan ${awake.left}` : ''} · tocar para apagar` : `${awake.error} · cerrar`}
        </button>
      )}
      {!online && <div className="shop-strip off">Sin cobertura: los cambios se guardan y se enviarán solos{pending.length ? ` (${pending.length})` : ''}</div>}
      <div className="shop-body">
        <div className="shop-inner">
          {!l.items.length && <p className="muted shop-empty">La lista está vacía. Escribe abajo lo que necesites; si pegas varias líneas, entra un producto por línea.</p>}
          {l.items.length > 0 && !left.length && <p className="ok shop-empty"><Icon n="check" /> ¡Todo comprado!</p>}
          {hasRecipes(l) && l.items.length > 0 && (
            <div className="shop-views" role="tablist">
              <button role="tab" aria-selected={!byRecipe} className={'chip' + (!byRecipe ? ' on' : '')} onClick={() => setView2('todo')}>Todo</button>
              <button role="tab" aria-selected={byRecipe} className={'chip' + (byRecipe ? ' on' : '')} onClick={() => setView2('receta')}>Por receta</button>
            </div>
          )}
          {byRecipe ? <RecipeView l={l} only={only} setOnly={setOnly} fold={fold} setFold={setFold} save={save} /> : <>
          {left.map(row)}
          {cart.length > 0 && (
            <div className="shop-cart">
              <button className="link shop-cart-h" onClick={() => setShowCart((v) => !v)} aria-expanded={showCart}>
                <Icon n={showCart ? 'down' : 'right'} /> En el carro ({cart.length})
              </button>
              {showCart && cart.map(row)}
            </div>
          )}
          </>}
          <div ref={end} />
        </div>
      </div>
      {note && (
        <div className="shop-note" role="status">
          <span className="grow">{note.text}</span>
          {note.undo && <button className="link" onClick={undo}><Icon n="undo" /> Deshacer</button>}
        </div>
      )}
      <form className="shop-add" onSubmit={(e) => { e.preventDefault(); add([text]) }}>
        <div className="shop-inner row gap">
          <input ref={box} value={text} onChange={(e) => setText(e.target.value)} placeholder="Añadir producto…" maxLength={LIM.item} enterKeyHint="done" autoComplete="off" autoCapitalize="sentences"
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\n/.test(t.trim())) { e.preventDefault(); add(t.split(/\r?\n/)) } }} />
          <button className="btn primary" disabled={!text.trim()} onPointerDown={(e) => e.preventDefault()}>Añadir</button>
        </div>
      </form>
    </div>
  )
}

// Lista desglosada por receta: cada receta con lo que necesita; marcar aquí es solo para esa receta
function RecipeView({ l, only, setOnly, fold, setFold, save }) {
  const all = recipeGroups(l)
  const groups = only ? all.filter((g) => g.key === only.key) : all
  const gone = only && !groups.length
  useEffect(() => { if (gone) setOnly(null) }, [gone, setOnly])
  const isOpen = (g) => (only ? true : fold[g.key ?? ''] ?? g.done < g.total)
  const toggle = (g, r) => {
    if (g.key === null) save(setDone(l, r.i.id, !r.got))
    else save(setGot(l, r.i.id, g.key, !r.got))
  }
  return (
    <div className="shop-recipes">
      {only && (
        <div className="shop-only">
          <Icon n="filter" />
          <span className="grow">Solo «{only.name}»</span>
          <button className="link" onClick={() => setOnly(null)}>Ver todas</button>
        </div>
      )}
      {groups.map((g) => {
        const open = isOpen(g), complete = g.done === g.total
        return (
          <section key={g.key ?? ''} className={'shop-rg' + (complete ? ' complete' : '')}>
            <div className="shop-rg-h">
              <button className="shop-rg-t grow" onClick={() => !only && setFold((f) => ({ ...f, [g.key ?? '']: !open }))} aria-expanded={open}>
                {!only && <Icon n={open ? 'down' : 'right'} />}
                <span className="grow">
                  <b>{g.name}</b>
                  <span className={'small shop-rg-sub ' + (complete ? 'ok' : 'muted')}>
                    {g.w && <>{g.w} · </>}{complete ? <><Icon n="check" /> Completa</> : `${g.done} de ${g.total} comprados`}
                  </span>
                </span>
              </button>
              {!only && !complete && g.key !== null && all.length > 1 && (
                <button className="link shop-only-btn" onClick={() => setOnly({ key: g.key, name: g.name })}><Icon n="filter" /> Solo esta receta</button>
              )}
            </div>
            {open && g.rows.map((r) => (
              <div key={r.i.id} className={'shop-row' + (r.got ? ' done' : '')}>
                <button className="shop-check" onClick={() => toggle(g, r)} aria-label={(r.got ? 'Desmarcar: ' : 'Marcar: ') + (r.i.ing?.name || r.i.name)}>
                  <span className="shop-box">{r.got && <Icon n="check" />}</span>
                </button>
                <span className="shop-name grow">
                  {g.key === null ? r.i.name : r.i.ing?.name || r.i.name}
                  {g.key !== null && r.need && <span className="shop-need"> · {r.need}</span>}
                  {r.others.length > 0 && <span className="shop-also">también en: {r.others.join(', ')}</span>}
                </span>
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}
