import { useMemo, useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { EQUIPMENT, MUSCLES, canWarmup, isAvailable, suggestProgression, warmupPlan } from '../data'
import { BLOCK_ORDER, BLOCK_TYPES, GROUPED, GUIDE_ONLY, blockLabel, blockMinutes, blockSummary, fromBlocks, intervalCount, newBlock, newItem, toBlocks } from '../blocks'
import { estMinutes } from '../pace'
import { CategoryOptions, CreateExerciseButton, ExerciseInfo, ExercisePicker, LocationSelect, Modal, Thumb, catMatch, muscles, normName } from '../components/ui'
import ExerciseForm from '../components/ExerciseForm'
import ZoneTag from '../components/ZoneTag'
import { BagEditor } from '../components/BagList'
import { MAX_ALTS, PlanBPicker, PlanBRow } from '../components/PlanB'
import { DragGhost, useDnd } from '../components/dnd'
import { WD_SHORT, WEEKDAYS, programDays } from '../programs'
import RoutineList from './RoutineList'
import { allTags, cleanTag } from '../tplmeta'
import VariantModal from '../components/VariantModal'
import { copyOf, familyOf } from '../variants'
import Cover, { CoverPicker, tplCover } from '../components/Cover'
import { muscleLoad } from '../recovery'
import { DEFAULT_LADDER, LADDER_DIRS, isLadder, ladderFields, ladderRestText, ladderText, ladderTotal, unLadder } from '../ladder'

export default function Templates({ param }) {
  const { templates, programs, history, locations, saveTemplate, deleteTemplate, lastLocation } = useStore()
  const editing = param === 'nueva' ? { name: '', location_id: lastLocation || locations[0]?.id || null, items: [] } : templates.find((t) => t.id === param)
  if (editing) {
    const prog = programs.find((p) => p.id === editing.program_id)
    const back = () => (prog ? go('programa', prog.id) : go('rutinas'))
    return (
    <Editor key={param} tpl={editing} program={prog} onBack={back}
      onSave={(t) => { saveTemplate(t); back() }}
      onStart={(t) => {
        const saved = saveTemplate(t); go('preparar', saved.id)
      }}
      onDelete={editing.id ? () => { if (confirm('¿Borrar esta rutina?')) { deleteTemplate(editing.id); back() } } : null} />
    )
  }
  return <RoutineList />
}

const num = (v) => (v === '' ? '' : +v)
const URL_IN = /https?:\/\/[^\s<>"']+/

function Editor({ tpl, program, onBack, onSave, onDelete, onStart }) {
  const { exMap, pace, locations, lastPerf, templates, saveTemplate } = useStore()
  const [variant, setVariant] = useState(false)
  const [t, setT] = useState(() => ({ name: tpl.name, location_id: tpl.location_id, id: tpl.id, notes: tpl.notes || '', bag: tpl.bag || null, tags: tpl.tags || null, fav: !!tpl.fav, image: tpl.image ?? null }))
  const [coverOpen, setCoverOpen] = useState(false)
  const [blocks, setBlocks] = useState(() => { const b = toBlocks(tpl.items); return b.length ? b : [newBlock('normal')] })
  const [targetId, setTargetId] = useState(null) // bloque al que se añaden ejercicios desde la biblioteca
  const [picker, setPicker] = useState(null) // índice de bloque
  const [info, setInfo] = useState(null)
  const [planB, setPlanB] = useState(null) // { b, i }
  // Ejercicios desplegados (el resto se ve en una línea)
  const [openK, setOpenK] = useState(() => new Set())
  const [allOpen, setAllOpen] = useState(false)
  const isOpen = (k) => allOpen || openK.has(k)
  const toggleOpen = (k) => setOpenK((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  // Qué ejercicios llevarán series de aproximación (los marcados y el primero pesado)
  const flat = blocks.flatMap((b) => b.items.map((it) => ({ it, b })))
  const warmIdx = warmupPlan(flat.map(({ it, b }) => ({ exercise_id: it.exercise_id, warmup: it.warmup, w: +it.weight || 100, skip: b.type !== 'normal' })), exMap)
  const warmKeys = new Set(flat.filter((_, k) => warmIdx.has(k)).map(({ it }) => it._k))
  const loc = locations.find((l) => l.id === t.location_id)
  const ti = blocks.findIndex((b) => b.id === targetId)
  const tgt = ti < 0 ? blocks.length - 1 : ti
  const setTarget = (i) => setTargetId(blocks[i]?.id ?? null)

  const setBlock = (b, patch) => setBlocks((bs) => bs.map((x, j) => (j === b ? { ...x, ...patch } : x)))
  const setItem = (b, i, patch) => setBlocks((bs) => bs.map((x, j) => (j === b ? { ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) } : x)))
  const removeItem = (b, i) => setBlocks((bs) => bs.map((x, j) => (j === b ? { ...x, items: x.items.filter((_, k) => k !== i) } : x)))
  const addEx = (ex, b = tgt) => {
    const it = newItem(ex, blocks[b])
    setBlocks((bs) => bs.map((x, j) => (j === b ? { ...x, items: [...x.items, it] } : x)))
    setOpenK((s) => new Set(s).add(it._k))
  }
  const addBlock = (type) => { const nb = newBlock(type); setBlocks((bs) => [...bs, nb]); setTargetId(nb.id) }
  const removeBlock = (b) => {
    if (blocks[b].items.length && !confirm(`¿Quitar el bloque «${blockLabel(blocks[b])}» y sus ${blocks[b].items.length} ejercicios?`)) return
    setBlocks((bs) => bs.filter((_, j) => j !== b))
  }
  const duplicateBlock = (b) => setBlocks((bs) => {
    const c = { ...bs[b], id: newBlock().id, items: bs[b].items.map((it) => ({ ...it, _k: Math.random().toString(36).slice(2) })) }
    return [...bs.slice(0, b + 1), c, ...bs.slice(b + 1)]
  })
  const changeType = (b, type) => setBlocks((bs) => bs.map((x, j) => {
    if (j !== b) return x
    const fresh = newBlock(type)
    // conserva los ejercicios; adapta series/descansos a lo típico del nuevo tipo
    const items = x.items.map((it) => { const n = newItem(exMap[it.exercise_id] || { id: it.exercise_id }, fresh); return { ...it, sets: n.sets, rest: n.rest, restCustom: undefined } })
    return { ...fresh, id: x.id, name: x.name, items }
  }))
  const moveBlock = (b, d) => setBlocks((bs) => { const j = b + d; if (j < 0 || j >= bs.length) return bs; const n = [...bs]; [n[b], n[j]] = [n[j], n[b]]; return n })

  const onDrop = (p, over) => setBlocks((bs) => {
    const n = bs.map((b) => ({ ...b, items: [...b.items] }))
    if (p.kind === 'block') {
      const to = Math.min(over.block, n.length)
      const [blk] = n.splice(p.b, 1)
      n.splice(to > p.b ? to - 1 : to, 0, blk)
      return n
    }
    let it
    if (p.kind === 'item') [it] = n[p.b].items.splice(p.i, 1)
    else { const ex = exMap[p.exId]; if (!ex) return bs }
    if (over.newBlock) {
      const nb = newBlock('normal')
      nb.items.push(it || newItem(exMap[p.exId], nb))
      n.push(nb)
      return n
    }
    const dest = n[over.b]
    let i = Math.min(over.i, dest.items.length)
    if (p.kind === 'item' && p.b === over.b && p.i < i) i -= 1
    dest.items.splice(i, 0, it || newItem(exMap[p.exId], dest))
    return n
  })
  const { drag, start, clickGuard } = useDnd(onDrop)

  const sugg = (it) => suggestProgression(lastPerf(it.exercise_id), it, exMap[it.exercise_id])
  const allItems = blocks.flatMap((b) => b.items)
  const anySugg = blocks.some((b) => b.type === 'normal' && b.items.some((it) => { const g = sugg(it); return g && g.w !== it.weight }))
  const applySuggestions = () => setBlocks((bs) => bs.map((b) => (b.type !== 'normal' ? b : { ...b, items: b.items.map((it) => { const g = sugg(it); return g ? { ...it, weight: g.w } : it }) })))
  const valid = t.name.trim() && allItems.length
  const totalMin = pace ? Math.round(estMinutes(blocks, exMap, pace)) : blocks.reduce((a, b) => a + blockMinutes(b, exMap), 0)
  const result = () => ({ ...t, name: t.name.trim(), items: fromBlocks(blocks.filter((b) => b.items.length)) })
  // Duplicar / variantes: guarda antes lo que hayas cambiado aquí para no perderlo
  const family = tpl.id ? familyOf(tpl, templates) : []
  const duplicate = () => { const cur = saveTemplate(result()); const c = saveTemplate(copyOf(cur)); go('rutinas', c.id) }
  // Archivar: deja de salir en la lista y en la cola (no se borra); se recupera desde «Archivadas»
  const archive = () => {
    if (valid) saveTemplate(result())
    saveTemplate({ id: tpl.id, archived: !tpl.archived, ...(!tpl.archived ? { active: false } : {}) })
    go('rutinas')
  }
  const cover = tplCover({ ...tpl, items: fromBlocks(blocks), image: t.image }, exMap)
  const pickCover = (v) => { setT((x) => ({ ...x, image: v })); if (tpl.id) saveTemplate({ id: tpl.id, image: v }) }

  return (
    <div className="page editor-page">
      <div className="ed-main">
        <header className="top"><button className="link" onClick={onBack}><Icon n="back" /> {program ? program.name : 'Rutinas'}</button>
          <button className="btn small primary ed-top-save" disabled={!valid} onClick={() => onSave(result())}><Icon n="check" /> Guardar</button></header>
        <h1>{tpl.id ? 'Editar rutina' : 'Nueva rutina'}</h1>
        {program && <p className="muted small prog-crumb"><Icon n="layers" /> Sesión {programDays(templates, program.id).findIndex((x) => x.id === tpl.id) + 1} de «{program.name}»{tpl.weekday ? ` · ${WEEKDAYS[tpl.weekday]}` : ''}</p>}
        <div className="card ed-head">
          <div className="ed-cover">
            <button className="rut-cover-btn" onClick={() => setCoverOpen(true)} aria-label="Cambiar la imagen"><Cover c={cover} size="thumb" /></button>
            <div className="grow muted small">Imagen: sale en la lista, en Inicio y al preparar.{!t.image ? ' Ahora es automática.' : ''}</div>
            <button className="btn small" onClick={() => setCoverOpen(true)}><Icon n="camera" /> Cambiar</button>
          </div>
          {tpl.archived && <p className="warn small ed-arch"><Icon n="bookmark" /> Archivada: no sale en la lista ni en la cola.</p>}
          <label>Nombre<input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="Ej.: Torso A, Pierna, WOD…" /></label>
          <label>Lugar habitual<LocationSelect allowNone value={t.location_id} onChange={(v) => setT({ ...t, location_id: v })} /></label>
          <TagsEditor value={t.tags || []} all={allTags(templates)} onChange={(tags) => setT({ ...t, tags: tags.length ? tags : null })} />
          <label className="check ed-fav"><input type="checkbox" checked={!!t.fav} onChange={(e) => setT({ ...t, fav: e.target.checked })} /> <Icon n="star" /> Favorita <span className="muted">(sale la primera)</span></label>
          <label className="ed-notes">Notas <span className="muted small">(opcional)</span>
            <textarea rows="2" value={t.notes} onChange={(e) => setT({ ...t, notes: e.target.value })} placeholder="Fuente, objetivo, cómo escalarla…" />
          </label>
          {URL_IN.test(t.notes) && <a className="small src-link" href={t.notes.match(URL_IN)[0]} target="_blank" rel="noreferrer"><Icon n="link" /> Abrir la fuente</a>}
          <details className="ed-bag" open={!!t.bag?.length}>
            <summary className="small"><Icon n="bag" /> Qué llevar para esta rutina <span className="bag-chev"><Icon n="down" /></span>{t.bag?.length ? ` (${t.bag.length})` : ''} <span className="muted">· se suma a la lista del lugar</span></summary>
            <BagEditor value={t.bag} onChange={(bag) => setT({ ...t, bag: bag.length ? bag : null })} title="" />
          </details>
        </div>
        <div className="row between ed-blocks-h"><h2>Bloques <span className="muted small">· {allItems.length} ejercicios · ≈ {totalMin} min</span></h2>
          {allItems.length > 0 && <button className="link small" onClick={() => { setAllOpen(!allOpen); setOpenK(new Set()) }}><Icon n={allOpen ? 'up' : 'down'} /> {allOpen ? 'Plegar todo' : 'Desplegar todo'}</button>}</div>

        {blocks.map((b, bi) => (
          <Block key={b.id} b={b} bi={bi} active={bi === tgt} count={blocks.length} exMap={exMap} loc={loc} drag={drag} start={start} clickGuard={clickGuard}
            onFocus={() => setTarget(bi)} setBlock={(p) => setBlock(bi, p)} setItem={(i, p) => setItem(bi, i, p)} removeItem={(i) => removeItem(bi, i)}
            onType={(ty) => changeType(bi, ty)} onRemove={() => removeBlock(bi)} onDuplicate={() => duplicateBlock(bi)} onMove={(d) => moveBlock(bi, d)}
            onAdd={() => { setTarget(bi); setPicker(bi) }} onInfo={setInfo} sugg={sugg} onPlanB={(i) => setPlanB({ b: bi, i })} warmKeys={warmKeys} isOpen={isOpen} toggleOpen={toggleOpen} />
        ))}
        {drag?.payload.kind === 'block' && drag.over?.block === blocks.length && <div className="drop-line" />}

        <div className={'add-block' + (drag?.over?.newBlock ? ' over' : '')} data-drop-newblock="">
          <div className="muted small">Añadir bloque</div>
          <div className="row gap wrap">
            {BLOCK_ORDER.map((k) => <button key={k} className="chip" onClick={() => addBlock(k)}><Icon n={BLOCK_TYPES[k].icon} /> {BLOCK_TYPES[k].label}</button>)}
          </div>
        </div>

        {tpl.id && (
          <div className="card ed-copies">
            <div className="row gap wrap">
              <button className="btn small" disabled={!valid} onClick={duplicate}><Icon n="copy" /> Duplicar</button>
              <button className="btn small" disabled={!valid} onClick={() => setVariant(true)}><Icon n="swap" /> Crear variante</button>
              {!program && <button className="btn small" onClick={archive}><Icon n={tpl.archived ? 'undo' : 'bookmark'} /> {tpl.archived ? 'Recuperar' : 'Archivar'}</button>}
            </div>
            {family.length > 1 && (
              <div className="ed-family small">
                <span className="muted">{tpl.variant_of ? 'Variante de' : 'Variantes'}:</span>
                {family.filter((x) => x.id !== tpl.id).map((x) => <button key={x.id} className="chip" onClick={() => go('rutinas', x.id)}>{x.name}{x.location_id ? ` · ${locations.find((l) => l.id === x.location_id)?.name || ''}` : ''}</button>)}
              </div>
            )}
          </div>
        )}
        {anySugg && <button className="btn block" onClick={applySuggestions}><Icon n="trend" /> Aplicar pesos sugeridos según tu historial</button>}
        {/* En el móvil van al final (sin tapar los bloques) y «Guardar» también arriba; en pantalla ancha, fijos abajo */}
        <div className="row gap sticky-actions ed-actions">
          {onDelete && <button className="btn danger ed-del" onClick={onDelete} aria-label="Borrar rutina" title="Borrar rutina"><Icon n="trash" /></button>}
          <button className="btn grow" disabled={!valid} onClick={() => onSave(result())}>Guardar</button>
          <button className="btn primary grow" disabled={!valid} title="Guarda los cambios y prepara la sesión" onClick={() => onStart(result())}><span className="lbl-wide">Guardar y empezar</span><span className="lbl-narrow">Empezar</span></button>
        </div>
      </div>

      <LibraryPanel loc={loc} target={blocks[tgt]} start={start} clickGuard={clickGuard} onAdd={(ex) => addEx(ex)} onInfo={setInfo}
        summary={<EditorSummary blocks={blocks} loc={loc} min={totalMin} />} />
      {coverOpen && <CoverPicker title={`Imagen de «${t.name || 'la rutina'}»`} c={cover} onPick={pickCover} onClose={() => setCoverOpen(false)} />}

      <DragGhost drag={drag} />
      {variant && <VariantModal tpl={{ ...tpl, ...result() }} onClose={() => setVariant(false)} onCreated={(row) => { saveTemplate(result()); setVariant(false); go('rutinas', row.id) }} />}
      {info && <Modal title={info.name} onClose={() => setInfo(null)}><ExerciseInfo ex={info} /></Modal>}
      {planB && blocks[planB.b]?.items[planB.i] && (() => {
        const it = blocks[planB.b].items[planB.i]
        return <PlanBPicker ex={exMap[it.exercise_id]} alts={it.alts} loc={loc} onClose={() => setPlanB(null)}
          onPick={(e) => { if (e.id !== it.exercise_id) setItem(planB.b, planB.i, { alts: [...(it.alts || []), e.id].filter((x, k, a) => a.indexOf(x) === k).slice(0, MAX_ALTS) }); setPlanB(null) }} />
      })()}
      {picker !== null && (
        <ExercisePicker location={loc} title={'Añadir a ' + blockLabel(blocks[picker] || {})} onClose={() => setPicker(null)}
          onPick={(ex) => { addEx(ex, picker); setPicker(null) }} />
      )}
    </div>
  )
}

function Block({ b, bi, active, count, exMap, loc, drag, start, clickGuard, onFocus, setBlock, setItem, removeItem, onType, onRemove, onDuplicate, onMove, onAdd, onInfo, sugg, onPlanB, warmKeys, isOpen, toggleOpen }) {
  const { pace } = useStore()
  const [bulk, setBulk] = useState(null) // edición de todos los ejercicios del bloque a la vez
  const T = BLOCK_TYPES[b.type] || BLOCK_TYPES.normal
  const overBlock = drag?.payload.kind === 'block' && drag.over?.block === bi
  const overItem = (i) => drag && drag.payload.kind !== 'block' && drag.over?.b === bi && (drag.over.i === i || (i === b.items.length && drag.over.i >= b.items.length))
  const n = b.items.length
  const ivs = intervalCount(b)
  return (
    <>
      {overBlock && <div className="drop-line" />}
      <section className={'card blk blk-' + b.type + (active ? ' on' : '') + (drag?.over?.b === bi ? ' over' : '')} data-block-card={bi} onPointerDown={onFocus}>
        <div className="blk-head">
          <button className="icon grip" data-grip="" aria-label="Arrastrar bloque" onPointerDown={(e) => start(e, { kind: 'block', b: bi }, blockLabel(b))}><Icon n="grip" /></button>
          <span className={'blk-ico t-' + b.type}><Icon n={T.icon} /></span>
          <select className="blk-type" value={b.type} onChange={(e) => onType(e.target.value)} aria-label="Tipo de bloque">
            {BLOCK_ORDER.map((k) => <option key={k} value={k}>{BLOCK_TYPES[k].label}</option>)}
          </select>
          <input className="blk-name" value={b.name || ''} placeholder="Nombre (opcional)" onChange={(e) => setBlock({ name: e.target.value })} />
          <span className="muted small nowrap">≈ {pace ? Math.round(estMinutes([b], exMap, pace)) : blockMinutes(b, exMap)} min</span>
          <div className="blk-tools">
            <button className="icon" onClick={() => onMove(-1)} disabled={bi === 0} aria-label="Subir bloque"><Icon n="up" /></button>
            <button className="icon" onClick={() => onMove(1)} disabled={bi === count - 1} aria-label="Bajar bloque"><Icon n="down" /></button>
            <button className="icon" onClick={onDuplicate} aria-label="Duplicar bloque" title="Duplicar"><Icon n="copy" /></button>
            <button className="icon danger" onClick={onRemove} aria-label="Quitar bloque"><Icon n="trash" /></button>
          </div>
        </div>
        <div className="muted small blk-help">{T.help}</div>

        {b.type !== 'normal' && !GUIDE_ONLY.has(b.type) && (
          <div className="blk-cfg">
            {(b.type === 'circuito' || b.type === 'fortime') && <Num label="Rondas" v={b.rounds} on={(v) => setBlock({ rounds: v })} />}
            {b.type === 'circuito' && <Num label="Pausa entre ejercicios (s)" v={b.rest} step={5} on={(v) => setBlock({ rest: v })} />}
            {b.type === 'circuito' && <Num label="Pausa entre rondas (s)" v={b.restRound} step={15} on={(v) => setBlock({ restRound: v })} />}
            {(b.type === 'emom' || b.type === 'amrap') && <Num label="Minutos" v={b.minutes} on={(v) => setBlock({ minutes: v })} />}
            {b.type === 'emom' && <Num label="Cada (s)" v={b.every} step={15} on={(v) => setBlock({ every: v })} />}
            {b.type === 'fortime' && <Num label="Tiempo límite (min, opc.)" v={b.cap || ''} on={(v) => setBlock({ cap: v })} />}
            {b.type === 'tabata' && <Num label="Intervalos" v={b.rounds} on={(v) => setBlock({ rounds: v })} />}
            {b.type === 'tabata' && <Num label="Trabajo (s)" v={b.work} step={5} on={(v) => setBlock({ work: v })} />}
            {b.type === 'tabata' && <Num label="Descanso (s)" v={b.rest} step={5} on={(v) => setBlock({ rest: v })} />}
          </div>
        )}
        {blockSummary(b) && <div className="small blk-sum">{blockSummary(b)}</div>}

        {(b.type === 'normal' || GUIDE_ONLY.has(b.type)) && b.items.length > 1 && (
          bulk ? (
            <div className="bulk">
              <div className="lbl">Cambiar los {b.items.length} ejercicios del bloque <span className="muted small">(deja en blanco lo que no quieras cambiar)</span></div>
              <div className="nums">
                <label>Series<input type="number" inputMode="numeric" value={bulk.sets ?? ''} onChange={(e) => setBulk({ ...bulk, sets: e.target.value })} /></label>
                <label>Reps<input type="number" inputMode="numeric" value={bulk.reps ?? ''} onChange={(e) => setBulk({ ...bulk, reps: e.target.value })} /></label>
                {b.type === 'normal' && <label>Descanso (s)<input type="number" inputMode="numeric" step="15" value={bulk.rest ?? ''} onChange={(e) => setBulk({ ...bulk, rest: e.target.value })} /></label>}
              </div>
              <p className="muted small">Las reps no se aplican a los ejercicios de tiempo.</p>
              <div className="row gap">
                <button className="btn small primary" onClick={() => {
                  const has = (k) => bulk[k] !== undefined && bulk[k] !== ''
                  setBlock({ items: b.items.map((it) => {
                    const ex = exMap[it.exercise_id], timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
                    const o = { ...it }
                    if (has('sets')) { o.sets = Math.max(1, +bulk.sets); o.scheme = undefined; o.ladder = undefined }
                    if (has('reps') && !timed) { o.reps = +bulk.reps; o.scheme = undefined; o.ladder = undefined }
                    if (has('rest')) o.rest = +bulk.rest
                    return o
                  }) })
                  setBulk(null)
                }}><Icon n="check" /> Aplicar a todos</button>
                <button className="btn small" onClick={() => setBulk(null)}>Cancelar</button>
              </div>
            </div>
          ) : <button className="link small bulk-open" onClick={() => setBulk({})}><Icon n="edit" /> Cambiar todos a la vez</button>
        )}
        <div className="list blk-items">
          {b.items.map((it, i) => {
            const ex = exMap[it.exercise_id]
            const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
            const g = b.type === 'normal' ? sugg(it) : null
            const open = isOpen(it._k)
            const emomTxt = b.type === 'emom' && ivs ? ` · ${b.every && b.every !== 60 ? 'intervalos' : 'minutos'} ${Array.from({ length: Math.min(4, Math.ceil((ivs - i) / n)) }, (_, k) => i + 1 + k * n).join(', ')}${Math.ceil((ivs - i) / n) > 4 ? '…' : ''}` : ''
            return (
              <div key={it._k}>
                {overItem(i) && <div className="drop-line" />}
                <div className={'item col exrow' + (open ? ' open' : '')} data-drop-item={`${bi}:${i}`}>
                  <div className="row gap" onPointerDown={(e) => e.pointerType === 'mouse' && start(e, { kind: 'item', b: bi, i }, ex?.name || it.exercise_id)}>
                    <button className="icon grip" data-grip="" aria-label="Arrastrar ejercicio" onPointerDown={(e) => { e.stopPropagation(); start(e, { kind: 'item', b: bi, i }, ex?.name || it.exercise_id) }}><Icon n="grip" /></button>
                    <button className="thumb-btn" onClick={clickGuard(() => ex && onInfo(ex))} aria-label="Ver ficha del ejercicio"><Thumb ex={ex} /></button>
                    <button className="link-row grow ex-head" onClick={clickGuard(() => toggleOpen(it._k))} aria-expanded={open}>
                      <b>{GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type) ? String.fromCharCode(65 + i) + '. ' : i + 1 + '. '}{ex?.name || it.exercise_id}</b>
                      {open ? (
                        <div className="muted small">{ex && muscles(ex.primary_muscles)}{loc && ex && !isAvailable(ex, loc) ? <span className="warn"> · <Icon n="warn" /> no disponible en {loc.name}</span> : <ZoneTag ex={ex} loc={loc || null} />}
                          {emomTxt}
                        </div>
                      ) : (
                        <div className="small ex-line">
                          <span>{exLine(it, b, ex)}</span>
                          {loc && ex && !isAvailable(ex, loc) && <span className="warn"><Icon n="warn" /> sin material</span>}
                          {warmKeys.has(it._k) && <span className="ex-badge" title="Series de aproximación"><Icon n="fire" /></span>}
                          {it.alts?.length > 0 && <span className="ex-badge" title="Tiene plan B"><Icon n="swap" /> {it.alts.length}</span>}
                          {g && g.w !== it.weight && <span className="ex-badge acc" title={g.text}><Icon n="trend" /></span>}
                          {emomTxt && <span className="muted">{emomTxt.slice(3)}</span>}
                        </div>
                      )}
                    </button>
                    {open
                      ? <button className="icon danger" onClick={() => removeItem(i)} aria-label="Quitar"><Icon n="trash" /></button>
                      : <button className="icon muted" onClick={clickGuard(() => toggleOpen(it._k))} aria-label="Desplegar"><Icon n="down" /></button>}
                  </div>
                  {open && <>
                  {b.type === 'normal' && (
                    <div className="chips ladder-mode" role="group" aria-label="Cómo se hace">
                      <button className={'chip' + (!isLadder(it) ? ' on' : '')} onClick={() => isLadder(it) && setItem(i, unLadder(it))}>Series</button>
                      <button className={'chip' + (isLadder(it) ? ' on' : '')} onClick={() => !isLadder(it) && setItem(i, ladderFields({ ...(timed ? { from: 20, to: 60, step: 10, dir: 'up' } : DEFAULT_LADDER) }))}><Icon n="trend" /> Escalera</button>
                    </div>
                  )}
                  {b.type === 'normal' && isLadder(it) && <LadderFields it={it} timed={timed} onChange={(l) => setItem(i, ladderFields(l))} />}
                  <div className="nums">
                    {(b.type === 'normal' || GUIDE_ONLY.has(b.type)) && !isLadder(it) && <Num label="Series" v={it.sets} on={(v) => setItem(i, { sets: v })} />}
                    {b.type !== 'tabata' && !isLadder(it) && (timed
                      ? <TimeNum label="Tiempo" v={it.reps} on={(v) => setItem(i, { reps: v })} />
                      : <Num label="Reps" v={it.reps} on={(v) => setItem(i, { reps: v })} />)}
                    {!timed && !GUIDE_ONLY.has(b.type) && <label>Kg (opc.)<input type="number" inputMode="decimal" step="0.5" value={it.weight ?? ''} onChange={(e) => setItem(i, { weight: e.target.value === '' ? undefined : +e.target.value })} /></label>}
                    {b.type === 'normal' && !(isLadder(it) && it.ladder.restPer) && <Num label={isLadder(it) ? 'Descanso entre peldaños (s)' : 'Descanso (s)'} v={it.rest} step={isLadder(it) ? 5 : 15} on={(v) => setItem(i, { rest: v })} />}
                    {b.type === 'circuito' && (
                      <label className={it.restCustom ? 'custom' : ''}>Pausa después (s)
                        <input type="number" inputMode="numeric" step="5" value={it.restCustom ? it.rest : ''} placeholder={`${b.rest || 0} (general)`}
                          onChange={(e) => setItem(i, e.target.value === '' ? { restCustom: undefined, rest: b.rest } : { restCustom: true, rest: +e.target.value })} />
                      </label>
                    )}
                    {b.type === 'tabata' && <div className="muted small tab-note">{b.work} s de trabajo en cada intervalo</div>}
                  </div>
                  {b.type === 'circuito' && it.restCustom && <div className="small custom-note">Pausa personalizada ({it.rest} s). <button className="link small" onClick={() => setItem(i, { restCustom: undefined, rest: b.rest })}>Volver a la general</button></div>}
                  {b.type === 'normal' && isLadder(it) && !timed && (
                    <label className="check small ladder-rest"><input type="checkbox" checked={!!it.ladder.restPer} onChange={(e) => setItem(i, ladderFields({ ...it.ladder, restPer: e.target.checked ? 2 : undefined }))} />
                      Más descanso en los peldaños altos{it.ladder.restPer ? <> ·
                        <input type="number" inputMode="numeric" min="1" max="10" className="ladder-per" value={it.ladder.restPer} onChange={(e) => setItem(i, ladderFields({ ...it.ladder, restPer: Math.max(1, +e.target.value || 1) }))} onClick={(e) => e.preventDefault()} /> s por rep</> : ''}</label>
                  )}
                  {b.type === 'normal' && !isLadder(it) && (
                    <label className="small scheme">Esquema de reps (ej. 21-15-9)
                      <input key={(it.scheme || []).join('-')} defaultValue={(it.scheme || []).join('-')} placeholder="opcional"
                        onBlur={(e) => { const s = e.target.value.split(/[-,\s]+/).map(Number).filter((x) => x > 0); setItem(i, s.length > 1 ? { scheme: s, sets: s.length, reps: s[0] } : { scheme: undefined }) }} />
                    </label>
                  )}
                  {b.type === 'normal' && canWarmup(ex) && (
                    <label className="check small warm-check"><input type="checkbox" checked={warmKeys.has(it._k)} onChange={(e) => setItem(i, { warmup: e.target.checked })} />
                      <Icon n="fire" /> Series de aproximación{it.warmup === undefined && warmKeys.has(it._k) ? <span className="muted"> (automático: primer ejercicio pesado)</span> : ''}</label>
                  )}
                  {!GUIDE_ONLY.has(b.type) && <PlanBRow alts={it.alts} onChange={(alts) => setItem(i, { alts: alts.length ? alts : undefined })} onAdd={() => onPlanB(i)} />}
                  {g && g.w !== it.weight && <div className="small ai-note"><Icon n="trend" /> {g.text} <button className="link" onClick={() => setItem(i, { weight: g.w })}>Usar {g.w} kg</button></div>}
                  <button className="link small ex-fold" onClick={() => toggleOpen(it._k)}><Icon n="up" /> Plegar</button>
                  </>}
                </div>
              </div>
            )
          })}
          {overItem(b.items.length) && <div className="drop-line" />}
          {!b.items.length && <div className="blk-empty muted small">Arrastra ejercicios aquí o pulsa «Añadir ejercicio».</div>}
        </div>
        <button className="btn block" onClick={onAdd}><Icon n="plus" /> Añadir ejercicio</button>
      </section>
    </>
  )
}

// Duración: admite «900», «15:00», «15 min», «1,5 min», «1 h», «45 s». Se guarda en segundos.
// Resumen de un ejercicio en una línea: «4 × 8 · 60 kg · 120 s»
function exLine(it, b, ex) {
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  if (b.type === 'normal' && isLadder(it)) return [ladderText(it, timed), it.weight ? `${String(it.weight).replace('.', ',')} kg` : '', ladderRestText(it)].filter(Boolean).join(' · ')
  const reps = it.scheme?.length ? it.scheme.join('-') : timed ? fmtSecs(+it.reps || 0) : `${it.reps} reps`
  const grouped = GROUPED.has(b.type) && !GUIDE_ONLY.has(b.type)
  return [b.type === 'tabata' ? `${b.work} s` : grouped ? reps : `${it.sets} × ${reps}`, it.weight ? `${String(it.weight).replace('.', ',')} kg` : '', it.dist ? `${it.dist} m` : '',
    b.type === 'normal' ? `${it.rest || 0} s` : b.type === 'circuito' && it.restCustom ? `pausa ${it.rest} s` : ''].filter(Boolean).join(' · ')
}
const fmtSecs = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s} s`)

function parseDuration(text) {
  const t = String(text).trim().toLowerCase().replace(',', '.')
  if (!t) return ''
  const clock = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/)
  if (clock) return clock[3] !== undefined ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3] : +clock[1] * 60 + +clock[2]
  let total = 0, found = false
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(horas?|h|minutos?|min|m|''|"|'|segundos?|seg|s)?/g)) {
    if (!m[1]) continue
    found = true
    const u = m[2] || ''
    total += +m[1] * (/^h/.test(u) ? 3600 : /^(m|')$|^min/.test(u) ? 60 : 1)
  }
  return found ? Math.round(total) : null
}
const fmtDuration = (sec) => {
  if (sec === '' || sec == null) return ''
  const s = +sec
  if (s < 60) return String(s)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}
const durationText = (sec) => {
  const s = +sec
  if (!s) return ''
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return [h && `${h} h`, m && `${m} min`, r && `${r} s`].filter(Boolean).join(' ')
}

function TimeNum({ label, v, on }) {
  const [text, setText] = useState(null) // texto mientras se escribe
  const parsed = text === null ? v : parseDuration(text)
  return (
    <label className={'timenum' + (parsed === null ? ' bad' : '')}>{label}
      <input inputMode="text" value={text ?? fmtDuration(v)} placeholder="15:00 o 15 min" autoComplete="off"
        onFocus={() => setText(fmtDuration(v))}
        onChange={(e) => { setText(e.target.value); const p = parseDuration(e.target.value); if (p !== null) on(p) }}
        onBlur={() => setText(null)} />
      <span className="hint">{parsed === null ? 'Ej.: 15:00, 15 min, 90 s' : durationText(parsed) ? '= ' + durationText(parsed) : 'm:ss o minutos'}</span>
    </label>
  )
}

// Escalera: desde, hasta, de cuánto en cuánto y sentido; debajo, los peldaños que salen
function LadderFields({ it, timed, onChange }) {
  const l = it.ladder
  const u = timed ? ' s' : ''
  return (
    <div className="ladder-fields">
      <div className="nums">
        <Num label={timed ? 'Desde (s)' : 'Desde'} v={l.from} on={(v) => onChange({ ...l, from: v })} />
        <Num label={timed ? 'Hasta (s)' : 'Hasta'} v={l.to} on={(v) => onChange({ ...l, to: v })} />
        <Num label={timed ? 'Paso (s)' : 'De cuánto en cuánto'} v={l.step} on={(v) => onChange({ ...l, step: v })} />
      </div>
      <div className="chips" role="group" aria-label="Sentido">
        {Object.entries(LADDER_DIRS).map(([k, t]) => <button key={k} className={'chip' + (l.dir === k ? ' on' : '')} onClick={() => onChange({ ...l, dir: k })}>{t}</button>)}
      </div>
      <div className="muted small ladder-prev">{it.scheme.join('-')}{u} · {it.scheme.length} peldaños · {ladderTotal(it)}{timed ? ' s' : ' reps'} en total</div>
    </div>
  )
}

function Num({ label, v, on, step = 1 }) {
  return <label>{label}<input type="number" inputMode="numeric" min="0" step={step} value={v ?? ''} onChange={(e) => on(num(e.target.value))} /></label>
}

// Biblioteca lateral (pantallas grandes): buscar y arrastrar ejercicios a la rutina
function LibraryPanel({ loc, target, start, clickGuard, onAdd, onInfo, summary }) {
  const { exercises } = useStore()
  const [tab, setTab] = useState('ej')
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [cat, setCat] = useState('')
  const [onlyAvail, setOnlyAvail] = useState(false)
  const [creating, setCreating] = useState(null)
  const list = useMemo(() => exercises.filter((e) =>
    (!q || normName(e.name).includes(normName(q))) && (!muscle || e.primary_muscles.includes(muscle) || e.secondary_muscles?.includes(muscle)) &&
    catMatch(e, cat) && (!onlyAvail || isAvailable(e, loc))), [exercises, q, muscle, cat, onlyAvail, loc])
  return (
    <aside className="ed-lib">
      <div className="ed-lib-in">
        <div className="rut-tabs ed-lib-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'ej'} className={tab === 'ej' ? 'on' : ''} onClick={() => setTab('ej')}><Icon n="exercises" /> Ejercicios</button>
          <button role="tab" aria-selected={tab === 'res'} className={tab === 'res' ? 'on' : ''} onClick={() => setTab('res')}><Icon n="chart" /> Resumen</button>
        </div>
        {tab === 'res' ? summary : <>
        <div className="search"><Icon n="search" /><input placeholder="Buscar ejercicio…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="row gap">
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            <option value="">Músculo</option>
            {Object.entries(MUSCLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={cat} onChange={(e) => setCat(e.target.value)}><CategoryOptions all="Categoría" /></select>
        </div>
        {loc && <label className="check small"><input type="checkbox" checked={onlyAvail} onChange={(e) => setOnlyAvail(e.target.checked)} /> Solo disponibles en {loc.name}</label>}
        <div className="muted small">Arrastra un ejercicio a un bloque, o pulsa <Icon n="plus" /> para añadirlo a <b>{target ? blockLabel(target) : '—'}</b>. {list.length} ejercicios.</div>
        <div className="lib-list">
          {list.map((e) => (
            <div key={e.id} className="lib-row" onPointerDown={(ev) => start(ev, { kind: 'new', exId: e.id }, e.name)}>
              <Thumb ex={e} />
              <button className="link-row grow" onClick={clickGuard(() => onInfo(e))}>
                <b>{e.name}</b>
                <div className="muted small">{muscles(e.primary_muscles)}{loc && !isAvailable(e, loc) ? <span className="warn"> · no disponible</span> : ''}</div>
              </button>
              <button className="icon add" onClick={clickGuard(() => onAdd(e))} aria-label={'Añadir ' + e.name}><Icon n="plus" /></button>
            </div>
          ))}
          {!list.length && <p className="muted center">No hay ejercicios con esos filtros.</p>}
          <CreateExerciseButton q={q} onClick={() => setCreating({ name: q.trim() })} />
        </div>
        </>}
      </div>
      {creating && <ExerciseForm initial={creating} onClose={() => setCreating(null)} onSaved={(ex) => { setCreating(null); setQ(''); onAdd(ex) }} />}
    </aside>
  )
}

// Resumen de la rutina mientras se edita (panel derecho en el ordenador): duración, series por músculo y material
function EditorSummary({ blocks, loc, min }) {
  const { exMap } = useStore()
  const items = fromBlocks(blocks)
  const work = blocks.filter((b) => !GUIDE_ONLY.has(b.type))
  const nSets = work.reduce((a, b) => a + b.items.reduce((s, it) => s + (GROUPED.has(b.type) ? (+b.rounds || 1) : +it.sets || 0), 0), 0)
  const load = Object.entries(muscleLoad(items, exMap)).sort((a, b) => b[1] - a[1])
  const max = load[0]?.[1] || 1
  const eq = [...new Set(items.flatMap((i) => exMap[i.exercise_id]?.equipment || []))]
  const fmt = (n) => String(Math.round(n * 2) / 2).replace('.', ',')
  return (
    <div className="ed-sum">
      <div className="ed-sum-kpis">
        <div><b>≈ {min}</b><span className="muted small">min</span></div>
        <div><b>{items.length}</b><span className="muted small">ejercicios</span></div>
        <div><b>{nSets}</b><span className="muted small">series</span></div>
      </div>
      <h4>Series por músculo</h4>
      {load.length ? (
        <div className="ed-bars">
          {load.map(([m, v]) => (
            <div key={m} className="ed-bar"><span className="ed-bar-l">{MUSCLES[m] || m}</span><span className="ed-bar-t"><span style={{ width: `${(v / max) * 100}%` }} /></span><span className="ed-bar-v">{fmt(v)}</span></div>
          ))}
        </div>
      ) : <p className="muted small">Añade ejercicios para ver qué músculos trabaja.</p>}
      <p className="muted small">Principal = 1 serie, secundario = media. Sin calentamiento ni estiramiento.</p>
      <h4>Material</h4>
      {eq.length ? (
        <ul className="ed-eq">
          {eq.map((k) => { const ok = !loc || loc.equipment.includes(k); return <li key={k} className={ok ? '' : 'warn'}><Icon n={ok ? 'check' : 'warn'} /> {EQUIPMENT[k] || k}{!ok ? ` · no hay en ${loc.name}` : ''}</li> })}
        </ul>
      ) : <p className="muted small">{items.length ? 'Sin material: se puede hacer en cualquier sitio.' : '—'}</p>}
    </div>
  )
}

// Etiquetas propias de una rutina (para filtrar en la lista)
export function TagsEditor({ value, all, onChange, hint = '(opcional: «casa», «rápida», «verano»…)' }) {
  const [text, setText] = useState('')
  const add = (raw) => {
    const x = cleanTag(raw)
    if (!x || value.some((v) => v.toLowerCase() === x.toLowerCase())) { setText(''); return }
    onChange([...value, all.find((a) => a.toLowerCase() === x.toLowerCase()) || x]); setText('')
  }
  const sugg = all.filter((a) => !value.some((v) => v.toLowerCase() === a.toLowerCase()) && (!text || a.toLowerCase().includes(text.trim().toLowerCase()))).slice(0, 6)
  return (
    <div className="ed-tags">
      <div className="lbl small"><Icon n="label" /> Etiquetas <span className="muted">{hint}</span></div>
      <div className="chips">
        {value.map((x) => <button key={x} type="button" className="chip on" onClick={() => onChange(value.filter((v) => v !== x))} aria-label={`Quitar la etiqueta ${x}`}>{x} <Icon n="close" /></button>)}
        <input className="tag-input" value={text} placeholder="Añadir…" onChange={(e) => { const v = e.target.value; if (/[,;]$/.test(v)) add(v.slice(0, -1)); else setText(v) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)) }} onBlur={() => text.trim() && add(text)} />
      </div>
      {sugg.length > 0 && <div className="chips tag-sugg">{sugg.map((x) => <button key={x} type="button" className="chip" onClick={() => add(x)}><Icon n="plus" /> {x}</button>)}</div>}
    </div>
  )
}
