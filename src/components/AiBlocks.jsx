import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import Icon from './Icon'
import ZoneTag from './ZoneTag'
import { ExerciseInfo, ExercisePicker, Modal, Thumb, muscles } from './ui'
import { isAvailable } from '../data'
import { estMinutes } from '../pace'
import { BLOCK_TYPES, GROUPED, GUIDE_ONLY, blockMinutes, blockSummary, newBlock } from '../blocks'
import { isLadder, ladderRestText, ladderText } from '../ladder'

const timed = (ex) => ex?.metric === 'tiempo' || ex?.metric === 'cardio'

// Bloque de la IA con la configuración por defecto de su tipo (para resúmenes y minutos)
export const fullBlock = (b) => ({ ...newBlock(b.type), ...Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && v !== null && k !== 'items')), items: b.items })
// con `pace` (tu ritmo del historial, ver pace.js) la estimación es la realista; sin él, la fórmula
export const aiMinutes = (blocks, exMap, pace) => Math.round(pace ? estMinutes(blocks, exMap, pace) : (blocks || []).reduce((a, b) => a + blockMinutes(fullBlock(b), exMap), 0))

// Ejercicios parecidos: mismo músculo principal, disponibles en el lugar; primero los de la misma métrica
export function similarExercises(ex, exercises, loc, exclude = new Set(), n = 8) {
  if (!ex) return []
  const prim = new Set(ex.primary_muscles), sec = new Set(ex.secondary_muscles)
  return exercises.filter((e) => e.id !== ex.id && !exclude.has(e.id) && isAvailable(e, loc)).map((e) => {
    let s = 0
    for (const m of e.primary_muscles) s += prim.has(m) ? 3 : sec.has(m) ? 1 : 0
    for (const m of e.secondary_muscles) s += prim.has(m) ? 1 : 0
    if (s < 3) return null
    if (e.metric === ex.metric) s += 2
    if (e.category === ex.category) s += 1
    if (!e.created_by && e.images?.length) s += 0.5
    return [s, e]
  }).filter(Boolean).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, e]) => e)
}

// Cambia el ejercicio de un elemento conservando series, repeticiones y descanso (ajustados si cambia la métrica)
export function swapItem(it, from, to) {
  const o = { ...it, exercise_id: to.id, note: '' }
  if (timed(from) !== timed(to)) { o.reps = timed(to) ? 30 : 10; o.scheme = undefined; o.ladder = undefined; o.weight = undefined }
  if (to.metric !== 'peso_reps') o.weight = undefined
  if (to.metric !== 'distancia' && to.metric !== 'cardio') o.dist = undefined
  // el plan B pasa a ser el ejercicio de antes (y los demás sustitutos)
  if (it.alts?.length) o.alts = [from.id, ...it.alts.filter((id) => id !== to.id && id !== from.id)].slice(0, 2)
  return o
}

const amount = (it, b, ex) => {
  if (b.type === 'normal' && isLadder(it)) return [ladderText(it, timed(ex)), it.weight ? `${it.weight} kg` : '', `descanso ${ladderRestText(it)}`].filter(Boolean).join(' · ')
  const reps = (it.scheme ? it.scheme.join('-') : it.reps) + (timed(ex) ? ' s' : ' reps')
  const grouped = GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type)
  return [grouped ? reps : `${it.sets} × ${reps}`, it.dist ? `${it.dist} m` : '', it.weight ? `${it.weight} kg` : '', !grouped && it.rest ? `descanso ${it.rest} s` : ''].filter(Boolean).join(' · ')
}

// Propuesta de la IA por bloques: tocar un ejercicio abre su ficha, con «Cambiar» y «Quitar»
// extra(it, b, { swap, remove }): contenido opcional bajo cada ejercicio (p. ej. en la preparación de la sesión)
export default function AiBlocks({ blocks, onChange, loc, extra }) {
  const { exMap, exercises } = useStore()
  const [sel, setSel] = useState(null) // { b, j }
  const [mode, setMode] = useState('info') // info | swap | search
  const cur = sel && blocks[sel.b]?.items[sel.j]
  const ex = cur && exMap[cur.exercise_id]
  const close = () => { setSel(null); setMode('info') }
  const used = new Set(blocks.flatMap((b) => b.items.map((i) => i.exercise_id)))

  const remove = () => {
    onChange(blocks.map((b, k) => (k === sel.b ? { ...b, items: b.items.filter((_, j) => j !== sel.j) } : b)).filter((b) => b.items.length))
    close()
  }
  const replace = (to) => {
    onChange(blocks.map((b, k) => (k === sel.b ? { ...b, items: b.items.map((it, j) => (j === sel.j ? swapItem(it, ex, to) : it)) } : b)))
    close()
  }

  const alts = mode === 'swap' ? similarExercises(ex, exercises, loc, used) : []
  const portal = (node) => createPortal(node, document.body)

  return (
    <>
      {blocks.map((b, k) => (
        <div key={k} className={'imp-block blk-' + b.type}>
          <div className="imp-bh"><span className={'blk-ico t-' + b.type}><Icon n={BLOCK_TYPES[b.type]?.icon || 'muscle'} /></span><b>{b.name || BLOCK_TYPES[b.type]?.label}</b>
            <span className="muted small">{blockSummary(fullBlock(b))}</span></div>
          <div className="list">
            {b.items.map((it, j) => {
              const e = exMap[it.exercise_id]
              return (
                <div key={it._k || j} className="ai-row">
                <button className="item ai-item" onClick={() => { setSel({ b: k, j }); setMode('info') }}>
                  <Thumb ex={e} />
                  <div className="grow">
                    <b>{e?.name || it.exercise_id}</b>
                    <div className="muted small">{amount(it, b, e)}{loc && <ZoneTag ex={e} loc={loc} />}</div>
                    {it.note && <div className="small ai-note">{it.note}</div>}
                  </div>
                  <Icon n="info" />
                </button>
                {extra && e && extra(it, b, {
                  swap: (to) => onChange(blocks.map((bb, kk) => (kk === k ? { ...bb, items: bb.items.map((x, jj) => (jj === j ? swapItem(x, e, to) : x)) } : bb))),
                  remove: () => onChange(blocks.map((bb, kk) => (kk === k ? { ...bb, items: bb.items.filter((_, jj) => jj !== j) } : bb)).filter((bb) => bb.items.length)),
                })}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {cur && ex && mode !== 'search' && portal(
        <Modal title={mode === 'swap' ? `Cambiar «${ex.name}»` : ex.name} onClose={close}>
          {mode === 'info' ? (
            <div className="col gap">
              <ExerciseInfo ex={ex} />
              <div className="row gap sticky-actions">
                <button className="btn danger" onClick={remove}><Icon n="trash" /> Quitar</button>
                <button className="btn grow" onClick={() => setMode('swap')}><Icon n="swap" /> Cambiar</button>
                <button className="btn primary grow" onClick={close}><Icon n="check" /> Mantener</button>
              </div>
            </div>
          ) : (
            <div className="col gap">
              <p className="muted small">Se conservan las series, repeticiones y descanso{loc ? `. Solo ejercicios que puedes hacer en ${loc.name}` : ''}.</p>
              <div className="list">
                {alts.map((e) => (
                  <button key={e.id} className="item" onClick={() => replace(e)}>
                    <Thumb ex={e} />
                    <div className="grow"><b>{e.name}</b><div className="muted small">{muscles(e.primary_muscles)}{loc && <ZoneTag ex={e} loc={loc} />}</div></div>
                    <Icon n="swap" />
                  </button>
                ))}
                {!alts.length && <p className="muted center small">No hay ejercicios parecidos con este material.</p>}
              </div>
              <button className="btn" onClick={() => setMode('search')}><Icon n="search" /> Buscar en la biblioteca</button>
              <button className="link center" onClick={() => setMode('info')}><Icon n="back" /> Volver a la ficha</button>
            </div>
          )}
        </Modal>,
      )}
      {cur && ex && mode === 'search' && portal(
        <ExercisePicker title={`Cambiar «${ex.name}» por…`} location={loc || undefined} onClose={() => setMode('swap')} onPick={replace} />,
      )}
    </>
  )
}
