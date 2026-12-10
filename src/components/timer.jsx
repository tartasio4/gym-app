// Temporizadores de la sesión: audio (pitidos), cuenta atrás a pantalla completa y pantalla siempre encendida
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { fmtTime } from '../data'

// Audio compartido: iOS exige que se active con un toque, así que se crea una sola vez y se reanuda al tocar
let audioCtx
export function unlockAudio() {
  try {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return
    if (!audioCtx) audioCtx = new C()
    if (audioCtx.state !== 'running') audioCtx.resume?.()
    const b = audioCtx.createBuffer(1, 1, 22050), src = audioCtx.createBufferSource()
    src.buffer = b; src.connect(audioCtx.destination); src.start(0)
  } catch { /* sin audio */ }
}
function tone(freq, at, dur, vol = 0.3) {
  const ctx = audioCtx
  if (!ctx) return
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.frequency.value = freq; o.connect(g); g.connect(ctx.destination)
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.start(t); o.stop(t + dur)
}
// Avisos: pitido y vibración, cada uno se puede quitar (gym:alerts)
const ALERTS_KEY = 'gym:alerts'
export const alertPrefs = () => { try { return { sound: true, vibrate: true, ...JSON.parse(localStorage.getItem(ALERTS_KEY)) } } catch { return { sound: true, vibrate: true } } }
export const saveAlertPrefs = (p) => { try { localStorage.setItem(ALERTS_KEY, JSON.stringify(p)) } catch { /* lleno */ } }
export const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

// Safari de iPhone no tiene navigator.vibrate; desde iOS 18 un interruptor (<input switch>) da un toque
// háptico al cambiar. Es un apaño: puede que no funcione si no viene de un toque.
let hapticEl
function iosHaptic() {
  const a = document.activeElement
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return // no quitar el teclado mientras escribes
  if (!hapticEl) {
    hapticEl = document.createElement('label')
    hapticEl.setAttribute('aria-hidden', 'true')
    hapticEl.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
    const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1
    hapticEl.appendChild(i); document.body.appendChild(hapticEl)
  }
  hapticEl.click()
}
export function vibrate(pattern) {
  if (!alertPrefs().vibrate) return
  try {
    if (canVibrate()) { navigator.vibrate(pattern); return }
    const n = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1
    for (let k = 0; k < n; k++) setTimeout(iosHaptic, k * 220)
  } catch { /* sin vibración */ }
}

// Pitido corto (cuenta 3-2-1)
export function tick() { if (!alertPrefs().sound) return; try { if (!audioCtx) unlockAudio(); tone(660, 0, 0.12) } catch { /* sin audio */ } }
// Pitido de final
export function beep() {
  if (!alertPrefs().sound) return
  try {
    if (!audioCtx) unlockAudio()
    audioCtx?.resume?.()
    ;[0, 0.25, 0.5].forEach((t, k) => tone(k === 2 ? 1175 : 880, t, k === 2 ? 0.45 : 0.2))
  } catch { /* sin audio */ }
}

// Cuenta atrás a pantalla completa para series de tiempo: 3 s para colocarse, cuenta en grande y pitido al final
const LEAD = 3
export function Countdown({ secs, title, sub, onFinish, onCancel }) {
  const [start, setStart] = useState(() => Date.now())
  const [total, setTotal] = useState(secs)
  const [now, setNow] = useState(Date.now())
  const last = useRef(null)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t) }, [])
  useEffect(() => { document.activeElement?.blur?.(); keepAwake() }, [])
  const el = (now - start) / 1000
  const lead = el < LEAD
  const left = lead ? LEAD - el : Math.max(0, total - (el - LEAD))
  const shown = Math.ceil(left)
  const over = !lead && left <= 0
  useEffect(() => {
    const key = (lead ? 'l' : 'w') + shown
    if (over || last.current === key) return
    last.current = key
    if (shown >= 1 && shown <= 3) { tick(); vibrate(60) }
  }, [shown, lead, over])
  useEffect(() => {
    if (!over) return
    beep(); vibrate([400, 150, 400])
    const t = setTimeout(() => onFinish(total), 1200)
    return () => clearTimeout(t)
  }, [over]) // eslint-disable-line react-hooks/exhaustive-deps
  const big = lead ? shown : over ? '¡Hecho!' : left >= 60 ? fmtTime(shown) : shown
  const p = lead ? 1 : total ? left / total : 0
  const R = 140, C = 2 * Math.PI * R
  return (
    <div className={'countdown' + (lead ? ' lead' : '') + (over ? ' over' : '')}>
      <div className="cd-top"><b>{title}</b><span className="muted">{sub}</span></div>
      <div className="cd-ring">
        <svg viewBox="0 0 300 300">
          <circle cx="150" cy="150" r={R} className="cd-bg" />
          <circle cx="150" cy="150" r={R} className="cd-fg" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 150 150)" />
        </svg>
        <div className="cd-num">
          {lead && <span className="cd-lbl">Prepárate</span>}
          <b className={typeof big === 'string' && big.length > 3 ? 'long' : ''}>{big}</b>
          {!lead && !over && <span className="cd-lbl">de {fmtTime(total)}</span>}
        </div>
      </div>
      <div className="cd-actions">
        {lead
          ? <button className="btn big" onClick={() => setStart(Date.now() - LEAD * 1000)}><Icon n="play" /> Empezar ya</button>
          : !over && <button className="btn big" onClick={() => setTotal((t) => t + 10)}><Icon n="plus" /> 10 s</button>}
        {!lead && !over && <button className="btn big" onClick={() => onFinish(Math.round(el - LEAD))}><Icon n="check" /> Terminar ya</button>}
        <button className="btn big" onClick={onCancel}><Icon n="close" /> Cancelar</button>
      </div>
    </div>
  )
}

// Mantiene la pantalla encendida durante la sesión
let wakeLock = null
export async function keepAwake() {
  if (wakeLock && !wakeLock.released) return
  try { wakeLock = await navigator.wakeLock?.request('screen') } catch { /* no soportado */ }
}
export function useWakeLock() {
  useEffect(() => {
    const vis = () => document.visibilityState === 'visible' && keepAwake()
    keepAwake(); document.addEventListener('visibilitychange', vis)
    // Safari puede negar el bloqueo si no viene de un toque: se reintenta al tocar
    document.addEventListener('touchend', keepAwake)
    return () => {
      document.removeEventListener('visibilitychange', vis); document.removeEventListener('touchend', keepAwake)
      wakeLock?.release?.(); wakeLock = null
    }
  }, [])
}

// Interruptores de pitido y vibración (Ajustes y «Ajustar la sesión»)
export function AlertToggles() {
  const [p, setP] = useState(alertPrefs)
  const set = (k) => { const n = { ...p, [k]: !p[k] }; setP(n); saveAlertPrefs(n); if (n[k]) { if (k === 'sound') { unlockAudio(); beep() } else vibrate([200, 100, 200]) } }
  return (
    <div className="alert-toggles">
      <label className="check"><input type="checkbox" checked={p.sound} onChange={() => set('sound')} /> <Icon n="volume" /> Pitido</label>
      <label className="check"><input type="checkbox" checked={p.vibrate} onChange={() => set('vibrate')} /> <Icon n="mobile" /> Vibración</label>
      {!canVibrate() && p.vibrate && <p className="muted small">En iPhone, Safari no deja vibrar a las webs: con iOS 18 o posterior se intenta un toque suave, pero puede que no lo notes con el móvil bloqueado o en el bolsillo.</p>}
    </div>
  )
}
