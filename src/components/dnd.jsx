// Arrastrar y soltar con eventos de puntero: funciona con ratón y con el dedo (el arrastre nativo de HTML no va en iPhone).
// Los destinos se marcan en el DOM:
//   data-block-card={b}          tarjeta de un bloque (soltar al final del bloque, o reordenar bloques)
//   data-drop-item={b}:{i}       ejercicio i del bloque b (soltar antes o después según la mitad)
//   data-drop-newblock           zona para crear un bloque nuevo con lo que se suelta
//   data-drop-day={1-7}          día del planificador semanal (payload.kind = 'day')
//   data-drop-pday={i}           día i de un programa; data-drop-pend: al final (payload.kind = 'pday' o 'ptpl')
//   data-drop-pcard={i}          sesión i del planificador: 'ptpl' se suelta dentro ({ s }), 'pday' antes o después ({ i })
import { useEffect, useRef, useState } from 'react'

export function useDnd(onDrop) {
  const [drag, setDrag] = useState(null) // { payload, label, x, y, over }
  const pend = useRef(null)
  const live = useRef(null)
  const suppressClick = useRef(false)
  const dropRef = useRef(onDrop)
  dropRef.current = onDrop

  useEffect(() => {
    let raf
    const findOver = (x, y, payload) => {
      const el = document.elementFromPoint(x, y)
      if (!el) return null
      if (payload.kind === 'day') { const d = el.closest('[data-drop-day]'); return d ? { wd: +d.dataset.dropDay } : null }
      if (payload.kind === 'pday' || payload.kind === 'ptpl') { // días de un programa (reordenar o soltar una rutina)
        const card = el.closest('[data-drop-pcard]') // tarjeta de sesión del planificador: soltar dentro (ptpl) o antes/después (pday)
        if (card) {
          const i = +card.dataset.dropPcard
          if (payload.kind === 'ptpl') return { s: i }
          const r = card.getBoundingClientRect(), cols = getComputedStyle(card.parentElement).gridTemplateColumns.split(' ').length
          return { i: (cols > 1 ? x < r.left + r.width / 2 : y < r.top + r.height / 2) ? i : i + 1 }
        }
        const row = el.closest('[data-drop-pday]')
        if (row) { const i = +row.dataset.dropPday, r = row.getBoundingClientRect(); return { i: y < r.top + r.height / 2 ? i : i + 1 } }
        return el.closest('[data-drop-pend]') ? { i: Infinity } : null
      }
      if (payload.kind === 'block') {
        const card = el.closest('[data-block-card]')
        if (!card) return el.closest('[data-drop-newblock]') ? { block: Infinity } : null
        const b = +card.dataset.blockCard, r = card.getBoundingClientRect()
        return { block: y < r.top + r.height / 2 ? b : b + 1 }
      }
      const row = el.closest('[data-drop-item]')
      if (row) {
        const [b, i] = row.dataset.dropItem.split(':').map(Number), r = row.getBoundingClientRect()
        return { b, i: y < r.top + r.height / 2 ? i : i + 1 }
      }
      const card = el.closest('[data-block-card]')
      if (card) return { b: +card.dataset.blockCard, i: Infinity }
      if (el.closest('[data-drop-newblock]')) return { newBlock: true }
      return null
    }
    const scroll = () => {
      const d = live.current
      if (d) {
        const edge = 70, h = window.innerHeight
        if (d.y < edge) window.scrollBy(0, -Math.ceil((edge - d.y) / 5))
        else if (d.y > h - edge) window.scrollBy(0, Math.ceil((d.y - (h - edge)) / 5))
      }
      raf = requestAnimationFrame(scroll)
    }
    const move = (e) => {
      const p = pend.current
      if (!p) return
      if (!live.current) {
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return
        live.current = { ...p, x: e.clientX, y: e.clientY }
        document.body.classList.add('dragging')
        raf = requestAnimationFrame(scroll)
      }
      e.preventDefault()
      const over = findOver(e.clientX, e.clientY, p.payload)
      live.current = { ...live.current, x: e.clientX, y: e.clientY, over }
      setDrag(live.current)
    }
    const end = () => {
      const d = live.current
      pend.current = null; live.current = null
      cancelAnimationFrame(raf)
      document.body.classList.remove('dragging')
      if (d) {
        suppressClick.current = true
        setTimeout(() => { suppressClick.current = false }, 50)
        setDrag(null)
        if (d.over) dropRef.current(d.payload, d.over)
      }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end)
      cancelAnimationFrame(raf)
    }
  }, [])

  // Llamar desde onPointerDown del asa (o de la fila, con ratón)
  const start = (e, payload, label) => {
    if (e.button && e.button !== 0) return
    if (e.target.closest('input, select, textarea, label')) return
    pend.current = { payload, label, x0: e.clientX, y0: e.clientY }
  }
  const clickGuard = (fn) => (e) => { if (suppressClick.current) { e.preventDefault(); return } fn?.(e) }
  return { drag, start, clickGuard }
}

export function DragGhost({ drag }) {
  if (!drag) return null
  return <div className="drag-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>{drag.label}</div>
}
