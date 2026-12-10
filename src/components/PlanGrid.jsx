import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { FIXED, cellColor, zoneById, zoneCenters } from '../plan'
import { imgSrc } from '../data'

// Dibujo del plano.
// - Modo edición (onChange): herramientas 'paint' (con `value`), 'rect', 'erase', 'label', 'pan'.
// - Modo selección (onCell): tocar una casilla la devuelve (para colocar un aparato).
// - Solo lectura: resalta una zona (highlightZone) y aparatos (highlight = Set de ids).
export default function PlanGrid({ plan, size, onChange, tool = 'pan', value, onCell, machines = [], highlight, highlightZone, marker, onMachine }) {
  const canvas = useRef(null)
  const [work, setWork] = useState(null) // casillas mientras se pinta (se guardan al soltar)
  const [rect, setRect] = useState(null) // { x0, y0, x1, y1 }
  const drag = useRef(null)
  const cells = work || plan.cells
  const cs = size
  const W = plan.w * cs, H = plan.h * cs
  const editing = !!onChange && tool !== 'pan'
  const picking = !!onCell

  // Pinta la cuadrícula
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = W * dpr; c.height = H * dpr
    const g = c.getContext('2d')
    g.scale(dpr, dpr)
    g.fillStyle = '#12151b'; g.fillRect(0, 0, W, H)
    const dim = highlightZone ? 0.28 : 1
    cells.forEach((v, i) => {
      const col = cellColor(plan, v)
      if (!col) return
      const x = i % plan.w, y = Math.floor(i / plan.w)
      g.globalAlpha = FIXED[v] ? (v === 'wall' ? 1 : 0.85) : (highlightZone && v !== highlightZone ? dim : 0.55)
      g.fillStyle = col
      g.fillRect(x * cs, y * cs, cs, cs)
    })
    g.globalAlpha = 1
    // Rejilla
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1
    g.beginPath()
    for (let x = 0; x <= plan.w; x++) { g.moveTo(x * cs + 0.5, 0); g.lineTo(x * cs + 0.5, H) }
    for (let y = 0; y <= plan.h; y++) { g.moveTo(0, y * cs + 0.5); g.lineTo(W, y * cs + 0.5) }
    g.stroke()
    // Bordes de zona (más visibles)
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5
    g.beginPath()
    for (let y = 0; y < plan.h; y++) for (let x = 0; x < plan.w; x++) {
      const v = cells[y * plan.w + x]
      const right = x + 1 < plan.w ? cells[y * plan.w + x + 1] : null
      const down = y + 1 < plan.h ? cells[(y + 1) * plan.w + x] : null
      if (v !== right && (v || right)) { g.moveTo((x + 1) * cs, y * cs); g.lineTo((x + 1) * cs, (y + 1) * cs) }
      if (v !== down && (v || down)) { g.moveTo(x * cs, (y + 1) * cs); g.lineTo((x + 1) * cs, (y + 1) * cs) }
    }
    g.stroke()
  }, [cells, plan, cs, W, H, highlightZone])

  const at = (e) => {
    const r = canvas.current.getBoundingClientRect()
    const x = Math.floor((e.clientX - r.left) / cs), y = Math.floor((e.clientY - r.top) / cs)
    return x >= 0 && y >= 0 && x < plan.w && y < plan.h ? { x, y } : null
  }
  const paintLine = (arr, a, b, v) => {
    // Bresenham: que no queden huecos si el dedo va rápido
    let { x: x0, y: y0 } = a
    const dx = Math.abs(b.x - x0), dy = -Math.abs(b.y - y0), sx = x0 < b.x ? 1 : -1, sy = y0 < b.y ? 1 : -1
    let err = dx + dy
    for (;;) {
      arr[y0 * plan.w + x0] = v
      if (x0 === b.x && y0 === b.y) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
  }

  const down = (e) => {
    const p = at(e)
    if (!p) return
    if (picking) { onCell(p.x, p.y); return }
    if (!editing) return
    if (tool === 'label') {
      const labels = plan.labels || []
      const cur = labels.find((l) => l.x === p.x && l.y === p.y)
      const text = prompt(cur ? 'Texto (déjalo vacío para quitarlo)' : 'Texto para esta casilla (p. ej. «Sacos», «Espejo»)', cur?.text || '')
      if (text === null) return
      const rest = labels.filter((l) => l !== cur)
      onChange({ ...plan, labels: text.trim() ? [...rest, { x: p.x, y: p.y, text: text.trim().slice(0, 30) }] : rest })
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'rect') { drag.current = { start: p }; setRect({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return }
    const v = tool === 'erase' ? null : value
    const arr = [...plan.cells]
    arr[p.y * plan.w + p.x] = v
    drag.current = { last: p, arr, v }
    setWork(arr)
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    const p = at(e)
    if (!p) return
    if (tool === 'rect') { setRect({ x0: d.start.x, y0: d.start.y, x1: p.x, y1: p.y }); return }
    if (p.x === d.last.x && p.y === d.last.y) return
    paintLine(d.arr, d.last, p, d.v)
    d.last = p
    setWork([...d.arr])
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (tool === 'rect' && rect) {
      const arr = [...plan.cells]
      const [xa, xb] = [Math.min(rect.x0, rect.x1), Math.max(rect.x0, rect.x1)], [ya, yb] = [Math.min(rect.y0, rect.y1), Math.max(rect.y0, rect.y1)]
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) arr[y * plan.w + x] = value ?? null
      setRect(null)
      onChange({ ...plan, cells: arr })
      return
    }
    setWork(null)
    onChange({ ...plan, cells: d.arr })
  }

  // Icono de los elementos fijos: solo en la primera casilla de cada grupo
  const icons = []
  if (cs >= 12) cells.forEach((v, i) => {
    if (!v || !FIXED[v] || v === 'wall') return
    const x = i % plan.w, y = Math.floor(i / plan.w)
    if ((x > 0 && cells[i - 1] === v) || (y > 0 && cells[i - plan.w] === v)) return
    icons.push(<span key={'i' + i} className="pg-ico" style={{ left: x * cs, top: y * cs, width: cs, height: cs, fontSize: Math.max(9, cs * 0.62) }}><Icon n={FIXED[v].icon} /></span>)
  })
  const names = zoneCenters({ ...plan, cells }).filter((z) => zoneById(plan, z.id))

  return (
    <div className={'pg' + (editing || picking ? ' pg-edit' : '')} style={{ width: W, height: H }}>
      <canvas ref={canvas} style={{ width: W, height: H }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {icons}
      {names.map((z) => {
        const zone = zoneById(plan, z.id)
        return <span key={z.id} className={'pg-zone' + (highlightZone && highlightZone !== z.id ? ' dim' : '')} style={{ left: (z.x + 0.5) * cs, top: (z.y + 0.5) * cs }}>{zone.name}</span>
      })}
      {(plan.labels || []).map((l, k) => <span key={'l' + k} className="pg-label" style={{ left: (l.x + 0.5) * cs, top: (l.y + 0.5) * cs }}>{l.text}</span>)}
      {rect && (
        <div className="pg-rect" style={{ left: Math.min(rect.x0, rect.x1) * cs, top: Math.min(rect.y0, rect.y1) * cs, width: (Math.abs(rect.x1 - rect.x0) + 1) * cs, height: (Math.abs(rect.y1 - rect.y0) + 1) * cs, background: cellColor(plan, value) || 'transparent' }} />
      )}
      {machines.filter((m) => m.x != null && m.y != null && m.x < plan.w && m.y < plan.h).map((m) => {
        const on = highlight?.has(m.id)
        return (
          <button key={m.id} className={'pg-pin' + (on ? ' on' : '') + (highlight && !on ? ' dim' : '')} style={{ left: (m.x + 0.5) * cs, top: (m.y + 0.5) * cs }}
            onClick={onMachine ? () => onMachine(m) : undefined} title={m.name} tabIndex={onMachine ? 0 : -1}>
            {m.image ? <img src={imgSrc(m.image)} alt="" /> : <Icon n="machine" />}
          </button>
        )
      })}
      {marker && <span className="pg-marker" style={{ left: (marker.x + 0.5) * cs, top: (marker.y + 0.5) * cs }}><Icon n="pin" /></span>}
    </div>
  )
}

// Tamaño de casilla que hace que el plano quepa en el ancho disponible
export function useFitSize(ref, plan, zoom = 1, max = 40) {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el); setW(el.clientWidth)
    return () => ro.disconnect()
  }, [ref, !!plan]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan || !w) return 16
  return Math.max(8, Math.min(max, Math.floor(w / plan.w))) * zoom
}
