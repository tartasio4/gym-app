import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { go } from '../nav'
import Icon from '../components/Icon'
import { addItems, cleanName, listStatus, listText, removeDone, removeItem, renameItem, setDone, uncheckAll, LIM } from '../shopping'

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

// «Mantener pantalla encendida»: hasta cuándo se guarda en este móvil y, mientras una lista está abierta
// y no ha pasado ese momento, se pide que la pantalla no se apague (el móvil lo suelta al salir o bloquearlo
// y se pide otra vez al volver). 0 = apagado, Infinity = hasta apagarlo a mano.
const AWAKE = 'gym:shopAwake'
const readUntil = () => { try { const v = localStorage.getItem(AWAKE); return v === 'siempre' ? Infinity : Number(v) || 0 } catch { return 0 } }
function useAwake() {
  const [until, setUntilState] = useState(readUntil)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const on = until > now
  const setUntil = (u) => {
    try { if (u) localStorage.setItem(AWAKE, u === Infinity ? 'siempre' : String(u)); else localStorage.removeItem(AWAKE) } catch { /* sin almacenamiento */ }
    setError(''); setNow(Date.now()); setUntilState(u)
  }
  useEffect(() => {
    const wl = navigator.wakeLock
    if (!on || !wl) return
    let lock = null, alive = true
    const ask = () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      wl.request('screen').then((l) => { if (!alive) l.release(); else lock = l }).catch(() => { if (alive) setError('El móvil no ha dejado mantener la pantalla encendida.') })
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    document.addEventListener('touchend', ask) // Safari puede negarlo si no viene de un toque
    const tick = setInterval(() => setNow(Date.now()), 20000)
    const end = until !== Infinity ? setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 50) : null
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', ask); document.removeEventListener('touchend', ask)
      clearInterval(tick); clearTimeout(end); lock?.release?.().catch(() => {})
    }
  }, [on, until])
  const mins = Math.max(1, Math.ceil((until - now) / 60000))
  const left = until === Infinity ? '' : mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}` : `${mins} min`
  return {
    on, left, error, clearError: () => setError(''), off: () => setUntil(0),
    start: (min) => {
      if (!navigator.wakeLock) { setError('Este móvil no deja mantener la pantalla encendida (en el iPhone hace falta iOS 18.4 o posterior).'); return }
      setUntil(min === null ? Infinity : Date.now() + min * 60000)
    },
  }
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
  const awake = useAwake()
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
          {left.map(row)}
          {cart.length > 0 && (
            <div className="shop-cart">
              <button className="link shop-cart-h" onClick={() => setShowCart((v) => !v)} aria-expanded={showCart}>
                <Icon n={showCart ? 'down' : 'right'} /> En el carro ({cart.length})
              </button>
              {showCart && cart.map(row)}
            </div>
          )}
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
