// Bloques de la sesión en marcha: guía (calentamiento/estiramiento), rondas (circuito, AMRAP, For time) e intervalos (EMOM, Tabata)
import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import ZoneTag from '../components/ZoneTag'
import { FIELD_LABEL, METRICS, fmtTime } from '../data'
import { BLOCK_TYPES, blockLabel, blockSummary } from '../blocks'
import { Countdown, beep, keepAwake, tick, unlockAudio } from '../components/timer'
import { Thumb } from '../components/ui'

const isTimed = (ex) => ex?.metric === 'tiempo' || ex?.metric === 'cardio'
const amount = (it, ex) => (isTimed(ex) ? `${it.target.reps} s` : `${it.target.reps} reps`) + (it.sets[0]?.w ? ` · ${it.sets[0].w} kg` : '')

export default function BlockRunner(props) {
  const t = props.blk.type
  if (t === 'calentamiento' || t === 'estiramiento') return <GuideBlock {...props} />
  if (t === 'emom' || t === 'tabata') return <IntervalBlock {...props} />
  return <RoundsBlock {...props} />
}

function BlockHead({ blk, children }) {
  return (
    <div className="bh">
      <span className={'blk-ico t-' + blk.type}><Icon n={BLOCK_TYPES[blk.type]?.icon || 'layers'} /></span>
      <div className="grow">
        <div className="muted small">{BLOCK_TYPES[blk.type]?.label.toUpperCase()}{blockSummary(blk) ? ' · ' + blockSummary(blk) : ''}</div>
        {blk.name && <b>{blk.name}</b>}
      </div>
      {children}
    </div>
  )
}

// ---------- Calentamiento / estiramiento: lista guía, no se guarda
function GuideBlock({ blk, all, exMap, update, onSkip, onInfo }) {
  const [timer, setTimer] = useState(null) // uid
  const setStatus = (uid, status) => update((st) => ({ ...st, items: st.items.map((i) => (i.uid === uid ? { ...i, status, sets: i.sets.map((x) => ({ ...x, done: status === 'done' })) } : i)) }))
  const finishAll = () => update((st) => ({ ...st, items: st.items.map((i) => (i.circuit === all[0].circuit && i.status === 'pending' ? { ...i, status: 'done' } : i)) }))
  const tItem = timer && all.find((i) => i.uid === timer)
  return (
    <div className="card current runner">
      <BlockHead blk={blk} />
      <h2 className="exname">{blockLabel(blk)}</h2>
      <p className="muted small">Sigue la lista a tu ritmo. Esta parte no se guarda en el historial.</p>
      <div className="list guide">
        {all.map((it) => {
          const ex = exMap[it.exercise_id]
          const done = it.status === 'done'
          return (
            <div key={it.uid} className={'item guide-row' + (done ? ' done' : '')}>
              <Thumb ex={ex} />
              <button className="link-row grow" onClick={() => onInfo(it.uid)}>
                <b>{ex?.name || it.exercise_id}</b>
                <div className="muted small">{it.target.sets > 1 ? it.target.sets + ' × ' : ''}{amount(it, ex)}<ZoneTag ex={ex} /></div>
              </button>
              {isTimed(ex) && !done && <button className="tick go" aria-label="Empezar cuenta atrás" onClick={() => { keepAwake(); unlockAudio(); setTimer(it.uid) }}><Icon n="play" /></button>}
              <button className={'tick' + (done ? ' on' : '')} aria-label="Hecho" onClick={() => setStatus(it.uid, done ? 'pending' : 'done')}><Icon n="check" /></button>
            </div>
          )
        })}
      </div>
      <button className="btn primary huge block" onClick={finishAll}><Icon n="check" /> {blockLabel(blk)} hecho</button>
      <button className="btn block" onClick={onSkip}><Icon n="close" /> Saltar bloque</button>
      {tItem && (
        <Countdown secs={+tItem.target.reps || 30} title={exMap[tItem.exercise_id]?.name} sub={blockLabel(blk)}
          onCancel={() => setTimer(null)} onFinish={() => { setTimer(null); setStatus(tItem.uid, 'done') }} />
      )}
    </div>
  )
}

// ---------- Circuito, AMRAP y For time: un ejercicio en grande; se pasa al siguiente con un toque
function RoundsBlock({ blk, group, exMap, now, update, onRest, clearRest, onSkip, onInfo }) {
  const amrap = blk.type === 'amrap', ft = blk.type === 'fortime'
  const [timer, setTimer] = useState(false)
  const head = group[0]
  const clockKey = amrap ? 'amrapStart' : 'ftStart'
  const start = head[clockKey]
  const limit = amrap ? (+blk.minutes || 0) * 60 : ft ? (+blk.cap || 0) * 60 : 0
  const elapsed = start ? (now - start) / 1000 : 0
  const left = limit && start ? Math.max(0, limit - elapsed) : null
  const timeUp = left === 0
  const beeped = useRef(false)
  useEffect(() => {
    if (timeUp && !beeped.current) { beeped.current = true; beep(); setTimeout(beep, 700); navigator.vibrate?.([400, 150, 400]); clearRest() }
  }, [timeUp]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = Math.min(...group.map((it) => { const k = it.sets.findIndex((x) => !x.done); return k < 0 ? it.sets.length : k }))
  const ci = Math.max(0, group.findIndex((it) => it.sets[r] && !it.sets[r].done))
  const it = group[ci]
  const ex = exMap[it.exercise_id]
  const rounds = head.sets.length
  const n = group.length
  const nextIt = ci < n - 1 ? group[ci + 1] : (!amrap && r >= rounds - 1 ? null : group[0])
  const fields = (METRICS[ex?.metric] || METRICS.peso_reps).fields
  const ids = new Set(group.map((g) => g.uid))
  const setsOf = (fn) => update((st) => ({ ...st, items: st.items.map((x) => (ids.has(x.uid) ? fn(x) : x)) }))
  const setField = (patch) => update((st) => ({ ...st, items: st.items.map((x) => (x.uid === it.uid ? { ...x, sets: x.sets.map((s, j) => (j === r ? { ...s, ...patch } : s)) } : x)) }))
  const startClock = () => { keepAwake(); unlockAudio(); update((st) => ({ ...st, items: st.items.map((x) => (x.uid === head.uid ? { ...x, [clockKey]: Date.now() } : x)) })) }

  // Cierra el bloque: guarda lo hecho (y el tiempo en For time)
  const finishBlock = (time) => setsOf((x) => {
    const sets = x.sets.filter((s) => s.done)
    const res = ft && x.uid === head.uid ? { result: { time: Math.round(time ?? elapsed) } } : amrap && x.uid === head.uid ? { result: { rounds: r, reps: group.filter((g) => g.sets[r]?.done).length } } : {}
    return { ...x, ...res, sets: sets.length ? sets : x.sets, status: sets.length ? 'done' : 'skipped' }
  })

  const done = (extra = {}) => {
    const lastInRound = ci === n - 1
    const finalRound = !amrap && r >= rounds - 1
    if (lastInRound && finalRound) {
      // última repetición del bloque
      setsOf((x) => {
        const sets = x.sets.map((s, j) => (x.uid === it.uid && j === r ? { ...s, ...extra, done: true } : s))
        const res = ft && x.uid === head.uid ? { result: { time: Math.round(elapsed) } } : {}
        return { ...x, ...res, sets, status: 'done' }
      })
      beep(); navigator.vibrate?.([200, 100, 200])
      return
    }
    setsOf((x) => {
      let sets = x.sets.map((s, j) => (x.uid === it.uid && j === r ? { ...s, ...extra, done: true } : s))
      if (amrap && lastInRound) sets = [...sets, { ...sets[r], done: false }] // AMRAP: otra ronda
      return { ...x, sets }
    })
    const rest = lastInRound ? (blk.legacy ? +group[n - 1].target.rest || 0 : +blk.restRound || 0) : +it.target.rest || 0
    onRest(rest)
  }

  // AMRAP y For time necesitan arrancar el reloj
  if ((amrap || ft) && !start) return (
    <div className="card current runner">
      <BlockHead blk={blk} />
      <h2 className="exname">{blockLabel(blk)}</h2>
      <p className="muted small">{amrap ? `Tantas rondas como puedas en ${blk.minutes} min.` : `Completa ${rounds} rondas lo antes posible${blk.cap ? ` (límite ${blk.cap} min)` : ''}.`} Pasas de ejercicio con un toque.</p>
      <ol className="runlist">{group.map((g) => <li key={g.uid}><b>{exMap[g.exercise_id]?.name}</b> <span className="muted">· {amount(g, exMap[g.exercise_id])}</span></li>)}</ol>
      <button className="btn primary big block" onClick={startClock}><Icon n="play" /> Empezar {amrap ? `(${blk.minutes} min)` : 'cronómetro'}</button>
      <button className="btn block" onClick={onSkip}><Icon n="close" /> Saltar bloque</button>
    </div>
  )

  return (
    <div className={'card current runner' + (timeUp ? ' over' : '')}>
      <BlockHead blk={blk}>
        {start && <div className={'clock' + (timeUp ? ' over' : '')}>{left !== null ? (timeUp ? '¡Tiempo!' : fmtTime(left)) : fmtTime(elapsed)}</div>}
      </BlockHead>
      <div className="run-pos">
        <span>{amrap ? `Ronda ${r + 1}` : `Ronda ${r + 1} de ${rounds}`}</span>
        <span className="dots">{group.map((g, k) => <i key={g.uid} className={k < ci ? 'ok' : k === ci ? 'cur' : ''} />)}</span>
      </div>
      {timeUp ? (
        <div className="center">
          <h2 className="exname">{amrap ? `${r} rondas${ci ? ` + ${ci} ejercicios` : ''}` : 'Tiempo límite'}</h2>
          <button className="btn primary big block" onClick={() => finishBlock(limit)}><Icon n="check" /> Guardar resultado</button>
        </div>
      ) : (
        <>
          <div className="run-ex" onClick={() => onInfo(it.uid)}>
            <span className="run-letter">{String.fromCharCode(65 + ci)}</span>
            <div className="grow">
              <h2 className="exname big">{ex?.name || it.exercise_id}</h2>
              <div className="run-amount">{isTimed(ex) ? `${it.sets[r]?.t || it.target.reps} s` : `${it.sets[r]?.r || it.target.reps} reps`}{it.sets[r]?.w ? ` · ${it.sets[r].w} kg` : ''}</div>
              <div className="small muted"><ZoneTag ex={ex} prefix="" /></div>
            </div>
            <button className="icon" aria-label="Técnica"><Icon n="info" /></button>
          </div>
          <div className="run-fields">
            {fields.map((f) => (
              <label key={f}>{FIELD_LABEL[f]}<input type="number" inputMode="decimal" step={f === 'w' ? 0.5 : 1} value={it.sets[r]?.[f] ?? ''} onChange={(e) => setField({ [f]: e.target.value })} /></label>
            ))}
          </div>
          {isTimed(ex) && <button className="btn big block" onClick={() => { keepAwake(); unlockAudio(); setTimer(true) }}><Icon n="play" /> Empezar cuenta atrás</button>}
          <button className="btn primary huge block" onClick={() => done()}><Icon n="check" /> Hecho{nextIt ? <span className="next-lbl">Siguiente: {exMap[nextIt.exercise_id]?.name}</span> : ''}</button>
        </>
      )}
      <div className="row gap run-foot">
        {(amrap || ft) && !timeUp && <button className="btn grow" onClick={() => finishBlock()}><Icon n="flag" /> Terminar bloque</button>}
        <button className="btn grow" onClick={onSkip}><Icon n="close" /> Saltar bloque</button>
      </div>
      {timer && (
        <Countdown secs={+(it.sets[r]?.t || it.target.reps) || 30} title={ex?.name} sub={amrap ? `Ronda ${r + 1}` : `Ronda ${r + 1} de ${rounds}`}
          onCancel={() => setTimer(false)} onFinish={(t) => { setTimer(false); done({ t }) }} />
      )}
    </div>
  )
}

// ---------- EMOM y Tabata: el reloj manda; los ejercicios se alternan en cada intervalo
const PREP = 5
function IntervalBlock({ blk, group, exMap, now, update, clearRest, onSkip, onInfo }) {
  const emom = blk.type === 'emom'
  const head = group[0]
  const n = group.length
  const period = emom ? (+blk.every || 60) : (+blk.work || 20) + (+blk.rest || 0)
  const work = emom ? period : +blk.work || 20
  const total = emom ? Math.max(1, Math.round(((+blk.minutes || 10) * 60) / period)) : +blk.rounds || 8
  const start = head.ivStart
  const paused = head.ivPaused
  const el = start ? ((paused || now) - start) / 1000 : 0
  const prep = start && el < 0
  const idx = start ? Math.floor(Math.max(0, el) / period) : 0
  const inP = Math.max(0, el) - idx * period
  const phase = inP < work ? 'work' : 'rest'
  const phaseLeft = phase === 'work' ? work - inP : period - inP
  const finished = start && idx >= total
  const cur = group[idx % n]
  const nxt = group[(idx + 1) % n]
  const ex = exMap[cur.exercise_id]
  const ids = new Set(group.map((g) => g.uid))
  const patchHead = (p) => update((st) => ({ ...st, items: st.items.map((x) => (x.uid === head.uid ? { ...x, ...p } : x)) }))

  // Guarda los intervalos completados como series hechas
  const record = (completed) => update((st) => ({
    ...st, items: st.items.map((x) => {
      if (!ids.has(x.uid)) return x
      const k = group.findIndex((g) => g.uid === x.uid)
      const cnt = completed > k ? Math.ceil((completed - k) / n) : 0
      if (!cnt) return { ...x, status: 'skipped' }
      const base = x.sets[0] || {}
      const timed = isTimed(exMap[x.exercise_id])
      const sets = Array.from({ length: cnt }, () => ({ ...base, r: emom && !timed ? base.r || x.target.reps : '', t: emom ? (timed ? x.target.reps : '') : work, done: true }))
      return { ...x, sets, status: 'done', ivStart: undefined, ivPaused: undefined }
    }),
  }))

  // Pitidos: 3-2-1 al final de cada fase y pitido largo al cambiar
  const shown = prep ? Math.ceil(-el) : Math.ceil(phaseLeft)
  const key = useRef('')
  useEffect(() => {
    if (!start || paused) return
    const k = (prep ? 'p' : idx + phase) + ':' + shown
    if (key.current === k) return
    const changed = key.current && key.current.split(':')[0] !== k.split(':')[0]
    key.current = k
    if (finished) return
    if (changed) { beep(); navigator.vibrate?.(300) } else if (shown >= 1 && shown <= 3) { tick(); navigator.vibrate?.(60) }
  }, [start, paused, prep, idx, phase, shown, finished])
  const recorded = useRef(false)
  useEffect(() => {
    if (finished && !recorded.current) { recorded.current = true; beep(); setTimeout(beep, 600); record(total) }
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { clearRest() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setW = (uid, w) => update((st) => ({ ...st, items: st.items.map((x) => (x.uid === uid ? { ...x, sets: x.sets.map((s) => ({ ...s, w })) } : x)) }))

  if (!start) return (
    <div className="card current runner">
      <BlockHead blk={blk} />
      <h2 className="exname">{blockLabel(blk)}</h2>
      <p className="muted small">{emom ? `Al empezar cada ${period === 60 ? 'minuto' : `intervalo de ${period} s`} haces el ejercicio que toca; lo que te sobre es descanso. Se alternan en orden.` : `${work} s de trabajo y ${blk.rest} s de descanso, ${total} veces. Los ejercicios se alternan en cada intervalo.`} El reloj avanza solo, con pitidos.</p>
      <div className="list">
        {group.map((g, k) => {
          const e = exMap[g.exercise_id]
          return (
            <div key={g.uid} className="item">
              <span className="run-letter sm">{String.fromCharCode(65 + k)}</span>
              <button className="link-row grow" onClick={() => onInfo(g.uid)}><b>{e?.name}</b><div className="muted small">{emom ? amount(g, e) : `${work} s`}<ZoneTag ex={e} /></div></button>
              {!isTimed(e) && <label className="w-in">kg<input type="number" inputMode="decimal" step="0.5" value={g.sets[0]?.w ?? ''} onChange={(ev) => setW(g.uid, ev.target.value)} /></label>}
            </div>
          )
        })}
      </div>
      <button className="btn primary big block" onClick={() => { keepAwake(); unlockAudio(); patchHead({ ivStart: Date.now() + PREP * 1000, ivPaused: null }) }}><Icon n="play" /> Empezar ({emom ? `${blk.minutes} min` : `${total} intervalos`})</button>
      <button className="btn block" onClick={onSkip}><Icon n="close" /> Saltar bloque</button>
    </div>
  )

  const R = 140, C = 2 * Math.PI * R
  const frac = prep ? -el / PREP : phaseLeft / (phase === 'work' ? work : period - work)
  return (
    <div className={'card current runner iv ' + (prep ? 'prep' : phase)}>
      <BlockHead blk={blk}><div className="clock">{Math.min(idx + 1, total)}/{total}</div></BlockHead>
      <div className="iv-phase">{prep ? 'Prepárate' : finished ? '¡Terminado!' : phase === 'work' ? (emom ? (period === 60 ? `Minuto ${idx + 1}` : `Intervalo ${idx + 1}`) : 'Trabajo') : 'Descanso'}</div>
      <div className="cd-ring iv-ring">
        <svg viewBox="0 0 300 300">
          <circle cx="150" cy="150" r={R} className="cd-bg" />
          <circle cx="150" cy="150" r={R} className="cd-fg" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(1, frac)))} transform="rotate(-90 150 150)" />
        </svg>
        <div className="cd-num"><b className={shown >= 60 ? 'long' : ''}>{shown >= 60 ? fmtTime(shown) : shown}</b>{paused && <span className="cd-lbl">En pausa</span>}</div>
      </div>
      {!finished && (
        <div className="iv-ex" onClick={() => onInfo(cur.uid)}>
          <div className="muted small">{prep ? 'Empiezas con' : phase === 'work' ? 'Ahora' : 'Después'}</div>
          <h2 className="exname big">{exMap[(prep || phase === 'work' ? cur : nxt).exercise_id]?.name}</h2>
          {(prep || phase === 'work') && <div className="run-amount">{emom ? amount(cur, ex) : `${work} s`}{!emom && cur.sets[0]?.w ? ` · ${cur.sets[0].w} kg` : ''}</div>}
          {phase === 'work' && !prep && idx + 1 < total && <div className="muted small">Después: {exMap[nxt.exercise_id]?.name}</div>}
        </div>
      )}
      <div className="row gap run-foot">
        {paused
          ? <button className="btn primary grow" onClick={() => patchHead({ ivStart: start + (Date.now() - paused), ivPaused: null })}><Icon n="play" /> Seguir</button>
          : <button className="btn grow" onClick={() => patchHead({ ivPaused: Date.now() })}><Icon n="pause" /> Pausa</button>}
        <button className="btn grow" onClick={() => record(prep ? 0 : idx)}><Icon n="flag" /> Terminar ya</button>
      </div>
    </div>
  )
}
