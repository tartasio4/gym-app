// Planificador: panel de las piezas (izquierda en el ordenador). «Mis rutinas» (sueltas y días de otros programas)
// y «Crear» (IA, importar, biblioteca prediseñada, rutina en blanco). Se arrastran a las sesiones o se añaden con +.
import { useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { go } from '../nav'
import { Modal } from './ui'
import Cover, { tplCover } from './Cover'
import { MUSCLES } from '../data'
import { blockLabel, blockSummary, toBlocks } from '../blocks'
import { programDays } from '../programs'
import { tplMuscles } from '../tplmeta'
import { PROGRAMS, GOALS } from '../library'
import { nEj, tplMinutes } from '../views/Program'
import { itemAmount } from '../views/RoutineList'
import AiBuilder from '../views/AiBuilder'
import Import from '../views/Import'

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const ls = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* nada */ } },
}

export default function PlanSources({ progId, wide, start, clickGuard, onAdd, recent = [], onCreated, onEmpty }) {
  const { templates, programs, exMap } = useStore()
  const [tab, setTabState] = useState(() => ls.get('gym:planTab', 'mis'))
  const [tool, setTool] = useState(null) // 'ia' | 'importar' | 'biblioteca'
  const [q, setQ] = useState('')
  const [preview, setPreview] = useState(null) // { t, payload }
  const setTab = (t) => { setTabState(t); ls.set('gym:planTab', t); setTool(null) }
  const guard = clickGuard || ((f) => f)
  const created = (list) => { onCreated?.(list); setTab('mis') }

  const match = (t) => !q || norm([t.name, ...(t.tags || []), ...t.items.map((i) => exMap[i.exercise_id]?.name)].join(' ')).includes(norm(q))
  const recentT = recent.map((id) => templates.find((t) => t.id === id)).filter((t) => t && !t.archived && match(t))
  const loose = templates.filter((t) => !t.program_id && !t.archived && !recent.includes(t.id) && match(t))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name, 'es'))
  const others = programs.filter((p) => !p.archived && p.id !== progId).map((p) => ({ p, days: programDays(templates, p.id).filter(match) })).filter((x) => x.days.length)

  const row = (t, payload, key) => (
    <SrcRow key={key || t.id} t={t} wide={wide} onDown={wide && start ? (ev) => start(ev, payload, t.name) : undefined}
      onOpen={guard(() => setPreview({ t, payload }))} onAdd={onAdd ? guard(() => onAdd(payload)) : null} />
  )

  return (
    <div className="psrc">
      <div className="seg psrc-tabs">
        <button className={tab === 'mis' ? 'on' : ''} onClick={() => setTab('mis')}><Icon n="routines" /> Mis rutinas</button>
        <button className={tab === 'crear' ? 'on' : ''} onClick={() => setTab('crear')}><Icon n="plus" /> Crear</button>
      </div>

      {tab === 'mis' && (
        <div className="psrc-body">
          <div className="search"><Icon n="search" /><input placeholder="Buscar rutina, ejercicio…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {onAdd && <p className="muted small">{wide ? 'Arrastra una rutina a una sesión (o a «Nueva sesión»), o pulsa' : 'Pulsa'} <Icon n="plus" /> para elegir dónde va. Se copia: la original no cambia.</p>}
          {recentT.length > 0 && <><div className="lbl psrc-h"><Icon n="sparkles" /> Recién creadas</div><div className="lib-list">{recentT.map((t) => row(t, { kind: 'ptpl', id: t.id }))}</div></>}
          <div className="lbl psrc-h">Rutinas sueltas</div>
          <div className="lib-list">
            {loose.map((t) => row(t, { kind: 'ptpl', id: t.id }))}
            {!loose.length && <p className="muted small">{q ? 'Ninguna coincide.' : 'No tienes rutinas sueltas.'}</p>}
          </div>
          {others.length > 0 && <div className="lbl psrc-h">De tus programas</div>}
          {others.map(({ p, days }) => (
            <details key={p.id} className="psrc-prog" open={!!q}>
              <summary><Icon n="layers" /> {p.name} <span className="muted small">· {days.length}</span></summary>
              <div className="lib-list">{days.map((t) => row(t, { kind: 'ptpl', id: t.id }))}</div>
            </details>
          ))}
        </div>
      )}

      {tab === 'crear' && !tool && (
        <div className="psrc-body list">
          <button className="item" onClick={() => setTool('ia')}><Icon n="sparkles" /><div className="grow"><b>Con IA</b><div className="muted small">Dile qué quieres y diseña la rutina</div></div><Icon n="next" /></button>
          <button className="item" onClick={() => setTool('importar')}><Icon n="link" /><div className="grow"><b>Importar</b><div className="muted small">Desde un enlace, un texto o capturas</div></div><Icon n="next" /></button>
          <button className="item" onClick={() => setTool('biblioteca')}><Icon n="book" /><div className="grow"><b>Biblioteca de sesiones</b><div className="muted small">Sesiones prediseñadas{onAdd ? ': añádelas sin guardarlas antes' : ''}</div></div><Icon n="next" /></button>
          <button className="item" onClick={() => go('rutinas', 'nueva')}><Icon n="edit" /><div className="grow"><b>Rutina en blanco</b><div className="muted small">Abre el editor de rutinas</div></div><Icon n="next" /></button>
          {onEmpty && <button className="item" onClick={onEmpty}><Icon n="plus" /><div className="grow"><b>Sesión vacía en el programa</b><div className="muted small">Para rellenarla tú en el editor</div></div><Icon n="next" /></button>}
        </div>
      )}
      {tab === 'crear' && tool && (
        <div className="psrc-body">
          <button className="link small psrc-back" onClick={() => setTool(null)}><Icon n="back" /> Crear</button>
          {tool === 'ia' && <AiBuilder embed onCreated={created} />}
          {tool === 'importar' && <Import embed onCreated={created} />}
          {tool === 'biblioteca' && <LibPieces row={row} onAdd={onAdd} wide={wide} />}
        </div>
      )}

      {preview && <Preview t={preview.t} onClose={() => setPreview(null)} onAdd={onAdd ? () => { onAdd(preview.payload); setPreview(null) } : null} />}
    </div>
  )
}

function SrcRow({ t, onDown, onOpen, onAdd }) {
  const { exMap, pace } = useStore()
  const mus = tplMuscles(t, exMap, 2).map((m) => MUSCLES[m] || m).join(', ')
  return (
    <div className="lib-row src-row" onPointerDown={onDown}>
      <Cover c={tplCover(t, exMap)} size="thumb" />
      <button className="link-row grow" onClick={onOpen}>
        <b>{t.name}</b>
        <div className="muted small ellip">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min${mus ? ' · ' + mus : ''}` : 'Vacía'}</div>
      </button>
      {onAdd && <button className="icon add" onClick={onAdd} aria-label={'Añadir ' + t.name}><Icon n="plus" /></button>}
    </div>
  )
}

// Biblioteca prediseñada: cada sesión es una pieza que se puede soltar directamente
function LibPieces({ row }) {
  const [q, setQ] = useState('')
  const list = PROGRAMS.filter((p) => !q || norm(p.name + ' ' + p.sessions.map((s) => s.name).join(' ')).includes(norm(q)))
  return (
    <div className="col gap">
      <h1><Icon n="book" /> Biblioteca de sesiones</h1>
      <div className="search"><Icon n="search" /><input placeholder="Buscar (Fran, pierna, HIIT…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {list.map((p) => (
        <details key={p.id} className="psrc-prog" open={!!q}>
          <summary>{p.name} <span className="muted small">· {GOALS[p.goal]} · {p.sessions.length} sesiones</span></summary>
          <div className="lib-list">{p.sessions.map((s, i) => row({ name: s.name, items: s.items }, { kind: 'ptpl', lib: `${p.id}:${i}` }, p.id + i))}</div>
        </details>
      ))}
      {!list.length && <p className="muted small">Nada con esa búsqueda.</p>}
    </div>
  )
}

function Preview({ t, onClose, onAdd }) {
  const { exMap, pace } = useStore()
  const blocks = toBlocks(t.items)
  return (
    <Modal title={t.name} onClose={onClose}>
      <div className="col gap">
        <div className="muted small">{t.items.length ? `${nEj(t.items.length)} · ≈ ${tplMinutes(t, exMap, pace)} min` : 'Vacía'}</div>
        {blocks.map((b) => (
          <div key={b.id} className="side-block">
            <div className="side-bh"><b>{blockLabel(b)}</b>{blockSummary(b) ? <span className="muted small"> · {blockSummary(b)}</span> : ''}</div>
            {b.items.map((it, i) => { const ex = exMap[it.exercise_id]; return (
              <div key={i} className="side-ex"><span className="grow ellip">{ex?.name || it.exercise_id}</span><span className="muted small">{itemAmount(it, b, ex)}</span></div>
            ) })}
          </div>
        ))}
        <div className="row gap wrap">
          {t.id && <button className="btn grow" onClick={() => go('rutinas', t.id)}><Icon n="edit" /> Editar</button>}
          {onAdd && <button className="btn primary grow" onClick={onAdd}><Icon n="plus" /> Añadir al programa</button>}
        </div>
      </div>
    </Modal>
  )
}
