import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { AppState } from '../App'
import { bosleiApi } from '../api/boslei'

const ICONS = ['🎯','📦','🚀','📋','📣','🏡','🧩','🧠','🏷️','🗓️','💡','⚙️','🔥','🌱']
const COLORS = ['#34d399','#0ea5e9','#a78bfa','#f472b6','#f59e0b','#22c55e','#ef4444','#64748b']

export default function TopBar({ state }: { state: AppState }) {
  const [wsPickerOpen, setWsPickerOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [color, setColor] = useState('#34d399')
  const [icon, setIcon] = useState('🎯')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pageLabels: Record<string, string> = {
    dashboard: 'Inicio',
    projects: 'Proyectos',
    board: 'Tablero',
    calendar: 'Calendario',
    sprints: 'Sprints',
    templates: 'Plantillas',
    integrations: 'Integraciones',
    settings: 'Ajustes',
  }

  const create = async () => {
    if (!name.trim()) { setError('Ponele un nombre'); return }
    try {
      setBusy(true); setError(null)
      const { workspace } = await bosleiApi.createWorkspace({
        name: name.trim(), description: desc || undefined, color, icon,
      })
      await state.refreshWorkspaces()
      state.setActiveWorkspace(workspace)
      setCreateOpen(false); setName(''); setDesc('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="boslei-topbar">
      <div className="boslei-topbar-left">
        <div className="boslei-topbar-crumb">
          <span className="boslei-topbar-crumb-page">{pageLabels[state.page]}</span>
        </div>
      </div>

      <div className="boslei-topbar-right">
        <button
          className="boslei-ws-picker"
          onClick={() => setWsPickerOpen(v => !v)}
        >
          <span className="boslei-ws-icon" style={{ background: state.activeWorkspace?.color ?? '#34d399' }}>
            {state.activeWorkspace?.icon ?? '🎯'}
          </span>
          <span className="boslei-ws-name">
            {state.activeWorkspace?.name ?? 'Sin workspace'}
          </span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <AnimatePresence>
          {wsPickerOpen && (
            <motion.div
              className="boslei-ws-menu"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
            >
              <div className="boslei-ws-menu-label">Tus workspaces</div>
              {state.workspaces.map(w => (
                <button
                  key={w.id}
                  className={`boslei-ws-menu-item${w.id === state.activeWorkspace?.id ? ' active' : ''}`}
                  onClick={() => { state.setActiveWorkspace(w); setWsPickerOpen(false) }}
                >
                  <span className="boslei-ws-icon" style={{ background: w.color }}>{w.icon}</span>
                  <span className="boslei-ws-item-name">{w.name}</span>
                  <span className="boslei-ws-item-count">{w.project_count ?? 0}</span>
                </button>
              ))}
              <button
                className="boslei-ws-menu-create"
                onClick={() => { setCreateOpen(true); setWsPickerOpen(false) }}
              >
                <span>+</span> Nuevo workspace
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {createOpen && (
          <motion.div
            className="boslei-modal-backdrop"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setCreateOpen(false)}
          >
            <motion.div
              className="boslei-modal"
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
              onClick={e => e.stopPropagation()}
            >
              <h2 className="boslei-modal-title">Nuevo workspace</h2>
              <p className="boslei-modal-sub">Un espacio para agrupar proyectos relacionados.</p>
              <label className="boslei-label">Nombre</label>
              <input className="boslei-input" value={name} onChange={e => setName(e.target.value)} placeholder="p. ej. Trabajo" autoFocus />
              <label className="boslei-label">Descripción</label>
              <input className="boslei-input" value={desc} onChange={e => setDesc(e.target.value)} placeholder="Opcional" />
              <label className="boslei-label">Icono</label>
              <div className="boslei-picker-row">
                {ICONS.map(i => (
                  <button key={i} className={`boslei-picker-icon${icon === i ? ' active' : ''}`} onClick={() => setIcon(i)}>{i}</button>
                ))}
              </div>
              <label className="boslei-label">Color</label>
              <div className="boslei-picker-row">
                {COLORS.map(c => (
                  <button
                    key={c}
                    className={`boslei-picker-color${color === c ? ' active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                    aria-label={c}
                  />
                ))}
              </div>
              {error && <p className="boslei-error-text">{error}</p>}
              <div className="boslei-modal-actions">
                <button className="boslei-btn-ghost" onClick={() => setCreateOpen(false)}>Cancelar</button>
                <button className="boslei-btn-primary" onClick={create} disabled={busy}>
                  {busy ? 'Creando…' : 'Crear workspace'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
