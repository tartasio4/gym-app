import { useEffect, useState } from 'react'

// Usado en la lista de la compra (Shopping.jsx) y al cocinar una receta (Recipes.jsx); `key` = dónde se guarda en este móvil.
// «Mantener pantalla encendida»: hasta cuándo se guarda en este móvil y, mientras una lista está abierta
// y no ha pasado ese momento, se pide que la pantalla no se apague (el móvil lo suelta al salir o bloquearlo
// y se pide otra vez al volver). 0 = apagado, Infinity = hasta apagarlo a mano.
const readUntil = (key) => { try { const v = localStorage.getItem(key); return v === 'siempre' ? Infinity : Number(v) || 0 } catch { return 0 } }
export function useAwake(key) {
  const [until, setUntilState] = useState(() => readUntil(key))
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const on = until > now
  const setUntil = (u) => {
    try { if (u) localStorage.setItem(key, u === Infinity ? 'siempre' : String(u)); else localStorage.removeItem(key) } catch { /* sin almacenamiento */ }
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

