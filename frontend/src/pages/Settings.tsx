import { useState } from 'react'
import { bosleiApi, type Workspace } from '../api/boslei'
import type { AppState } from '../App'
import { useAuth } from '../auth/AuthContext'
import { useThemeState } from '../theme/ThemeContext'

const ICONS  = ['🎯','📦','🚀','📋','📣','🏡','🧩','🧠','🏷️','🗓️','💡','⚙️']
const COLORS = ['#34d399','#0ea5e9','#a78bfa','#f472b6','#f59e0b','#22c55e','#ef4444','#64748b']

export default function Settings({ state }: { state: AppState }) {
  const { user, logout } = useAuth()
  const ws = state.activeWorkspace
  const [name, setName] = useState(ws?.name ?? '')
  const [desc, setDesc] = useState(ws?.description ?? '')
  const [color, setColor] = useState(ws?.color ?? '#34d399')
  const [icon, setIcon] = useState(ws?.icon ?? '🎯')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const save = async () => {
    if (!ws) return
    setBusy(true)
    try {
      const { workspace } = await bosleiApi.updateWorkspace(ws.id, {
        name, description: desc || null, color, icon,
      } as Partial<Workspace>)
      await state.refreshWorkspaces()
      state.setActiveWorkspace(workspace)
      setNote('Workspace actualizado.')
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Error')
    } finally { setBusy(false) }
  }

  const remove = async () => {
    if (!ws) return
    if (!confirm(`Eliminar workspace "${ws.name}" y todos sus proyectos?`)) return
    try {
      await bosleiApi.deleteWorkspace(ws.id)
      await state.refreshWorkspaces()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  return (
    <div className="boslei-page">
      <div className="boslei-page-head">
        <div>
          <h1 className="boslei-page-title">Ajustes</h1>
          <p className="boslei-page-sub">Cuenta y workspace activo.</p>
        </div>
      </div>

      <div className="boslei-panel">
        <div className="boslei-panel-head"><h3>Cuenta</h3></div>
        <div className="boslei-form-grid">
          <div>
            <label className="boslei-label">Usuario</label>
            <input className="boslei-input" value={user?.username || ''} readOnly />
          </div>
          <div>
            <label className="boslei-label">Email</label>
            <input className="boslei-input" value={user?.email || ''} readOnly />
          </div>
          <div>
            <label className="boslei-label">User code</label>
            <input className="boslei-input" value={user?.userCode || ''} readOnly />
          </div>
          <div>
            <label className="boslei-label">Miembro desde</label>
            <input className="boslei-input" value={user?.createdAt ? new Date(user.createdAt).toLocaleDateString('es-AR') : ''} readOnly />
          </div>
        </div>
        <div className="boslei-modal-actions" style={{ justifyContent: 'flex-end' }}>
          <button className="boslei-btn-ghost" onClick={logout}>Cerrar sesión</button>
        </div>
      </div>

      {ws && (
        <div className="boslei-panel">
          <div className="boslei-panel-head"><h3>Workspace activo</h3></div>
          <label className="boslei-label">Nombre</label>
          <input className="boslei-input" value={name} onChange={e => setName(e.target.value)} />
          <label className="boslei-label">Descripción</label>
          <input className="boslei-input" value={desc || ''} onChange={e => setDesc(e.target.value)} />
          <label className="boslei-label">Icono</label>
          <div className="boslei-picker-row">
            {ICONS.map(i => <button key={i} className={`boslei-picker-icon${icon === i ? ' active' : ''}`} onClick={() => setIcon(i)}>{i}</button>)}
          </div>
          <label className="boslei-label">Color</label>
          <div className="boslei-picker-row">
            {COLORS.map(c => <button key={c} className={`boslei-picker-color${color === c ? ' active' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />)}
          </div>
          {note && <p className="boslei-hint-text">{note}</p>}
          <div className="boslei-modal-actions">
            <button className="boslei-btn-ghost" onClick={remove}>Eliminar workspace</button>
            <button className="boslei-btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </div>
      )}

      <ThemePanel />

      <div className="boslei-panel">
        <div className="boslei-panel-head"><h3>Sobre Boslei</h3></div>
        <p className="boslei-hint-text">
          Boslei es la herramienta de planificación del ecosistema Centro-Hogar. Funciona como conector
          hacia Notion, Trello, Jira, Monday, Linear, GitHub y Asana, o como herramienta nativa completa
          (proyectos, sprints, calendario, plantillas) almacenada en la misma base que el resto del portal.
        </p>
      </div>
    </div>
  )
}

function ThemePanel() {
  const { catalog, current, preferences, loading, setAppTheme, clearAppTheme } = useThemeState()
  const [busy, setBusy] = useState(false)
  const hasOverride = !!preferences['boslei']

  const pick = async (slug: string) => {
    setBusy(true)
    try { await setAppTheme(slug) } finally { setBusy(false) }
  }
  const inherit = async () => {
    setBusy(true)
    try { await clearAppTheme() } finally { setBusy(false) }
  }

  return (
    <div className="boslei-panel">
      <div className="boslei-panel-head"><h3>Apariencia</h3></div>
      <p className="boslei-hint-text">
        Elegí un tema para Boslei. Si seleccionás <em>Heredar</em>, Boslei usa el tema base que tengas en Centro-Hogar.
      </p>
      <div className="boslei-theme-grid">
        <button
          className={`boslei-theme-card${!hasOverride ? ' is-active' : ''}`}
          onClick={inherit}
          disabled={busy || loading}
        >
          <div className="boslei-theme-swatch" style={{ background: 'linear-gradient(135deg, #34d399 0%, #0ea5e9 100%)' }} />
          <div className="boslei-theme-name">Heredar</div>
          <div className="boslei-theme-mode">Centro-Hogar</div>
        </button>
        {catalog.map((t) => {
          const isActive = hasOverride && current?.slug === t.slug
          return (
            <button
              key={t.slug}
              className={`boslei-theme-card${isActive ? ' is-active' : ''}`}
              onClick={() => pick(t.slug)}
              disabled={busy || loading}
            >
              <div className="boslei-theme-swatch">
                <span style={{ background: t.palette.accent1 }} />
                <span style={{ background: t.palette.accent2 }} />
                <span style={{ background: t.palette.accent3 }} />
              </div>
              <div className="boslei-theme-name">{t.name}</div>
              <div className="boslei-theme-mode">{t.isDark ? 'Oscuro' : 'Claro'}</div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
