// Calculadora de discos: un toque junto al peso muestra qué discos poner en cada lado.
import { useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { Modal } from './ui'
import { go } from '../nav'
import { BARS, PLATE_COLOR, kgTxt, loadBar, plateCfg } from '../plates'

export function PlateButton({ weight, loc, label, className = '', onApply }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={'plate-btn ' + className} title="¿Qué discos pongo?" aria-label="Calcular discos"
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}><Icon n="plates" />{label}</button>
      {open && <PlateCalc weight={weight} loc={loc} onApply={onApply} onClose={() => setOpen(false)} />}
    </>
  )
}

export default function PlateCalc({ weight, loc, onClose, onApply }) {
  const cfg = plateCfg(loc)
  const [w, setW] = useState(+weight || cfg.bar + 20)
  const [bar, setBar] = useState(cfg.bar)
  const r = loadBar(w, { bar, sizes: cfg.sizes })
  const useW = r.under ? null : r.exact ? +w : r.got
  const bars = [...new Set([cfg.bar, ...BARS])]
  const step = (d) => setW((x) => Math.max(0, Math.round(((+x || 0) + d) * 100) / 100))
  return createPortal(
    <Modal title="Discos por lado" onClose={onClose}>
      <div className="col gap plates">
        <div className="plates-w">
          <button className="icon" onClick={() => step(-2.5)} aria-label="Menos 2,5 kg"><Icon n="minus" /></button>
          <label className="grow"><input type="number" inputMode="decimal" step="0.5" value={w} onChange={(e) => setW(e.target.value)} /> <span>kg en total</span></label>
          <button className="icon" onClick={() => step(2.5)} aria-label="Más 2,5 kg"><Icon n="plus" /></button>
        </div>
        <div className="bar-viz" aria-hidden="true">
          <span className="bar-shaft" />
          <span className="bar-collar" />
          {r.side.map((p, i) => (
            <span key={i} className="plate" style={{ background: PLATE_COLOR[p] || '#888', height: `${Math.max(34, Math.min(100, 30 + p * 2.8))}%`, width: p >= 10 ? 18 : p >= 2.5 ? 13 : 9 }}>
              <small>{kgTxt(p)}</small>
            </span>
          ))}
          <span className="bar-sleeve" />
        </div>
        {r.under
          ? <p className="warn"><Icon n="warn" /> Es menos que la barra sola ({kgTxt(bar)} kg).</p>
          : <p className="plates-txt">{r.side.length ? <>En cada lado: <b>{r.side.map(kgTxt).join(' + ')}</b> kg</> : 'Solo la barra'}</p>}
        {!r.under && !r.exact && <p className="warn small"><Icon n="warn" /> Con tus discos no sale exacto: lo más cercano por debajo es {kgTxt(r.got)} kg.</p>}
        {onApply && useW > 0 && +useW !== +weight && (
          <button className="btn primary block" onClick={() => { onApply(useW); onClose() }}><Icon n="check" /> Usar {kgTxt(useW)} kg en el ejercicio</button>
        )}
        <label>Barra
          <select value={bar} onChange={(e) => setBar(+e.target.value)}>
            {bars.map((b) => <option key={b} value={b}>{b ? `${kgTxt(b)} kg` : 'Sin barra (solo discos)'}{b === cfg.bar ? ' · la de este lugar' : ''}</option>)}
          </select>
        </label>
        <p className="muted small">Discos de {loc?.name || 'este lugar'}: {[...cfg.sizes].sort((a, b) => b - a).map(kgTxt).join(', ')} kg.
          {loc?.id && <> <button className="link small" onClick={() => { onClose(); go('lugares', loc.id) }}>Cambiarlos</button></>}</p>
      </div>
    </Modal>,
    document.body,
  )
}
