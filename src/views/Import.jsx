import { useMemo, useState } from 'react'
import { weekdayFromName } from '../programs'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { aiImportRoutine } from '../ai'
import { imageForAi } from '../images'
import { BLOCK_TYPES, blockSummary, fromBlocks, newBlock, newItem } from '../blocks'
import { ExerciseInfo, ExercisePicker, LocationSelect, Modal, Thumb, muscles, normName } from '../components/ui'
import ExerciseForm from '../components/ExerciseForm'
import { withPhotos } from '../photos'

const MAX_SHOTS = 6
const ss = {
  get: (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? d } catch { return d } },
  set: (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* lleno */ } },
}
const URL_RE = /https?:\/\/[^\s<>"']+/i

export default function Import({ param, embed, onCreated }) {
  const { online } = useStore()
  const [input, setInputState] = useState(() => (param ? param : ss.get('gym:imp:input', '')))
  const [notes, setNotes] = useState('')
  const [shots, setShots] = useState([]) // { url (vista previa), file }
  const [result, setResultState] = useState(() => (param ? null : ss.get('gym:imp:result', null)))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const setInput = (v) => { setInputState(v); ss.set('gym:imp:input', v) }
  const setResult = (r) => { setResultState(r); ss.set('gym:imp:result', r) }

  const addShots = (files) => {
    const l = [...files].filter((f) => f.type.startsWith('image/')).slice(0, MAX_SHOTS - shots.length)
    setShots((s) => [...s, ...l.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }
  const removeShot = (i) => setShots((s) => { URL.revokeObjectURL(s[i].url); return s.filter((_, j) => j !== i) })

  const analyze = async () => {
    setLoading(true); setError(null)
    try {
      const raw = input.trim()
      const url = raw.match(URL_RE)?.[0] || ''
      // Si solo hay un enlace, no hace falta mandar el texto
      const text = raw.replace(url, '').trim().length > 20 ? raw : ''
      const images = await Promise.all(shots.map((s) => imageForAi(s.file)))
      const r = await aiImportRoutine({ url: url.replace(/[).,;]+$/, ''), text, notes: notes.trim(), images })
      if (!r.routines?.length) { setError(r.message || 'No se ha encontrado ninguna rutina en ese contenido.'); return }
      setResult({ ...r, resolved: {} })
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  if (result) return <Review result={result} setResult={setResult} onBack={() => setResult(null)} embed={embed} onCreated={onCreated} />

  return (
    <div className={embed ? 'embed' : 'page'}>
      {!embed && <header className="top"><button className="link" onClick={() => go('planificar')}><Icon n="back" /> Planificar</button></header>}
      <h1><Icon n="sparkles" /> Importar rutina</h1>
      <p className="muted">Pega el enlace de un artículo, un vídeo de YouTube o una publicación, o el texto de la rutina. También puedes añadir capturas de pantalla. La IA la pasa a la app usando los ejercicios de tu biblioteca.</p>
      <div className="card">
        <label>Enlace o texto
          <textarea rows="5" value={input} onChange={(e) => setInput(e.target.value)} placeholder={'https://…\n\no pega aquí la rutina: «5 rondas: 10 burpees, 15 kettlebell swings…»'} />
        </label>
        <div className="field">
          <span>Capturas de pantalla <span className="muted small">(opcional, hasta {MAX_SHOTS})</span></span>
          <div className="photos">
            {shots.map((s, i) => (
              <div key={s.url} className="photo">
                <img src={s.url} alt="" />
                <div className="photo-tools"><button className="icon danger" onClick={() => removeShot(i)} aria-label="Quitar captura"><Icon n="trash" /></button></div>
              </div>
            ))}
            {shots.length < MAX_SHOTS && (
              <label className="photo add">
                <Icon n="plus" /><span className="small">Añadir</span>
                <input type="file" accept="image/*" multiple onChange={(e) => { addShots(e.target.files); e.target.value = '' }} />
              </label>
            )}
          </div>
        </div>
        <label>Indicaciones para la IA <span className="muted small">(opcional)</span>
          <input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: solo el día 2; cambia la barra por mancuernas…" />
        </label>
      </div>
      <details className="sec tips-import">
        <summary>Consejos</summary>
        <ul>
          <li><span className="ic"><Icon n="bulb" /></span>Artículos y webs: basta con el enlace.</li>
          <li><span className="ic"><Icon n="bulb" /></span>YouTube: se leen el título, la descripción y, si se puede, los subtítulos. Si la rutina solo aparece en pantalla, añade capturas.</li>
          <li><span className="ic"><Icon n="bulb" /></span>Instagram y TikTok no dejan leer sus vídeos: haz capturas de la rutina (o copia el texto de la publicación) y añádelas aquí.</li>
        </ul>
      </details>
      {error && <p className="error">{error}</p>}
      {!online && <p className="warn small">Necesitas conexión para usar la IA.</p>}
      <button className="btn primary block" disabled={loading || !online || (!input.trim() && !shots.length)} onClick={analyze}>
        {loading ? 'Analizando… (puede tardar hasta un minuto)' : <><Icon n="sparkles" /> Analizar con IA</>}
      </button>
    </div>
  )
}

function Review({ result, setResult, onBack, embed, onCreated }) {
  const { exercises, exMap, lastLocation, locations, saveTemplate, saveExercise, saveProgram } = useStore()
  const [asProgramState, setAsProgram] = useState(true)
  const asProgram = asProgramState && !embed // en el planificador se guardan sueltas para arrastrarlas
  const [progName, setProgName] = useState(() => String(result.source?.title || (result.routines.length > 1 ? 'Programa importado' : '')).trim().slice(0, 60))
  const [locId, setLocId] = useState(lastLocation && locations.some((l) => l.id === lastLocation) ? lastLocation : null)
  const [picked, setPicked] = useState(() => result.routines.map(() => true))
  const [creating, setCreating] = useState(null) // ejercicio nuevo que se está creando
  const [choosing, setChoosing] = useState(null) // nombre del ejercicio nuevo al que se busca sustituto
  const [info, setInfo] = useState(null)
  const resolved = result.resolved || {}
  const newByKey = useMemo(() => Object.fromEntries((result.new_exercises || []).map((e) => [normName(e.name), e])), [result.new_exercises])

  const resolve = (name, v) => setResult({ ...result, resolved: { ...resolved, [normName(name)]: v } })
  const idOf = (it) => (it.exercise_id ? it.exercise_id : resolved[normName(it.new_name)])
  const setRoutine = (ri, patch) => setResult({ ...result, routines: result.routines.map((r, j) => (j === ri ? { ...r, ...patch } : r)) })

  const chosen = result.routines.filter((_, i) => picked[i])
  const pendingNew = [...new Set(chosen.flatMap((r) => r.blocks.flatMap((b) => b.items.filter((it) => !it.exercise_id && !resolved[normName(it.new_name)]).map((it) => normName(it.new_name)))))]

  const createAll = () => {
    const add = {}
    for (const k of pendingNew) {
      const e = newByKey[k] || { name: k }
      add[k] = saveExercise({ ...withPhotos(e, exercises), similar_ids: undefined }).id
    }
    setResult({ ...result, resolved: { ...resolved, ...add } })
  }

  const build = (r) => {
    const blocks = r.blocks.map((b) => {
      const cfg = {}
      for (const k of ['rounds', 'rest', 'restRound', 'minutes', 'every', 'cap', 'work']) if (b[k] !== undefined && b[k] !== null) cfg[k] = b[k]
      const nb = newBlock(b.type, { ...cfg, name: b.name || '' })
      nb.items = b.items.map((it) => {
        const id = idOf(it)
        if (!id || id === 'skip') return null
        const base = newItem(exMap[id] || { id }, nb)
        const o = { ...base, exercise_id: id, reps: it.reps, rest: it.rest }
        if (b.type === 'normal' || b.type === 'calentamiento' || b.type === 'estiramiento') o.sets = it.sets
        if (it.weight) o.weight = it.weight
        if (it.note) o.note = it.note
        if (it.dist) o.dist = it.dist
        if (it.scheme && b.type === 'normal') { o.scheme = it.scheme; o.sets = it.scheme.length; o.reps = it.scheme[0] }
        if (b.type === 'circuito' && b.rest !== undefined && it.rest !== b.rest && it.rest) o.restCustom = true
        return o
      }).filter(Boolean)
      return nb
    }).filter((b) => b.items.length)
    return fromBlocks(blocks)
  }

  const save = () => {
    const src = result.source?.url ? `Importada de ${result.source.url}` : ''
    const group = asProgram && chosen.length > 1
    const prog = group ? saveProgram({ name: progName.trim() || 'Programa importado', notes: src }) : null
    const saved = chosen.map((r) => ({ r, items: build(r) })).filter((x) => x.items.length).map(({ r, items }, i) => saveTemplate({
      name: r.name.trim() || 'Rutina importada', location_id: locId, items, notes: src,
      ...(prog ? { program_id: prog.id, program_day: i + 1, weekday: weekdayFromName(r.name) } : {}),
    }))
    setResult(null)
    if (onCreated) { onCreated(saved); return }
    if (prog) go('programa', prog.id)
    else if (saved.length === 1) go('rutinas', saved[0].id)
    else go('rutinas')
  }

  const fmt = (it, b, ex) => {
    const timed = (ex?.metric || newByKey[normName(it.new_name)]?.metric) === 'tiempo' || (ex?.metric || newByKey[normName(it.new_name)]?.metric) === 'cardio'
    const reps = it.scheme ? it.scheme.join('-') : it.reps + (timed ? ' s' : '')
    const grouped = b.type !== 'normal' && b.type !== 'calentamiento' && b.type !== 'estiramiento'
    return [grouped ? reps : `${it.sets} × ${reps}`, it.dist ? `${it.dist} m` : '', it.weight ? `${it.weight} kg` : '', !grouped && it.rest ? `descanso ${it.rest} s` : ''].filter(Boolean).join(' · ')
  }

  return (
    <div className={(embed ? 'embed' : 'page') + ' import-review'}>
      <header className="top"><button className="link" onClick={onBack}><Icon n="back" /> Volver</button></header>
      <h1><Icon n="sparkles" /> Revisa la importación</h1>
      {result.source?.url && <p className="small muted src-link"><Icon n="link" /> <a href={result.source.url} target="_blank" rel="noreferrer">{result.source.title || result.source.url}</a></p>}
      {result.message && <div className="alert"><Icon n="info" /> {result.message}</div>}
      {(result.warnings || []).map((w, i) => <div key={i} className="alert"><Icon n="warn" /> {w}</div>)}

      {pendingNew.length > 0 && (
        <div className="card hint">
          <b>{pendingNew.length === 1 ? '1 ejercicio no está' : `${pendingNew.length} ejercicios no están`} en tu biblioteca</b>
          <p className="muted small">En cada uno puedes crearlo (con foto si quieres), cambiarlo por uno parecido de la biblioteca o quitarlo.</p>
          <button className="btn block" onClick={createAll}><Icon n="plus" /> Crear {pendingNew.length === 1 ? 'el ejercicio' : `los ${pendingNew.length}`} con la ficha de la IA</button>
        </div>
      )}

      {result.routines.map((r, ri) => (
        <div key={ri} className={'card imp-routine' + (picked[ri] ? '' : ' off')}>
          {result.routines.length > 1 && (
            <label className="check"><input type="checkbox" checked={picked[ri]} onChange={(e) => setPicked(picked.map((p, j) => (j === ri ? e.target.checked : p)))} /> Importar esta rutina</label>
          )}
          <label>Nombre<input value={r.name} onChange={(e) => setRoutine(ri, { name: e.target.value })} /></label>
          {r.summary && <p className="muted small">{r.summary}</p>}
          {r.blocks.map((b, bi) => (
            <div key={bi} className={'imp-block blk-' + b.type}>
              <div className="imp-bh"><span className={'blk-ico t-' + b.type}><Icon n={BLOCK_TYPES[b.type]?.icon || 'muscle'} /></span><b>{b.name || BLOCK_TYPES[b.type]?.label}</b>
                <span className="muted small">{b.name ? BLOCK_TYPES[b.type]?.label + ' · ' : ''}{blockSummary({ ...newBlock(b.type), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined && v !== null)) })}</span></div>
              <div className="list">
                {b.items.map((it, ii) => {
                  const id = idOf(it)
                  const ex = id && id !== 'skip' ? exMap[id] : null
                  const isNew = !it.exercise_id
                  const ne = isNew ? newByKey[normName(it.new_name)] : null
                  if (id === 'skip') return (
                    <div key={ii} className="item imp-item skipped">
                      <div className="grow"><s>{it.new_name}</s> <span className="muted small">· quitado</span></div>
                      <button className="link small" onClick={() => resolve(it.new_name, undefined)}>Deshacer</button>
                    </div>
                  )
                  return (
                    <div key={ii} className={'item col imp-item' + (isNew && !id ? ' new' : '')}>
                      <div className="row gap">
                        {ex ? <button className="link-row row gap grow" onClick={() => setInfo(ex)}><Thumb ex={ex} /><div className="grow"><b>{ex.name}</b><div className="muted small">{fmt(it, b, ex)}</div></div></button>
                          : <><div className="thumb empty"><Icon n="plus" /></div><div className="grow"><b>{it.new_name}</b> <span className="badge-new">Nuevo</span><div className="muted small">{fmt(it, b, null)}</div></div></>}
                      </div>
                      {it.note && <div className="small ai-note">{it.note}</div>}
                      {isNew && id && <div className="small muted">Original: «{it.new_name}» <button className="link small" onClick={() => resolve(it.new_name, undefined)}>Cambiar</button></div>}
                      {isNew && !id && (
                        <div className="imp-actions">
                          {ne?.similar_ids?.filter((s) => exMap[s]).length > 0 && (
                            <div className="small muted">Parecidos: {ne.similar_ids.filter((s) => exMap[s]).map((s) => <button key={s} className="chip" onClick={() => resolve(it.new_name, s)}>{exMap[s].name}</button>)}</div>
                          )}
                          <div className="row gap wrap">
                            <button className="btn small primary" onClick={() => setCreating(ne || { name: it.new_name })}><Icon n="plus" /> Crear</button>
                            <button className="btn small" onClick={() => setChoosing(it.new_name)}><Icon n="search" /> Elegir otro</button>
                            <button className="btn small danger" onClick={() => resolve(it.new_name, 'skip')}><Icon n="trash" /> Quitar</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ))}

      <div className="card">
        {chosen.length > 1 && !embed && (
          <>
            <label className="check"><input type="checkbox" checked={asProgram} onChange={(e) => setAsProgram(e.target.checked)} /> Agruparlas en un programa (una sesión por rutina)</label>
            {asProgram && <label>Nombre del programa<input value={progName} onChange={(e) => setProgName(e.target.value)} placeholder="Ej.: Rutina semanal" /></label>}
          </>
        )}
        <label>Lugar habitual<LocationSelect allowNone value={locId} onChange={setLocId} /></label>
      </div>
      {pendingNew.length > 0 && <p className="warn small center">Falta decidir qué hacer con {pendingNew.length === 1 ? 'un ejercicio nuevo' : `${pendingNew.length} ejercicios nuevos`}.</p>}
      <div className="row gap sticky-actions">
        <button className="btn grow" onClick={onBack}>Descartar</button>
        <button className="btn primary grow" disabled={pendingNew.length > 0 || !chosen.length} onClick={save}>
          {chosen.length > 1 ? (asProgram ? `Guardar programa (${chosen.length} sesiones)` : `Guardar ${chosen.length} rutinas`) : embed ? 'Guardar rutina' : 'Guardar y revisar en el editor'}
        </button>
      </div>

      {creating && (
        <ExerciseForm initial={creating} title="Nuevo ejercicio" onClose={() => setCreating(null)}
          onSaved={(ex) => { resolve(creating.name, ex.id); setCreating(null) }} />
      )}
      {choosing && <ExercisePicker title={`Sustituir «${choosing}»`} location={locations.find((l) => l.id === locId)} onClose={() => setChoosing(null)} onPick={(ex) => { resolve(choosing, ex.id); setChoosing(null) }} />}
      {info && <Modal title={info.name} onClose={() => setInfo(null)}><ExerciseInfo ex={info} /><p className="muted small">{muscles(info.primary_muscles)}</p></Modal>}
    </div>
  )
}
