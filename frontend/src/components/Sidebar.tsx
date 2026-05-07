import { useAuth } from '../auth/AuthContext'
import type { AppState, Page } from '../App'

function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    dashboard: (<><path d="M3 12l9-9 9 9" /><path d="M5 10v10h14V10" /></>),
    projects:  (<><rect x="3" y="4" width="7" height="7" rx="1.5" /><rect x="14" y="4" width="7" height="7" rx="1.5" /><rect x="3" y="15" width="7" height="5" rx="1.5" /><rect x="14" y="15" width="7" height="5" rx="1.5" /></>),
    board:     (<><rect x="3" y="4" width="4" height="16" rx="1" /><rect x="10" y="4" width="4" height="11" rx="1" /><rect x="17" y="4" width="4" height="7" rx="1" /></>),
    calendar:  (<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18" /><path d="M8 3v4M16 3v4" /></>),
    sprints:   (<><path d="M4 4l6 6-6 6" /><path d="M12 4h8M12 20h8M14 12h6" /></>),
    templates: (<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h6M8 16h4" /></>),
    integrations: (<><path d="M8 3v4M16 3v4" /><rect x="4" y="7" width="16" height="13" rx="2" /><path d="M12 12h.01" /></>),
    settings:  (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9 1.65 1.65 0 0 0 4.27 7.18l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>),
    logout:    (<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>),
    portal:    (<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>),
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  )
}

const NAV: Array<{ id: Page; label: string; icon: string }> = [
  { id: 'dashboard',    label: 'Inicio',        icon: 'dashboard' },
  { id: 'projects',     label: 'Proyectos',     icon: 'projects' },
  { id: 'board',        label: 'Tablero',       icon: 'board' },
  { id: 'calendar',     label: 'Calendario',    icon: 'calendar' },
  { id: 'sprints',      label: 'Sprints',       icon: 'sprints' },
  { id: 'templates',    label: 'Plantillas',    icon: 'templates' },
  { id: 'integrations', label: 'Integraciones', icon: 'integrations' },
  { id: 'settings',     label: 'Ajustes',       icon: 'settings' },
]

export default function Sidebar({ state }: { state: AppState }) {
  const { user, logout } = useAuth()
  const initial = user?.username?.[0]?.toUpperCase() ?? '?'
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost'

  return (
    <nav className="boslei-sidebar">
      <div className="boslei-sidebar-logo">
        <span>B</span>
      </div>

      <div className="boslei-sidebar-nav">
        {NAV.map(({ id, label, icon }) => (
          <button
            key={id}
            className={`boslei-sidebar-item${state.page === id ? ' active' : ''}`}
            onClick={() => state.setPage(id)}
            title={label}
          >
            <span className="boslei-sidebar-pip" />
            <Icon name={icon} />
            <span className="boslei-sidebar-tooltip">{label}</span>
          </button>
        ))}
      </div>

      <div className="boslei-sidebar-foot">
        <a
          className="boslei-sidebar-item"
          href={`http://${host}`}
          title="Centro-Hogar"
        >
          <Icon name="portal" />
          <span className="boslei-sidebar-tooltip">Centro-Hogar</span>
        </a>
        <button className="boslei-sidebar-item boslei-sidebar-user" title={user?.username ?? ''}>
          <span className="boslei-sidebar-avatar">{initial}</span>
          <span className="boslei-sidebar-tooltip">{user?.username}</span>
        </button>
        <button className="boslei-sidebar-item" onClick={logout} title="Cerrar sesión">
          <Icon name="logout" />
          <span className="boslei-sidebar-tooltip">Salir</span>
        </button>
        <span className="boslei-sidebar-version">v1</span>
      </div>
    </nav>
  )
}
