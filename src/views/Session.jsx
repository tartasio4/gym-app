import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { EQUIPMENT, FIELD_LABEL, METRICS, fmtTime, bestOfItem, exerciseSeries, warmupSets, warmupPlan, canWarmup, isAvailable, itemMinutes, seriesKey, sessionVolume, substitutes, suggestProgression } from '../data'
import { ExerciseAnim, ExerciseInfo, ExercisePicker, Modal, Thumb, muscles } from '../components/ui'
import { BLOCK_TYPES, GROUPED, GUIDE_ONLY, blockLabel, blockSummary, fromAiBlocks, sessionBlock } from '../blocks'
import ExtendSession from '../components/ExtendSession'
import { QueueList, useQueue } from '../components/Queue'
import { sessionTplIds } from '../programs'
import { programOfTemplate, queueDays } from '../queue'
import { isLadder, ladderProgression, ladderRest, ladderRestText, ladderText } from '../ladder'
import ZoneTag from '../components/ZoneTag'
import { byZone } from '../plan'
import { PlateButton } from '../components/PlateCalc'
import { usesPlates } from '../plates'
import BlockRunner from './BlockRunner'
import SessionDeck from './SessionDeck'
import { deckPrefs, saveDeckPrefs } from '../deckprefs'
import { readPause, shiftSession, writePause } from '../pause'
import LoadsModal from '../components/LoadsModal'
import { nextUp as nextLoad } from '../loads'
import { remainingMinutes } from '../pace'
import { AlertToggles, Countdown, beep, keepAwake, unlockAudio, useWakeLock, vibrate } from '../components/timer'

// Días de programa que hay en la sesión: [{ n, name }]
const sessionDays = (s, templates) => sessionTplIds(s).map((id) => {
  const day = programOfTemplate(templates.find((t) => t.id === id), templates)
  if (!day) return null
  const n = queueDays(templates, day.program_id).findIndex((d) => d.id === day.id) + 1
  return n ? { n, name: day.name } : null
}).filter(Boolean)

const hhmm = (d) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

export default function Session() {
  const st = useStore()
  const { active, exMap, pace, exercises, locations, updateActive, finishSession, discardSession, makeItem, loadsOf } = st
  const chainable = st.programs.some((p) => p.active) || st.templates.some((t) => t.active && t.id !== active?.template_id)
  const [nowRaw, setNow] = useState(Date.now())
  const [pause, setPause] = useState(readPause) // { id, at } si la sesión está en pausa
  const now = pause && pause.id === active?.id ? pause.at : nowRaw // con pausa, el reloj de todo se queda quieto
  const [rest, setRest] = useState(null) // { end, total }
  const [modal, setModal] = useState(null) // {type, uid}
  const [summary, setSummary] = useState(null)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  useWakeLock()
  const typing = useTyping()
  useEffect(() => {
    // iOS solo deja sonar el audio que se ha activado con un toque: lo desbloqueamos en cada toque
    const u = () => unlockAudio()
    document.addEventListener('touchend', u); document.addEventListener('click', u)
    return () => { document.removeEventListener('touchend', u); document.removeEventListener('click', u) }
  }, [])

  // Aviso al terminar el descanso
  const beeped = useRef(null)
  useEffect(() => {
    if (rest && now >= rest.end && beeped.current !== rest.end) {
      beeped.current = rest.end
      beep(); vibrate([200, 100, 200])
      setTimeout(() => setRest((r) => (r && r.end === beeped.current ? null : r)), deckPrefs().on ? 1500 : 3000)
    }
  }, [now, rest])

  if (summary) return <Summary s={summary} />
  if (!active) return (
    <div className="page empty-page">
      <p className="muted">No hay ninguna sesión en curso.</p>
      <button className="btn primary" onClick={() => go('inicio')}>Ir al inicio</button>
    </div>
  )

  const loc = locations.find((l) => l.id === active.location_id)
  const items = active.items
  const current = items.find((i) => i.status === 'pending')
  const warmOn = warmupPlan(items.map((i) => ({ exercise_id: i.exercise_id, warmup: i.target?.warmup, w: i.sets[0]?.w, skip: !!i.circuit || i.status === 'skipped' })), exMap)
  const doneN = items.filter((i) => i.status === 'done').length
  const skippedN = items.filter((i) => i.status === 'skipped').length
  const totalN = items.length - skippedN
  const setsDone = items.reduce((a, i) => a + i.sets.filter((s) => s.done).length, 0)
  const vol = sessionVolume(items)
  const blk = current && current.circuit ? sessionBlock(current) : null
  const group = blk ? items.filter((i) => i.status === 'pending' && i.circuit === current.circuit) : null
  const upcoming = items.filter((i) => i.status === 'pending' && i !== current && !(current?.circuit && i.circuit === current.circuit))

  const patchItem = (uid, fn) => updateActive((s) => ({ ...s, items: s.items.map((i) => (i.uid === uid ? (typeof fn === 'function' ? fn(i) : { ...i, ...fn }) : i)) }))
  const later = (uid) => updateActive((s) => {
    const it = s.items.find((i) => i.uid === uid)
    return { ...s, items: [...s.items.filter((i) => i.uid !== uid), { ...it, postponed: (it.postponed || 0) + 1 }] }
  })
  const doNow = (uid) => updateActive((s) => {
    const it = { ...s.items.find((i) => i.uid === uid), status: 'pending' }
    const rest = s.items.filter((i) => i.uid !== uid)
    const idx = rest.findIndex((i) => i.status === 'pending')
    rest.splice(idx < 0 ? rest.length : idx, 0, it)
    return { ...s, items: rest }
  })
  // El peso fijado era del ejercicio original: el sustituto parte de su propio último dato
  const replace = (uid, ex) => patchItem(uid, (i) => {
    const orig = i.replaced || i.exercise_id
    const back = ex.id === orig
    return { ...makeItem(ex.id, { ...i.target, weight: back ? i.target.origWeight ?? i.target.weight : undefined, origWeight: back ? undefined : i.target.origWeight ?? i.target.weight }), uid: i.uid, status: 'pending', replaced: back ? null : orig }
  })
  const addExercise = (ex) => updateActive((s) => {
    const it = makeItem(ex.id)
    const idx = s.items.findIndex((i) => i.status === 'pending')
    const ni = [...s.items]; ni.splice(idx < 0 ? ni.length : idx + 1, 0, it)
    return { ...s, items: ni }
  })

  // Ejercicios propuestos por la IA para ampliar: van al final de la sesión, marcados
  const addExtra = (blocks) => {
    updateActive((s) => ({ ...s, items: [...s.items, ...fromAiBlocks(blocks, exMap).map((t) => ({ ...makeItem(t.exercise_id, t), ai: true }))] }))
    setModal(null)
  }

  // Al terminar: sin ninguna serie hecha se ofrece descartarla; con menos de la mitad, si cuenta en el programa
  const finish = () => {
    const work = items.filter((i) => !GUIDE_ONLY.has(i.target?.block?.type))
    const total = work.reduce((a, i) => a + i.sets.length, 0)
    const done = work.reduce((a, i) => a + i.sets.filter((x) => x.done).length, 0)
    const days = sessionDays(active, st.templates)
    if (!done) return setModal({ type: 'end', empty: true, days })
    if (days.length && done < total / 2) return setModal({ type: 'end', days, done, total })
    const pend = items.filter((i) => i.status === 'pending').length
    if (pend && !confirm(`Quedan ${pend} ejercicios sin hacer. ¿Terminar igualmente?`)) return
    setSummary(finishSession())
  }
  const endAs = (count) => { setModal(null); setSummary(finishSession({ count })) }

  // Lo que viene después del descanso, para ir preparando la máquina
  const nextUp = (() => {
    if (!rest || !current) return null
    const ex = exMap[current.exercise_id]
    if (!ex) return null
    if (current.circuit && group?.length) {
      // mismo cálculo que BlockRunner: ronda actual y primer ejercicio sin hacer en ella
      const b = sessionBlock(current)
      const r = Math.min(...group.map((i) => { const k = i.sets.findIndex((x) => !x.done); return k < 0 ? i.sets.length : k }))
      const it = group[Math.max(0, group.findIndex((i) => i.sets[r] && !i.sets[r].done))]
      const nex = exMap[it.exercise_id] || ex
      const timedC = nex.metric === 'tiempo' || nex.metric === 'cardio'
      const w = +it.sets[r]?.w || +it.target.weight || 0
      const started = group.some((i) => i.sets.some((x) => x.done))
      return {
        uid: it.uid, ex: nex, block: !started, w,
        title: nex.name,
        line: [started ? `Ronda ${r + 1} de ${group[0].sets.length}` : (b ? blockLabel(b) : 'Circuito'), `${it.target.reps}${timedC ? ' s' : ' reps'}`, w ? `${String(w).replace('.', ',')} kg` : ''].filter(Boolean).join(' · '),
      }
    }
    const k = current.sets.findIndex((x) => !x.done)
    const started = current.sets.some((x) => x.done)
    const set = current.sets[k < 0 ? 0 : k] || {}
    const timed = ex.metric === 'tiempo' || ex.metric === 'cardio'
    const w = +set.w || +current.target.weight || 0
    const amount = `${set.r || set.t || current.target.reps}${timed ? ' s' : ' reps'}`
    const vals = loc ? Object.entries(st.getSetting(ex.id, loc.id)).filter(([f, v]) => !f.startsWith('_') && String(v ?? '').trim()) : []
    const warm = !started && warmOn.has(items.indexOf(current)) && !(current.warmDone || []).some(Boolean) && w > 0 && canWarmup(ex)
    return {
      uid: current.uid, ex, same: started, w,
      title: started ? `${isLadder(current.target) ? 'Peldaño' : 'Serie'} ${k + 1} de ${current.sets.length}` : ex.name,
      line: [started ? ex.name : isLadder(current.target) ? ladderText(current.target, timed, { short: true }) : `${current.sets.length} × ${amount}`, started ? amount : '', w ? `${String(w).replace('.', ',')} kg` : ''].filter(Boolean).join(' · '),
      settings: vals.map(([f, v]) => `${f}: ${v}`).join(' · '),
      warm,
    }
  })()

  const setNextW = (uid, v) => patchItem(uid, (i) => ({ ...i, sets: i.sets.map((x) => (x.done ? x : { ...x, w: v })) }))
  const modalItem = modal && items.find((i) => i.uid === modal.uid)
  const left = Math.round(remainingMinutes(items, exMap, pace))
  const dp = deckPrefs()
  const showDeck = dp.on && !!current
  const refreshPrefs = () => setNow(Date.now())
  const paused = pause && pause.id === active.id ? pause : null
  const pauseNow = () => { const p = { id: active.id, at: Date.now() }; writePause(p); setPause(p) }
  const resume = () => {
    const d = Date.now() - paused.at
    writePause(null); setPause(null)
    if (d > 0) { updateActive((s) => shiftSession(s, d)); setRest((r) => (r ? { ...r, end: r.end + d } : r)) }
  }
  const nextPending = upcoming[0]
  return (
    <div className={'session' + (showDeck ? ' deck-on' : rest ? ' resting' + (nextUp && !typing ? ' with-next' : '') : '')}>
      {showDeck && group ? (
        <BlockRunner key={current.circuit} deck blk={blk} group={group} all={items.filter((i) => i.circuit === current.circuit)} exMap={exMap} now={now}
          update={updateActive} onRest={(sec) => sec > 0 && setRest({ end: Date.now() + sec * 1000, total: sec })} clearRest={() => setRest(null)}
          rest={rest} next={nextUp} setRest={setRest} loc={loc} paused={!!paused}
          onSkip={() => updateActive((st) => ({ ...st, items: st.items.map((i) => (i.circuit === current.circuit && i.status === 'pending' ? { ...i, status: 'skipped' } : i)) }))}
          onInfo={(uid) => setModal({ type: 'info', uid })} onNext={nextUp ? () => setModal({ type: 'nextup', uid: nextUp.uid }) : undefined} onApplyNext={nextUp ? (w) => setNextW(nextUp.uid, w) : undefined}
          f={{ clock: fmtTime((now - new Date(active.started_at)) / 1000), endAt: left > 0 ? `fin ≈ ${hhmm(new Date(now + left * 60000))} · ` : '', name: active.name,
            pct: items.filter((i) => i.status !== 'skipped').reduce((a, i) => a + i.sets.length, 0) ? Math.round((100 * setsDone) / items.filter((i) => i.status !== 'skipped').reduce((a, i) => a + i.sets.length, 0)) : 0,
            count: `${doneN}/${totalN}`, onPause: pauseNow, onExit: () => go('inicio'), onList: () => setModal({ type: 'list' }), onSettings: () => setModal({ type: 'bset' }) }} />
      ) : showDeck ? (
        <SessionDeck item={current} ex={exMap[current.exercise_id]} loc={loc} items={items} warmAuto={warmOn.has(items.indexOf(current))}
          rest={rest} now={now} next={nextUp} after={nextPending ? exMap[nextPending.exercise_id]?.name : ''}
          pos={doneN + 1} total={totalN} clock={fmtTime((now - new Date(active.started_at)) / 1000)}
          endAt={left > 0 ? `fin ≈ ${hhmm(new Date(now + left * 60000))} · ` : ''} name={active.name}
          setsDone={setsDone} setsTotal={items.filter((i) => i.status !== 'skipped').reduce((a, i) => a + i.sets.length, 0)} prefs={dp}
          patch={(fn) => patchItem(current.uid, fn)}
          onRest={(sec) => sec > 0 && setRest({ end: Date.now() + sec * 1000, total: sec })} setRest={setRest}
          onDone={() => patchItem(current.uid, { status: 'done' })}
          onLater={() => later(current.uid)} onSkip={() => patchItem(current.uid, { status: 'skipped' })}
          onSub={() => setModal({ type: 'sub', uid: current.uid })} onInfo={() => setModal({ type: 'info', uid: current.uid })} onNext={nextUp ? () => setModal({ type: 'nextup', uid: nextUp.uid }) : undefined} onApplyNext={nextUp ? (w) => setNextW(nextUp.uid, w) : undefined}
          onAdjust={() => setModal({ type: 'adjust' })} onList={() => setModal({ type: 'list' })}
          onExit={() => go('inicio')} onPrefs={refreshPrefs} paused={!!paused} onPause={pauseNow}
          onClassic={() => { saveDeckPrefs({ ...dp, on: false }); refreshPrefs() }}
          onDiscard={() => { if (confirm('¿Descartar esta sesión? No se guardará nada.')) { discardSession(); go('inicio') } }} />
      ) : (<>
      <header className="sbar">
        <button className="icon" onClick={() => go('inicio')} aria-label="Salir"><Icon n="back" /></button>
        <MiniRing done={doneN} total={totalN} />
        <div className="grow">
          <div className="stime">{fmtTime((now - new Date(active.started_at)) / 1000)}</div>
          <div className="muted small ellip">{left > 0 ? `fin ≈ ${hhmm(new Date(now + left * 60000))} · ` : ''}{active.name}{loc ? ' · ' + loc.name : ''}</div>
        </div>
        {rest && typing && <span className="sbar-rest"><Icon n="alarm" /> {rest.end > now ? fmtTime((rest.end - now) / 1000) : '¡Vamos!'}</span>}
        <button className="btn small primary" onClick={finish}>Terminar</button>
      </header>

      {group ? (
        <BlockRunner key={current.circuit} blk={blk} group={group} all={items.filter((i) => i.circuit === current.circuit)} exMap={exMap} now={now}
          update={updateActive} onRest={(sec) => sec > 0 && setRest({ end: Date.now() + sec * 1000, total: sec })} clearRest={() => setRest(null)}
          onSkip={() => updateActive((st) => ({ ...st, items: st.items.map((i) => (i.circuit === current.circuit && i.status === 'pending' ? { ...i, status: 'skipped' } : i)) }))}
          onInfo={(uid) => setModal({ type: 'info', uid })} />
      ) : current ? (
        <Current key={current.uid} item={current} ex={exMap[current.exercise_id]} loc={loc} warmAuto={warmOn.has(active.items.indexOf(current))}
          patch={(fn) => patchItem(current.uid, fn)}
          onRest={(sec) => sec > 0 && setRest({ end: Date.now() + sec * 1000, total: sec })}
          onDone={() => { patchItem(current.uid, { status: 'done' }); setRest((r) => r) }}
          onLater={() => later(current.uid)}
          onSkip={() => patchItem(current.uid, { status: 'skipped' })}
          onSub={() => setModal({ type: 'sub', uid: current.uid })}
          onInfo={() => setModal({ type: 'info', uid: current.uid })}
          pendingCount={items.filter((i) => i.status === 'pending').length} />
      ) : (
        <div className="card center done-card">
          <h2><Icon n="party" /> ¡Sesión completada!</h2>
          <p className="muted">{doneN} ejercicios · {setsDone} series · {Math.round(vol)} kg</p>
          {skippedN > 0 && <p className="small">Omitiste {skippedN}. Puedes recuperarlos desde la lista de abajo.</p>}
          <button className="btn primary block" onClick={finish}>Terminar y guardar</button>
          <button className="btn block" onClick={() => setModal({ type: 'extend' })}><Icon n="sparkles" /> Ampliar sesión con IA</button>
          {chainable && <p className="muted small">Al guardar podrás encadenar otra rutina de lo que estás entrenando.</p>}
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="upnext pad">
          <div className="upnext-h">Después</div>
          {upcoming.map((i, k) => {
            const ex = exMap[i.exercise_id]
            const b = sessionBlock(i), pb = k ? sessionBlock(upcoming[k - 1]) : sessionBlock(current)
            const head = b && b.type !== 'normal' && b.id !== pb?.id
            return (
              <div key={i.uid}>
              {head && <div className="upnext-b"><Icon n={BLOCK_TYPES[b.type]?.icon || 'layers'} /> {blockLabel(b)}{blockSummary(b) ? ' · ' + blockSummary(b) : ''}</div>}
              <button className="upnext-i" onClick={() => setModal({ type: 'item', uid: i.uid })}>
                <span className="qn">{items.indexOf(i) + 1}</span>
                <span className="grow ellip">{ex?.name || i.exercise_id}<ZoneTag ex={ex} loc={loc} prefix=" " /></span>
                <span className="muted">{b && GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type) ? '' : i.target.sets + '×'}{i.target.reps}{ex?.metric === 'tiempo' || ex?.metric === 'cardio' ? 's' : ''}</span>
              </button>
              </div>
            )
          })}
        </div>
      )}

      <details className="fullorder pad">
        <summary>Toda la sesión · {setsDone} series · {Math.round(vol)} kg</summary>
      <div className="list">
        {items.map((i, n) => {
          const ex = exMap[i.exercise_id]
          return (
            <button key={i.uid} className={'item q ' + i.status + (i === current ? ' cur' : '')} onClick={() => setModal({ type: 'item', uid: i.uid })}>
              <span className="qn">{i.status === 'done' ? <Icon n="check" /> : i.status === 'skipped' ? <Icon n="minus" /> : n + 1}</span>
              <Thumb ex={ex} />
              <div className="grow">
                <b>{ex?.name}</b>
                <div className="muted small">
                  {i.sets.filter((s) => s.done).length}/{i.sets.length} series
                  {i.postponed ? ' · aplazado' : ''}{i.status === 'skipped' ? ' · omitido' : ''}{i.ai ? <span className="tag-ai"> · <Icon n="sparkles" /> extra IA</span> : ''}
                  {loc && ex && !isAvailable(ex, loc) && i.status === 'pending' ? <span className="warn"> · sin material</span> : ''}
                  {i.status === 'pending' && <ZoneTag ex={ex} loc={loc} />}
                </div>
              </div>
            </button>
          )
        })}
        <button className="btn block" onClick={() => setModal({ type: 'add' })}><Icon n="plus" /> Añadir ejercicio</button>
        <button className="btn block" onClick={() => setModal({ type: 'extend' })}><Icon n="sparkles" /> Ampliar sesión con IA</button>
        <button className="btn block" onClick={() => setModal({ type: 'adjust' })}><Icon n="alarm" /> Ajustar la sesión</button>
        <button className="btn block" onClick={() => { saveDeckPrefs({ ...dp, on: true }); refreshPrefs() }}><Icon n="layers" /> Ver la sesión en tarjetas</button>
        <button className="link danger center" onClick={() => { if (confirm('¿Descartar esta sesión? No se guardará nada.')) { discardSession(); go('inicio') } }}>Descartar sesión</button>
      </div>
      </details>

      {rest && !typing && <RestBar rest={rest} now={now} setRest={setRest} next={nextUp} loc={loc} onApply={nextUp ? (w) => setNextW(nextUp.uid, w) : undefined} />}
      </>)}

      {paused && <PauseOverlay since={paused.at} name={active.name} onResume={resume} />}
      {modal?.type === 'bset' && (
        <Modal title="Ajustes" onClose={() => setModal(null)}>
          <div className="deck-actions">
            <button className="btn" onClick={() => setModal({ type: 'adjust' })}><Icon n="alarm" /> Ajustar la sesión</button>
            <button className="btn" onClick={() => { setModal(null); saveDeckPrefs({ ...dp, on: false }); refreshPrefs() }}><Icon n="rect" /> Pantalla clásica</button>
          </div>
          <label className="check"><input type="checkbox" checked={dp.auto} onChange={(e) => { saveDeckPrefs({ ...dp, auto: e.target.checked }); refreshPrefs() }} /> Ejercicios de tiempo: empezar la cuenta atrás solos</label>
          <AlertToggles />
          <button className="link danger center" onClick={() => { setModal(null); if (confirm('¿Descartar esta sesión? No se guardará nada.')) { discardSession(); go('inicio') } }}>Descartar sesión</button>
        </Modal>
      )}
      {modal?.type === 'list' && (
        <Modal title={`Sesión · ${setsDone} series · ${Math.round(vol)} kg`} onClose={() => setModal(null)}>
          <div className="list">
            {items.map((i, n) => {
              const ex = exMap[i.exercise_id]
              return (
                <button key={i.uid} className={'item q ' + i.status + (i === current ? ' cur' : '')}
                  onClick={() => (i.status === 'pending' && i !== current ? (doNow(i.uid), setModal(null)) : i === current ? setModal(null) : setModal({ type: 'item', uid: i.uid }))}>
                  <span className="qn">{i.status === 'done' ? <Icon n="check" /> : i.status === 'skipped' ? <Icon n="minus" /> : n + 1}</span>
                  <Thumb ex={ex} />
                  <div className="grow">
                    <b>{ex?.name}</b>
                    <div className="muted small">
                      {i.sets.filter((s) => s.done).length}/{i.sets.length} series{i.postponed ? ' · aplazado' : ''}{i.status === 'skipped' ? ' · omitido' : ''}{i === current ? ' · ahora' : ''}
                      {loc && ex && !isAvailable(ex, loc) && i.status === 'pending' ? <span className="warn"> · sin material</span> : ''}
                      {i.status === 'pending' && <ZoneTag ex={ex} loc={loc} />}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
          <button className="btn block" onClick={() => setModal({ type: 'add' })}><Icon n="plus" /> Añadir ejercicio</button>
          <button className="btn block" onClick={() => setModal({ type: 'extend' })}><Icon n="sparkles" /> Ampliar sesión con IA</button>
          <button className="btn primary block" onClick={() => { setModal(null); finish() }}><Icon n="flag" /> Terminar la sesión</button>
        </Modal>
      )}
      {modal?.type === 'info' && modalItem && (
        <Modal title={exMap[modalItem.exercise_id]?.name} onClose={() => setModal(null)}>
          <button className="btn primary block info-back" onClick={() => setModal(null)}><Icon n="back" /> Volver al entrenamiento</button>
          <ExerciseInfo ex={exMap[modalItem.exercise_id]} />
          <button className="btn primary block info-back" onClick={() => setModal(null)}><Icon n="back" /> Volver al entrenamiento</button>
        </Modal>
      )}
      {modal?.type === 'nextup' && modalItem && (() => {
        const nex = exMap[modalItem.exercise_id]
        const nm = METRICS[nex?.metric] || METRICS.peso_reps
        const loads = loadsOf(nex, loc)
        const sets = modalItem.sets
        const k = sets.findIndex((x) => !x.done)
        const cur = +sets[k < 0 ? 0 : k]?.w || +modalItem.target?.weight || 0
        const setW = (v) => setNextW(modalItem.uid, v)
        const stepW = (dir) => (loads?.length ? (dir > 0 ? nextLoad(loads, cur) : [...loads].reverse().find((x) => x < cur - 1e-6) ?? loads[0]) : Math.max(0, Math.round((cur + dir * 2.5) * 100) / 100))
        return (
          <Modal title={nex?.name} onClose={() => setModal(null)}>
            {nm.fields.includes('w') && (
              <div className="card">
                <b>Peso de hoy</b>
                <div className="deck-stepper">
                  <button className="btn big" onClick={() => setW(stepW(-1))} aria-label="Menos"><Icon n="minus" /></button>
                  <input type="number" inputMode="decimal" step={0.5} value={sets[k < 0 ? 0 : k]?.w ?? ''} placeholder={cur ? String(cur) : '—'} onChange={(e) => setW(e.target.value)} aria-label="Peso en kilos" />
                  <button className="btn big" onClick={() => setW(stepW(1))} aria-label="Más"><Icon n="plus" /></button>
                </div>
                <p className="muted small center">kg · {loads?.length ? `se mueve por los pesos que hay en ${loc?.name || 'el lugar'}` : 'de 2,5 en 2,5'}</p>
              </div>
            )}
            <button className="btn primary block info-back" onClick={() => setModal(null)}><Icon n="check" /> Listo</button>
            <ExerciseInfo ex={nex} />
            <button className="btn primary block info-back" onClick={() => setModal(null)}><Icon n="back" /> Volver al entrenamiento</button>
          </Modal>
        )
      })()}
      {modal?.type === 'sub' && modalItem && (
        <SubPicker item={modalItem} ex={exMap[modalItem.exercise_id]} all={exercises} loc={loc} exclude={items.map((i) => i.exercise_id)}
          onClose={() => setModal(null)} onPick={(ex) => { replace(modalItem.uid, ex); setModal(null) }} />
      )}
      {modal?.type === 'end' && (
        <Modal title={modal.empty ? 'No has hecho ninguna serie' : 'Has hecho poco de la sesión'} onClose={() => setModal(null)}>
          {modal.empty ? (
            <>
              <p>¿Era una prueba? Si la descartas no queda en el historial{modal.days.length ? ' ni cuenta en tu programa' : ''}.</p>
              <div className="col-btns">
                <button className="btn primary block" onClick={() => { setModal(null); discardSession(); go('inicio') }}><Icon n="trash" /> Descartar</button>
                <button className="btn block" onClick={() => endAs(false)}>Guardar sin contar{modal.days.length ? ' en el programa' : ''}</button>
                <button className="btn block" onClick={() => setModal(null)}><Icon n="play" /> Seguir entrenando</button>
              </div>
            </>
          ) : (
            <>
              <p>Llevas {modal.done} de {modal.total} series. ¿Cuenta como hecho {modal.days.map((d) => `la sesión ${d.n} («${d.name}»)`).join(' y ')} en tu programa?</p>
              <p className="muted small">Si dices que no, se guarda en el historial pero te lo volverá a sugerir.</p>
              <div className="col-btns">
                <button className="btn primary block" onClick={() => endAs(true)}><Icon n="check" /> Sí, cuenta como hecho</button>
                <button className="btn block" onClick={() => endAs(false)}>No, guardar sin contar</button>
                <button className="btn block" onClick={() => setModal(null)}><Icon n="play" /> Seguir entrenando</button>
              </div>
            </>
          )}
        </Modal>
      )}
      {modal?.type === 'adjust' && (
        <AdjustModal items={items} exMap={exMap} pace={pace} onClose={() => setModal(null)}
          onApply={(fn) => { updateActive((st) => ({ ...st, items: fn(st.items) })); setModal(null) }} />
      )}
      {modal?.type === 'extend' && <ExtendSession active={active} onClose={() => setModal(null)} onAdd={addExtra} />}
      {modal?.type === 'add' && (
        <ExercisePicker location={loc} onClose={() => setModal(null)} onPick={(ex) => { addExercise(ex); setModal(null) }} />
      )}
      {modal?.type === 'item' && modalItem && (
        <Modal title={exMap[modalItem.exercise_id]?.name} onClose={() => setModal(null)}>
          <div className="col gap">
            {modalItem !== current && <button className="btn primary" onClick={() => { doNow(modalItem.uid); setModal(null) }}><Icon n="play" /> Hacerlo ahora</button>}
            {modalItem.status === 'pending' && modalItem === current && <button className="btn" onClick={() => { later(modalItem.uid); setModal(null) }}><Icon n="next" /> Más tarde</button>}
            {modalItem.status === 'pending' && <button className="btn" onClick={() => setModal({ type: 'sub', uid: modalItem.uid })}><Icon n="swap" /> Sustituir</button>}
            {modalItem.status === 'pending' && <button className="btn" onClick={() => { patchItem(modalItem.uid, { status: 'skipped' }); setModal(null) }}><Icon n="close" /> Omitir</button>}
            {modalItem.status !== 'pending' && <button className="btn" onClick={() => { patchItem(modalItem.uid, { status: 'pending' }); setModal(null) }}><Icon n="redo" /> Volver a pendiente</button>}
            <button className="btn" onClick={() => setModal({ type: 'info', uid: modalItem.uid })}><Icon n="info" /> Ver técnica</button>
            <button className="btn danger" onClick={() => { updateActive((s) => ({ ...s, items: s.items.filter((i) => i.uid !== modalItem.uid) })); setModal(null) }}>Quitar de la sesión</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Current({ item, ex, loc, warmAuto, patch, onRest, onDone, onLater, onSkip, onSub, onInfo, pendingCount }) {
  const { getSetting, saveSetting, lastPerf, loadsOf } = useStore()
  const metric = METRICS[ex?.metric] || METRICS.peso_reps
  const avail = isAvailable(ex, loc)
  const last = ex && lastPerf(ex.id)
  const saved = ex && loc ? getSetting(ex.id, loc.id) : {}
  const [vals, setVals] = useState(saved)
  const loads = loadsOf(ex, loc)
  const [loadsOpen, setLoadsOpen] = useState(false)
  const prog = suggestProgression(last, item.target, ex, loads)
  // Series de aproximación con el peso de trabajo de hoy (el de la primera serie)
  const workW = item.sets[0]?.w
  const warm = warmAuto ? warmupSets(ex, workW, loads) : []
  const warmDone = item.warmDone || []
  const toggleWarm = (i) => {
    const on = !warmDone[i]
    patch((it) => { const d = [...(it.warmDone || [])]; d[i] = on; return { ...it, warmDone: d } })
    if (on) onRest(i === warm.length - 1 ? 90 : 45)
  }
  const setWarmup = (v) => patch((it) => ({ ...it, target: { ...it.target, warmup: v } }))
  const hasW = item.sets.some((x) => x.w !== '' && x.w != null)
  const [newField, setNewField] = useState(null)
  const fields = [...new Set([...(ex?.settings_fields || []), ...Object.keys(saved)])].filter((f) => !f.startsWith('_'))
  const commitSettings = (v) => { if (ex && loc) saveSetting(ex.id, loc.id, { ...getSetting(ex.id, loc.id), ...v }) }

  const [timer, setTimer] = useState(null) // { i, secs }: cuenta atrás de una serie de tiempo
  const ladder = isLadder(item.target) // escalera (ladder.js): cada serie es un peldaño
  const ladderTip = ladder && !prog ? ladderProgression(last, item.target, ex)?.text : ''
  const timed = metric.fields.includes('t')
  // Al cambiar el peso o las reps de una serie, las siguientes sin hacer que tenían lo mismo (o nada) cambian igual
  const setSet = (i, patchSet) => patch((it) => ({
    ...it,
    sets: it.sets.map((s, j) => {
      if (j === i) return { ...s, ...patchSet }
      if (j < i || s.done) return s
      const n = { ...s }
      for (const [f, v] of Object.entries(patchSet)) if (String(s[f] ?? '') === String(it.sets[i][f] ?? '') || s[f] === '' || s[f] == null) n[f] = v
      return n
    }),
  }))
  const nowI = item.sets.findIndex((x) => !x.done) // la serie que toca
  const nowRef = useRef(null)
  // tras marcar una serie, la siguiente se queda a la vista (sin mover la pantalla si ya se ve)
  useEffect(() => { nowRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [nowI])
  const toggle = (i, extra = {}) => {
    const s = { ...item.sets[i], ...extra }
    const nowDone = !item.sets[i].done
    patch((it) => {
      // `at`: hora a la que se marcó la serie (para calcular tu ritmo real, ver pace.js)
      const sets = it.sets.map((x, j) => (j === i ? { ...x, ...extra, done: nowDone, at: nowDone ? Date.now() : undefined } : x))
      // propaga el peso a las series siguientes no hechas
      if (nowDone) for (let k = i + 1; k < sets.length; k++) if (!sets[k].done && !sets[k].w && s.w) sets[k] = { ...sets[k], w: s.w }
      return { ...it, sets }
    })
    if (nowDone) {
      const allDone = item.sets.every((x, j) => (j === i ? true : x.done))
      if (allDone) { onDone(); onRest(item.target?.rest || 0) } else onRest(ladder ? ladderRest(item.target, i) : item.target?.rest || 0)
    }
  }
  if (!ex) return <div className="card">Ejercicio desconocido</div>
  const missing = ex.equipment.filter((k) => loc && !loc.equipment.includes(k))

  return (
    <div className="card current">
      <div className="row gap">
        <div onClick={onInfo} className="clickable"><ExerciseAnim ex={ex} size="sm" /></div>
        <div className="grow">
          <span className="muted small">AHORA{pendingCount > 1 ? ` · después quedan ${pendingCount - 1}` : ''}</span>
          <h2 className="exname">{ex.name}</h2>
          <div className="muted small">{muscles(ex.primary_muscles)} · {ladder ? `${ladderText(item.target, timed, { short: true })} · descanso ${ladderRestText(item.target)}` : `${item.target.sets}×${item.target.reps}${timed ? 's' : ''} · descanso ${item.target.rest}s`}<ZoneTag ex={ex} loc={loc} /></div>
          {item.target.hint && <div className="small ai-note"><Icon n="sparkles" /> {item.target.hint}</div>}
          <button className="link small" onClick={onInfo}>Ver técnica y reglas <Icon n="next" /></button>
        </div>
      </div>

      {!avail && (
        <div className="alert"><Icon n="warn" /> En {loc.name} no tienes: {missing.map((k) => EQUIPMENT[k] || k).join(', ')}. <button className="link" onClick={onSub}>Sustituir</button></div>
      )}
      {prog && (
        <div className="card hint small"><Icon n="trend" /> {prog.text}{' '}
          {!item.sets.some((x) => x.done) && String(item.sets[0]?.w) !== String(prog.w) && (
            <button className="link" onClick={() => patch((it) => ({ ...it, sets: it.sets.map((x) => (x.done ? x : { ...x, w: prog.w })) }))}>Aplicar {prog.w} kg</button>
          )}
        </div>
      )}
      {warm.length > 0 && !item.sets.some((x) => x.done) && (
        <div className="card hint small warmup">
          <div className="row between"><b><Icon n="fire" /> Series de aproximación</b><button className="link small" onClick={() => setWarmup(false)}>Quitar</button></div>
          <table className="sets warm">
            <tbody>
              {warm.map((x, i) => (
                <tr key={i} className={warmDone[i] ? 'done' : ''}>
                  <td>A{i + 1}</td>
                  <td className="warm-w">{String(x.w).replace('.', ',')} kg × {x.r}{x.label ? <span className="muted"> · {x.label}</span> : ''}{usesPlates(ex) && !x.label && <PlateButton weight={x.w} loc={loc} />}</td>
                  <td className="tickcell"><button className={'tick' + (warmDone[i] ? ' on' : '')} onClick={() => toggleWarm(i)} aria-label="Aproximación hecha"><Icon n="check" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted">Calculadas con tus {String(workW).replace('.', ',')} kg de hoy. No cuentan en el volumen ni en tus marcas.</div>
        </div>
      )}
      {!warm.length && canWarmup(ex) && warmupSets(ex, workW, loads).length > 0 && !item.sets.some((x) => x.done) && (
        <button className="link small warm-add" onClick={() => setWarmup(true)}><Icon n="fire" /> Añadir series de aproximación</button>
      )}
      {ladder && <LadderProgress item={item} timed={timed} tip={ladderTip} onStop={onDone} />}
      {ex.rules?.length > 0 && <ul className="keyrules">{ex.rules.slice(0, 2).map((r, i) => <li key={i}><Icon n="check" /> {r}</li>)}</ul>}

      {loc && (
        <div className="settings">
          {fields.map((f) => (
            <label key={f}>{f}<input value={vals[f] ?? ''} placeholder="—" onChange={(e) => setVals({ ...vals, [f]: e.target.value })} onBlur={() => commitSettings(vals)} /></label>
          ))}
          {newField === null
            ? <button className="chip" onClick={() => setNewField('')}><Icon n="plus" /> ajuste</button>
            : <label>Nuevo ajuste<input autoFocus value={newField} placeholder="Ej.: Agarre" onChange={(e) => setNewField(e.target.value)}
                onBlur={() => { const k = newField.trim(); if (k) { const v = { ...vals, [k]: '' }; setVals(v); commitSettings(v) } setNewField(null) }} /></label>}
        </div>
      )}

      {nowI >= 0 && item.sets.length > 1 && (
        <div className="set-now-h" aria-live="polite">
          <b>{ladder ? 'Peldaño' : 'Serie'} {nowI + 1} de {item.sets.length}</b>
          <span className="set-dots">{item.sets.map((x, k) => <span key={k} className={x.done ? 'd' : k === nowI ? 'n' : ''} />)}</span>
        </div>
      )}
      <table className="sets">
        <thead><tr><th>#</th>{metric.fields.map((f) => <th key={f}>{f === 'w' && usesPlates(ex) ? <PlateButton weight={(item.sets.find((x) => !x.done) || item.sets[item.sets.length - 1])?.w} loc={loc} label={FIELD_LABEL[f]} onApply={(w) => { const i = item.sets.findIndex((x) => !x.done); setSet(i < 0 ? item.sets.length - 1 : i, { w }) }} /> : FIELD_LABEL[f]}</th>)}<th /></tr></thead>
        <tbody>
          {item.sets.map((s, i) => (
            <tr key={i} className={s.done ? 'done' : i === nowI ? 'now' : 'next'} ref={i === nowI ? nowRef : null}>
              <td>{i === nowI ? <span className="set-now-n">{i + 1}</span> : i + 1}</td>
              {metric.fields.map((f) => (
                <td key={f}>
                  <input type="number" inputMode="decimal" step={f === 'w' ? 0.5 : 1} value={s[f] ?? ''} onChange={(e) => setSet(i, { [f]: e.target.value })}
                    placeholder={last?.sets[i]?.[f] != null && last.sets[i][f] !== '' ? String(last.sets[i][f]) : ''} />
                </td>
              ))}
              <td className="tickcell">
                {timed && !s.done && (
                  <button className="tick go" aria-label="Empezar cuenta atrás"
                    onClick={() => { const secs = +s.t || +item.target.reps || 30; keepAwake(); unlockAudio(); setTimer({ i, secs }) }}><Icon n="play" /></button>
                )}
                <button className={'tick' + (s.done ? ' on' : '')} onClick={() => toggle(i)} aria-label="Serie hecha"><Icon n="check" /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row gap small-actions">
        <button className="link small" onClick={() => patch((it) => ({ ...it, sets: [...it.sets, { ...it.sets[it.sets.length - 1], done: false }] }))}><Icon n="plus" /> serie</button>
        {item.sets.length > 1 && <button className="link small" onClick={() => patch((it) => ({ ...it, sets: it.sets.slice(0, -1) }))}><Icon n="minus" /> serie</button>}
        {loc && metric.fields.includes('w') && <button className="link small" onClick={() => setLoadsOpen(true)}><Icon n="plates" /> {loads ? 'Pesos que hay' : '¿Qué pesos hay?'}</button>}
        {last && <span className="muted small grow right">Última vez: {last.sets.map((x) => (x.w ? `${x.w}×${x.r}` : x.r || x.t)).join(' · ')}</span>}
      </div>
      <input className="note" placeholder="Nota (sensaciones, molestias…)" value={item.note || ''} onChange={(e) => patch({ note: e.target.value })} />

      {loadsOpen && <LoadsModal ex={ex} loc={loc} onClose={() => setLoadsOpen(false)} />}
      {timer && (
        <Countdown key={timer.i} secs={timer.secs} title={ex.name} sub={`${ladder ? 'Peldaño' : 'Serie'} ${timer.i + 1} de ${item.sets.length}`}
          onCancel={() => setTimer(null)}
          onFinish={(done) => { const i = timer.i; setTimer(null); if (!item.sets[i]?.done) toggle(i, { t: done }) }} />
      )}

      <div className="actions">
        <button className="btn primary big" onClick={onDone}><Icon n="check" /> Hecho</button>
        <button className="btn" onClick={onLater}><Icon n="next" /> Más tarde</button>
        <button className="btn" onClick={onSub}><Icon n="swap" /> Sustituir</button>
        <button className="btn" onClick={onSkip}><Icon n="close" /> Omitir</button>
      </div>
    </div>
  )
}

// Reajusta lo que queda de sesión: por tiempo disponible, o quitando una serie a cada ejercicio
// Escalera en marcha: peldaños hechos, el que toca y «Hasta aquí» si no se puede más
function LadderProgress({ item, timed, tip, onStop }) {
  const f = timed ? 't' : 'r'
  const k = item.sets.findIndex((x) => !x.done)
  const amount = (s, i) => +s[f] || +item.target.scheme?.[i] || 0
  const done = item.sets.reduce((a, s, i) => a + (s.done ? amount(s, i) : 0), 0)
  const total = item.sets.reduce((a, s, i) => a + amount(s, i), 0)
  const u = timed ? ' s' : ' reps'
  return (
    <div className="card hint small ladder-run">
      <div className="row between gap">
        <b><Icon n="trend" /> {k < 0 ? 'Escalera completada' : `Peldaño ${k + 1} de ${item.sets.length} · ${amount(item.sets[k], k)}${u}`}</b>
        <span className="muted">{done} de {total}{u}</span>
      </div>
      <div className="ladder-steps" aria-hidden="true">
        {item.sets.map((s, i) => <span key={i} className={'lstep' + (s.done ? ' done' : '') + (i === k ? ' now' : '')}>{amount(s, i)}</span>)}
      </div>
      {tip && <div className="muted">{tip}</div>}
      {k > 0 && <button className="link small" onClick={onStop}><Icon n="flag" /> Hasta aquí: no puedo más</button>}
    </div>
  )
}

function AdjustModal({ items, exMap, pace, onClose, onApply }) {
  const mins = (i) => (pace ? itemMinutes(i) * pace.k + pace.c / 60 : itemMinutes(i)) // con tu ritmo si lo hay
  const [min, setMin] = useState(20)
  const pend = items.filter((i) => i.status === 'pending')
  const total = Math.round(pend.reduce((a, i) => a + mins(i), 0))
  // conserva ejercicios por orden hasta que quepan en el tiempo; el resto se omite
  const plan = (m) => { let acc = 0; const keep = new Set(); for (const i of pend) { const t = mins(i); if (acc + t <= m || !keep.size) { acc += t; keep.add(i.uid) } } return keep }
  const keep = plan(+min || 0)
  const dropped = pend.filter((i) => !keep.has(i.uid))
  return (
    <Modal title="Ajustar la sesión" onClose={onClose}>
      <p className="muted small">Quedan {pend.length} ejercicios, unos {total} min.</p>
      <label>Tiempo que te queda (min)<input type="number" inputMode="numeric" min="5" step="5" value={min} onChange={(e) => setMin(e.target.value)} /></label>
      <p className="small">{dropped.length
        ? <>Se omitirían {dropped.length}: {dropped.map((i) => exMap[i.exercise_id]?.name).join(', ')}.</>
        : 'Todo cabe en ese tiempo.'}</p>
      <div className="col gap">
        <button className="btn primary" disabled={!dropped.length}
          onClick={() => onApply((its) => its.map((i) => (i.status === 'pending' && !keep.has(i.uid) ? { ...i, status: 'skipped' } : i)))}>Omitir lo que no quepa</button>
        <button className="btn" onClick={() => onApply((its) => its.map((i) => (i.status === 'pending' && i.sets.filter((s) => !s.done).length > 1 && i.sets.length > 1 ? { ...i, sets: i.sets.slice(0, -1) } : i)))}>Quitar 1 serie a cada ejercicio pendiente</button>
        <button className="btn" onClick={() => onApply((its) => its.map((i) => (i.status === 'pending' ? { ...i, target: { ...i.target, rest: Math.round((i.target.rest || 0) * 0.6) } } : i)))}>Acortar descansos un 40%</button>
      </div>
      <div className="lbl adj-alerts">Aviso al acabar el descanso</div>
      <AlertToggles />
    </Modal>
  )
}

function SubPicker({ item, ex, all, loc, exclude, onPick, onClose }) {
  const { exMap, machines } = useStore()
  const [full, setFull] = useState(false)
  const orig = item?.replaced && exMap[item.replaced]
  const alts = (item?.target?.alts || []).map((id) => exMap[id]).filter((e) => e && !exclude.includes(e.id))
  const subs = byZone(ex, substitutes(ex, all, loc, [...exclude, ...alts.map((e) => e.id), item?.replaced]), loc, machines)
  if (full || (!subs.length && !alts.length && !orig)) return <ExercisePicker location={loc} title={'Sustituir ' + (ex?.name || '')} onPick={onPick} onClose={onClose} />
  const row = (e, extra) => (
    <button key={e.id} className="item" onClick={() => onPick(e)}>
      <Thumb ex={e} />
      <div className="grow"><b>{e.name}</b><div className="muted small">{extra || muscles(e.primary_muscles)}<ZoneTag ex={e} loc={loc || null} still /></div></div>
    </button>
  )
  return (
    <Modal title={'Sustituir ' + (ex?.name || '')} onClose={onClose}>
      {orig && <div className="list">{row(orig, 'Volver al ejercicio original')}</div>}
      {alts.length > 0 && (
        <>
          <div className="lbl"><Icon n="swap" /> Tu plan B</div>
          <div className="list planb-list">{alts.map((e) => row(e, !isAvailable(e, loc) ? <span className="warn"><Icon n="warn" /> sin material en {loc.name}</span> : null))}</div>
        </>
      )}
      {subs.length > 0 && (
        <>
          <div className="lbl">{alts.length || orig ? 'Otros parecidos' : 'Parecidos'}</div>
          <p className="muted small">Trabajan los mismos músculos{loc ? ' y puedes hacerlos en ' + loc.name : ''}{loc?.plan ? '; primero, los de la misma zona' : ''}.</p>
          <div className="list">{subs.map((e) => row(e))}</div>
        </>
      )}
      {!alts.length && !orig && <p className="muted small">Consejo: en el editor de la rutina puedes guardar un plan B para cada ejercicio.</p>}
      <button className="btn block" onClick={() => setFull(true)}><Icon n="search" /> Buscar otro ejercicio…</button>
    </Modal>
  )
}

function RestBar({ rest, now, setRest, next, loc, onApply }) {
  const left = Math.max(0, (rest.end - now) / 1000)
  return (
    <div className={'restbar' + (left <= 0 ? ' over' : '') + (next ? ' has-next' : '')}>
      <div className="restfill" style={{ width: (100 * left) / rest.total + '%' }} />
      <div className="rest-main">
        <div className="rest-clock">
          <span className="rest-lbl"><Icon n="alarm" /> Descanso</span>
          <b>{left > 0 ? fmtTime(left) : '¡Vamos!'}</b>
          <button className="chip" onClick={() => setRest({ ...rest, end: rest.end + 15000, total: rest.total + 15 })}><Icon n="plus" /> 15 s</button>
        </div>
        <button className="btn primary rest-skip" onClick={() => setRest(null)}><Icon n="next" /><span>Saltar</span></button>
      </div>
      {next && (
        <div className="rest-next">
          <Thumb ex={next.ex} />
          <div className="grow">
            <div className="rest-next-h">{next.same ? 'Ahora' : 'Siguiente'}: <b>{next.title}</b></div>
            <div className="small">{next.line}{!next.same && !next.block && <ZoneTag ex={next.ex} loc={loc} />}</div>
            {!next.same && next.settings && <div className="small muted"><Icon n="settings" /> {next.settings}</div>}
            {next.warm && <div className="small muted"><Icon n="fire" /> Empieza con las series de aproximación</div>}
          </div>
          {!next.block && next.w > 0 && usesPlates(next.ex) && <PlateButton weight={next.w} loc={loc} label="Discos" onApply={onApply} />}
        </div>
      )}
    </div>
  )
}

const TPL_KEYS = ['sets', 'reps', 'rest', 'weight', 'note', 'circuit', 'scheme', 'ladder', 'amrap', 'dist', 'block', 'restCustom', 'alts', 'warmup']

function Summary({ s }) {
  const { exMap, history, templates, saveTemplate, locations } = useStore()
  // ¿Seguimos? Lo siguiente de los programas activos, sin repetir la rutina de hoy
  const loc = locations.find((l) => l.id === s.location_id)
  const chain = useQueue(loc).ranked.filter((e) => !sessionTplIds(s).includes(e.next.id)).slice(0, 3)
  const tpl = templates.find((t) => t.id === s.template_id)
  const extra = s.items.filter((i) => i.ai && i.status === 'done')
  const [kept, setKept] = useState(false)
  // Añade a la rutina los ejercicios extra de la IA que se hicieron
  const keep = () => {
    const add = extra.map((i) => ({ exercise_id: i.exercise_id, ...Object.fromEntries(TPL_KEYS.filter((k) => i.target?.[k] !== undefined && i.target?.[k] !== null && i.target?.[k] !== '').map((k) => [k, i.target[k]])) }))
    saveTemplate({ id: tpl.id, items: [...tpl.items, ...add] }); setKept(true)
  }
  const prev = history.filter((h) => h.id !== s.id)
  const records = s.items.filter((i) => i.status === 'done').map((i) => {
    const old = exerciseSeries(prev, i.exercise_id), cur = bestOfItem(i)
    if (!old.length) return null // primera vez: no es récord, es el punto de partida
    const k = seriesKey([...old, { ...cur }])
    const best = Math.max(...old.map((p) => p[k]))
    return cur[k] > best ? { name: exMap[i.exercise_id]?.name, k, v: cur[k], old: best } : null
  }).filter(Boolean)
  const done = s.items.filter((i) => i.status === 'done')
  const mins = Math.round((new Date(s.finished_at) - new Date(s.started_at)) / 60000)
  return (
    <div className="page">
      <h1>¡Buen trabajo! <Icon n="muscle" /></h1>
      <div className="stats">
        <div><b>{mins}</b><span>minutos</span></div>
        <div><b>{done.length}</b><span>ejercicios</span></div>
        <div><b>{Math.round(sessionVolume(s.items))}</b><span>kg volumen</span></div>
      </div>
      {records.length > 0 && (
        <div className="card hint">
          <b><Icon n="trophy" /> Nuevos récords</b>
          {records.map((r) => <div key={r.name} className="small">{r.name}: {r.v} {r.k === 'e1rm' ? 'kg (1RM est.)' : r.k === 'maxT' ? 's' : r.k === 'maxD' ? 'm' : 'reps'} <span className="muted">(antes {r.old})</span></div>)}
        </div>
      )}
      <div className="list">
        {done.map((i) => (
          <div key={i.uid} className="item"><div className="grow"><b>{exMap[i.exercise_id]?.name}</b>
            <div className="muted small">{i.result?.time != null ? <b className="res"> {(i.target?.block?.name || 'For time')}: {fmtTime(i.result.time)} · </b> : i.result?.rounds != null ? <b className="res"> {(i.target?.block?.name || 'AMRAP')}: {i.result.rounds} rondas{i.result.reps ? ' + ' + i.result.reps : ''} · </b> : null}{i.sets.filter((x) => x.done).map((x) => (x.w ? `${x.w}kg×${x.r}` : x.r || x.t + 's')).join(' · ')}</div></div></div>
        ))}
      </div>
      {tpl && extra.length > 0 && (
        <div className="card">
          <p className="small"><Icon n="sparkles" /> Hiciste {extra.length === 1 ? '1 ejercicio extra' : `${extra.length} ejercicios extra`} propuestos por la IA.</p>
          {kept ? <p className="ok small"><Icon n="check" /> Añadidos al final de «{tpl.name}».</p>
            : <button className="btn block" onClick={keep}><Icon n="plus" /> Guardarlos en la rutina «{tpl.name}»</button>}
        </div>
      )}
      {chain.length > 0 && (
        <div className="q-chain">
          <h2>¿Seguimos?</h2>
          <p className="muted small">Si te quedan fuerzas, encadena otra rutina de lo que estás entrenando.</p>
          <QueueList list={chain} loc={loc} onPrepare={(t) => go('preparar', t.id)} showRepeats />
        </div>
      )}
      <button className="btn primary block" onClick={() => go('inicio')}>Volver al inicio</button>
    </div>
  )
}

// Pantalla de pausa: todo queda quieto hasta que pulses «Seguir»
function PauseOverlay({ since, name, onResume }) {
  const [t, setT] = useState(Date.now())
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 500); return () => clearInterval(i) }, [])
  return (
    <div className="pause-ov" role="dialog" aria-label="Sesión en pausa">
      <div className="pause-in">
        <span className="pause-ico"><Icon n="pause" /></span>
        <h2>En pausa</h2>
        <p className="muted small ellip">{name}</p>
        <div className="pause-t">{fmtTime((t - since) / 1000)}</div>
        <p className="muted small">El tiempo parado no cuenta en la sesión.</p>
        <button className="btn primary huge block" onClick={() => { unlockAudio(); onResume() }}><Icon n="play" /> Seguir</button>
      </div>
    </div>
  )
}

// Progreso de la sesión en pequeño (arriba a la izquierda)
function MiniRing({ done, total }) {
  const r = 18, c = 2 * Math.PI * r, p = total ? done / total : 0
  return (
    <svg width="46" height="46" viewBox="0 0 46 46" className="miniring" aria-label={`${done} de ${total} ejercicios`}>
      <circle cx="23" cy="23" r={r} className="ring-bg" />
      <circle cx="23" cy="23" r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 23 23)" />
      <text x="23" y="27.5" textAnchor="middle" className="mini-num">{done}/{total}</text>
    </svg>
  )
}

// ¿Hay un campo de texto con el teclado abierto? (en iPhone la barra fija se descoloca con el teclado)
function useTyping() {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const isField = (el) => !!el?.matches?.('input:not([type=checkbox]):not([type=radio]), textarea, select')
    const on = (e) => isField(e.target) && setTyping(true)
    const off = () => setTimeout(() => setTyping(isField(document.activeElement)), 60)
    document.addEventListener('focusin', on); document.addEventListener('focusout', off)
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off) }
  }, [])
  return typing
}
