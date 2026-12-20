// Bloques de la sesión en marcha: guía (calentamiento/estiramiento), rondas (circuito, AMRAP, For time) e intervalos (EMOM, Tabata)
import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import ZoneTag from '../components/ZoneTag'
import { FIELD_LABEL, METRICS, fmtTime } from '../data'
import { BLOCK_TYPES, blockLabel, blockSummary } from '../blocks'
import { Countdown, beep, keepAwake, tick, unlockAudio, vibrate } from '../components/timer'
import { ExerciseAnim, Thumb, muscles } from '../components/ui'
import { DeckFrame, DeckPanel, RestSlide, TimerFace, ValueChip, ValueSheet, useDeckTimer } from '../components/deckkit'
import { deckPrefs } from '../deckprefs'
import { useStore } from '../store'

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
function GuideBlock({ blk, all, exMap, update, onSkip, onInfo, deck, f, paused }) {
  const [timer, setTimer] = useState(null) // uid (pantalla clásica)
  const setStatus = (uid, status) => update((st) => ({ ...st, items: st.items.map((i) => (i.uid === uid ? { ...i, status, sets: i.sets.map((x) => ({ ...x, done: status === 'done' })) } : i)) }))
  const finishAll = () => update((st) => ({ ...st, items: st.items.map((i) => (i.circuit === all[0].circuit && i.status === 'pending' ? { ...i, status: 'done' } : i)) }))
  const tItem = timer && all.find((i) => i.uid === timer)
  // Tarjetas: un ejercicio por ficha con su contador dentro; el primero lo arrancas tú, los siguientes arrancan solos
  const cur = deck ? all.find((i) => i.status === 'pending') : null
  const first = useRef(true)
  useEffect(() => { first.current = false }, [cur?.uid])
  const curEx = cur && exMap[cur.exercise_id]
  const tm = useDeckTimer({
    id: cur?.uid, secs: +cur?.target.reps || 30, paused,
    auto: !!cur && isTimed(curEx) && deckPrefs().auto && !first.current,
    onFinish: () => { if (cur) setStatus(cur.uid, 'done') },
  })
  const count = (
    tItem && !paused && !deck && (
      <Countdown secs={+tItem.target.reps || 30} title={exMap[tItem.exercise_id]?.name} sub={blockLabel(blk)}
        onCancel={() => setTimer(null)} onFinish={() => { setTimer(null); setStatus(tItem.uid, 'done') }} />
    )
  )
  if (deck && cur) {
    const ex = exMap[cur.exercise_id]
    const idx = all.indexOf(cur)
    const nx = all.slice(idx + 1).find((i) => i.status === 'pending')
    const hecho = () => setStatus(cur.uid, 'done')
    const prev = [...all].reverse().find((i) => i.status === 'done')
    const timedEx = isTimed(ex)
    return (
      <DeckFrame f={f} slideKey={cur.uid} onNext={hecho} onPrev={prev ? () => setStatus(prev.uid, 'pending') : undefined}
        panel={(
          <DeckPanel title={`${blockLabel(blk)} · ${idx + 1} de ${all.length}`} sub={nx ? `Siguiente: ${exMap[nx.exercise_id]?.name}` : 'Último del bloque'} onGo={hecho} label="Hecho, siguiente">
            {timedEx
              ? <TimerFace t={tm} extra={cur.sets[0]?.w ? <span className="deck-val static"><b>{String(cur.sets[0].w).replace('.', ',')}</b><span>kg</span></span> : null} />
              : <div className="deck-vals"><span className="deck-val static"><b>{cur.target.sets > 1 ? `${cur.target.sets} × ` : ''}{cur.target.reps}</b><span>reps</span></span>{cur.sets[0]?.w ? <span className="deck-val static"><b>{String(cur.sets[0].w).replace('.', ',')}</b><span>kg</span></span> : null}</div>}
          </DeckPanel>
        )}
        tools={(
          <>
            <button className="deck-tool" onClick={onSkip}><Icon n="close" /><span>Saltar bloque</span></button>
          </>
        )}>
        <div className="deck-head">
          <span className="muted small">{BLOCK_TYPES[blk.type]?.label.toUpperCase()}{blk.name ? ` · ${blk.name}` : ''} · SIN GUARDAR EN EL HISTORIAL</span>
          <h2 className="deck-name">{ex?.name || cur.exercise_id}</h2>
          <div className="muted small">{muscles(ex?.primary_muscles || [])}<ZoneTag ex={ex} /></div>
        </div>
        <button className="deck-media" onClick={() => onInfo(cur.uid)} aria-label="Ver técnica"><ExerciseAnim ex={ex} size="fill" /></button>
        <div className="deck-dots-row"><span className="set-dots">{all.map((g) => <span key={g.uid} className={g.status === 'done' ? 'd' : g.uid === cur.uid ? 'n' : ''} />)}</span></div>
      </DeckFrame>
    )
  }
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
      {count}
    </div>
  )
}

// ---------- Circuito, AMRAP y For time: un ejercicio en grande; se pasa al siguiente con un toque
function RoundsBlock({ blk, group, exMap, now, update, onRest, clearRest, onSkip, onInfo, deck, f, rest, next, setRest, loc, paused, onNext, onApplyNext }) {
  const { loadsOf } = useStore()
  const [edit, setEdit] = useState(null)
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
    if (timeUp && !beeped.current) { beeped.current = true; beep(); setTimeout(beep, 700); vibrate([400, 150, 400]); clearRest() }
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
  // Tarjetas: contador dentro de la ficha; arranca solo salvo que vengas de un descanso (ahí lo arrancas tú)
  const dkey = `${it.uid}:${r}`
  const prevRest = useRef(true)
  useEffect(() => { prevRest.current = !!rest }, [dkey, !!rest]) // eslint-disable-line react-hooks/exhaustive-deps
  const tm = useDeckTimer({
    id: dkey, secs: +(it.sets[r]?.t || it.target.reps) || 30, paused,
    auto: deck && !rest && !timeUp && (!!start || (!amrap && !ft)) && isTimed(ex) && deckPrefs().auto && !prevRest.current,
    onFinish: (w) => { if (deck && !rest && !timeUp) done({ t: w }) },
  })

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
      beep(); vibrate([200, 100, 200])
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

  if (deck) {
    const restLeft = rest ? Math.max(0, (rest.end - now) / 1000) : 0
    const ff = { ...f, badge: start ? (left !== null ? (timeUp ? '¡Tiempo!' : fmtTime(left)) : fmtTime(elapsed)) : f.count, badgeOver: timeUp }
    const tools = (
      <>
        {(amrap || ft) && start && !timeUp && <button className="deck-tool" onClick={() => finishBlock()}><Icon n="flag" /><span>Terminar bloque</span></button>}
        <button className="deck-tool" onClick={onSkip}><Icon n="close" /><span>Saltar bloque</span></button>
      </>
    )
    const go = () => done(isTimed(ex) && tm.worked > 0 ? { t: tm.worked } : {})
    const roundLbl = amrap ? `Ronda ${r + 1}` : `Ronda ${r + 1} de ${rounds}`
    const valOf = (fld) => (it.sets[r]?.[fld] !== '' && it.sets[r]?.[fld] != null ? it.sets[r][fld] : fld === 'r' || fld === 't' ? it.target.reps : '')
    const after = (
      <>
        {edit && <ValueSheet f={edit} title={`${ex?.name} · ${FIELD_LABEL[edit]}`} value={it.sets[r]?.[edit] ?? ''} loads={edit === 'w' ? loadsOf(ex, loc) : null} loc={loc} onChange={(v) => setField({ [edit]: v })} onClose={() => setEdit(null)} />}
      </>
    )
    if ((amrap || ft) && !start) {
      return (
        <DeckFrame f={ff} slideKey={'pre' + head.uid} onNext={startClock} tools={tools}
          panel={<DeckPanel title="Listo para empezar" sub={amrap ? `Tantas rondas como puedas en ${blk.minutes} min` : `${rounds} rondas lo antes posible${blk.cap ? ` (límite ${blk.cap} min)` : ''}`} icon="play" onGo={startClock} label={amrap ? 'Empezar' : 'Empezar cronómetro'} />}>
          <div className="deck-head">
            <span className="muted small">{BLOCK_TYPES[blk.type]?.label.toUpperCase()}{blk.name ? ` · ${blk.name}` : ''}</span>
            <h2 className="deck-name">{blockLabel(blk)}</h2>
          </div>
          <div className="deck-list">
            {group.map((g, k) => (
              <div key={g.uid} className="deck-li"><span className="run-letter sm">{String.fromCharCode(65 + k)}</span><div className="grow"><b>{exMap[g.exercise_id]?.name}</b><div className="muted small">{amount(g, exMap[g.exercise_id])}</div></div></div>
            ))}
          </div>
        </DeckFrame>
      )
    }
    if (timeUp) {
      return (
        <DeckFrame f={ff} slideKey="timeup" tools={tools} onNext={() => finishBlock(limit)}
          panel={<DeckPanel title="¡Tiempo!" sub="Guarda el resultado del bloque" icon="check" onGo={() => finishBlock(limit)} label="Guardar resultado" />}>
          <div className="deck-head"><h2 className="deck-name">{amrap ? `${r} rondas${ci ? ` + ${ci} ejercicios` : ''}` : 'Tiempo límite'}</h2></div>
        </DeckFrame>
      )
    }
    if (rest) {
      return (
        <DeckFrame f={ff} slideKey={'rest' + rest.end} onNext={() => setRest(null)} tools={tools} after={after}
          panel={<DeckPanel rest title={restLeft > 0 ? 'Descansando' : '¡Vamos!'} sub="Desliza o toca la flecha para saltar el descanso" onGo={() => setRest(null)} label="Saltar descanso" />}>
          <RestSlide rest={rest} left={restLeft} next={next} loc={loc} setRest={setRest} canUndo={false} onNext={onNext} onApply={onApplyNext} />
        </DeckFrame>
      )
    }
    return (
      <DeckFrame f={ff} slideKey={dkey} onNext={go} tools={tools} after={after}
        panel={(
          <DeckPanel title={`${roundLbl} · ejercicio ${ci + 1} de ${n}`} sub={nextIt ? `Siguiente: ${exMap[nextIt.exercise_id]?.name}` : 'Último de la ronda'} onGo={go} label="Hecho, siguiente">
            {isTimed(ex)
              ? <TimerFace t={tm} onEdit={() => setEdit('t')} extra={fields.includes('w') && <ValueChip f="w" value={valOf('w')} onClick={() => setEdit('w')} />} />
              : <div className="deck-vals">{fields.map((fld) => <ValueChip key={fld} f={fld} value={valOf(fld)} onClick={() => setEdit(fld)} />)}</div>}
          </DeckPanel>
        )}>
        <div className="deck-head">
          <span className="muted small">{BLOCK_TYPES[blk.type]?.label.toUpperCase()}{blk.name ? ` · ${blk.name}` : ''}</span>
          <h2 className="deck-name">{String.fromCharCode(65 + ci)}. {ex?.name || it.exercise_id}</h2>
          <div className="muted small">{muscles(ex?.primary_muscles || [])}<ZoneTag ex={ex} loc={loc} /></div>
        </div>
        <button className="deck-media" onClick={() => onInfo(it.uid)} aria-label="Ver técnica"><ExerciseAnim ex={ex} size="fill" /></button>
        <div className="deck-dots-row"><span className="set-dots">{group.map((g, k) => <span key={g.uid} className={k < ci ? 'd' : k === ci ? 'n' : ''} />)}</span></div>
      </DeckFrame>
    )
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
function IntervalBlock({ blk, group, exMap, now, update, clearRest, onSkip, onInfo, deck, f, loc }) {
  const { loadsOf } = useStore()
  const [edit, setEdit] = useState(null)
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
    if (changed) { beep(); vibrate(300) } else if (shown >= 1 && shown <= 3) { tick(); vibrate(60) }
  }, [start, paused, prep, idx, phase, shown, finished])
  const recorded = useRef(false)
  useEffect(() => {
    if (finished && !recorded.current) { recorded.current = true; beep(); setTimeout(beep, 600); record(total) }
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { clearRest() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setW = (uid, w) => update((st) => ({ ...st, items: st.items.map((x) => (x.uid === uid ? { ...x, sets: x.sets.map((s) => ({ ...s, w })) } : x)) }))

  const intro = emom ? `Al empezar cada ${period === 60 ? 'minuto' : `intervalo de ${period} s`} haces el ejercicio que toca; lo que te sobre es descanso. Se alternan en orden.` : `${work} s de trabajo y ${blk.rest} s de descanso, ${total} veces. Los ejercicios se alternan en cada intervalo.`
  const startIv = () => { keepAwake(); unlockAudio(); patchHead({ ivStart: Date.now() + PREP * 1000, ivPaused: null }) }
  const editG = edit && group.find((g) => g.uid === edit)
  const sheet = editG && <ValueSheet f="w" title={`${exMap[editG.exercise_id]?.name} · kg`} value={editG.sets[0]?.w ?? ''} loads={loadsOf(exMap[editG.exercise_id], loc)} loc={loc} onChange={(v) => setW(editG.uid, v)} onClose={() => setEdit(null)} />
  if (deck && !start) return (
    <DeckFrame f={f} slideKey={'pre' + head.uid} onNext={startIv} after={sheet}
      tools={<button className="deck-tool" onClick={onSkip}><Icon n="close" /><span>Saltar bloque</span></button>}
      panel={<DeckPanel title="Listo para empezar" sub={emom ? `${blk.minutes} min` : `${total} intervalos`} icon="play" onGo={startIv} label="Empezar" />}>
      <div className="deck-head">
        <span className="muted small">{BLOCK_TYPES[blk.type]?.label.toUpperCase()}{blk.name ? ` · ${blk.name}` : ''}</span>
        <h2 className="deck-name">{blockLabel(blk)}</h2>
        <p className="muted small">{intro} El reloj avanza solo, con pitidos.</p>
      </div>
      <div className="deck-list">
        {group.map((g, k) => {
          const e = exMap[g.exercise_id]
          return (
            <div key={g.uid} className="deck-li">
              <span className="run-letter sm">{String.fromCharCode(65 + k)}</span>
              <div className="grow"><b>{e?.name}</b><div className="muted small">{emom ? amount(g, e) : `${work} s`}</div></div>
              {!isTimed(e) && <ValueChip f="w" value={g.sets[0]?.w ?? ''} onClick={() => setEdit(g.uid)} />}
            </div>
          )
        })}
      </div>
    </DeckFrame>
  )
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
  if (deck) {
    const showEx = prep || phase === 'work' ? cur : nxt
    const sx = exMap[showEx.exercise_id]
    const title = prep ? 'Prepárate' : finished ? '¡Terminado!' : phase === 'work' ? (emom ? (period === 60 ? `Minuto ${idx + 1}` : `Intervalo ${idx + 1}`) : 'Trabajo') : 'Descanso'
    const rr = 100, CC = 2 * Math.PI * rr
    return (
      <DeckFrame f={{ ...f, badge: `${Math.min(idx + 1, total)}/${total}` }} slideKey={`${head.uid}:${prep ? 'p' : idx + phase}`} swipe={false}
        tools={<button className="deck-tool" onClick={() => record(prep ? 0 : idx)}><Icon n="flag" /><span>Terminar ya</span></button>}
        panel={(
          <DeckPanel title={title} icon={paused ? 'play' : 'pause'} label={paused ? 'Seguir' : 'Pausa'}
            onGo={finished ? undefined : paused ? () => patchHead({ ivStart: start + (Date.now() - paused), ivPaused: null }) : () => patchHead({ ivPaused: Date.now() })}
            sub={!finished && phase === 'work' && !prep && idx + 1 < total ? `Después: ${exMap[nxt.exercise_id]?.name}` : paused ? 'En pausa' : ''}>
            {!finished && (prep || phase === 'work') && <div className="deck-vals"><span className="deck-val static"><b>{emom ? (isTimed(ex) || !cur.target.reps ? `${cur.target.reps} s` : `${cur.target.reps}`) : `${work}`}</b><span>{emom && !isTimed(ex) ? 'reps' : emom ? '' : 's'}</span></span>{cur.sets[0]?.w ? <span className="deck-val static"><b>{String(cur.sets[0].w).replace('.', ',')}</b><span>kg</span></span> : null}</div>}
          </DeckPanel>
        )}>
        <div className={'deck-iv ' + (prep ? 'prep' : phase)}>
          <div className="deck-ring">
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <circle cx="120" cy="120" r={rr} className="cd-bg" />
              <circle cx="120" cy="120" r={rr} className="cd-fg" strokeDasharray={CC} strokeDashoffset={CC * (1 - Math.max(0, Math.min(1, frac)))} transform="rotate(-90 120 120)" />
            </svg>
            <div className="deck-ring-n">
              <span className="iv-phase sm">{title}</span>
              <b>{shown >= 60 ? fmtTime(shown) : shown}</b>
              {paused && <span className="muted">En pausa</span>}
            </div>
          </div>
        </div>
        {!finished && (
          <>
            <div className="deck-head">
              <span className="muted small">{prep ? 'EMPIEZAS CON' : phase === 'work' ? 'AHORA' : 'DESPUÉS'}</span>
              <h2 className="deck-name">{sx?.name}</h2>
            </div>
            <button className="deck-media" onClick={() => onInfo(showEx.uid)} aria-label="Ver técnica"><ExerciseAnim ex={sx} size="fill" /></button>
          </>
        )}
      </DeckFrame>
    )
  }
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
