// «Qué llevar»: lista de cosas por lugar (locations.bag) y por rutina (templates.bag).
// En la preparación se marca con casillas (se recuerda solo ese día) y se puede compartir o poner un aviso antes de salir.
import { useState } from 'react'
import Icon from './Icon'

export const BAG_SUGGESTIONS = ['Toalla', 'Candado', 'Botella de agua', 'Auriculares', 'Zapatillas', 'Ropa de cambio', 'Chanclas', 'Gel y champú', 'Cinturón', 'Magnesio', 'Muñequeras', 'Rodilleras', 'Comba', 'Bandas elásticas', 'Tarjeta del gimnasio']

// Editor: sugerencias para marcar y cosas propias
export function BagEditor({ value, onChange, title = 'Qué llevar', hint }) {
  const list = value || []
  const [txt, setTxt] = useState('')
  const has = (x) => list.some((y) => y.toLowerCase() === x.toLowerCase())
  const toggle = (x) => onChange(has(x) ? list.filter((y) => y.toLowerCase() !== x.toLowerCase()) : [...list, x])
  const add = () => { const x = txt.trim(); if (x && !has(x)) onChange([...list, x]); setTxt('') }
  const custom = list.filter((x) => !BAG_SUGGESTIONS.some((s) => s.toLowerCase() === x.toLowerCase()))
  return (
    <div className="bag-ed">
      {title && <h3><Icon n="bag" /> {title}</h3>}
      {hint && <p className="muted small">{hint}</p>}
      <div className="chips">
        {[...BAG_SUGGESTIONS, ...custom].map((x) => <button key={x} type="button" className={'chip' + (has(x) ? ' on' : '')} onClick={() => toggle(x)}>{x}</button>)}
      </div>
      <div className="row gap bag-add">
        <input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Otra cosa…" />
        <button type="button" className="btn small" disabled={!txt.trim()} onClick={add}><Icon n="plus" /> Añadir</button>
      </div>
    </div>
  )
}

const today = () => new Date().toDateString()
const KEY = 'gym:bagChecked'
const loadChecked = (k) => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v?.day === today() && v.k === k ? v.items : [] } catch { return [] } }

// Calendario: aviso único con la lista, a la hora indicada de hoy (o mañana si ya ha pasado)
function bagIcs(items, time, title, link) {
  const pad = (n) => String(n).padStart(2, '0')
  const [hh, mm] = time.split(':').map(Number)
  const d = new Date(); d.setHours(hh, mm, 0, 0)
  if (d < new Date()) d.setDate(d.getDate() + 1)
  const stamp = (x) => x.getFullYear() + pad(x.getMonth() + 1) + pad(x.getDate()) + 'T' + pad(x.getHours()) + pad(x.getMinutes()) + '00'
  const end = new Date(+d + 15 * 60000)
  const esc = (s) => s.replace(/[\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym App//ES', 'BEGIN:VEVENT', `UID:gym-bag-${Date.now()}@local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${stamp(d)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc('Coge la bolsa del gimnasio' + (title ? ` (${title})` : ''))}`, `DESCRIPTION:${esc(items.map((x) => '- ' + x).join('\n') + (link ? `\n\nPreparar la sesión: ${link}` : ''))}`, ...(link ? [`URL:${link}`] : []),
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Qué llevar al gimnasio', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

// Preparación: casillas, compartir y aviso
export function BagCheck({ items, k, title, link, onEdit }) {
  const [checked, setChecked] = useState(() => loadChecked(k))
  const [time, setTime] = useState(() => { const d = new Date(Date.now() + 30 * 60000); return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0')}` })
  const [msg, setMsg] = useState('')
  const [remind, setRemind] = useState(false)
  if (!items.length) return null
  const toggle = (x) => {
    const n = checked.includes(x) ? checked.filter((y) => y !== x) : [...checked, x]
    setChecked(n)
    try { localStorage.setItem(KEY, JSON.stringify({ day: today(), k, items: n })) } catch { /* lleno */ }
  }
  const left = items.filter((x) => !checked.includes(x))
  const text = `Qué llevar al gimnasio${title ? ` (${title})` : ''}:\n` + items.map((x) => `- ${x}`).join('\n')
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: 'Qué llevar', text }); return }
      await navigator.clipboard.writeText(text); setMsg('Lista copiada: pégala en Recordatorios o Notas.')
    } catch (e) { if (e?.name !== 'AbortError') setMsg('No se ha podido compartir.') }
  }
  const calendar = () => {
    const url = URL.createObjectURL(new Blob([bagIcs(items, time, title, link)], { type: 'text/calendar' }))
    const a = document.createElement('a'); a.href = url; a.download = 'que-llevar.ics'; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setRemind(false); setMsg(`Aviso a las ${time} con la lista. Ábrelo para añadirlo a tu calendario.`)
  }
  return (
    <div className="card col gap bag-check">
      <div className="row between"><div className="lbl"><Icon n="bag" /> Qué llevar <span className="muted">· {left.length ? `te faltan ${left.length}` : 'todo listo'}</span></div>
        {onEdit && <button className="link small" onClick={onEdit}><Icon n="edit" /> Editar</button>}</div>
      <div className="bag-items">
        {items.map((x) => (
          <label key={x} className={'check' + (checked.includes(x) ? ' on' : '')}><input type="checkbox" checked={checked.includes(x)} onChange={() => toggle(x)} /> {x}</label>
        ))}
      </div>
      <div className="row gap wrap">
        <button className="btn small" onClick={share}><Icon n="share" /> Enviar la lista</button>
        <button className="btn small" onClick={() => setRemind(!remind)}><Icon n="alarm" /> Aviso antes de salir</button>
      </div>
      {remind && (
        <div className="row gap wrap bag-remind">
          <label className="grow">Hora del aviso<input type="time" value={time} onChange={(e) => setTime(e.target.value || time)} /></label>
          <button className="btn small primary" onClick={calendar}><Icon n="calendar" /> Añadir al calendario</button>
        </div>
      )}
      {msg && <p className="muted small">{msg}</p>}
    </div>
  )
}
