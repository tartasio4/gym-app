// Piezas comunes de la sesión en tarjetas: marco a pantalla completa, deslizar, ficha de descanso y hoja para ajustar valores
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import ZoneTag from './ZoneTag'
import { PlateButton } from './PlateCalc'
import { Modal, Thumb } from './ui'
import { FIELD_LABEL, fmtTime } from '../data'
import { nextUp as nextLoad } from '../loads'
import { usesPlates } from '../plates'
import { unlockAudio } from './timer'

const round2 = (x) => Math.round(x * 100) / 100

// Deslizar de derecha a izquierda: devuelve los manejadores y cuánto se ha arrastrado
export function useSwipe(onLeft, enabled) {
  const [dx, setDx] = useState(0)
  const st = useRef(null)
  const moved = useRef(false)
  const reset = () => { st.current = null; setDx(0) }
  const bind = {
    onPointerDown: (e) => { if (enabled && (e.pointerType !== 'mouse' || e.button === 0)) { st.current = { x: e.clientX, y: e.clientY, lock: null }; moved.current = false } },
    onPointerMove: (e) => {
      const s = st.current
      if (!s) return
      const ddx = e.clientX - s.x, ddy = e.clientY - s.y
      if (s.lock === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) s.lock = Math.abs(ddx) > Math.abs(ddy) * 1.2 ? 'x' : 'y'
      if (s.lock === 'x') { moved.current = true; setDx(Math.min(0, ddx)) }
    },
    onPointerUp: (e) => {
      const s = st.current
      if (s?.lock === 'x' && e.clientX - s.x < -Math.min(110, window.innerWidth * 0.25)) onLeft()
      reset()
    },
    onPointerCancel: reset,
    // un arrastre no cuenta como toque en lo que hubiera debajo
    onClickCapture: (e) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false } },
  }
  return { bind, dx }
}

// Sin scroll posible mientras dura la sesión en tarjetas (ni de la página de detrás)
export function useDeckLock() {
  useEffect(() => {
    document.documentElement.classList.add('deck-lock'); document.body.classList.add('deck-lock')
    return () => { document.documentElement.classList.remove('deck-lock'); document.body.classList.remove('deck-lock') }
  }, [])
}

// Marco de la sesión en tarjetas para los bloques: barra de arriba, ficha deslizable, panel de abajo y herramientas
// f: { clock, endAt, name, pct, count, badge?, onExit, onList, onSettings }
export function DeckFrame({ f, slideKey, onNext, swipe = true, panel, tools, after, children }) {
  useDeckLock()
  const adv = useRef(onNext)
  adv.current = onNext
  const { bind, dx } = useSwipe(() => { unlockAudio(); adv.current?.() }, swipe && !!onNext)
  useEffect(() => {
    const k = (e) => {
      if (e.key !== 'ArrowRight' || !adv.current || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('.modal-bg, .countdown, .pause-ov')) return
      adv.current()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <div className="deck">
      <div className="deck-in">
        <header className="deck-top">
          <button className="icon" onClick={f.onExit} aria-label="Salir"><Icon n="back" /></button>
          <div className="grow deck-title">
            <div className="deck-clock">{f.clock}</div>
            <div className="muted small ellip">{f.endAt}{f.name}</div>
          </div>
          {f.onPause && <button className="icon" onClick={f.onPause} aria-label="Pausa"><Icon n="pause" /></button>}
          <span className={'deck-count' + (f.badgeOver ? ' over' : '')}>{f.badge ?? f.count}</span>
        </header>
        <div className="deck-bar" aria-hidden="true"><i style={{ width: f.pct + '%' }} /></div>
        <div className="deck-stage" {...bind} style={dx ? { transform: `translateX(${dx}px)`, opacity: 1 + dx / 500, transition: 'none' } : undefined}>
          <div className="deck-slide" key={slideKey}>{children}</div>
        </div>
        {panel}
        <div className="deck-tools">
          <button className="deck-tool" onClick={f.onList} aria-label="Ejercicios de la sesión"><Icon n="layers" /><span>Sesión</span></button>
          {tools}
          <span className="grow" />
          <button className="deck-tool" onClick={f.onSettings} aria-label="Ajustes"><Icon n="settings" /><span>Ajustes</span></button>
        </div>
      </div>
      {after}
    </div>
  )
}

// Panel de abajo: lo de ahora, lo siguiente y el botón redondo grande
export function DeckPanel({ title, sub, children, onGo, icon = 'next', label, rest }) {
  return (
    <div className={'deck-panel' + (rest ? ' rest' : '')}>
      <div className="deck-now">
        <div className="deck-set-t">{title}</div>
        {children}
        {sub && <div className="deck-next">{sub}</div>}
      </div>
      {onGo && <button className="deck-go" onClick={() => { unlockAudio(); onGo() }} aria-label={label}><Icon n={icon} /></button>}
    </div>
  )
}

// Descanso: anillo con la cuenta atrás, +15 s y lo que viene después
export function RestSlide({ rest, left, next, loc, setRest, canUndo, undo }) {
  const R = 100, C = 2 * Math.PI * R, p = rest.total ? left / rest.total : 0
  return (
    <div className={'deck-rest' + (left <= 0 ? ' over' : '')}>
      <div className="deck-ring">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <circle cx="120" cy="120" r={R} className="cd-bg" />
          <circle cx="120" cy="120" r={R} className="cd-fg" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 120 120)" />
        </svg>
        <div className="deck-ring-n">
          <span className="muted"><Icon n="alarm" /> Descanso</span>
          <b>{left > 0 ? fmtTime(left) : '¡Vamos!'}</b>
          <button className="chip" onClick={() => setRest({ ...rest, end: rest.end + 15000, total: rest.total + 15 })}><Icon n="plus" /> 15 s</button>
        </div>
      </div>
      {next && (
        <div className="deck-upnext">
          <Thumb ex={next.ex} />
          <div className="grow">
            <div className="muted small">{next.same ? 'Ahora' : 'Siguiente'}</div>
            <b>{next.title}</b>
            <div className="small">{next.line}{!next.same && !next.block && <ZoneTag ex={next.ex} loc={loc} />}</div>
            {!next.same && next.settings && <div className="small muted"><Icon n="settings" /> {next.settings}</div>}
            {next.warm && <div className="small muted"><Icon n="fire" /> Empieza con las series de aproximación</div>}
          </div>
          {!next.block && next.w > 0 && usesPlates(next.ex) && <PlateButton weight={next.w} loc={loc} label="Discos" />}
        </div>
      )}
      {canUndo && <button className="link small" onClick={undo}><Icon n="undo" /> Deshacer la última serie</button>}
    </div>
  )
}

// Botón con el valor (peso, reps, segundos…) que abre la hoja para ajustarlo
export function ValueChip({ f, value, onClick }) {
  return (
    <button className="deck-val" onClick={onClick}>
      <b>{value === '' || value == null ? '—' : String(value).replace('.', ',')}</b><span>{FIELD_LABEL[f]}</span>
    </button>
  )
}

// Hoja para ajustar un valor con − / + (el peso, por los pesos que hay si se conocen)
export function ValueSheet({ f, title, value, loads, loc, onChange, onClose }) {
  const stepOf = (v, dir) => {
    v = +v || 0
    if (f === 'w') {
      if (loads?.length) return dir > 0 ? nextLoad(loads, v) : [...loads].reverse().find((x) => x < v - 1e-6) ?? loads[0]
      return Math.max(0, round2(v + dir * 2.5))
    }
    return Math.max(0, v + dir * (f === 'r' ? 1 : f === 't' ? 5 : 10))
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="deck-stepper">
        <button className="btn big" onClick={() => onChange(stepOf(value, -1))} aria-label="Menos"><Icon n="minus" /></button>
        <input type="number" inputMode="decimal" step={f === 'w' ? 0.5 : 1} value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={FIELD_LABEL[f]} />
        <button className="btn big" onClick={() => onChange(stepOf(value, 1))} aria-label="Más"><Icon n="plus" /></button>
      </div>
      {f === 'w' && loads?.length > 0 && <p className="muted small center">Se mueve por los pesos que hay en {loc?.name || 'el lugar'}.</p>}
      <button className="btn primary block big" onClick={onClose}><Icon n="check" /> Listo</button>
    </Modal>
  )
}
