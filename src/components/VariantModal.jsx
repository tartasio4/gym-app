import { useMemo, useState } from 'react'
import { useStore } from '../store'
import Icon from './Icon'
import { LocationSelect, Modal } from './ui'
import { adaptTo, copyOf, familyOf, rootId } from '../variants'

// Crea una variante de una rutina para otro lugar: cambia lo que no se puede hacer allí (plan B o un parecido)
export default function VariantModal({ tpl, initialLoc, onClose, onCreated }) {
  const { locations, templates, exMap, exercises, saveTemplate } = useStore()
  const root = templates.find((x) => x.id === rootId(tpl)) || tpl
  const [locId, setLocId] = useState(() => initialLoc || locations.find((l) => l.id !== tpl.location_id)?.id || locations[0]?.id || null)
  const loc = locations.find((l) => l.id === locId) || null
  const auto = (l) => `${root.name} · ${l ? l.name : 'B'}`
  const [name, setName] = useState(() => auto(loc))
  const [edited, setEdited] = useState(false)
  const r = useMemo(() => adaptTo(tpl.items || [], loc, exMap, exercises), [tpl, loc, exMap, exercises])
  const existing = tpl.id ? familyOf(tpl, templates).filter((x) => x.id !== tpl.id && x.location_id && x.location_id === locId) : []

  const pickLoc = (id) => { setLocId(id); if (!edited) setName(auto(locations.find((l) => l.id === id))) }
  const create = () => {
    const row = saveTemplate(copyOf(tpl, { name: name.trim() || auto(loc), location_id: locId, items: r.items, variant_of: rootId(tpl), fav: false }))
    onCreated(row)
  }

  return (
    <Modal title="Crear variante" onClose={onClose}>
      <div className="variant-modal">
        <p className="muted small">La misma rutina adaptada a otro lugar o a otro material (por ejemplo, con mancuernas para casa). Queda unida a «{root.name}» y puedes cambiarla después como cualquier rutina.</p>
        <label>Para<LocationSelect allowNone value={locId} onChange={pickLoc} /></label>
        <label>Nombre<input value={name} onChange={(e) => { setName(e.target.value); setEdited(true) }} /></label>
        {existing.length > 0 && <p className="small warn"><Icon n="info" /> Ya tienes «{existing[0].name}» para {loc?.name}.</p>}
        {loc && (
          <div className="variant-changes">
            {r.changes.length === 0 && r.missing.length === 0 && <p className="small"><Icon n="check" /> Todo se puede hacer en {loc.name}: la variante sale igual y la cambias a mano.</p>}
            {r.changes.length > 0 && <div className="lbl">{r.changes.length === 1 ? 'Cambia 1 ejercicio' : `Cambian ${r.changes.length} ejercicios`}</div>}
            {r.changes.map((c) => (
              <div key={c.from.id} className="variant-row small"><Icon n="swap" /> <span><b>{c.to.name}</b> en vez de {c.from.name}{c.planB ? ' (tu plan B)' : ''}</span></div>
            ))}
            {r.missing.length > 0 && <p className="small warn"><Icon n="warn" /> Sin sustituto en {loc.name}: {r.missing.map((e) => e.name).join(', ')}. {r.missing.length === 1 ? 'Se queda y lo cambias' : 'Se quedan y los cambias'} en el editor.</p>}
            {r.changes.length > 0 && <p className="muted small">El ejercicio de antes queda como plan B. Los pesos se dejan en blanco: con otro material no sirven.</p>}
          </div>
        )}
        <button className="btn primary block" disabled={!name.trim()} onClick={create}><Icon n="copy" /> Crear variante</button>
      </div>
    </Modal>
  )
}
