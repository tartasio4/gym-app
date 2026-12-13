import { GoToday, PrefetchToday } from './views/Reminders'
import { QuickPage } from './views/QuickLog'
import { useEffect, useState } from 'react'
import { useStore } from './store'
import { go } from './nav'
import Icon from './components/Icon'
import Auth from './views/Auth'
import Home from './views/Home'
import Locations from './views/Locations'
import Library from './views/Library'
import Templates from './views/Templates'
import Session from './views/Session'
import History from './views/History'
import SessionLibrary from './views/SessionLibrary'
import AiBuilder from './views/AiBuilder'
import Import from './views/Import'
import Program, { PlannerHome } from './views/Program'
import { useWide } from './components/useWide'
import GymPlan from './views/GymPlan'
import Prepare from './views/Prepare'
import Settings from './views/Settings'
import Shopping from './views/Shopping'
import Recipes, { GoKitchen, RecipeView } from './views/Recipes'
import RecipeEditor from './views/RecipeEditor'
import RecipeAi from './views/RecipeAi'
import Menu from './views/Menu'

// Navegación por hash: #/vista/parametro
const parse = () => {
  const [, view = 'inicio', ...rest] = (location.hash || '#/inicio').split('/')
  return { view, param: rest.join('/') ? decodeURIComponent(rest.join('/')) : null }
}

const TABS = [
  ['inicio', 'Inicio', 'home'],
  ['rutinas', 'Rutinas', 'routines'],
  ['planificar', 'Planificar', 'calendar'],
  ['ejercicios', 'Ejercicios', 'exercises'],
  ['lugares', 'Lugares', 'places'],
  ['historial', 'Historial', 'history'],
  ['cocina', 'Cocina', 'utensils'],
]

// Vistas que marcan otra pestaña
const TAB_OF = { importar: 'planificar', ia: 'planificar', biblioteca: 'planificar', plano: 'lugares', compra: 'cocina', menu: 'cocina', recetas: 'cocina', receta: 'cocina', 'receta-editar': 'cocina', 'receta-ia': 'cocina' }

export default function App() {
  const { auth, active, online, pending } = useStore()
  const [route, setRoute] = useState(parse)
  const wide = useWide()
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
  else if (view === 'plano') page = <GymPlan param={param} />
  else if (view === 'preparar') page = <Prepare param={param} />
  else if (view === 'programa') page = <Program param={param} />
  else if (view === 'planificar') page = <PlannerHome />
  else if (view === 'hoy') page = <GoToday />
  else if (view === 'registro') page = <QuickPage />
  else if (view === 'ajustes') page = <Settings />
  else if (view === 'compra') page = <Shopping param={param} />
  else if (view === 'cocina') page = <GoKitchen />
  else if (view === 'recetas') page = <Recipes />
  else if (view === 'menu') page = <Menu param={param} />
  else if (view === 'receta') page = <RecipeView key={param} param={param} />
  else if (view === 'receta-editar') page = <RecipeEditor key={param} param={param} />
  else if (view === 'receta-ia') page = <RecipeAi param={param} />
  else if (view === 'importar') page = <Import key={param || ''} param={param} />
  else page = <Home />

  return (
    <div className={'app' + (inSession ? ' in-session' : '') + ((!online || (active && !inSession)) ? ' has-banner' : '')}>
      {!online && <div className="offline">Sin conexión · los cambios se guardan y se sincronizarán{pending.length ? ` (${pending.length})` : ''}</div>}
      {active && !inSession && (
        <button className="resume" onClick={() => go('sesion')}>
          <span className="pulse" /> Sesión en curso: <b>{active.name}</b> · Continuar <Icon n="next" />
        </button>
      )}
      <PrefetchToday />
      <main>{page}</main>
      {!inSession && !(view === 'compra' && param) && (
        <nav className="tabs">
          {TABS.map(([k, label, d]) => (
            <a key={k} href={'#/' + k} className={(k === 'planificar' ? 'wide-only ' : '') + ((({ ...TAB_OF, programa: wide ? 'planificar' : 'rutinas' }[view] || view) === k || (k === 'inicio' && !TAB_OF[view] && view !== 'programa' && !TABS.some((t) => t[0] === view))) ? 'on' : '')}>
              <Icon n={d} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
