import { useStore } from '../store'
import Icon from '../components/Icon'
import { go } from '../nav'
import Reminders from './Reminders'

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

      <h2>Avisos</h2>
      <Reminders open />

      <h2>Más</h2>
      <div className="list">
        <button className="item" onClick={() => go('lugares')}><Icon n="places" /><div className="grow"><b>Lugares y material</b><div className="muted small">Gimnasios, material, plano, discos y qué llevar</div></div><Icon n="next" /></button>
        <button className="item" onClick={() => go('importar')}><Icon n="link" /><div className="grow"><b>Importar rutinas</b><div className="muted small">Desde un enlace, un texto o capturas</div></div><Icon n="next" /></button>
        <button className="item" onClick={() => go('biblioteca')}><Icon n="book" /><div className="grow"><b>Biblioteca de sesiones</b><div className="muted small">Programas y sesiones listas para usar</div></div><Icon n="next" /></button>
        <button className="item" onClick={() => go('historial')}><Icon n="chart" /><div className="grow"><b>Estadísticas e historial</b><div className="muted small">Sesiones, calendario, progreso y récords</div></div><Icon n="next" /></button>
      </div>
    </div>
  )
}
