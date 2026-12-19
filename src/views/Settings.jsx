import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import Reminders from './Reminders'
import { AlertToggles } from '../components/timer'
import { deckPrefs, saveDeckPrefs } from '../deckprefs'
import { useEffect, useState } from 'react'
import { cachedCount, canCache, prefetch, routineImages } from '../offline'
import { SHOW_WEEK, showWeekOn } from './Home'
import { ActiveModal } from '../components/Queue'

// Ajustes: cuenta (y «Salir»), recordatorios y atajos que no hace falta tener en Inicio
export default function Settings() {
  const { auth, online, pending, signOut } = useStore()
  return (
    <div className="page settings-page">
      <header className="top"><button className="link" onClick={() => go('inicio')}><Icon n="back" /> Inicio</button></header>
      <h1><Icon n="settings" /> Ajustes</h1>

      <h2>Cuenta</h2>
      <div className="card row gap set-account">
        <span className="set-ico"><Icon n="user" /></span>
        <div className="grow">
          <b className="ellip">{auth?.user?.email}</b>
          <div className="muted small">{!online ? 'Sin conexión' : pending.length ? `${pending.length} cambio${pending.length === 1 ? '' : 's'} por sincronizar` : 'Todo sincronizado'}</div>
        </div>
        <button className="btn danger small" onClick={() => confirm('¿Cerrar sesión?') && signOut()}>Salir</button>
      </div>

      <h2>Inicio</h2>
      <HomeOptions />

      <h2>Sesión</h2>
      <DeckOptions />

      <h2>Avisos</h2>
      <Reminders open />
      <div className="card col gap set-alerts">
        <b>Al acabar el descanso</b>
        <AlertToggles />
      </div>

      <h2>Accesos directos</h2>
      <Shortcuts />

      <h2>Sin conexión</h2>
      <OfflineCard />

      <h2>Más</h2>
      <div className="list">
        <button className="item" onClick={() => go('lugares')}><Icon n="places" /><div className="grow"><b>Lugares y material</b><div className="muted small">Gimnasios, material, plano, discos y qué llevar</div></div><Icon n="next" /></button>
        <button className="item" onClick={() => go('planificar')}><Icon n="calendar" /><div className="grow"><b>Planificar</b><div className="muted small">Programas, y crear o importar rutinas (IA, enlaces, biblioteca)</div></div><Icon n="next" /></button>
        <button className="item" onClick={() => go('historial')}><Icon n="chart" /><div className="grow"><b>Estadísticas e historial</b><div className="muted small">Sesiones, calendario, progreso y récords</div></div><Icon n="next" /></button>
      </div>
    </div>
  )
}

const SHORTCUTS = [['hoy', 'play', 'Empezar la de hoy', 'Prepara la rutina que te toca (o sigue la sesión en marcha)'], ['registro', 'bolt', 'Registro rápido', 'Apunta flexiones, burpees… sin abrir una sesión']]

function Shortcuts() {
  const [copied, setCopied] = useState(null)
  const url = (h) => `${location.origin}/#/${h}`
  const copy = async (h) => { try { await navigator.clipboard.writeText(url(h)); setCopied(h); setTimeout(() => setCopied(null), 2000) } catch { prompt('Copia el enlace:', url(h)) } }
  return (
    <div className="card col gap set-short">
      <p className="small">Con la app instalada, mantén pulsado su icono (en Android) o haz clic derecho (en el ordenador) y salen estos dos atajos.</p>
      {SHORTCUTS.map(([h, ic, name, desc]) => (
        <div key={h} className="row gap">
          <span className="set-ico"><Icon n={ic} /></span>
          <div className="grow"><b>{name}</b><div className="muted small">{desc}</div></div>
          <button className="btn small" onClick={() => copy(h)}><Icon n={copied === h ? 'check' : 'copy'} /> {copied === h ? 'Copiado' : 'Enlace'}</button>
        </div>
      ))}
      <p className="muted small">En iPhone, Safari no muestra atajos en el icono. Puedes crearlos con la app Atajos (acción «Abrir URL» con el enlace copiado) y ponerlos en la pantalla de inicio o en un widget; se abren en Safari, no en la app instalada.</p>
    </div>
  )
}

// Fotos de los ejercicios guardadas en el móvil (las fichas ya lo están con el catálogo)
function OfflineCard() {
  const { templates, exMap, machines, online } = useStore()
  const urls = [...new Set(templates.flatMap((t) => routineImages(t, exMap, machines)))]
  const key = urls.join('|')
  const [have, setHave] = useState(null)
  const [busy, setBusy] = useState(null) // { done, total }
  useEffect(() => { let off = false; cachedCount(urls).then((n) => !off && setHave(n)); return () => { off = true } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!canCache()) return <div className="card small muted">Este navegador no permite guardar fotos para usarlas sin conexión.</div>
  const run = async () => {
    setBusy({ done: 0, total: urls.length })
    await prefetch(urls, (done, total) => setBusy({ done, total }))
    setHave(await cachedCount(urls)); setBusy(null)
  }
  const all = have !== null && have >= urls.length
  return (
    <div className="card col gap set-offline">
      <p className="small">La app abre y guarda las sesiones sin cobertura, y lo sincroniza al volver. Las fichas de los ejercicios ya están en el móvil; las fotos de la rutina de hoy se descargan solas al abrir la app con conexión.</p>
      {urls.length > 0 && have !== null && (
        <p className={'small' + (all ? ' ok' : '')}><Icon n={all ? 'check' : 'info'} /> Fotos de tus rutinas guardadas: {have} de {urls.length}.</p>
      )}
      {busy ? <p className="small"><Icon n="refresh" /> Descargando… {busy.done} de {busy.total}</p>
        : !all && urls.length > 0 && <button className="btn small" disabled={!online} onClick={run}><Icon n="down" /> Descargar las fotos de todas mis rutinas</button>}
      {!online && !all && <p className="muted small">Ahora no hay conexión: podrás descargarlas cuando vuelva.</p>}
    </div>
  )
}

// Qué sale en Inicio: programas activos (la cola) y, si se quiere, el planificador «Tu semana»
function HomeOptions() {
  const { programs, templates, locations, defaultLocation, setDefaultLocation } = useStore()
  const [week, setWeek] = useState(showWeekOn)
  const [open, setOpen] = useState(false)
  const n = programs.filter((p) => p.active).length + templates.filter((t) => t.active && !t.program_id).length
  const toggle = (on) => { setWeek(on); try { localStorage.setItem(SHOW_WEEK, on ? '1' : '0') } catch { /* lleno */ } }
  return (
    <div className="card col gap">
      <div className="row gap set-account">
        <span className="set-ico"><Icon n="layers" /></span>
        <div className="grow"><b>Qué estás entrenando</b><div className="muted small">{n ? `${n} programa${n === 1 ? '' : 's'} o rutina${n === 1 ? '' : 's'} activo${n === 1 ? '' : 's'}` : 'Nada activo todavía'}</div></div>
        <button className="btn small" onClick={() => setOpen(true)}>Cambiar</button>
      </div>
      {locations.length > 0 && (
        <label>Lugar por defecto <span className="muted small">(se elige siempre, salvo el día que lo cambies en Inicio)</span>
          <select value={defaultLocation || ''} onChange={(e) => setDefaultLocation(e.target.value || null)}>
            <option value="">Ninguno: el último que usaste</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
      )}
      <label className="check"><input type="checkbox" checked={week} onChange={(e) => toggle(e.target.checked)} /> Mostrar «Tu semana» en Inicio (planificar por días)</label>
      {open && <ActiveModal onClose={() => setOpen(false)} />}
    </div>
  )
}

function DeckOptions() {
  const [p, setP] = useState(deckPrefs)
  const set = (k, v) => { const n = { ...p, [k]: v }; setP(n); saveDeckPrefs(n) }
  return (
    <div className="card col gap">
      <label className="check"><input type="checkbox" checked={p.on} onChange={(e) => set('on', e.target.checked)} /> Sesión en tarjetas (una serie o un descanso por pantalla, se avanza deslizando)</label>
      <label className="check"><input type="checkbox" checked={p.auto} onChange={(e) => set('auto', e.target.checked)} /> Series de tiempo: empezar la cuenta atrás solas</label>
    </div>
  )
}
