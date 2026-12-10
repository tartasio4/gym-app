import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { ExercisePicker } from '../components/ui'
import { go } from '../nav'

const KEY = 'gym:quickfav'
const DEFAULT = ['flexiones', 'burpee', 'dominadas']
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || DEFAULT } catch { return DEFAULT } }

const total = (sessions, exId, since) => sessions
  .filter((s) => s.source === 'rapido' && s.items[0]?.exercise_id === exId && new Date(s.started_at) >= since)
  .reduce((a, s) => a + s.items[0].sets.reduce((b, x) => b + (+x.r || +x.t || 0), 0), 0)

// Cuenta TODO lo hecho de un ejercicio (sesiones completas y registros rápidos)
const totalAll = (sessions, exId, since) => sessions.filter((s) => new Date(s.started_at) >= since)
  .reduce((a, s) => a + s.items.filter((i) => i.exercise_id === exId).reduce((b, i) => b + i.sets.filter((x) => x.done).reduce((c, x) => c + (+x.r || +x.t || 0), 0), 0), 0)

export default function QuickLog({ autoFocus }) {
  const { exMap, history, logQuick } = useStore()
  const [favs, setFavs] = useState(load)
  const [sel, setSel] = useState(null)
  const [n, setN] = useState('')
  const [pick, setPick] = useState(false)
  const [flash, setFlash] = useState('')
  const list = favs.filter((id) => exMap[id])
  const cur = sel && exMap[sel] ? sel : list[0]
  const ex = exMap[cur]
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  const unit = timed ? 's' : 'reps'
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  const wk = new Date(d0); wk.setDate(wk.getDate() - ((wk.getDay() + 6) % 7))
  const mo = new Date(d0.getFullYear(), d0.getMonth(), 1)
  const saveFavs = (f) => { setFavs(f); try { localStorage.setItem(KEY, JSON.stringify(f)) } catch { /* lleno */ } }
  const add = (v) => {
    const k = +v
    if (!ex || !k || k <= 0) return
    logQuick(cur, k); setN(''); setFlash(`+${k} ${unit} de ${ex.name}`)
    setTimeout(() => setFlash(''), 2500)
  }
  if (!ex) return null
  return (
    <div className="card">
      <b><Icon n="bolt" /> Registro rápido</b>
      <p className="muted small">Para los días sin gimnasio: apunta lo que hagas y la app lleva la cuenta.</p>
      <div className="chips">
        {list.map((id) => <button key={id} className={'chip' + (id === cur ? ' on' : '')} onClick={() => setSel(id)}>{exMap[id].name}</button>)}
        <button className="chip" onClick={() => setPick(true)}><Icon n="plus" /> otro</button>
      </div>
      <div className="row gap quick-row">
        <input type="number" inputMode="numeric" min="1" autoFocus={autoFocus} value={n} placeholder={unit} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(n)} />
        <button className="btn primary" disabled={!+n} onClick={() => add(n)}>Sumar</button>
      </div>
      <div className="chips">{(timed ? [15, 30, 60] : [5, 10, 20]).map((v) => <button key={v} className="chip" onClick={() => add(v)}>+{v}</button>)}</div>
      {flash && <p className="ok small"><Icon n="check" /> {flash}</p>}
      <div className="stats">
        <div><b>{totalAll(history, cur, d0)}</b><span>hoy</span></div>
        <div><b>{totalAll(history, cur, wk)}</b><span>esta semana</span></div>
        <div><b>{totalAll(history, cur, mo)}</b><span>este mes</span></div>
      </div>
      <p className="muted small">Total histórico: {totalAll(history, cur, new Date(0))} {unit} (incluye lo hecho en tus sesiones){total(history, cur, d0) ? ` · hoy en registro rápido: ${total(history, cur, d0)}` : ''}</p>
      {list.length > 3 && favs.includes(cur) && <button className="link small" onClick={() => saveFavs(favs.filter((f) => f !== cur))}>Quitar {ex.name} de la lista</button>}
      {pick && <ExercisePicker title="Ejercicio para el registro rápido" onClose={() => setPick(false)}
        onPick={(e) => { if (!favs.includes(e.id)) saveFavs([...favs, e.id]); setSel(e.id); setPick(false) }} />}
    </div>
  )
}

// Pantalla solo con el registro rápido (#/registro, atajo del icono de la app)
export function QuickPage() {
  return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('inicio')}><Icon n="back" /> Inicio</button></header>
      <QuickLog autoFocus />
    </div>
  )
}
