// Sesión en tarjetas: cada serie y cada descanso es una ficha. Se pasa a la siguiente deslizando
// (de derecha a izquierda), con la flecha grande o con la tecla →. El estado sigue siendo el de Session
// (items y descanso): aquí solo se dibuja y se deriva la ficha que toca.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import ZoneTag from '../components/ZoneTag'
import LoadsModal from '../components/LoadsModal'
import { PlateButton } from '../components/PlateCalc'
import { AlertToggles, Countdown, keepAwake, unlockAudio } from '../components/timer'
import { ExerciseAnim, Modal, Thumb, muscles } from '../components/ui'
import { FIELD_LABEL, METRICS, canWarmup, fmtTime, suggestProgression, warmupSets } from '../data'
import { isLadder, ladderRest } from '../ladder'
import { nextUp as nextLoad } from '../loads'
import { usesPlates } from '../plates'
import { saveDeckPrefs } from '../deckprefs'

const kg = (w) => String(w).replace('.', ',')
const round2 = (x) => Math.round(x * 100) / 100

// Deslizar de derecha a izquierda: devuelve los manejadores y cuánto se ha arrastrado
function useSwipe(onLeft, enabled) {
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

export default function SessionDeck({
  item, ex, loc, items, warmAuto, rest, now, next, after, pos, total, clock, endAt, name, setsDone, setsTotal, prefs,
  patch, onRest, onDone, setRest, onInfo, onSub, onLater, onSkip, onAdjust, onList, onExit, onClassic, onDiscard, onPrefs,
}) {
  const { lastPerf, loadsOf } = useStore()
  const metric = METRICS[ex?.metric] || METRICS.peso_reps
  const timed = metric.fields.includes('t')
  const ladder = isLadder(item.target)
  const loads = loadsOf(ex, loc)
  const last = ex && lastPerf(ex.id)
  const nowI = item.sets.findIndex((x) => !x.done)
  const anyDone = item.sets.some((x) => x.done)
  const workW = item.sets[0]?.w
  const warm = warmAuto ? warmupSets(ex, workW, loads) : []
  const warmDone = item.warmDone || []
  const warmI = warm.length && !anyDone ? warm.findIndex((_, i) => !warmDone[i]) : -1
  const resting = !!rest
  const kind = resting ? 'rest' : warmI >= 0 ? 'warm' : nowI >= 0 ? 'work' : 'end'
  const slide = `${item.uid}:${kind}:${kind === 'rest' ? rest.end : kind === 'warm' ? warmI : nowI}`
  const prog = ex && !anyDone && kind === 'work' ? suggestProgression(last, item.target, ex, loads) : null

  const [edit, setEdit] = useState(null) // campo que se está ajustando
  const [timer, setTimer] = useState(null) // { i, secs }
  const [sheet, setSheet] = useState(false)
  const dismissed = useRef(null)
  const [since, setSince] = useState(Date.now())
  useEffect(() => { setSince(Date.now()) }, [slide])

  // Series de tiempo: la cuenta atrás (con su 3-2-1) arranca sola al llegar a la ficha
  useEffect(() => {
    if (kind === 'work' && timed && prefs.auto && dismissed.current !== slide && !timer) {
      keepAwake()
      setTimer({ i: nowI, secs: +item.sets[nowI]?.t || +item.target.reps || 30 })
    }
  }, [slide]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // Marca la serie que toca como hecha y arranca el descanso
  const complete = (extra = {}) => {
    const i = nowI
    if (i < 0) return
    const w = item.sets[i].w
    patch((it) => {
      const sets = it.sets.map((x, j) => (j === i ? { ...x, ...extra, done: true, at: Date.now() } : x))
      if (w) for (let k = i + 1; k < sets.length; k++) if (!sets[k].done && !sets[k].w) sets[k] = { ...sets[k], w }
      return { ...it, sets }
    })
    const allDone = item.sets.every((x, j) => j === i || x.done)
    if (allDone) { onDone(); onRest(item.target?.rest || 0) } else onRest(ladder ? ladderRest(item.target, i) : item.target?.rest || 0)
  }
  const doWarm = () => {
    patch((it) => { const d = [...(it.warmDone || [])]; d[warmI] = true; return { ...it, warmDone: d } })
    onRest(warmI === warm.length - 1 ? 90 : 45)
  }
  const advance = () => {
    unlockAudio()
    if (kind === 'rest') setRest(null)
    else if (kind === 'warm') doWarm()
    else if (kind === 'work') complete()
    else onDone()
  }
  // Deshacer la última serie hecha de este ejercicio
  const lastDone = item.sets.map((x) => x.done).lastIndexOf(true)
  const undo = () => {
    if (kind === 'warm' || lastDone < 0) return
    patch((it) => ({ ...it, sets: it.sets.map((x, j) => (j === lastDone ? { ...x, done: false, at: undefined } : x)) }))
    setRest(null)
  }

  // Sin scroll posible mientras dura la sesión en tarjetas (ni de la página de detrás)
  useEffect(() => {
    document.documentElement.classList.add('deck-lock'); document.body.classList.add('deck-lock')
    return () => { document.documentElement.classList.remove('deck-lock'); document.body.classList.remove('deck-lock') }
  }, [])

  const adv = useRef(advance)
  adv.current = advance
  const { bind, dx } = useSwipe(() => adv.current(), !timer && !edit && !sheet)
  useEffect(() => {
    const k = (e) => {
      if (e.key !== 'ArrowRight' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('.modal-bg, .countdown')) return
      adv.current()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  if (!ex) return <div className="deck"><div className="deck-in"><p className="muted center">Ejercicio desconocido</p><button className="btn" onClick={onSkip}>Omitir</button></div></div>

  const s = item.sets[nowI] || item.sets[item.sets.length - 1]
  const val = (f) => (s?.[f] !== '' && s?.[f] != null ? s[f] : '')
  const unit = timed ? 's' : 'reps'
  const amountOf = (set, i) => (timed ? +set.t || +item.target.scheme?.[i] || +item.target.reps : +set.r || +item.target.scheme?.[i] || +item.target.reps)
  const lineOf = (set, i) => [`${amountOf(set, i) || '—'} ${unit}`, metric.fields.includes('w') && +set.w ? `${kg(set.w)} kg` : ''].filter(Boolean).join(' · ')
  const label = ladder ? 'Peldaño' : 'Serie'
  const nextSet = nowI >= 0 && nowI + 1 < item.sets.length ? item.sets[nowI + 1] : null
  const pct = setsTotal ? Math.round((100 * setsDone) / setsTotal) : 0
  const left = rest ? Math.max(0, (rest.end - now) / 1000) : 0

  // Ajuste fino de un valor (peso con los pesos que hay, reps, segundos, metros)
  const stepOf = (f, v, dir) => {
    v = +v || 0
    if (f === 'w') {
      if (loads?.length) return dir > 0 ? nextLoad(loads, v) : [...loads].reverse().find((x) => x < v - 1e-6) ?? loads[0]
      return Math.max(0, round2(v + dir * 2.5))
    }
    return Math.max(0, v + dir * (f === 'r' ? 1 : f === 't' ? 5 : 10))
  }

  return (
    <div className="deck">
      <div className="deck-in">
        <header className="deck-top">
          <button className="icon" onClick={onExit} aria-label="Salir"><Icon n="back" /></button>
          <div className="grow deck-title">
            <div className="deck-clock">{clock}</div>
            <div className="muted small ellip">{endAt}{name}</div>
          </div>
          <span className="deck-count" title="Ejercicios hechos">{pos - 1}/{total}</span>
        </header>
        <div className="deck-bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>

        <div className="deck-stage" {...bind} style={dx ? { transform: `translateX(${dx}px)`, opacity: 1 + dx / 500, transition: 'none' } : undefined}>
          <div className="deck-slide" key={slide}>
            {kind === 'rest' ? (
              <RestSlide rest={rest} left={left} next={next} loc={loc} setRest={setRest} canUndo={lastDone >= 0} undo={undo} />
            ) : (
              <>
                <div className="deck-head">
                  <span className="muted small">EJERCICIO {pos} DE {total}{item.target?.block?.name ? ` · ${item.target.block.name}` : ''}</span>
                  <h2 className="deck-name">{ex.name}</h2>
                  <div className="muted small">{muscles(ex.primary_muscles)}<ZoneTag ex={ex} loc={loc} /></div>
                </div>
                <button className="deck-media" onClick={onInfo} aria-label="Ver técnica"><ExerciseAnim ex={ex} size="fill" /></button>
                {kind === 'work' && item.sets.length > 0 && (
                  <div className="deck-dots-row">
                    <span className="set-dots">{item.sets.map((x, k) => <span key={k} className={x.done ? 'd' : k === nowI ? 'n' : ''} />)}</span>
                    <span className="deck-since"><Icon n="stopwatch" /> {fmtTime((now - since) / 1000)}</span>
                  </div>
                )}
                {kind === 'warm' && (
                  <div className="deck-dots-row">
                    <span className="set-dots">{warm.map((_, k) => <span key={k} className={warmDone[k] ? 'd' : k === warmI ? 'n' : ''} />)}</span>
                    <span className="deck-since"><Icon n="fire" /> Aproximación</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {kind !== 'rest' && (
          <div className="deck-panel">
            <div className="deck-now">
              {kind === 'work' && (
                <>
                  <div className="deck-set-t">{label} {nowI + 1} de {item.sets.length}</div>
                  <div className="deck-vals">
                    {metric.fields.map((f) => (
                      <button key={f} className="deck-val" onClick={() => setEdit(f)}>
                        <b>{val(f) === '' ? '—' : f === 'w' ? kg(val(f)) : val(f)}</b><span>{FIELD_LABEL[f]}</span>
                      </button>
                    ))}
                    {usesPlates(ex) && +s.w > 0 && <PlateButton weight={s.w} loc={loc} label="" className="deck-plates" />}
                  </div>
                  <div className="deck-next">
                    {nextSet ? <>Siguiente: {lineOf(nextSet, nowI + 1)}</> : after ? <>Después: {after}</> : 'Última serie de la sesión'}
                  </div>
                  {prog && String(item.sets[0]?.w) !== String(prog.w) && (
                    <button className="deck-hint" onClick={() => patch((it) => ({ ...it, sets: it.sets.map((x) => (x.done ? x : { ...x, w: prog.w })) }))}>
                      <Icon n="trend" /> {prog.text} Aplicar {kg(prog.w)} kg
                    </button>
                  )}
                  {!prog && last && <div className="deck-last muted">Última vez: {last.sets.map((x) => (x.w ? `${x.w}×${x.r}` : x.r || x.t)).join(' · ')}</div>}
                </>
              )}
              {kind === 'warm' && (
                <>
                  <div className="deck-set-t">Aproximación {warmI + 1} de {warm.length}</div>
                  <div className="deck-vals">
                    <span className="deck-val static"><b>{kg(warm[warmI].w)}</b><span>kg</span></span>
                    <span className="deck-val static"><b>{warm[warmI].r}</b><span>reps</span></span>
                    {usesPlates(ex) && !warm[warmI].label && <PlateButton weight={warm[warmI].w} loc={loc} label="" className="deck-plates" />}
                  </div>
                  <div className="deck-next">{warm[warmI].label ? warm[warmI].label + '. ' : ''}{warmI + 1 < warm.length ? `Siguiente: ${kg(warm[warmI + 1].w)} kg × ${warm[warmI + 1].r}` : `Después, ${label.toLowerCase()} 1 con ${kg(workW)} kg`}</div>
                </>
              )}
              {kind === 'end' && <div className="deck-set-t">Ejercicio completado</div>}
            </div>
            <button className="deck-go" onClick={advance} aria-label={kind === 'end' ? 'Terminar ejercicio' : 'Hecho, siguiente'}><Icon n="next" /></button>
          </div>
        )}
        {kind === 'rest' && (
          <div className="deck-panel rest">
            <div className="deck-now"><div className="deck-set-t">{left > 0 ? 'Descansando' : '¡Vamos!'}</div><div className="deck-next">Desliza o toca la flecha para saltar el descanso</div></div>
            <button className="deck-go" onClick={advance} aria-label="Saltar descanso"><Icon n="next" /></button>
          </div>
        )}

        <div className="deck-tools">
          <button className="deck-tool" onClick={onList} aria-label="Ejercicios de la sesión"><Icon n="layers" /><span>Sesión</span></button>
          {kind !== 'rest' && kind !== 'warm' && lastDone >= 0 && <button className="deck-tool" onClick={undo} aria-label="Deshacer la última serie"><Icon n="undo" /><span>Deshacer serie</span></button>}
          {kind === 'work' && timed && !timer && <button className="deck-tool" onClick={() => { dismissed.current = slide; keepAwake(); unlockAudio(); setTimer({ i: nowI, secs: +s.t || +item.target.reps || 30 }) }}><Icon n="play" /><span>Cuenta atrás</span></button>}
          <span className="grow" />
          <button className="deck-tool" onClick={() => setSheet(true)} aria-label="Ajustes"><Icon n="settings" /><span>Ajustes</span></button>
        </div>
      </div>

      {edit && kind === 'work' && (
        <Modal title={`${label} ${nowI + 1} · ${FIELD_LABEL[edit]}`} onClose={() => setEdit(null)}>
          <div className="deck-stepper">
            <button className="btn big" onClick={() => setSet(nowI, { [edit]: stepOf(edit, s[edit], -1) })} aria-label="Menos"><Icon n="minus" /></button>
            <input type="number" inputMode="decimal" step={edit === 'w' ? 0.5 : 1} value={s[edit] ?? ''} onChange={(e) => setSet(nowI, { [edit]: e.target.value })} aria-label={FIELD_LABEL[edit]} />
            <button className="btn big" onClick={() => setSet(nowI, { [edit]: stepOf(edit, s[edit], 1) })} aria-label="Más"><Icon n="plus" /></button>
          </div>
          {edit === 'w' && loads?.length > 0 && <p className="muted small center">Se mueve por los pesos que hay en {loc?.name || 'el lugar'}.</p>}
          <p className="muted small center">El cambio vale también para las series siguientes que tenían lo mismo.</p>
          <button className="btn primary block big" onClick={() => setEdit(null)}><Icon n="check" /> Listo</button>
        </Modal>
      )}
      {timer && (
        <Countdown key={timer.i} secs={timer.secs} title={ex.name} sub={`${label} ${timer.i + 1} de ${item.sets.length}`}
          onCancel={() => { dismissed.current = slide; setTimer(null) }}
          onFinish={(done) => { const i = timer.i; setTimer(null); if (!item.sets[i]?.done && i === nowI) complete({ t: done }) }} />
      )}
      {sheet && (
        <DeckSheet {...{ item, ex, loc, loads, warm, prefs, ladder, nowI, patch, onClose: () => setSheet(false), onInfo, onSub, onLater, onSkip, onAdjust, onClassic, onDiscard, onPrefs, onDone }} />
      )}
    </div>
  )
}

// Descanso: anillo con la cuenta atrás, +15 s y lo que viene después
function RestSlide({ rest, left, next, loc, setRest, canUndo, undo }) {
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

// Todo lo que antes ensuciaba la pantalla: sustituir, omitir, ajustes de la máquina, nota, avisos…
function DeckSheet({ item, ex, loc, loads, warm, prefs, ladder, nowI, patch, onClose, onInfo, onSub, onLater, onSkip, onAdjust, onClassic, onDiscard, onPrefs, onDone }) {
  const { getSetting, saveSetting } = useStore()
  const saved = ex && loc ? getSetting(ex.id, loc.id) : {}
  const [vals, setVals] = useState(saved)
  const [newField, setNewField] = useState(null)
  const [loadsOpen, setLoadsOpen] = useState(false)
  const fields = [...new Set([...(ex?.settings_fields || []), ...Object.keys(saved)])].filter((f) => !f.startsWith('_'))
  const commit = (v) => { if (ex && loc) saveSetting(ex.id, loc.id, { ...getSetting(ex.id, loc.id), ...v }) }
  const act = (fn) => () => { onClose(); fn() }
  const hasW = (METRICS[ex?.metric] || METRICS.peso_reps).fields.includes('w')
  return (
    <Modal title="Ajustes" onClose={onClose}>
      <div className="lbl">Este ejercicio</div>
      <div className="deck-actions">
        <button className="btn" onClick={act(onInfo)}><Icon n="info" /> Técnica</button>
        <button className="btn" onClick={act(onSub)}><Icon n="swap" /> Sustituir</button>
        <button className="btn" onClick={act(onLater)}><Icon n="next" /> Más tarde</button>
        <button className="btn" onClick={act(onSkip)}><Icon n="close" /> Omitir</button>
      </div>
      <div className="deck-actions">
        <button className="btn" onClick={() => patch((it) => ({ ...it, sets: [...it.sets, { ...it.sets[it.sets.length - 1], done: false, at: undefined }] }))}><Icon n="plus" /> Serie</button>
        {item.sets.length > 1 && <button className="btn" onClick={() => patch((it) => ({ ...it, sets: it.sets.slice(0, -1) }))}><Icon n="minus" /> Serie</button>}
        {ladder && nowI > 0 && <button className="btn" onClick={act(onDone)}><Icon n="flag" /> Hasta aquí</button>}
        {hasW && loc && <button className="btn" onClick={() => setLoadsOpen(true)}><Icon n="plates" /> Pesos que hay</button>}
        {canWarmup(ex) && !item.sets.some((x) => x.done) && (
          <button className="btn" onClick={() => patch((it) => ({ ...it, target: { ...it.target, warmup: !warm.length } }))}><Icon n="fire" /> {warm.length ? 'Quitar aproximación' : 'Añadir aproximación'}</button>
        )}
      </div>

      {loc && (
        <>
          <div className="lbl">Ajustes de la máquina</div>
          <div className="settings">
            {fields.map((f) => (
              <label key={f}>{f}<input value={vals[f] ?? ''} placeholder="—" onChange={(e) => setVals({ ...vals, [f]: e.target.value })} onBlur={() => commit(vals)} /></label>
            ))}
            {newField === null
              ? <button className="chip" onClick={() => setNewField('')}><Icon n="plus" /> ajuste</button>
              : <label>Nuevo ajuste<input autoFocus value={newField} placeholder="Ej.: Agarre" onChange={(e) => setNewField(e.target.value)}
                  onBlur={() => { const k = newField.trim(); if (k) { const v = { ...vals, [k]: '' }; setVals(v); commit(v) } setNewField(null) }} /></label>}
          </div>
        </>
      )}
      <div className="lbl">Nota</div>
      <input className="note" placeholder="Sensaciones, molestias…" value={item.note || ''} onChange={(e) => patch({ note: e.target.value })} />

      <div className="lbl">Sesión</div>
      <div className="deck-actions">
        <button className="btn" onClick={act(onAdjust)}><Icon n="alarm" /> Ajustar la sesión</button>
        <button className="btn" onClick={act(onClassic)}><Icon n="rect" /> Pantalla clásica</button>
      </div>
      <label className="check"><input type="checkbox" checked={prefs.auto} onChange={(e) => { const n = { ...prefs, auto: e.target.checked }; saveDeckPrefs(n); onPrefs() }} /> Series de tiempo: empezar la cuenta atrás solas</label>
      <AlertToggles />
      <button className="link danger center" onClick={act(onDiscard)}>Descartar sesión</button>
      {loadsOpen && <LoadsModal ex={ex} loc={loc} onClose={() => setLoadsOpen(false)} />}
    </Modal>
  )
}
