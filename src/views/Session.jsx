import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { EQUIPMENT, FIELD_LABEL, METRICS, fmtTime, bestOfItem, exerciseSeries, warmupSets, isAvailable, itemMinutes, seriesKey, sessionVolume, substitutes, suggestProgression } from '../data'
import { ExerciseAnim, ExerciseInfo, ExercisePicker, Modal, Thumb, muscles } from '../components/ui'

export default function Session() {
  const st = useStore()
  const { active, exMap, exercises, locations, updateActive, finishSession, discardSession, makeItem } = st
  const [now, setNow] = useState(Date.now())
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
      beep(); navigator.vibrate?.([200, 100, 200])
      setTimeout(() => setRest((r) => (r && r.end === beeped.current ? null : r)), 3000)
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
  const doneN = items.filter((i) => i.status === 'done').length
  const skippedN = items.filter((i) => i.status === 'skipped').length
  const totalN = items.length - skippedN
  const setsDone = items.reduce((a, i) => a + i.sets.filter((s) => s.done).length, 0)
  const vol = sessionVolume(items)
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
  const replace = (uid, ex) => patchItem(uid, (i) => ({ ...makeItem(ex.id, i.target), uid: i.uid, status: 'pending', replaced: i.replaced || i.exercise_id }))
  const addExercise = (ex) => updateActive((s) => {
    const it = makeItem(ex.id)
    const idx = s.items.findIndex((i) => i.status === 'pending')
    const ni = [...s.items]; ni.splice(idx < 0 ? ni.length : idx + 1, 0, it)
    return { ...s, items: ni }
  })

  const finish = () => {
    const pend = items.filter((i) => i.status === 'pending').length
    if (pend && !confirm(`Quedan ${pend} ejercicios sin hacer. ¿Terminar igualmente?`)) return
    setSummary(finishSession())
  }

  const modalItem = modal && items.find((i) => i.uid === modal.uid)
  return (
    <div className={'session' + (rest ? ' resting' : '')}>
      <header className="sbar">
        <button className="icon" onClick={() => go('inicio')} aria-label="Salir"><Icon n="back" /></button>
        <MiniRing done={doneN} total={totalN} />
        <div className="grow">
          <div className="stime">{fmtTime((now - new Date(active.started_at)) / 1000)}</div>
          <div className="muted small ellip">{active.name}{loc ? ' · ' + loc.name : ''}</div>
        </div>
        {rest && typing && <span className="sbar-rest"><Icon n="alarm" /> {rest.end > now ? fmtTime((rest.end - now) / 1000) : '¡Vamos!'}</span>}
        <button className="btn small primary" onClick={finish}>Terminar</button>
      </header>

      {current && current.circuit ? (
        <Circuit key={current.circuit} group={items.filter((i) => i.circuit === current.circuit && i.status === 'pending')} exMap={exMap}
          setField={(uid, k, patchSet) => patchItem(uid, (it) => ({ ...it, sets: it.sets.map((x, j) => (j === k ? { ...x, ...patchSet } : x)) }))}
          now={now}
          onStartClock={(group) => updateActive((st) => ({ ...st, items: st.items.map((i) => (i.uid === group[0].uid ? { ...i, amrapStart: Date.now() } : i)) }))}
          onFinishAmrap={(group) => {
            const ids = new Set(group.map((g) => g.uid))
            updateActive((st) => ({ ...st, items: st.items.map((i) => {
              if (!ids.has(i.uid)) return i
              const sets = i.sets.filter((x) => x.done)
              return { ...i, sets: sets.length ? sets : i.sets, status: sets.length ? 'done' : 'skipped' }
            }) }))
          }}
          onRound={(r, group) => {
            const ids = new Set(group.map((g) => g.uid))
            const amrap = !!group[0].target?.amrap
            updateActive((st) => ({ ...st, items: st.items.map((i) => {
              if (!ids.has(i.uid)) return i
              let sets = i.sets.map((x, j) => (j === r ? { ...x, done: true } : x))
              if (amrap && r === sets.length - 1) sets = [...sets, { ...sets[r], done: false }] // AMRAP: otra ronda más
              return { ...i, sets, status: sets.every((x) => x.done) ? 'done' : i.status }
            }) }))
            const sec = +group[group.length - 1].target?.rest || 0
            if (sec > 0) setRest({ end: Date.now() + sec * 1000, total: sec })
          }}
          onSkip={() => updateActive((st) => ({ ...st, items: st.items.map((i) => (i.circuit === current.circuit && i.status === 'pending' ? { ...i, status: 'skipped' } : i)) }))}
          onInfo={(uid) => setModal({ type: 'info', uid })} />
      ) : current ? (
        <Current key={current.uid} item={current} ex={exMap[current.exercise_id]} loc={loc}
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
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="upnext pad">
          <div className="upnext-h">Después</div>
          {upcoming.map((i) => {
            const ex = exMap[i.exercise_id]
            return (
              <button key={i.uid} className="upnext-i" onClick={() => setModal({ type: 'item', uid: i.uid })}>
                <span className="qn">{items.indexOf(i) + 1}</span>
                <span className="grow ellip">{ex?.name || i.exercise_id}</span>
                <span className="muted">{i.target.sets}×{i.target.reps}{ex?.metric === 'tiempo' || ex?.metric === 'cardio' ? 's' : ''}</span>
              </button>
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
                  {i.postponed ? ' · aplazado' : ''}{i.status === 'skipped' ? ' · omitido' : ''}
                  {loc && ex && !isAvailable(ex, loc) && i.status === 'pending' ? <span className="warn"> · sin material</span> : ''}
                </div>
              </div>
            </button>
          )
        })}
        <button className="btn block" onClick={() => setModal({ type: 'add' })}><Icon n="plus" /> Añadir ejercicio</button>
        <button className="btn block" onClick={() => setModal({ type: 'adjust' })}><Icon n="alarm" /> Ajustar la sesión</button>
        <button className="link danger center" onClick={() => { if (confirm('¿Descartar esta sesión? No se guardará nada.')) { discardSession(); go('inicio') } }}>Descartar sesión</button>
      </div>
      </details>

      {rest && !typing && <RestBar rest={rest} now={now} setRest={setRest} />}

      {modal?.type === 'info' && modalItem && (
        <Modal title={exMap[modalItem.exercise_id]?.name} onClose={() => setModal(null)}><ExerciseInfo ex={exMap[modalItem.exercise_id]} /></Modal>
      )}
      {modal?.type === 'sub' && modalItem && (
        <SubPicker ex={exMap[modalItem.exercise_id]} all={exercises} loc={loc} exclude={items.map((i) => i.exercise_id)}
          onClose={() => setModal(null)} onPick={(ex) => { replace(modalItem.uid, ex); setModal(null) }} />
      )}
      {modal?.type === 'adjust' && (
        <AdjustModal items={items} exMap={exMap} onClose={() => setModal(null)}
          onApply={(fn) => { updateActive((st) => ({ ...st, items: fn(st.items) })); setModal(null) }} />
      )}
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

// Circuito: varios ejercicios que se hacen seguidos, ronda a ronda
function Circuit({ group, exMap, now, setField, onRound, onSkip, onInfo, onStartClock, onFinishAmrap }) {
  const r = group[0].sets.findIndex((x) => !x.done)
  const amrap = +group[0].target?.amrap || 0
  const start = group[0].amrapStart
  const left = amrap && start ? Math.max(0, amrap * 60 - (now - start) / 1000) : null
  const beeped = useRef(false)
  useEffect(() => {
    if (left === 0 && !beeped.current) { beeped.current = true; beep(); setTimeout(beep, 700); navigator.vibrate?.([400, 150, 400, 150, 400]) }
  }, [left])
  if (r < 0) return null
  const rounds = group[0].sets.length
  const lastRest = +group[group.length - 1].target?.rest || 0
  return (
    <div className="card current">
      <span className="muted small">{amrap ? `AMRAP ${amrap} min` : 'CIRCUITO'} · {group.length} ejercicios</span>
      <h2 className="exname">{amrap ? `Ronda ${r + 1}` : `Ronda ${r + 1} de ${rounds}`}</h2>
      {amrap > 0 && (
        <div className={'amrap' + (left === 0 ? ' over' : '')}>
          {start ? <b>{left > 0 ? fmtTime(left) : '¡Tiempo!'}</b> : <button className="btn primary" onClick={() => onStartClock(group)}><Icon n="play" /> Empezar reloj ({amrap} min)</button>}
          {start && <span className="muted small"> · {r} ronda{r === 1 ? '' : 's'} completada{r === 1 ? '' : 's'}</span>}
        </div>
      )}
      {group[0].target.note && <div className="small ai-note"><Icon n="note" /> {group[0].target.note}</div>}
      <div className="list">
        {group.map((it) => {
          const ex = exMap[it.exercise_id]
          const st = it.sets[r] || {}
          const fields = (METRICS[ex?.metric] || METRICS.peso_reps).fields
          return (
            <div key={it.uid} className="item circ-row">
              <Thumb ex={ex} />
              <div className="grow">
                <b>{ex?.name || it.exercise_id}</b>
                {it.target.note && it.target.note !== group[0].target.note && <div className="muted small">{it.target.note}</div>}
              </div>
              {fields.map((f) => (
                <label key={f} className="circ-f">{FIELD_LABEL[f]}
                  <input type="number" inputMode="decimal" step={f === 'w' ? 0.5 : 1} value={st[f] ?? ''} onChange={(e) => setField(it.uid, r, { [f]: e.target.value })} />
                </label>
              ))}
              <button className="icon" onClick={() => onInfo(it.uid)} aria-label="Técnica"><Icon n="info" /></button>
            </div>
          )
        })}
      </div>
      <div className="actions">
        <button className="btn primary big" onClick={() => onRound(r, group)}><Icon n="check" /> Ronda {r + 1} hecha{!amrap && r < rounds - 1 && lastRest ? ` · descanso ${lastRest}s` : ''}</button>
        {amrap > 0 && <button className="btn" onClick={() => onFinishAmrap(group)}><Icon n="flag" /> Terminar AMRAP</button>}
        <button className="btn" onClick={onSkip}><Icon n="close" /> Omitir circuito</button>
      </div>
    </div>
  )
}

function Current({ item, ex, loc, patch, onRest, onDone, onLater, onSkip, onSub, onInfo, pendingCount }) {
  const { getSetting, saveSetting, lastPerf } = useStore()
  const metric = METRICS[ex?.metric] || METRICS.peso_reps
  const avail = isAvailable(ex, loc)
  const last = ex && lastPerf(ex.id)
  const saved = ex && loc ? getSetting(ex.id, loc.id) : {}
  const [vals, setVals] = useState(saved)
  const prog = suggestProgression(last, item.target, ex)
  const warm = warmupSets(ex, item.sets[0]?.w, item.target?.reps)
  const hasW = item.sets.some((x) => x.w !== '' && x.w != null)
  const [newField, setNewField] = useState(null)
  const fields = [...new Set([...(ex?.settings_fields || []), ...Object.keys(saved)])]
  const commitSettings = (v) => { if (ex && loc) saveSetting(ex.id, loc.id, v) }

  const [timer, setTimer] = useState(null) // { i, secs }: cuenta atrás de una serie de tiempo
  const timed = metric.fields.includes('t')
  const setSet = (i, patchSet) => patch((it) => ({ ...it, sets: it.sets.map((s, j) => (j === i ? { ...s, ...patchSet } : s)) }))
  const toggle = (i, extra = {}) => {
    const s = { ...item.sets[i], ...extra }
    const nowDone = !item.sets[i].done
    patch((it) => {
      const sets = it.sets.map((x, j) => (j === i ? { ...x, ...extra, done: nowDone } : x))
      // propaga el peso a las series siguientes no hechas
      if (nowDone) for (let k = i + 1; k < sets.length; k++) if (!sets[k].done && !sets[k].w && s.w) sets[k] = { ...sets[k], w: s.w }
      return { ...it, sets }
    })
    if (nowDone) {
      const allDone = item.sets.every((x, j) => (j === i ? true : x.done))
      if (allDone) { onDone(); onRest(item.target?.rest || 0) } else onRest(item.target?.rest || 0)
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
          <div className="muted small">{muscles(ex.primary_muscles)} · {item.target.sets}×{item.target.reps}{ex.metric === 'tiempo' || ex.metric === 'cardio' ? 's' : ''} · descanso {item.target.rest}s</div>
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
        <details className="card hint small">
          <summary><Icon n="fire" /> Calentamiento recomendado</summary>
          <div>{warm.map((x, i) => <div key={i}>{x.label ? x.label + ': ' : ''}{x.w} kg × {x.r}</div>)}</div>
          <div className="muted">1-2 min de descanso entre series. No se registran como series de trabajo.</div>
        </details>
      )}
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

      <table className="sets">
        <thead><tr><th>#</th>{metric.fields.map((f) => <th key={f}>{FIELD_LABEL[f]}</th>)}<th /></tr></thead>
        <tbody>
          {item.sets.map((s, i) => (
            <tr key={i} className={s.done ? 'done' : ''}>
              <td>{i + 1}</td>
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
        {last && <span className="muted small grow right">Última vez: {last.sets.map((x) => (x.w ? `${x.w}×${x.r}` : x.r || x.t)).join(' · ')}</span>}
      </div>
      <input className="note" placeholder="Nota (sensaciones, molestias…)" value={item.note || ''} onChange={(e) => patch({ note: e.target.value })} />

      {timer && (
        <Countdown key={timer.i} secs={timer.secs} title={ex.name} sub={`Serie ${timer.i + 1} de ${item.sets.length}`}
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
function AdjustModal({ items, exMap, onClose, onApply }) {
  const [min, setMin] = useState(20)
  const pend = items.filter((i) => i.status === 'pending')
  const total = Math.round(pend.reduce((a, i) => a + itemMinutes(i), 0))
  // conserva ejercicios por orden hasta que quepan en el tiempo; el resto se omite
  const plan = (m) => { let acc = 0; const keep = new Set(); for (const i of pend) { const t = itemMinutes(i); if (acc + t <= m || !keep.size) { acc += t; keep.add(i.uid) } } return keep }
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
    </Modal>
  )
}

function SubPicker({ ex, all, loc, exclude, onPick, onClose }) {
  const [full, setFull] = useState(false)
  const subs = substitutes(ex, all, loc, exclude)
  if (full || !subs.length) return <ExercisePicker location={loc} title={'Sustituir ' + (ex?.name || '')} onPick={onPick} onClose={onClose} />
  return (
    <Modal title={'Alternativas a ' + ex.name} onClose={onClose}>
      <p className="muted small">Trabajan los mismos músculos{loc ? ' y puedes hacerlas en ' + loc.name : ''}.</p>
      <div className="list">
        {subs.map((e) => (
          <button key={e.id} className="item" onClick={() => onPick(e)}>
            <Thumb ex={e} />
            <div className="grow"><b>{e.name}</b><div className="muted small">{muscles(e.primary_muscles)}</div></div>
          </button>
        ))}
      </div>
      <button className="btn block" onClick={() => setFull(true)}>Buscar otro ejercicio…</button>
    </Modal>
  )
}

function RestBar({ rest, now, setRest }) {
  const left = Math.max(0, (rest.end - now) / 1000)
  return (
    <div className={'restbar' + (left <= 0 ? ' over' : '')}>
      <div className="restfill" style={{ width: (100 * left) / rest.total + '%' }} />
      <span>Descanso</span>
      <b>{left > 0 ? fmtTime(left) : '¡Vamos!'}</b>
      <button className="chip" onClick={() => setRest({ ...rest, end: rest.end + 15000, total: rest.total + 15 })}>+15s</button>
      <button className="chip" onClick={() => setRest(null)}>Saltar</button>
    </div>
  )
}

function Summary({ s }) {
  const { exMap, history } = useStore()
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
            <div className="muted small">{i.sets.filter((x) => x.done).map((x) => (x.w ? `${x.w}kg×${x.r}` : x.r || x.t + 's')).join(' · ')}</div></div></div>
        ))}
      </div>
      <button className="btn primary block" onClick={() => go('inicio')}>Volver al inicio</button>
    </div>
  )
}

// Audio compartido: iOS exige que se active con un toque, así que se crea una sola vez y se reanuda al tocar
let audioCtx
function unlockAudio() {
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
// Pitido corto (cuenta 3-2-1)
function tick() { try { if (!audioCtx) unlockAudio(); tone(660, 0, 0.12) } catch { /* sin audio */ } }
// Pitido de final
function beep() {
  try {
    if (!audioCtx) unlockAudio()
    audioCtx?.resume?.()
    ;[0, 0.25, 0.5].forEach((t, k) => tone(k === 2 ? 1175 : 880, t, k === 2 ? 0.45 : 0.2))
  } catch { /* sin audio */ }
}

// Cuenta atrás a pantalla completa para series de tiempo: 3 s para colocarse, cuenta en grande y pitido al final
const LEAD = 3
function Countdown({ secs, title, sub, onFinish, onCancel }) {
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
    if (shown >= 1 && shown <= 3) { tick(); navigator.vibrate?.(60) }
  }, [shown, lead, over])
  useEffect(() => {
    if (!over) return
    beep(); navigator.vibrate?.([400, 150, 400])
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

// Mantiene la pantalla encendida durante la sesión
let wakeLock = null
async function keepAwake() {
  if (wakeLock && !wakeLock.released) return
  try { wakeLock = await navigator.wakeLock?.request('screen') } catch { /* no soportado */ }
}
function useWakeLock() {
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
