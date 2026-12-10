import { useState } from 'react'
import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import { MUSCLES, isAvailable } from '../data'
import { WD_SHORT, WEEKDAYS, programDays, programToday } from '../programs'
import { tplMinutes } from './Program'
import { KINDS, agoText, allTags, lastDoneMap, tplKind, tplMuscles } from '../tplmeta'
import { Modal } from '../components/ui'
import VariantModal from '../components/VariantModal'
import { copyOf } from '../variants'

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Lista de rutinas: buscador, filtros (favoritas, tipo, músculo, lugar, etiquetas) y programas
export default function RoutineList() {
  const { templates, programs, history, locations, exMap, pace, saveTemplate } = useStore()
  const [q, setQ] = useState('')
  const [f, setF] = useState({ fav: false, kind: null, muscle: '', loc: '', tag: null })
  const [showFilters, setShowFilters] = useState(false)
  const [copying, setCopying] = useState(null) // { t, variant? }
  const last = lastDoneMap(history)
  const tags = allTags(templates)
  const progOf = (t) => programs.find((p) => p.id === t.program_id)

  // datos de cada rutina (una vez por render)
  const meta = new Map(templates.map((t) => [t.id, { kind: tplKind(t, exMap), muscles: tplMuscles(t, exMap), min: t.items.length ? tplMinutes(t, exMap, pace) : 0 }]))
  const usedMuscles = [...new Set([...meta.values()].flatMap((m) => m.muscles))].sort((a, b) => (MUSCLES[a] || a).localeCompare(MUSCLES[b] || b, 'es'))
  const active = !!(q.trim() || f.fav || f.kind || f.muscle || f.loc || f.tag)
  const nFilters = [f.fav, f.kind, f.muscle, f.loc, f.tag].filter(Boolean).length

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
    const words = norm(q).split(/\s+/).filter(Boolean)
    if (words.length) {
      const hay = norm([t.name, t.notes, ...(t.tags || []), progOf(t)?.name, ...t.items.map((i) => exMap[i.exercise_id]?.name), ...m.muscles.map((x) => MUSCLES[x])].join(' '))
      if (!words.every((w) => hay.includes(w))) return false
    }
    return true
  }
  // favoritas arriba; luego la última hecha y la última editada
  const order = (a, b) => (!!b.fav - !!a.fav) || ((last[b.id] || '') > (last[a.id] || '') ? 1 : (last[b.id] || '') < (last[a.id] || '') ? -1 : 0) || ((b.updated_at || '') > (a.updated_at || '') ? 1 : -1)
  const results = active ? templates.filter(match).sort(order) : []
  const loose = templates.filter((t) => !programs.some((p) => p.id === t.program_id)).sort(order)
  const toggleFav = (t) => saveTemplate({ id: t.id, fav: !t.fav })
  const setFilter = (k, v) => setF((x) => ({ ...x, [k]: x[k] === v ? (typeof v === 'boolean' ? false : k === 'kind' || k === 'tag' ? null : '') : v }))
  const clear = () => { setQ(''); setF({ fav: false, kind: null, muscle: '', loc: '', tag: null }) }

  const card = (t) => <RoutineCard key={t.id} t={t} m={meta.get(t.id)} last={last[t.id]} prog={progOf(t)} loc={locations.find((l) => l.id === t.location_id)} root={t.variant_of && templates.find((x) => x.id === t.variant_of)} nVar={templates.filter((x) => x.variant_of === t.id).length} onCopy={() => setCopying({ t })} onFav={() => toggleFav(t)} onTag={(x) => setF((s) => ({ ...s, tag: x }))} />

  return (
    <div className="page rut-page">
      <header className="top rut-top"><h1>Rutinas</h1><div className="rut-actions"><button className="btn" onClick={() => go('importar')}><Icon n="sparkles" /> Importar</button><button className="btn" onClick={() => go('biblioteca')}><Icon n="book" /> Biblioteca</button><button className="btn primary" onClick={() => go('rutinas', 'nueva')}><Icon n="plus" /> Nueva</button></div></header>

      {templates.length > 0 && (
        <div className="rut-search">
          <div className="row gap">
            <label className="search grow"><Icon n="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar rutina, ejercicio, músculo, etiqueta…" aria-label="Buscar rutinas" /></label>
            <button className={'btn' + (showFilters || nFilters ? ' on' : '')} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><Icon n="filter" /> Filtros{nFilters ? ` (${nFilters})` : ''}</button>
          </div>
          <div className="chips rut-chips">
            <button className={'chip' + (f.fav ? ' on' : '')} onClick={() => setFilter('fav', true)}><Icon n="star" /> Favoritas</button>
            {Object.entries(KINDS).map(([k, l]) => <button key={k} className={'chip' + (f.kind === k ? ' on' : '')} onClick={() => setFilter('kind', k)}>{l}</button>)}
          </div>
          {showFilters && (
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
              </div>
              {tags.length > 0 ? (
                <div><div className="lbl small">Etiquetas</div>
                  <div className="chips">{tags.map((x) => <button key={x} className={'chip' + (f.tag?.toLowerCase() === x.toLowerCase() ? ' on' : '')} onClick={() => setFilter('tag', x)}><Icon n="label" /> {x}</button>)}</div>
                </div>
              ) : <p className="muted small">Pon etiquetas propias a tus rutinas (en el editor, junto al nombre) para filtrarlas aquí.</p>}
              {f.loc && <p className="muted small">Lugar: las de ese lugar y las que se pueden hacer con su material.</p>}
            </div>
          )}
        </div>
      )}

      {active ? (
        <>
          <div className="row between"><h2>{results.length} rutina{results.length === 1 ? '' : 's'}</h2><button className="link small" onClick={clear}><Icon n="close" /> Quitar filtros</button></div>
          <div className="list">{results.map(card)}</div>
          {!results.length && <p className="muted center">Ninguna rutina coincide.</p>}
        </>
      ) : (
        <>
          <p className="muted">Prepara tus sesiones con antelación por bloques: calentamiento, series, circuitos, EMOM, AMRAP…</p>
          <div className="row prog-head"><h2 className="grow">Programas</h2><button className="btn small" onClick={() => go('programa', 'nuevo')}><Icon n="plus" /> Nuevo programa</button></div>
          {programs.length ? (
            <div className="list">
              {programs.map((p) => {
                const days = programDays(templates, p.id)
                const today = programToday(days, history)
                return (
                  <div key={p.id} className="item col prog-card">
                    <button className="link-row row gap" onClick={() => go('programa', p.id)}>
                      <span className="prog-ico"><Icon n="layers" /></span>
                      <div className="grow"><b>{p.name}</b><div className="muted small">{days.length} {days.length === 1 ? 'día' : 'días'}{p.active ? ` · activo · vuelta ${p.rota?.round || 1}` : today && !today.done && today.mode !== 'descanso' ? ` · Hoy: ${today.day.name}` : ''}</div></div>
                      <span className="muted"><Icon n="next" /></span>
                    </button>
                    {days.length > 0 && (
                      <div className="prog-days">
                        {days.map((t, i) => (
                          <button key={t.id} className={'prog-chip' + (today?.day.id === t.id && !today.done && today.mode !== 'descanso' ? ' on' : '')} onClick={() => go('rutinas', t.id)} title={t.weekday ? WEEKDAYS[t.weekday] : ''}>
                            <span className="muted">{t.weekday ? WD_SHORT[t.weekday] : i + 1}</span> {t.fav && <Icon n="star" />} {t.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : <p className="muted small">Agrupa varias rutinas, una por día (por ejemplo, una semana de 5 días), y la app te dirá cuál toca hoy.</p>}
          <h2>{programs.length ? 'Rutinas sueltas' : 'Tus rutinas'}</h2>
          <div className="list">{loose.map(card)}</div>
          {!loose.length && <p className="muted center">{templates.length ? 'Todas tus rutinas están en programas.' : 'Aún no tienes rutinas.'}</p>}
        </>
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

function RoutineCard({ t, m, last, prog, loc, root, nVar, onCopy, onFav, onTag }) {
  const info = [m.min ? `≈ ${m.min} min` : `${t.items.length} ejercicios`, m.muscles.map((x) => MUSCLES[x] || x).join(', ')].filter(Boolean).join(' · ')
  return (
    <div className={'item rut-card' + (t.fav ? ' fav' : '')}>
      <button className="link-row grow" onClick={() => go('rutinas', t.id)}>
        <b>{t.name}</b>
        <div className="muted small">{info || 'Vacía'}</div>
        <div className="muted small rut-meta">
          {m.kind && <span className={'kind k-' + m.kind}>{KINDS[m.kind]}</span>}
          <span><Icon n="history" /> {agoText(last)}</span>
          {prog && <span><Icon n="layers" /> {prog.name}{t.weekday ? ` · ${WD_SHORT[t.weekday]}` : ''}</span>}
          {loc && <span><Icon n="pin" /> {loc.name}</span>}
          {root && <span><Icon n="swap" /> variante de {root.name}</span>}
          {nVar > 0 && <span><Icon n="swap" /> {nVar === 1 ? '1 variante' : `${nVar} variantes`}</span>}
        </div>
        {(t.tags || []).length > 0 && <div className="rut-tags">{t.tags.map((x) => <span key={x} className="tag" role="button" onClick={(e) => { e.stopPropagation(); onTag(x) }}>{x}</span>)}</div>}
      </button>
      <div className="rut-acts">
        <button className={'icon fav-btn' + (t.fav ? ' on' : '')} onClick={onFav} aria-label={t.fav ? 'Quitar de favoritas' : 'Marcar como favorita'} aria-pressed={!!t.fav}><Icon n="star" /></button>
        {t.items.length > 0 && <button className="icon copy-btn" onClick={onCopy} aria-label="Duplicar o crear variante" title="Duplicar o crear variante"><Icon n="copy" /></button>}
      </div>
    </div>
  )
}
