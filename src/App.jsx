import { useEffect, useState } from 'react'
import { useStore } from './store'
import { go } from './nav'
import Auth from './views/Auth'
import Home from './views/Home'
import Locations from './views/Locations'
import Library from './views/Library'
import Templates from './views/Templates'
import Session from './views/Session'
import History from './views/History'
import SessionLibrary from './views/SessionLibrary'
import AiBuilder from './views/AiBuilder'

// Navegación por hash: #/vista/parametro
const parse = () => {
  const [, view = 'inicio', ...rest] = (location.hash || '#/inicio').split('/')
  return { view, param: rest.join('/') ? decodeURIComponent(rest.join('/')) : null }
}

const TABS = [
  ['inicio', 'Inicio', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  ['rutinas', 'Rutinas', 'M4 6h16M4 12h16M4 18h10'],
  ['ejercicios', 'Ejercicios', 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12'],
  ['lugares', 'Lugares', 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  ['historial', 'Historial', 'M12 7v5l3 2M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9z'],
]

export default function App() {
  const { auth, active, online, pending } = useStore()
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const h = () => { setRoute(parse()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])

  if (auth === undefined) return <div className="empty-page muted">Cargando…</div>
  if (!auth) return <Auth />

  const { view, param } = route
  const inSession = view === 'sesion'
  let page
  if (inSession) page = <Session />
  else if (view === 'rutinas') page = <Templates param={param} />
  else if (view === 'biblioteca') page = <SessionLibrary param={param} />
  else if (view === 'ejercicios') page = <Library param={param} />
  else if (view === 'lugares') page = <Locations param={param} />
  else if (view === 'historial') page = <History param={param} />
  else if (view === 'ia') page = <AiBuilder />
  else page = <Home />

  return (
    <div className={'app' + (inSession ? ' in-session' : '') + ((!online || (active && !inSession)) ? ' has-banner' : '')}>
      {!online && <div className="offline">Sin conexión · los cambios se guardan y se sincronizarán{pending.length ? ` (${pending.length})` : ''}</div>}
      {active && !inSession && (
        <button className="resume" onClick={() => go('sesion')}>
          <span className="pulse" /> Sesión en curso: <b>{active.name}</b> · Continuar →
        </button>
      )}
      <main>{page}</main>
      {!inSession && (
        <nav className="tabs">
          {TABS.map(([k, label, d]) => (
            <a key={k} href={'#/' + k} className={view === k || (k === 'inicio' && !TABS.some((t) => t[0] === view)) ? 'on' : ''}>
              <svg viewBox="0 0 24 24"><path d={d} /></svg>
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
