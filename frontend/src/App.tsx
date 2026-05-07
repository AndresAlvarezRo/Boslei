import { useEffect, useMemo, useState } from 'react'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { ThemeProvider } from './theme/ThemeContext'
import { bosleiApi, type Workspace } from './api/boslei'
import Login from './pages/Login'
import Background from './components/Background'
import Sidebar from './components/Sidebar'
import TopBar from './components/TopBar'
import Dashboard from './pages/Dashboard'
import Projects from './pages/Projects'
import Board from './pages/Board'
import Calendar from './pages/Calendar'
import Sprints from './pages/Sprints'
import Templates from './pages/Templates'
import Integrations from './pages/Integrations'
import Settings from './pages/Settings'
import { authApi } from './auth/api'

export type Page = 'dashboard' | 'projects' | 'board' | 'calendar' | 'sprints' | 'templates' | 'integrations' | 'settings'

export interface AppState {
  page: Page
  setPage: (p: Page) => void
  workspaces: Workspace[]
  activeWorkspace: Workspace | null
  setActiveWorkspace: (w: Workspace) => void
  refreshWorkspaces: () => Promise<void>
  activeProjectId: number | null
  openProject: (projectId: number) => void
}

function Shell() {
  const { user, loading } = useAuth()
  const [page, setPage] = useState<Page>('dashboard')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null)
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null)
  const [booting, setBooting] = useState(true)

  const refreshWorkspaces = async () => {
    try {
      const { workspaces } = await bosleiApi.listWorkspaces()
      setWorkspaces(workspaces)
      setActiveWorkspaceId((prev) => {
        if (prev && workspaces.some(w => w.id === prev)) return prev
        return workspaces[0]?.id ?? null
      })
    } catch (err) {
      console.error('refreshWorkspaces failed', err)
    }
  }

  useEffect(() => {
    if (!user) { setBooting(false); return }
    ;(async () => {
      try {
        await authApi.bootstrap().catch(() => {})
        await refreshWorkspaces()
      } finally {
        setBooting(false)
      }
    })()
  }, [user])

  const activeWorkspace = useMemo(
    () => workspaces.find(w => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  )

  const appState: AppState = {
    page, setPage,
    workspaces,
    activeWorkspace,
    setActiveWorkspace: (w) => setActiveWorkspaceId(w.id),
    refreshWorkspaces,
    activeProjectId,
    openProject: (projectId) => { setActiveProjectId(projectId); setPage('board') },
  }

  if (loading || (user && booting)) {
    return (
      <div className="boslei-layout">
        <Background />
        <div className="boslei-boot">
          <div className="boslei-boot-mark">
            <span>B</span>
          </div>
          <div className="boslei-boot-label">Boslei</div>
        </div>
      </div>
    )
  }

  if (!user) return <Login />

  return (
    <div className="boslei-layout">
      <Background />
      <Sidebar state={appState} />
      <div className="boslei-main">
        <TopBar state={appState} />
        <div className="boslei-content">
          {page === 'dashboard'    && <Dashboard state={appState} />}
          {page === 'projects'     && <Projects state={appState} />}
          {page === 'board'        && <Board state={appState} />}
          {page === 'calendar'     && <Calendar state={appState} />}
          {page === 'sprints'      && <Sprints state={appState} />}
          {page === 'templates'    && <Templates state={appState} />}
          {page === 'integrations' && <Integrations />}
          {page === 'settings'     && <Settings state={appState} />}
        </div>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </AuthProvider>
  )
}
