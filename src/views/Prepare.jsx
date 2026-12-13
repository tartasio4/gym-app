import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { ExercisePicker, LocationSelect, Modal } from '../components/ui'
import AiBlocks, { aiMinutes, similarExercises } from '../components/AiBlocks'
import { EQUIPMENT, MUSCLES, fmtDate, isAvailable, suggestProgression, warmupPlan, warmupSets } from '../data'
import { fromBlocks, toBlocks } from '../blocks'
import { WEEKDAYS, isoWeekday, programDays } from '../programs'
import { muscleLoad, overlap, overlapScore, recentLoad } from '../recovery'
import { weekKey } from '../week'
import { CYCLE_MODES, DELOAD_WEIGHT, applyWeek, cycleInfo, cycleLabel, ruleFor, unWeek } from '../cycle'
import { paceText } from '../pace'
import { trimToMinutes } from '../trim'
import { orderByZone, zoneRoute } from '../plan'
import { PlateButton } from '../components/PlateCalc'
import { usesPlates } from '../plates'
import { BagCheck } from '../components/BagList'
import VariantModal from '../components/VariantModal'
import { familyOf } from '../variants'
import OfflineStatus from '../components/OfflineStatus'
import { isLadder, ladderProgression } from '../ladder'
import { musclesText } from '../components/Queue'
import { queueEntries, rankEntries } from '../queue'
import { tplMinutes } from './Program'
import { clearReview, takeReview } from '../planned'
import Cover, { tplCover } from '../components/Cover'

const setsText = (sets) => sets.map((s) => (+s.w ? `${kg(s.w)}×${s.r}` : s.t ? `${s.t} s` : s.d ? `${s.d} m` : `${s.r}`)).join(' · ')
const daysAgo = (d) => { const n = Math.floor((Date.now() - new Date(d)) / 864e5); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días` }
const kg = (w) => String(w).replace('.', ',')
const calDays = (d) => { const a = new Date(d), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((b - a) / 864e5) }
const hhmm = (d) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
// Rutina de la que viene un bloque: null = la principal; si no, la añadida con «Añadir otra rutina» (`src` en sus ejercicios)
const segOf = (b) => b.items[0]?.src || null

export default function Prepare({ param }) {
  const { templates } = useStore()
  const tpl = templates.find((t) => t.id === param)
  if (!tpl) return (
    <div className="page">
      <header className="top"><button className="link" onClick={() => go('inicio')}><Icon n="back" /> Inicio</button></header>
      <p className="muted center">Esta rutina ya no existe.</p>
    </div>
  )
  return <PrepareView key={tpl.id} tpl={tpl} />
}

// Todo lo que hay que decidir antes de entrenar, en una pantalla: lugar, sustitutos, pesos de hoy y notas de la última vez
function PrepareView({ tpl }) {
  const { weekPlans, saveWeekPlan, exMap, pace, exercises, locations, machines, lastLocation, history, programs, templates, lastPerf, startSession, saveTemplate, active, plan, savePlan, deletePlan, loadsOf } = useStore()
  // «Revisar» desde Inicio: se carga la sesión guardada para luego tal cual
  const [fromPlan] = useState(() => !!plan && takeReview(tpl.id) && plan.template_id === tpl.id)
  useEffect(() => clearReview(), [])
  const [locId, setLocId] = useState(() => [fromPlan && plan.location_id, lastLocation, tpl.location_id, locations[0]?.id].find((id) => id && locations.some((l) => l.id === id)) || null)
  const loc = locations.find((l) => l.id === locId) || null
  // Programa por vueltas: lo programado para esta vuelta (más peso/reps o descarga) ya viene aplicado
  const program = programs.find((p) => p.id === tpl.program_id)
  const cyc = cycleInfo(program)
  const wkPlan = useMemo(() => applyWeek(tpl.items, cyc, { exMap, history, tplId: tpl.id, lastPerf, loadsOf: (ex) => loadsOf(ex, loc) }), [tpl, program, exMap]) // eslint-disable-line react-hooks/exhaustive-deps
  const initial = useMemo(() => toBlocks(wkPlan.items), [wkPlan])
  const [blocks, setBlocks] = useState(() => (fromPlan ? toBlocks(plan.items) : initial))
  const [useSugg, setUseSugg] = useState(true)
  const [keep, setKeep] = useState(false)
  const [picking, setPicking] = useState(null) // { it, swap }
  const [fit, setFit] = useState(null) // { min, base, changes, minutes, reached }: recorte para «Tengo X minutos»
  const [adding, setAdding] = useState(false)
  const [panel, setPanel] = useState(null) // ventana abierta desde los iconos de arriba
  // Partes del plan (la principal = null y las añadidas para hacer seguidas), en el orden en que se harán
  const order = [...new Set(blocks.map(segOf))]
  const segs = order.map((id) => ({ id, t: id ? templates.find((t) => t.id === id) || { id, name: 'Rutina' } : tpl }))
  const added = segs.filter((x) => x.id).map((x) => x.t)
  const sessName = segs.length ? segs.map((x) => x.t.name).join(' + ') : tpl.name
  const mainBlocks = blocks.filter((b) => !segOf(b))
  const changed = JSON.stringify(fromBlocks(mainBlocks)) !== JSON.stringify(fromBlocks(initial))
  const addRoutine = (t2) => {
    const p2 = programs.find((p) => p.id === t2.program_id)
    const plan = applyWeek(t2.items, cycleInfo(p2), { exMap, history, tplId: t2.id, lastPerf, loadsOf: (ex) => loadsOf(ex, loc) })
    // ids de bloque propios para que sus circuitos no se mezclen con los de la principal
    const seg = toBlocks(plan.items.map((it) => ({ ...it, src: t2.id, ...(it.block ? { block: { ...it.block, id: `${it.block.id}~${t2.id}` } } : {}) })))
    setBlocks([...(fit ? fit.base : blocks), ...seg]); setFit(null); setSorted(null); setAdding(false)
  }
  const removeRoutine = (id) => { setBlocks((fit ? fit.base : blocks).filter((b) => segOf(b) !== id)); setFit(null); setSorted(null) }
  // Cambios en una parte del plan (la principal o una añadida), sin mover las demás
  // (lo nuevo que se añada en una parte se queda en ella)
  const setSeg = (src) => (nb) => setBlocks((bs) => (order.includes(src) ? order : [...order, src]).flatMap((x) => (x === src
    ? nb.map((b) => ({ ...b, items: b.items.map((it) => (src ? { ...it, src } : it)) }))
    : bs.filter((b) => segOf(b) === x))))
  // Cambiar el orden de las rutinas del plan
  const moveSeg = (i, d) => {
    const o = [...order]; [o[i], o[i + d]] = [o[i + d], o[i]]
    const re = (bs) => o.flatMap((x) => bs.filter((b) => segOf(b) === x))
    setBlocks(re); if (fit) setFit({ ...fit, base: re(fit.base) }); setSorted(null)
  }

  const day = program ? programDays(templates, program.id).findIndex((t) => t.id === tpl.id) + 1 : 0
  const last = history.find((s) => s.template_id === tpl.id && s.finished_at)
  const lastNotes = last ? [last.notes, ...last.items.filter((i) => i.note?.trim()).map((i) => `${exMap[i.exercise_id]?.name || i.exercise_id}: ${i.note.trim()}`)].filter(Boolean) : []
  const lastMin = last?.finished_at ? Math.round((new Date(last.finished_at) - new Date(last.started_at)) / 60000) : 0

  const minutes = aiMinutes(blocks, exMap, pace)
  const formulaMin = aiMinutes(blocks, exMap)
  // Recuperación: ¿hoy se repiten músculos muy cargados ayer o anteayer?
  const [recOk, setRecOk] = useState(false)
  const todayLoad = muscleLoad(fromBlocks(blocks), exMap)
  const rec = recentLoad(history, exMap)
  const over = recOk ? [] : overlap(todayLoad, rec.load).slice(0, 3)
  const score = overlapScore(todayLoad, rec.load)
  const recentIds = new Set(rec.sessions.map((h) => h.template_id))
  const alts = over.length ? (program ? programDays(templates, program.id) : templates)
    .filter((t) => t.id !== tpl.id && t.items.length && !recentIds.has(t.id))
    .map((t) => ({ t, s: overlapScore(muscleLoad(t.items, exMap), rec.load) }))
    .filter((x) => x.s < score * 0.5).sort((a, b) => a.s - b.s).slice(0, 2) : []
  const wk = weekKey()
  const moves = weekPlans.find((w) => w.week === wk)?.moves || {}
  const effWd = (t) => (t.id in moves ? moves[t.id] : t.weekday) || 0
  const todayWd = isoWeekday()
  const canSwap = (t) => effWd(tpl) === todayWd && effWd(t) > 0 && effWd(t) !== todayWd
  const swapDays = (t) => {
    const n = { ...moves, [tpl.id]: effWd(t), [t.id]: todayWd }
    for (const x of [tpl, t]) if (n[x.id] === (x.weekday || 0)) delete n[x.id]
    saveWeekPlan(wk, n)
    go('preparar', t.id)
  }
  const nSets = (v) => Math.round(v)
  const bag = [...new Set([...(loc?.bag || []), ...(tpl.bag || []), ...added.flatMap((t) => t.bag || [])])]
  const fullMin = fit ? aiMinutes(fit.base, exMap, pace) : minutes
  const limits = [20, 30, 45, 60, 75, 90].filter((m) => m < fullMin - 2)
  // Recorrido por zonas del plano y versión ordenada para moverse menos
  const route = zoneRoute(blocks, exMap, loc, machines)
  const ordered = orderByZone(blocks, exMap, loc, machines)
  const orderedRoute = ordered === blocks || ordered.every((b, i) => b === blocks[i]) ? route : zoneRoute(ordered, exMap, loc, machines)
  const [sorted, setSorted] = useState(null) // cambios de zona antes de ordenar
  const sortByZone = () => {
    setSorted(route.length - 1)
    setBlocks(ordered)
    if (fit) setFit({ ...fit, base: orderByZone(fit.base, exMap, loc, machines) })
  }
  const pickTime = (min) => {
    const base = fit ? fit.base : blocks
    if (!min) { setBlocks(base); setFit(null); return }
    const r = trimToMinutes(base, min, exMap, pace)
    setBlocks(r.blocks)
    setFit({ min, base, changes: r.changes, minutes: Math.round(r.minutes), reached: r.reached })
  }
  const used = new Set(blocks.flatMap((b) => b.items.map((i) => i.exercise_id)))
  const equipment = [...new Set([...used].flatMap((id) => exMap[id]?.equipment || []))]
  const missingEq = loc ? equipment.filter((k) => !loc.equipment.includes(k)) : []
  const unavailable = loc ? [...used].filter((id) => exMap[id] && !isAvailable(exMap[id], loc)).length : 0
  // Variantes: la de este lugar, si la hay; si falta material, crear una
  const [mkVariant, setMkVariant] = useState(false)
  const variantHere = loc && tpl.location_id !== loc.id ? familyOf(tpl, templates).find((x) => x.id !== tpl.id && x.location_id === loc.id && x.items.length) : null
  // con progresión programada (más reps, descarga o peso ya fijado para la vuelta) no se propone otro peso
  const fixedByCycle = (it) => it.wk || (!it.src && cyc && !cyc.ended && !cyc.upcoming && (cyc.deloadNow || ['reps', 'doble', 'series'].includes(ruleFor(it, exMap[it.exercise_id], cyc.mode))))
  const sugg = (it, b) => (b.type === 'normal' && !fixedByCycle(it) ? suggestProgression(lastPerf(it.exercise_id), it, exMap[it.exercise_id], loadsOf(exMap[it.exercise_id], loc)) : null)
  const proposals = blocks.flatMap((b) => b.items.map((it) => ({ it, g: sugg(it, b) }))).filter(({ it, g }) => g && g.w !== +it.weight)

  // Peso de trabajo de hoy: el propuesto (si se usa), el de la rutina o el último que hiciste
  const workW = (it, b) => { const g = useSugg ? sugg(it, b) : null; const lp = lastPerf(it.exercise_id); return +(g?.w || it.weight || (lp ? Math.max(0, ...lp.sets.map((x) => +x.w || 0)) : 0)) }
  const flat = blocks.flatMap((b) => b.items.map((it) => ({ it, b })))
  const warmIdx = warmupPlan(flat.map(({ it, b }) => ({ exercise_id: it.exercise_id, warmup: it.warmup, w: workW(it, b), skip: b.type !== 'normal' })), exMap)
  const warmFor = new Map(flat.filter((_, k) => warmIdx.has(k)).map(({ it, b }) => [it, warmupSets(exMap[it.exercise_id], workW(it, b), loadsOf(exMap[it.exercise_id], loc))]))

  const todayItems = () => {
    if (keep && changed) saveTemplate({ id: tpl.id, items: unWeek(fromBlocks(mainBlocks)) })
    const today = useSugg ? blocks.map((b) => ({ ...b, items: b.items.map((it) => { const g = sugg(it, b); return g ? { ...it, weight: g.w } : it }) })) : blocks
    return fromBlocks(today)
  }
  const start = () => {
    if (active && !confirm('Ya tienes una sesión en curso. ¿Empezar otra nueva? (la actual se descartará)')) return
    startSession({ template: { ...tpl, name: sessName, items: todayItems() }, locationId: locId })
    if (fromPlan) deletePlan() // la sesión guardada se ha empezado
    go('sesion')
  }
  // «Guardar para luego»: lo que se ve aquí (rutinas en su orden, cambios de hoy, pesos y lugar); sale arriba en Inicio
  const saveForLater = () => {
    if (plan && !fromPlan && !confirm(`Ya tienes guardada «${plan.name}» para luego. ¿Cambiarla por esta?`)) return
    savePlan({ name: sessName, template_id: tpl.id, location_id: locId, parts: segs.map((x) => ({ tpl_id: x.t.id, name: x.t.name })), items: todayItems() })
    go('inicio')
  }

  // línea del ejercicio con lo programado esta vuelta
  const wkLine = (it) => {
    const p = it.wk.plan || {}, b = it.wk.base || {}
    const parts = []
    if (p.sets !== b.sets) parts.push(`${p.sets} series`)
    if (p.reps !== b.reps) parts.push(`${p.reps} ${exMap[it.exercise_id]?.metric === 'tiempo' ? 's' : 'reps'}`)
    if (p.weight !== b.weight && p.weight > 0) parts.push(`${kg(p.weight)} kg`)
    return parts.length ? `${it.wk.deload ? 'Descarga' : `Vuelta ${cyc?.week}`}: ${parts.join(' · ')}` : ''
  }
  const extra = (it, b, { swap, remove }) => {
    const ex = exMap[it.exercise_id]
    const lp = lastPerf(it.exercise_id)
    const g = sugg(it, b)
    const missing = loc && !isAvailable(ex, loc)
    const planB = missing ? (it.alts || []).map((id) => exMap[id]).find((e) => e && isAvailable(e, loc) && !used.has(e.id)) : null
    const alt = missing ? planB || similarExercises(ex, exercises, loc, used, 1)[0] : null
    const warm = warmFor.get(it)
    const wkTxt = it.wk && wkPlan.changes.length ? wkLine(it, ex) : ''
    const ladTip = isLadder(it) && !(g && useSugg && g.w !== +it.weight) ? ladderProgression(lp, it, ex)?.text : '' // escalera sin peso: hasta dónde llegaste
    if (!lp && !g && !missing && !warm && !wkTxt) return null
    return (
      <div className="prep-extra small">
        {lp && <div className="muted"><Icon n="history" /> Última vez ({daysAgo(lp.date)}): {setsText(lp.sets)}</div>}
        {g && useSugg && g.w !== +it.weight && <div className="prep-sugg"><Icon n="trend" /> Hoy: {kg(g.w)} kg{usesPlates(ex) && <PlateButton weight={g.w} loc={loc} />} · {g.text.replace(/\d+\.\d+/g, (x) => kg(x))}</div>}
        {ladTip && <div className="prep-sugg"><Icon n="trend" /> {ladTip}</div>}
        {wkTxt && <div className="prep-sugg"><Icon n="trend" /> {wkTxt}{it.wk.plan?.weight > 0 && usesPlates(ex) && <PlateButton weight={it.wk.plan.weight} loc={loc} />}</div>}
        {warm && <div className="prep-warm"><Icon n="fire" /> Aproximación: {warm.map((x) => `${kg(x.w)}×${x.r}`).join(' · ')}</div>}
        {missing && (
          <div className="prep-miss">
            <span className="warn"><Icon n="warn" /> Falta material en {loc.name}: {ex.equipment.filter((k) => !loc.equipment.includes(k)).map((k) => EQUIPMENT[k] || k).join(', ')}</span>
            <div className="row gap wrap">
              {alt && <button className="btn small primary" onClick={() => swap(alt)}><Icon n="swap" /> {planB ? 'Plan B: ' : 'Cambiar por '}{alt.name}</button>}
              <button className="btn small" onClick={() => setPicking({ swap })}>Elegir otro</button>
              <button className="btn small" onClick={remove}>Quitar hoy</button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="page prep-page">
      <header className="top"><button className="link" onClick={() => (program ? go('programa', program.id) : go('inicio'))}><Icon n="back" /> {program ? program.name : 'Inicio'}</button>
        <button className="link small" onClick={() => go('rutinas', tpl.id)}><Icon n="edit" /> Editar rutina</button></header>
      <Cover c={tplCover(tpl, exMap)} size="hero" className="prep-cover" />
      <p className="muted small prep-kicker">Preparar sesión{program ? ` · ${cyc && !cyc.ended && !cyc.upcoming ? `Vuelta ${cyc.week} de ${cyc.weeks} · ` : ''}Sesión ${day} de «${program.name}»${tpl.weekday ? ` · ${WEEKDAYS[tpl.weekday]}` : ''}` : ''}</p>
      {fromPlan && <p className="small prep-fromplan"><Icon n="bookmark" /> Tu sesión preparada, tal como la guardaste.</p>}
      <h1>{segs.length ? segs.map((x, i) => (i ? <span key={x.t.id} className="prep-plus"> + {x.t.name}</span> : <span key={x.t.id}>{x.t.name}</span>)) : tpl.name}</h1>

      <p className="muted small prep-line">≈ {minutes} min · acabas hacia las {hhmm(new Date(Date.now() + minutes * 60000))} · {used.size} ejercicio{used.size === 1 ? '' : 's'} · {last ? `última vez ${daysAgo(last.started_at)}` : 'primera vez'}{fit ? ` · recortada a ${fit.min} min` : ''}</p>

      {/* Lo demás, en iconos: cada uno abre su ventana. Los avisos se marcan en su icono. */}
      <div className="ptools">
        {over.length > 0 && <Tool icon="warn" label="Recuperación" warn onClick={() => setPanel('rec')} />}
        <Tool icon="pin" label={loc?.name || 'Lugar'} badge={unavailable || (variantHere ? '!' : 0)} warn={unavailable > 0} onClick={() => setPanel('loc')} />
        <Tool icon="stopwatch" label={fit ? `${fit.min} min` : `${minutes} min`} on={!!fit} onClick={() => setPanel('time')} />
        {(cyc || proposals.length > 0) && <Tool icon="trend" label={cyc && !cyc.ended && !cyc.upcoming ? `Vuelta ${cyc.week}` : 'Pesos'} badge={cyc ? 0 : proposals.length} onClick={() => setPanel('cycle')} />}
        {(tpl.notes || lastNotes.length > 0) && <Tool icon="note" label="Notas" badge={lastNotes.length} onClick={() => setPanel('notes')} />}
        {(bag.length > 0 || loc) && <Tool icon="bag" label="Qué llevar" badge={bag.length} onClick={() => setPanel('bag')} />}
        {route.length > 1 && <Tool icon="map" label="Recorrido" onClick={() => setPanel('route')} />}
        <OfflineStatus items={fromBlocks(blocks)} locationId={locId} tool />
      </div>

      {panel === 'rec' && over.length > 0 && (
        <Modal title="Recuperación" onClose={() => setPanel(null)}>
          <div className="col gap prep-rec">
            <p className="small">
              {['Hoy ya', 'Ayer', 'Anteayer'][calDays(rec.sessions[0].started_at)] || 'Hace poco'} trabajaste mucho {over.map((o, k) => `${k ? (k === over.length - 1 ? ' y ' : ', ') : ''}${(MUSCLES[o.m] || o.m).toLowerCase()} (${nSets(o.recent)} series)`).join('')}
              {' '}y esta rutina vuelve a cargar{over.length > 1 ? 'los' : 'lo'}: {over.map((o) => nSets(o.today)).join(' y ')} series. Conviene dejar unas 48 h al mismo músculo.
            </p>
            {alts.length > 0 && <div className="lbl">Mejor hoy</div>}
            {alts.map(({ t, s }) => (
              <div key={t.id} className="row gap wrap prep-rec-alt">
                <div className="grow"><b>{t.name}</b><div className="muted small">{s ? `solo ${nSets(s)} series en común` : 'no repite músculos'}{program && effWd(t) ? ` · le toca el ${WEEKDAYS[effWd(t)].toLowerCase()}` : ''}</div></div>
                {canSwap(t)
                  ? <button className="btn small primary" onClick={() => swapDays(t)}><Icon n="swap" /> Cambiar de día</button>
                  : <button className="btn small primary" onClick={() => go('preparar', t.id)}>Hacer esta</button>}
              </div>
            ))}
            {alts.some(({ t }) => canSwap(t)) && <p className="muted small">«Cambiar de día» trae esa rutina a hoy y pasa «{tpl.name}» a su día, solo esta semana.</p>}
            <button className="btn" onClick={() => { setRecOk(true); setPanel(null) }}>Entrenar igual</button>
          </div>
        </Modal>
      )}

      {panel === 'loc' && (
        <Modal title="Dónde entrenas" onClose={() => setPanel(null)}>
          <div className="col gap">
            <label>Lugar<LocationSelect value={locId} onChange={setLocId} /></label>
            {variantHere && (
              <div className="card prep-variant small">
                <Icon n="swap" /><span className="grow">Para {loc.name} tienes la variante <b>{variantHere.name}</b>.</span>
                <button className="btn small primary" onClick={() => go('preparar', variantHere.id)}>Usar esa</button>
              </div>
            )}
            {unavailable > 0 && <div className="alert small"><Icon n="warn" /> {unavailable} ejercicio{unavailable === 1 ? '' : 's'} no se puede{unavailable === 1 ? '' : 'n'} hacer en {loc.name}. En el plan puedes cambiarlo{unavailable === 1 ? '' : 's'} o quitarlo{unavailable === 1 ? '' : 's'} solo para hoy{variantHere || tpl.location_id === loc.id ? '.' : <>, o <button className="link inline" onClick={() => { setPanel(null); setMkVariant(true) }}>guardar una variante para {loc.name}</button> y no repetirlo cada vez.</>}</div>}
            {equipment.length > 0 && (
              <div>
                <div className="lbl">Material que vas a usar</div>
                <div className="chips">{equipment.map((k) => <span key={k} className={'chip static' + (missingEq.includes(k) ? ' miss' : '')}>{missingEq.includes(k) && <Icon n="warn" />} {EQUIPMENT[k] || k}</span>)}</div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {panel === 'time' && (
        <Modal title="Duración" onClose={() => setPanel(null)}>
          <div className="col gap">
            <div className="prep-sum">
              <div><b>≈ {minutes} min</b><span>acabas hacia las {hhmm(new Date(Date.now() + minutes * 60000))}</span></div>
              <div><b>{used.size}</b><span>ejercicios en {blocks.length} bloque{blocks.length === 1 ? '' : 's'}</span></div>
              <div><b>{last ? daysAgo(last.started_at) : '—'}</b><span>{last ? `última vez${lastMin ? ` · ${lastMin} min` : ''}` : 'aún no la has hecho'}</span></div>
            </div>
            <p className="muted small prep-pace"><Icon n="stopwatch" /> {pace
              ? <>{paceText(pace)}{Math.abs(formulaMin - minutes) >= 3 ? ` Con la cuenta fija (40 s por serie) saldrían ${formulaMin} min.` : ''}</>
              : 'Cuenta fija de 40 s por serie más los descansos. Cuando termines un par de sesiones, se ajustará a lo que tardas tú.'}</p>
            {(limits.length > 0 || fit) && (
              <div className="col gap prep-time">
                <div className="lbl">¿Cuánto tiempo tienes?</div>
                <div className="chips">
                  <button className={'chip' + (!fit ? ' on' : '')} onClick={() => pickTime(null)}>Toda (≈ {fullMin} min)</button>
                  {limits.map((m) => <button key={m} className={'chip' + (fit?.min === m ? ' on' : '')} onClick={() => pickTime(m)}>{m} min</button>)}
                </div>
                {fit && (
                  <div className="prep-fit small">
                    {fit.changes.length > 0
                      ? <><div className="lbl">Cambios para caber en {fit.min} min</div>{fit.changes.map((c, k) => <div key={k}><Icon n="minus" /> {c}</div>)}</>
                      : <div className="muted">Sin cambios.</div>}
                    {!fit.reached && <div className="warn"><Icon n="warn" /> No cabe del todo sin quitar lo principal: queda en ≈ {fit.minutes} min.</div>}
                  </div>
                )}
              </div>
            )}
            <button className="btn primary" onClick={() => setPanel(null)}>Listo</button>
          </div>
        </Modal>
      )}

      {panel === 'cycle' && (
        <Modal title={cyc ? `${cycleLabel(cyc)} · «${program.name}»` : 'Pesos de hoy'} onClose={() => setPanel(null)}>
          <div className="col gap">
            {cyc && (
              <div className={'col gap prep-cycle' + (cyc.deloadNow ? ' deload' : '')}>
                <p className="small">
                  {cyc.upcoming ? 'Hasta entonces, la rutina tal cual.'
                    : cyc.ended ? <>Ya has hecho las {cyc.weeks} vueltas: hoy va la rutina tal cual. <button className="link" onClick={() => go('programa', program.id)}>Empezar otro ciclo</button></>
                    : cyc.deloadNow ? `Vuelta de descarga: la mitad de series y el ${DELOAD_WEIGHT * 100} % del peso, para recuperar antes del siguiente ciclo.`
                    : <>Progresión: {CYCLE_MODES[cyc.mode]?.short}{cyc.mode === 'peso' ? ` (+${kg(cyc.step)} kg por vuelta; en mancuernas, menos)` : cyc.mode === 'reps' ? ` (+${cyc.repStep} por vuelta)` : cyc.mode === 'mixto' ? ' (con barra, más peso; otros con peso, más reps y luego más peso; sin peso, más reps)' : ''}.
                      {cyc.week === 1 && cyc.mode !== 'auto' ? ' Primera vuelta: los valores de la rutina.' : ''}</>}
                </p>
                {wkPlan.changes.length > 0 && <ul className="prep-cycle-list small">{wkPlan.changes.map((c, k) => <li key={k}><b>{c.name}</b>: {c.text}</li>)}</ul>}
              </div>
            )}
            {proposals.length > 0 && <>
              <p className="muted small">Según lo que hiciste la última vez, hay {proposals.length === 1 ? 'un peso propuesto' : `${proposals.length} pesos propuestos`} para hoy. Los ves bajo cada ejercicio.</p>
              <label className="check"><input type="checkbox" checked={useSugg} onChange={(e) => setUseSugg(e.target.checked)} /> Usar los pesos propuestos para hoy</label>
            </>}
          </div>
        </Modal>
      )}

      {panel === 'notes' && (
        <Modal title="Notas" onClose={() => setPanel(null)}>
          <div className="col gap">
            {tpl.notes && <div className="small"><Icon n="note" /> {tpl.notes}</div>}
            {lastNotes.length > 0 && (
              <div className="prep-notes small">
                <div className="lbl">De la última vez ({fmtDate(last.started_at)})</div>
                {lastNotes.map((n, k) => <div key={k}>{n}</div>)}
              </div>
            )}
          </div>
        </Modal>
      )}

      {panel === 'bag' && (
        <Modal title="Qué llevar" onClose={() => setPanel(null)}>
          {bag.length > 0
            ? <BagCheck key={`${tpl.id}:${locId}`} k={`${tpl.id}:${locId}`} items={bag} title={tpl.name} link={`${location.origin}${location.pathname}#/preparar/${tpl.id}`} onEdit={loc ? () => go('lugares', loc.id) : null} />
            : <div className="col gap"><p className="muted small">Aún no tienes una lista de qué llevar{loc ? ` a ${loc.name}` : ''}.</p>{loc && <button className="btn" onClick={() => go('lugares', loc.id)}><Icon n="bag" /> Crear la lista</button>}</div>}
        </Modal>
      )}

      {panel === 'route' && route.length > 1 && (
        <Modal title={`Recorrido por ${loc.name}`} onClose={() => setPanel(null)}>
          <div className="col gap prep-route">
            <div className="route">
              {route.map((st, k) => (
                <span key={k} className="route-step">{k > 0 && <Icon n="right" />}<span className="chip static"><span className="zone-dot" style={{ background: st.zone?.color || 'var(--mut)' }} />{st.zone?.name || 'Zona'}{st.n > 1 ? ` · ${st.n}` : ''}</span></span>
              ))}
            </div>
            <div className="muted small">{route.length - 1} cambio{route.length === 2 ? '' : 's'} de zona{sorted != null && sorted > route.length - 1 ? ` (antes ${sorted}).` : '.'}</div>
            {orderedRoute.length < route.length && (
              <button className="btn small" onClick={sortByZone}><Icon n="map" /> Ordenar para moverme menos (de {route.length - 1} a {orderedRoute.length - 1} cambios de zona)</button>
            )}
          </div>
        </Modal>
      )}

      {mkVariant && <VariantModal tpl={tpl} initialLoc={loc?.id} onClose={() => setMkVariant(false)} onCreated={(row) => { setMkVariant(false); go('preparar', row.id) }} />}

      <h2>Plan de hoy</h2>
      <p className="muted small">Toca un ejercicio para cambiarlo o quitarlo, solo para hoy.</p>
      {segs.length > 1 ? segs.map((x, i) => (
        <div key={x.t.id} className={x.id ? 'prep-added' : 'prep-main'}>
          <div className="row gap prep-seg">
            <h3 className="grow"><span className="prep-n">{i + 1}</span> {x.t.name}</h3>
            <button className="icon small" disabled={!i} onClick={() => moveSeg(i, -1)} aria-label={`Subir «${x.t.name}»`}><Icon n="up" /></button>
            <button className="icon small" disabled={i === segs.length - 1} onClick={() => moveSeg(i, 1)} aria-label={`Bajar «${x.t.name}»`}><Icon n="down" /></button>
            {x.id && <button className="link small" onClick={() => removeRoutine(x.id)}><Icon n="trash" /> Quitar</button>}
          </div>
          <AiBlocks blocks={blocks.filter((b) => segOf(b) === x.id)} loc={loc} onChange={setSeg(x.id)} extra={extra} />
        </div>
      )) : <AiBlocks blocks={blocks} loc={loc} onChange={setSeg(order[0] ?? null)} extra={extra} />}
      <button className="btn block prep-add" onClick={() => setAdding(true)}><Icon n="plus" /> Añadir otra rutina</button>
      {added.length > 0 && <p className="muted small">Se hacen seguidas en la misma sesión, en este orden (cámbialo con las flechas), y cada una cuenta como hecha en su programa.</p>}
      {adding && <AddRoutineModal tpl={tpl} added={added} blocks={blocks} loc={loc} onPick={addRoutine} onClose={() => setAdding(false)} />}

      <div className="prep-foot">
        {changed && (
          <div className="row gap wrap">
            <label className="check grow"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Guardar también los cambios en la rutina</label>
            <button className="link small" onClick={() => { setBlocks([...initial, ...(fit ? fit.base : blocks).filter(segOf)]); setKeep(false); setFit(null); setSorted(null) }}><Icon n="undo" /> Deshacer cambios</button>
          </div>
        )}
        <div className="prep-go">
          <button className="btn big" disabled={!blocks.length} onClick={saveForLater}><Icon n="bookmark" /> <span className="lbl-wide">Guardar para luego</span><span className="lbl-narrow">Para luego</span></button>
          <button className="btn primary big" disabled={!blocks.length} onClick={start}><Icon n="play" /> Empezar</button>
        </div>
      </div>

      {picking && createPortal(
        <ExercisePicker title="Elegir otro ejercicio" location={loc || undefined} onClose={() => setPicking(null)} onPick={(e) => { picking.swap(e); setPicking(null) }} />,
        document.body,
      )}
    </div>
  )
}

// «Añadir otra rutina»: primero lo siguiente de lo que estás entrenando (avisa si repite músculos con el plan de hoy) y luego todas
function AddRoutineModal({ tpl, added, blocks, loc, onPick, onClose }) {
  const { templates, programs, history, exMap, pace } = useStore()
  const [q, setQ] = useState('')
  const skip = new Set([tpl.id, ...added.map((t) => t.id)])
  const real = history.filter((h) => h.source !== 'rapido')
  const queue = rankEntries(queueEntries(templates, programs, real), real, exMap, loc, { extraLoad: muscleLoad(fromBlocks(blocks), exMap) })
    .filter((e) => !skip.has(e.next.id))
  const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const all = templates.filter((t) => t.items.length && !t.archived && !skip.has(t.id) && fold(t.name).includes(fold(q.trim())))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))
  const progName = (t) => programs.find((p) => p.id === t.program_id)?.name
  const row = (t, sub, warn) => (
    <button key={t.id} className="item" onClick={() => onPick(t)}>
      <div className="grow">
        <b>{t.name}</b>
        <div className="muted small">{[sub, `≈ ${tplMinutes(t, exMap, pace)} min`].filter(Boolean).join(' · ')}</div>
        {warn && <div className="warn small"><Icon n="warn" /> {warn}</div>}
      </div>
      <Icon n="plus" />
    </button>
  )
  return createPortal(
    <Modal title="Añadir otra rutina" onClose={onClose}>
      <p className="muted small">Se hace a continuación, en la misma sesión.</p>
      {queue.length > 0 && !q && (
        <>
          <div className="lbl">De lo que estás entrenando</div>
          <div className="list">{queue.map((e) => row(e.next, e.p ? `${e.p.name} · sesión ${e.pos} de ${e.days.length}` : 'Rutina suelta', e.repeats.length ? `Repite ${musclesText(e.repeats)} con lo de hoy o lo reciente` : ''))}</div>
        </>
      )}
      <div className="lbl">Todas tus rutinas</div>
      <input type="search" placeholder="Buscar rutina" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">
        {all.slice(0, 40).map((t) => row(t, progName(t) || ''))}
        {!all.length && <p className="muted center small">No hay rutinas{q ? ' con ese nombre' : ''}.</p>}
      </div>
    </Modal>,
    document.body,
  )
}

// Icono de la fila de arriba de Preparar: abre una ventana; `badge` es un número o una marca, `warn` lo pinta de aviso
function Tool({ icon, label, badge, warn, on, onClick }) {
  return (
    <button className={'ptool' + (warn ? ' warn' : '') + (on ? ' on' : '')} onClick={onClick}>
      <span className="ptool-ico"><Icon n={icon} />{badge ? <span className="ptool-badge">{badge}</span> : null}</span>
      <span className="ptool-lbl">{label}</span>
    </button>
  )
}
