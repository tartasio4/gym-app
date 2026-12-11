import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { EQUIPMENT, MUSCLES, isAvailable } from '../data'
import { WD_SHORT, WEEKDAYS, programDays, programToday } from '../programs'
import { nEj, tplMinutes } from './Program'
import { KINDS, agoText, allTags, lastDoneMap, tplKind, tplMuscles } from '../tplmeta'
import { Modal } from '../components/ui'
import VariantModal from '../components/VariantModal'
import { copyOf } from '../variants'
import Cover, { CoverPicker, progCover, tplCover } from '../components/Cover'
import { GROUPED, GUIDE_ONLY, blockLabel, blockSummary, toBlocks } from '../blocks'
import { isLadder, ladderText } from '../ladder'
import { cycleInfo, cycleLabel } from '../cycle'
import { initRota, queueDays } from '../queue'
import { useWide } from '../components/useWide'

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch { /* */ } }
const GROUPS = { '': 'Sin agrupar', tag: 'Por etiqueta', kind: 'Por tipo', loc: 'Por lugar' }

// Rutinas y programas, en dos pestañas. En el ordenador, al tocar uno se ve su ficha en el panel de la derecha.
export default function RoutineList() {
  const { templates, programs, history, locations, exMap, pace, saveTemplate, saveProgram } = useStore()
  const wide = useWide()
  const [tab, setTabState] = useState(() => lsGet('gym:rutTab', programs.some((p) => !p.archived) ? 'programas' : 'rutinas'))
  const setTab = (v) => { setTabState(v); lsSet('gym:rutTab', v) }
  const [group, setGroupState] = useState(() => lsGet('gym:rutGroup', ''))
  const setGroup = (v) => { setGroupState(v); lsSet('gym:rutGroup', v) }
  const [q, setQ] = useState('')
  const [f, setF] = useState({ fav: false, kind: null, muscle: '', loc: '', tag: null })
  const [showFilters, setShowFilters] = useState(false)
  const [copying, setCopying] = useState(null) // { t, variant? }
  const [sel, setSel] = useState(null) // { k: 't' | 'p', id }: ficha en el panel lateral (ordenador)
  const last = lastDoneMap(history)
  const tags = allTags(templates)
  const progOf = (t) => programs.find((p) => p.id === t.program_id)

  const meta = new Map(templates.map((t) => [t.id, { kind: tplKind(t, exMap), muscles: tplMuscles(t, exMap), min: t.items.length ? tplMinutes(t, exMap, pace) : 0 }]))
  const usedMuscles = [...new Set([...meta.values()].flatMap((m) => m.muscles))].sort((a, b) => (MUSCLES[a] || a).localeCompare(MUSCLES[b] || b, 'es'))
  const searching = !!(q.trim() || f.fav || f.kind || f.muscle || f.loc || f.tag)
  const nFilters = [f.fav, f.kind, f.muscle, f.loc, f.tag].filter(Boolean).length

  const words = norm(q).split(/\s+/).filter(Boolean)
  const match = (t) => {
    const m = meta.get(t.id)
    if (f.fav && !t.fav) return false
    if (f.kind && m.kind !== f.kind) return false
    if (f.muscle && !m.muscles.includes(f.muscle)) return false
    if (f.loc) {
      const loc = locations.find((l) => l.id === f.loc)
      // del lugar o que se pueden hacer allí con su material
      if (t.location_id !== f.loc && !(loc && t.items.length && t.items.every((i) => !exMap[i.exercise_id] || isAvailable(exMap[i.exercise_id], loc)))) return false
    }
    if (f.tag && !(t.tags || []).some((x) => x.toLowerCase() === f.tag.toLowerCase())) return false
    if (words.length) {
      const hay = norm([t.name, t.notes, ...(t.tags || []), progOf(t)?.name, ...t.items.map((i) => exMap[i.exercise_id]?.name), ...m.muscles.map((x) => MUSCLES[x])].join(' '))
      if (!words.every((w) => hay.includes(w))) return false
    }
    return true
  }
  // favoritas arriba; luego la última hecha y la última editada
  const order = (a, b) => (!!b.fav - !!a.fav) || ((last[b.id] || '') > (last[a.id] || '') ? 1 : (last[b.id] || '') < (last[a.id] || '') ? -1 : 0) || ((b.updated_at || '') > (a.updated_at || '') ? 1 : -1)
  const liveProg = (t) => { const p = progOf(t); return p && !p.archived }
  const visible = templates.filter((t) => !t.archived && (!t.program_id || liveProg(t)))
  const results = searching ? visible.filter(match).sort(order) : []
  const loose = visible.filter((t) => !progOf(t)).sort(order)
  // variantes: dentro de su original (si está en la lista)
  const looseIds = new Set(loose.map((t) => t.id))
  const roots = loose.filter((t) => !(t.variant_of && looseIds.has(t.variant_of)))
  const variantsOf = (t) => loose.filter((x) => x.variant_of === t.id)
  const progs = programs.filter((p) => !p.archived)
  const progMatch = (p) => !words.length || words.every((w) => norm([p.name, p.notes, ...programDays(templates, p.id).map((d) => d.name)].join(' ')).includes(w))
  const archivedT = templates.filter((t) => t.archived && !t.program_id)
  const archivedP = programs.filter((p) => p.archived)

  const toggleFav = (t) => saveTemplate({ id: t.id, fav: !t.fav })
  const setFilter = (k, v) => setF((x) => ({ ...x, [k]: x[k] === v ? (typeof v === 'boolean' ? false : k === 'kind' || k === 'tag' ? null : '') : v }))
  const clear = () => { setQ(''); setF({ fav: false, kind: null, muscle: '', loc: '', tag: null }) }
  const openT = (t) => (wide ? setSel({ k: 't', id: t.id }) : go('rutinas', t.id))
  const openP = (p) => (wide ? setSel({ k: 'p', id: p.id }) : go('programa', p.id))
  const archiveT = (t, on) => saveTemplate({ id: t.id, archived: on, ...(on ? { active: false } : {}) })
  const archiveP = (p, on) => saveProgram({ id: p.id, archived: on, ...(on ? { active: false } : {}) })

  const card = (t, opts = {}) => (
    <RoutineCard key={t.id} t={t} m={meta.get(t.id)} last={last[t.id]} prog={progOf(t)} loc={locations.find((l) => l.id === t.location_id)}
      root={!opts.nested && t.variant_of && templates.find((x) => x.id === t.variant_of)} variants={opts.nested || opts.flat ? [] : variantsOf(t)} renderVariant={(v) => card(v, { nested: true })}
      sel={sel?.k === 't' && sel.id === t.id} nested={opts.nested} onOpen={() => openT(t)} onCopy={() => setCopying({ t })} onFav={() => toggleFav(t)} onTag={(x) => setF((s) => ({ ...s, tag: x }))} />
  )
  // Grupos de la pestaña Rutinas
  const grouped = () => {
    if (!group) return [{ k: 'all', title: null, list: roots }]
    const out = new Map()
    const add = (k, title, t) => { if (!out.has(k)) out.set(k, { k, title, list: [] }); out.get(k).list.push(t) }
    for (const t of roots) {
      if (group === 'tag') { if (t.tags?.length) t.tags.forEach((x) => add('t:' + x.toLowerCase(), x, t)); else add('~', 'Sin etiqueta', t) }
      else if (group === 'kind') { const k = meta.get(t.id).kind; add(k || '~', KINDS[k] || 'Sin tipo', t) }
      else { const l = locations.find((x) => x.id === t.location_id); add(l ? l.id : '~', l ? l.name : 'Sin lugar', t) }
    }
    return [...out.values()].sort((a, b) => (a.k === '~') - (b.k === '~') || a.title.localeCompare(b.title, 'es'))
  }

  const selT = sel?.k === 't' && templates.find((t) => t.id === sel.id)
  const selP = sel?.k === 'p' && programs.find((p) => p.id === sel.id)

  return (
    <div className={'page rut-page' + (wide ? ' rut-wide' : '')}>
      <div className="rut-main">
        <header className="top rut-top"><h1>Rutinas</h1><div className="rut-actions"><button className="btn" onClick={() => go('importar')}><Icon n="sparkles" /> Importar</button><button className="btn" onClick={() => go('biblioteca')}><Icon n="book" /> Biblioteca</button><button className="btn primary" onClick={() => (tab === 'programas' ? go('programa', 'nuevo') : go('rutinas', 'nueva'))}><Icon n="plus" /> {tab === 'programas' ? <><span className="lbl-wide">Nuevo programa</span><span className="lbl-narrow">Nuevo</span></> : 'Nueva'}</button></div></header>

        <div className="rut-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'programas'} className={tab === 'programas' ? 'on' : ''} onClick={() => setTab('programas')}><Icon n="layers" /> Programas <span className="rut-n">{progs.length}</span></button>
          <button role="tab" aria-selected={tab === 'rutinas'} className={tab === 'rutinas' ? 'on' : ''} onClick={() => setTab('rutinas')}><Icon n="routines" /> Rutinas <span className="rut-n">{loose.length}</span></button>
        </div>

        <div className="rut-search">
          <div className="row gap">
            <label className="search grow"><Icon n="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'programas' ? 'Buscar programa o día…' : 'Buscar rutina, ejercicio, músculo, etiqueta…'} aria-label="Buscar" /></label>
            {tab === 'rutinas' && <button className={'btn' + (showFilters || nFilters ? ' on' : '')} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><Icon n="filter" /> <span className="lbl-xs">Filtros</span>{nFilters ? ` (${nFilters})` : ''}</button>}
          </div>
          {tab === 'rutinas' && (
            <div className="chips rut-chips">
              <button className={'chip' + (f.fav ? ' on' : '')} onClick={() => setFilter('fav', true)}><Icon n="star" /> Favoritas</button>
              {Object.entries(KINDS).map(([k, l]) => <button key={k} className={'chip' + (f.kind === k ? ' on' : '')} onClick={() => setFilter('kind', k)}>{l}</button>)}
            </div>
          )}
          {tab === 'rutinas' && showFilters && (
            <div className="card col gap rut-filters">
              <div className="row gap wrap">
                <label className="grow">Músculo
                  <select value={f.muscle} onChange={(e) => setF({ ...f, muscle: e.target.value })}>
                    <option value="">Todos</option>
                    {usedMuscles.map((m) => <option key={m} value={m}>{MUSCLES[m] || m}</option>)}
                  </select>
                </label>
                {locations.length > 0 && (
                  <label className="grow">Lugar
                    <select value={f.loc} onChange={(e) => setF({ ...f, loc: e.target.value })}>
                      <option value="">Cualquiera</option>
                      {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  </label>
                )}
                <label className="grow">Agrupar
                  <select value={group} onChange={(e) => setGroup(e.target.value)}>
                    {Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
              </div>
              {tags.length > 0 ? (
                <div><div className="lbl small">Etiquetas</div>
                  <div className="chips">{tags.map((x) => <button key={x} className={'chip' + (f.tag?.toLowerCase() === x.toLowerCase() ? ' on' : '')} onClick={() => setFilter('tag', x)}><Icon n="label" /> {x}</button>)}</div>
                </div>
              ) : <p className="muted small">Pon etiquetas propias a tus rutinas (en el editor, junto al nombre) para filtrarlas o agruparlas aquí.</p>}
              {f.loc && <p className="muted small">Lugar: las de ese lugar y las que se pueden hacer con su material.</p>}
            </div>
          )}
        </div>

        {tab === 'programas' ? (
          <>
            {progs.filter(progMatch).length ? (
              <div className="prog-grid">
                {progs.filter(progMatch).map((p) => <ProgramCard key={p.id} p={p} sel={sel?.k === 'p' && sel.id === p.id} onOpen={() => openP(p)} onDay={(t) => (wide ? setSel({ k: 't', id: t.id }) : go('rutinas', t.id))} />)}
              </div>
            ) : progs.length ? <p className="muted center">Ningún programa coincide.</p> : (
              <div className="card hint">
                <h3>Agrupa tus rutinas en programas</h3>
                <p className="muted">Un programa son varias rutinas, una por día (por ejemplo, torso / pierna / full body). Márcalo como activo e Inicio te dirá cuál toca.</p>
                <button className="btn primary" onClick={() => go('programa', 'nuevo')}><Icon n="plus" /> Nuevo programa</button>
              </div>
            )}
            {archivedP.length > 0 && (
              <details className="rut-archived">
                <summary><Icon n="bookmark" /> Archivados ({archivedP.length})</summary>
                <div className="list">
                  {archivedP.map((p) => (
                    <div key={p.id} className="item rut-arch">
                      <Cover c={progCover(p, programDays(templates, p.id), exMap)} size="thumb" />
                      <button className="link-row grow" onClick={() => openP(p)}><b>{p.name}</b><div className="muted small">{programDays(templates, p.id).length} días</div></button>
                      <button className="btn small" onClick={() => archiveP(p, false)}><Icon n="undo" /> Recuperar</button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        ) : searching ? (
          <>
            <div className="row between"><h2>{results.length} rutina{results.length === 1 ? '' : 's'}</h2><button className="link small" onClick={clear}><Icon n="close" /> Quitar filtros</button></div>
            {[['Sueltas', results.filter((t) => !progOf(t))], ['En programas', results.filter((t) => progOf(t))]].filter(([, l]) => l.length).map(([title, l]) => (
              <section key={title}><h3 className="rut-sec">{title} <span className="muted small">{l.length}</span></h3><div className="list">{l.map((t) => card(t, { flat: true }))}</div></section>
            ))}
            {!results.length && <p className="muted center">Ninguna rutina coincide.</p>}
          </>
        ) : (
          <>
            {!group && <p className="muted small rut-tip">Rutinas sueltas. Las de cada programa están en la pestaña Programas.{tags.length ? ' En Filtros puedes agruparlas por etiqueta, tipo o lugar.' : ''}</p>}
            {grouped().map((g) => (
              <section key={g.k}>
                {g.title && <h3 className="rut-sec">{g.title} <span className="muted small">{g.list.length}</span></h3>}
                <div className="list">{g.list.map((t) => card(t))}</div>
              </section>
            ))}
            {!loose.length && <p className="muted center">{templates.length ? 'Todas tus rutinas están en programas.' : 'Aún no tienes rutinas.'}</p>}
            {archivedT.length > 0 && (
              <details className="rut-archived">
                <summary><Icon n="bookmark" /> Archivadas ({archivedT.length})</summary>
                <div className="list">
                  {archivedT.map((t) => (
                    <div key={t.id} className="item rut-arch">
                      <Cover c={tplCover(t, exMap)} size="thumb" />
                      <button className="link-row grow" onClick={() => openT(t)}><b>{t.name}</b><div className="muted small">{agoText(last[t.id])}</div></button>
                      <button className="btn small" onClick={() => archiveT(t, false)}><Icon n="undo" /> Recuperar</button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </div>

      {wide && (
        <aside className="rut-side">
          {selT ? <TplPanel key={selT.id} t={selT} prog={progOf(selT)} last={last[selT.id]} onCopy={() => setCopying({ t: selT })} onArchive={(on) => archiveT(selT, on)} onProgram={(p) => setSel({ k: 'p', id: p.id })} />
            : selP ? <ProgPanel key={selP.id} p={selP} onArchive={(on) => archiveP(selP, on)} onDay={(t) => setSel({ k: 't', id: t.id })} />
              : (
                <div className="rut-side-empty muted">
                  <Icon n={tab === 'programas' ? 'layers' : 'routines'} />
                  <p>Elige {tab === 'programas' ? 'un programa' : 'una rutina'} para ver aquí su ficha: ejercicios, duración, músculos y lo que puedes hacer con {tab === 'programas' ? 'él' : 'ella'}.</p>
                </div>
              )}
        </aside>
      )}

      {copying && !copying.variant && (
        <Modal title={`Copiar «${copying.t.name}»`} onClose={() => setCopying(null)}>
          <div className="copy-choice">
            <button className="btn block" onClick={() => { const c = saveTemplate(copyOf(copying.t)); setCopying(null); go('rutinas', c.id) }}>
              <Icon n="copy" /> <span><b>Duplicar</b><span className="muted small">Una copia igual, como rutina suelta, para cambiarla a tu gusto.</span></span>
            </button>
            <button className="btn block" onClick={() => setCopying({ ...copying, variant: true })}>
              <Icon n="swap" /> <span><b>Crear variante</b><span className="muted small">La misma rutina para otro lugar u otro material: cambia lo que no puedas hacer allí.</span></span>
            </button>
          </div>
        </Modal>
      )}
      {copying?.variant && <VariantModal tpl={copying.t} onClose={() => setCopying(null)} onCreated={(row) => { setCopying(null); go('rutinas', row.id) }} />}
    </div>
  )
}

function RoutineCard({ t, m, last, prog, loc, root, variants, renderVariant, sel, nested, onOpen, onCopy, onFav, onTag }) {
  const { exMap } = useStore()
  const [showVar, setShowVar] = useState(false)
  const info = [m.min ? `≈ ${m.min} min` : `${nEj(t.items.length)}`, m.muscles.map((x) => MUSCLES[x] || x).join(', ')].filter(Boolean).join(' · ')
  return (
    <div className={'rut-wrap' + (nested ? ' nested' : '')}>
      <div className={'item rut-card' + (t.fav ? ' fav' : '') + (sel ? ' sel' : '')}>
        <button className="rut-cover-btn" onClick={onOpen} tabIndex={-1} aria-hidden="true"><Cover c={tplCover(t, exMap)} size="thumb" /></button>
        <button className="link-row grow" onClick={onOpen}>
          <b>{t.name}</b>
          <div className="muted small">{info || 'Vacía'}</div>
          <div className="muted small rut-meta">
            {m.kind && <span className={'kind k-' + m.kind}>{KINDS[m.kind]}</span>}
            <span><Icon n="history" /> {agoText(last)}</span>
            {prog && <span><Icon n="layers" /> {prog.name}{t.weekday ? ` · ${WD_SHORT[t.weekday]}` : ''}</span>}
            {loc && <span><Icon n="pin" /> {loc.name}</span>}
            {root && <span><Icon n="swap" /> variante de {root.name}</span>}
          </div>
          {(t.tags || []).length > 0 && <div className="rut-tags">{t.tags.map((x) => <span key={x} className="tag" role="button" onClick={(e) => { e.stopPropagation(); onTag(x) }}>{x}</span>)}</div>}
        </button>
        <div className="rut-acts">
          <button className={'icon fav-btn' + (t.fav ? ' on' : '')} onClick={onFav} aria-label={t.fav ? 'Quitar de favoritas' : 'Marcar como favorita'} aria-pressed={!!t.fav}><Icon n="star" /></button>
          {t.items.length > 0 && <button className="icon copy-btn" onClick={onCopy} aria-label="Duplicar o crear variante" title="Duplicar o crear variante"><Icon n="copy" /></button>}
        </div>
      </div>
      {variants.length > 0 && (
        <>
          <button className={'rut-var-btn' + (showVar ? ' on' : '')} onClick={() => setShowVar(!showVar)} aria-expanded={showVar}>
            <Icon n="swap" /> {variants.length === 1 ? '1 variante' : `${variants.length} variantes`} <Icon n={showVar ? 'up' : 'down'} />
          </button>
          {showVar && <div className="list rut-vars">{variants.map(renderVariant)}</div>}
        </>
      )}
    </div>
  )
}

function ProgramCard({ p, sel, onOpen, onDay }) {
  const { templates, history, exMap, pace } = useStore()
  const days = programDays(templates, p.id)
  const today = programToday(days, history)
  const info = cycleInfo(p)
  const qd = queueDays(templates, p.id)
  const done = new Set(p.rota?.done || [])
  const next = p.active ? qd.find((d) => !done.has(d.id)) : null
  const min = days.reduce((a, d) => a + (d.items.length ? tplMinutes(d, exMap, pace) : 0), 0)
  return (
    <div className={'card prog-card2' + (sel ? ' sel' : '')}>
      <button className="prog-cover" onClick={onOpen}>
        <Cover c={progCover(p, days, exMap)} size="card">
          <div className="cover-over">
            <div className="grow">
              <b className="prog-title">{p.name}</b>
              <div className="small muted">{days.length} {days.length === 1 ? 'día' : 'días'}{days.length ? ` · ≈ ${Math.round(min / Math.max(1, days.length))} min por día` : ''}</div>
            </div>
            {p.active && <span className="badge-on"><Icon n="check" /> Activo</span>}
          </div>
        </Cover>
      </button>
      <div className="prog-card-body">
        <div className="muted small">
          {p.active ? `Vuelta ${p.rota?.round || 1}${next ? ` · siguiente: ${next.name}` : ''}` : today && !today.done && today.mode !== 'descanso' ? `Hoy: ${today.day.name}` : 'No está activo'}
          {info && !info.ended ? ` · ${cycleLabel(info)}` : ''}
        </div>
        {days.length > 0 && (
          <div className="prog-days">
            {days.map((t, i) => (
              <button key={t.id} className={'prog-chip' + (next?.id === t.id ? ' on' : '') + (p.active && done.has(t.id) ? ' done' : '')} onClick={() => onDay(t)} title={t.weekday ? WEEKDAYS[t.weekday] : ''}>
                <span className="muted">{t.weekday ? WD_SHORT[t.weekday] : i + 1}</span> {p.active && done.has(t.id) && <Icon n="check" />} {t.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- Panel lateral (ordenador) ----------
function itemAmount(it, b, ex) {
  const timed = ex?.metric === 'tiempo' || ex?.metric === 'cardio'
  if (isLadder(it)) return ladderText(it, timed, { short: true })
  const reps = it.amrap ? 'máx.' : `${it.reps}${timed ? ' s' : ''}`
  const w = +it.weight ? ` · ${String(it.weight).replace('.', ',')} kg` : ''
  return (GROUPED.has(b.type) ? reps : `${it.sets} × ${reps}`) + w
}

function TplPanel({ t, prog, last, onCopy, onArchive, onProgram }) {
  const { exMap, pace, locations, saveTemplate } = useStore()
  const [picking, setPicking] = useState(false)
  const c = tplCover(t, exMap)
  const blocks = toBlocks(t.items)
  const kind = tplKind(t, exMap)
  const min = t.items.length ? tplMinutes(t, exMap, pace) : 0
  const loc = locations.find((l) => l.id === t.location_id)
  const eq = [...new Set(t.items.flatMap((i) => exMap[i.exercise_id]?.equipment || []))]
  const nSets = blocks.filter((b) => !GUIDE_ONLY.has(b.type)).reduce((a, b) => a + b.items.reduce((s, it) => s + (+it.sets || 0), 0), 0)
  return (
    <div className="side-panel">
      <Cover c={c} size="hero"><button className="cover-btn" onClick={() => setPicking(true)}><Icon n="camera" /> Imagen</button></Cover>
      <h2 className="side-title">{t.fav && <Icon n="star" />} {t.name}</h2>
      <div className="muted small side-meta">
        {min > 0 && <span>≈ {min} min</span>}
        <span>{nEj(t.items.length)} · {nSets} series</span>
        {kind && <span className={'kind k-' + kind}>{KINDS[kind]}</span>}
        <span><Icon n="history" /> {agoText(last)}</span>
        {loc && <span><Icon n="pin" /> {loc.name}</span>}
      </div>
      {prog && <button className="link small side-prog" onClick={() => onProgram(prog)}><Icon n="layers" /> {prog.name}</button>}
      <div className="side-acts">
        {t.items.length > 0 && !t.archived && <button className="btn primary" onClick={() => go('preparar', t.id)}><Icon n="play" /> Preparar</button>}
        <button className="btn" onClick={() => go('rutinas', t.id)}><Icon n="edit" /> Editar</button>
        {t.items.length > 0 && <button className="icon" onClick={onCopy} title="Duplicar o crear variante" aria-label="Duplicar o crear variante"><Icon n="copy" /></button>}
        <button className={'icon fav-btn' + (t.fav ? ' on' : '')} onClick={() => saveTemplate({ id: t.id, fav: !t.fav })} title="Favorita" aria-label="Favorita" aria-pressed={!!t.fav}><Icon n="star" /></button>
        {!t.program_id && <button className="icon" onClick={() => onArchive(!t.archived)} title={t.archived ? 'Recuperar' : 'Archivar'} aria-label={t.archived ? 'Recuperar' : 'Archivar'}><Icon n={t.archived ? 'undo' : 'bookmark'} /></button>}
      </div>
      {t.archived && <p className="small warn">Archivada: no sale en la lista ni en la cola.</p>}
      {t.notes && <p className="small side-notes">{t.notes}</p>}
      {blocks.map((b) => (
        <div key={b.id} className="side-block">
          <div className="side-bh"><b>{blockLabel(b)}</b>{blockSummary(b) ? <span className="muted small"> · {blockSummary(b)}</span> : ''}</div>
          {b.items.map((it, i) => { const ex = exMap[it.exercise_id]; return (
            <div key={i} className="side-ex"><span className="grow ellip">{ex?.name || it.exercise_id}</span><span className="muted small">{itemAmount(it, b, ex)}</span></div>
          ) })}
        </div>
      ))}
      {!t.items.length && <p className="muted small">Vacía: ábrela para añadir ejercicios.</p>}
      {eq.length > 0 && <p className="small muted side-eq"><b>Material:</b> {eq.map((k) => EQUIPMENT[k] || k).join(', ')}</p>}
      {picking && <CoverPicker title={`Imagen de «${t.name}»`} c={c} onPick={(v) => saveTemplate({ id: t.id, image: v })} onClose={() => setPicking(false)} />}
    </div>
  )
}

function ProgPanel({ p, onArchive, onDay }) {
  const { templates, history, exMap, pace, saveProgram } = useStore()
  const [picking, setPicking] = useState(false)
  const days = programDays(templates, p.id)
  const c = progCover(p, days, exMap)
  const info = cycleInfo(p)
  const done = new Set(p.rota?.done || [])
  const real = history.filter((h) => h.source !== 'rapido')
  const setActive = (on) => saveProgram({ id: p.id, active: on, ...(on && !p.rota ? { rota: initRota(queueDays(templates, p.id), real) } : {}) })
  const last = lastDoneMap(history)
  return (
    <div className="side-panel">
      <Cover c={c} size="hero"><button className="cover-btn" onClick={() => setPicking(true)}><Icon n="camera" /> Imagen</button></Cover>
      <h2 className="side-title">{p.name}</h2>
      <div className="muted small side-meta">
        <span>{days.length} días</span>
        {p.active && <span>Vuelta {p.rota?.round || 1}</span>}
        {info && <span>{cycleLabel(info)}</span>}
      </div>
      <div className="side-acts">
        <button className="btn primary" onClick={() => go('programa', p.id)}><Icon n="edit" /> Abrir programa</button>
        <button className="icon" onClick={() => onArchive(!p.archived)} title={p.archived ? 'Recuperar' : 'Archivar'} aria-label={p.archived ? 'Recuperar' : 'Archivar'}><Icon n={p.archived ? 'undo' : 'bookmark'} /></button>
      </div>
      {!p.archived && <label className="check small"><input type="checkbox" checked={!!p.active} onChange={(e) => setActive(e.target.checked)} /> Activo: Inicio te propone su siguiente día</label>}
      {p.archived && <p className="small warn">Archivado: no sale en la lista ni en la cola.</p>}
      {p.notes && <p className="small side-notes">{p.notes}</p>}
      <div className="list side-days">
        {days.map((t, i) => (
          <button key={t.id} className="item side-day" onClick={() => onDay(t)}>
            <Cover c={tplCover(t, exMap)} size="thumb" />
            <div className="grow">
              <div className="muted small">Día {i + 1}{t.weekday ? ` · ${WEEKDAYS[t.weekday]}` : ''}{p.active && done.has(t.id) ? ' · hecho en esta vuelta' : ''}</div>
              <b>{t.name}</b>
              <div className="muted small">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min · ${agoText(last[t.id])}` : 'Vacía'}</div>
            </div>
          </button>
        ))}
        {!days.length && <p className="muted small">Aún no tiene días.</p>}
      </div>
      {picking && <CoverPicker title={`Imagen de «${p.name}»`} c={c} onPick={(v) => saveProgram({ id: p.id, image: v })} onClose={() => setPicking(false)} />}
    </div>
  )
}
