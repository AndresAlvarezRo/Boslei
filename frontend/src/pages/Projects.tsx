import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type Project, type Template, type ProjectSource, type Methodology, type Integration } from '../api/boslei'
import type { AppState } from '../App'

const ICONS  = ['📦','🚀','📋','🧩','🏗️','🎯','📣','🏡','🧠','🐞','🏷️','🌱','🔥','💡','📊']
const COLORS = ['#34d399','#0ea5e9','#a78bfa','#f472b6','#f59e0b','#22c55e','#ef4444','#64748b']

type TabId = 'native' | 'external'

interface ProviderOption {
  id: ProjectSource
  name: string
  icon: string
  description: string
  native?: boolean
}
const EXTERNALS: ProviderOption[] = [
  { id: 'notion',  name: 'Notion',   icon: '📓', description: 'Base de datos sincronizada.' },
  { id: 'trello',  name: 'Trello',   icon: '📋', description: 'Importar un board completo.' },
  { id: 'jira',    name: 'Jira',     icon: '🧩', description: 'Issues, sprints y epics.' },
  { id: 'monday',  name: 'Monday',   icon: '🗓️', description: 'Boards de Monday.com.' },
  { id: 'github',  name: 'GitHub',   icon: '🐙', description: 'Projects v2 + issues.' },
  { id: 'linear',  name: 'Linear',   icon: '📐', description: 'Issues + cycles.' },
  { id: 'asana',   name: 'Asana',    icon: '🅰️', description: 'Projects + tasks.' },
]

export default function Projects({ state }: { state: AppState }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [query, setQuery] = useState('')

  // new project form
  const [tab, setTab] = useState<TabId>('native')
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [icon, setIcon] = useState('📦')
  const [color, setColor] = useState('#34d399')
  const [methodology, setMethodology] = useState<Methodology>('kanban')
  const [templateId, setTemplateId] = useState<number | null>(null)
  const [provider, setProvider] = useState<ProjectSource>('notion')
  const [sourceRef, setSourceRef] = useState('')
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [integrationId, setIntegrationId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load integrations once the modal is opened so we can offer a picker
  useEffect(() => {
    if (modalOpen) bosleiApi.listIntegrations().then(d => setIntegrations(d.integrations))
  }, [modalOpen])

  // When the chosen provider changes, default to the first matching integration
  useEffect(() => {
    if (tab !== 'external') { setIntegrationId(null); return }
    const match = integrations.find(i => i.provider === provider)
    setIntegrationId(match ? match.id : null)
  }, [provider, integrations, tab])

  const matchingIntegrations = integrations.filter(i => i.provider === provider)

  const refresh = async () => {
    if (!state.activeWorkspace) return
    setLoading(true)
    try {
      const { projects } = await bosleiApi.listProjects(state.activeWorkspace.id)
      setProjects(projects)
    } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [state.activeWorkspace?.id])
  useEffect(() => { bosleiApi.listTemplates().then(d => setTemplates(d.templates)) }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return projects
    return projects.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      p.key.toLowerCase().includes(q)
    )
  }, [query, projects])

  const resetForm = () => {
    setTab('native'); setName(''); setDesc(''); setIcon('📦'); setColor('#34d399');
    setMethodology('kanban'); setTemplateId(null); setProvider('notion'); setSourceRef('');
    setIntegrationId(null); setError(null);
  }

  const create = async () => {
    if (!name.trim()) { setError('Necesita un nombre'); return }
    if (!state.activeWorkspace) { setError('Elegí un workspace'); return }
    try {
      setBusy(true); setError(null)
      const body: Parameters<typeof bosleiApi.createProject>[0] = {
        workspaceId: state.activeWorkspace.id,
        name: name.trim(),
        description: desc || undefined,
        color, icon,
        source: tab === 'native' ? 'native' : provider,
        sourceRef: tab === 'external' ? sourceRef || undefined : undefined,
        integrationId: tab === 'external' ? integrationId : null,
        methodology,
        templateId: tab === 'native' ? templateId : null,
      }
      const { project } = await bosleiApi.createProject(body)
      setModalOpen(false)
      resetForm()
      await refresh()
      state.openProject(project.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear')
    } finally { setBusy(false) }
  }

  const deleteProject = async (p: Project) => {
    if (!confirm(`¿Borrar el proyecto ${p.name}? Esta acción no se puede deshacer.`)) return
    try {
      await bosleiApi.deleteProject(p.id)
      await refresh()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo borrar')
    }
  }

  const sourceLabel = (s: ProjectSource) => s === 'native' ? 'Native' : s.charAt(0).toUpperCase() + s.slice(1)

  return (
    <div className="boslei-page">
      <div className="boslei-page-head">
        <div>
          <h1 className="boslei-page-title">Proyectos</h1>
          <p className="boslei-page-sub">
            {state.activeWorkspace ? `Workspace: ${state.activeWorkspace.name}` : 'Seleccioná un workspace'}
          </p>
        </div>
        <div className="boslei-page-actions">
          <div className="boslei-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
            <input placeholder="Buscar proyectos…" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <button className="boslei-btn-primary" onClick={() => setModalOpen(true)}>+ Nuevo proyecto</button>
        </div>
      </div>

      {loading && <div className="boslei-loading">Cargando proyectos…</div>}

      {!loading && filtered.length === 0 && (
        <div className="boslei-empty">
          <div className="boslei-empty-icon">📦</div>
          <h3>No hay proyectos todavía</h3>
          <p>Creá tu primer proyecto nativo o conectá Notion, Trello, Jira o Monday.</p>
          <button className="boslei-btn-primary" onClick={() => setModalOpen(true)}>Crear proyecto</button>
        </div>
      )}

      <div className="boslei-project-grid">
        {filtered.map((p, i) => {
          const done = Number(p.done_count ?? 0)
          const total = Number(p.ticket_count ?? 0)
          const pct = total > 0 ? Math.round((done / total) * 100) : 0
          return (
            <motion.div
              key={p.id}
              className="boslei-project-card"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 * i }}
              style={{ '--proj-color': p.color } as React.CSSProperties}
              onClick={() => state.openProject(p.id)}
            >
              <div className="boslei-project-head">
                <div className="boslei-project-icon" style={{ background: p.color }}>{p.icon}</div>
                <div className="boslei-project-meta">
                  <div className="boslei-project-name">{p.name}</div>
                  <div className="boslei-project-key">{p.key} · {sourceLabel(p.source)} · {p.methodology}</div>
                </div>
                <button
                  className="boslei-icon-btn"
                  onClick={(e) => { e.stopPropagation(); deleteProject(p) }}
                  title="Eliminar"
                >🗑</button>
              </div>
              <p className="boslei-project-desc">{p.description || '—'}</p>
              <div className="boslei-project-stats">
                <span>{total} tickets</span>
                <span>{done} hechos</span>
                {Number(p.active_sprints ?? 0) > 0 && <span>{p.active_sprints} sprint activo</span>}
              </div>
              <div className="boslei-progress-bar small">
                <div className="boslei-progress-fill" style={{ width: `${pct}%`, background: p.color }} />
              </div>
            </motion.div>
          )
        })}
      </div>

      <AnimatePresence>
        {modalOpen && (
          <motion.div
            className="boslei-modal-backdrop"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              className="boslei-modal boslei-modal-wide"
              initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }}
              onClick={e => e.stopPropagation()}
            >
              <h2 className="boslei-modal-title">Nuevo proyecto</h2>
              <p className="boslei-modal-sub">
                Native corre en Boslei. Con External, Boslei actúa como conector hacia otras herramientas.
              </p>

              <div className="boslei-tabs">
                <button className={`boslei-tab${tab === 'native' ? ' active' : ''}`} onClick={() => setTab('native')}>
                  ⚡ Nativo
                </button>
                <button className={`boslei-tab${tab === 'external' ? ' active' : ''}`} onClick={() => setTab('external')}>
                  🔌 Conector
                </button>
              </div>

              <div className="boslei-form-grid">
                <div>
                  <label className="boslei-label">Nombre</label>
                  <input className="boslei-input" value={name} onChange={e => setName(e.target.value)} placeholder="p. ej. Relanzamiento web" autoFocus />
                </div>
                <div>
                  <label className="boslei-label">Descripción</label>
                  <input className="boslei-input" value={desc} onChange={e => setDesc(e.target.value)} placeholder="Opcional" />
                </div>
              </div>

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

              {tab === 'native' && (
                <>
                  <label className="boslei-label">Metodología</label>
                  <div className="boslei-chip-row">
                    {(['kanban','scrum','timeline','none'] as Methodology[]).map(m => (
                      <button key={m} className={`boslei-chip${methodology === m ? ' active' : ''}`} onClick={() => setMethodology(m)}>{m}</button>
                    ))}
                  </div>

                  <label className="boslei-label">Plantilla (opcional)</label>
                  <div className="boslei-tpl-grid">
                    <button className={`boslei-tpl-card${templateId === null ? ' active' : ''}`} onClick={() => setTemplateId(null)}>
                      <div className="boslei-tpl-icon">📄</div>
                      <div className="boslei-tpl-name">En blanco</div>
                      <div className="boslei-tpl-desc">Board simple To-do · En curso · Hecho.</div>
                    </button>
                    {templates.map(t => (
                      <button
                        key={t.id}
                        className={`boslei-tpl-card${templateId === t.id ? ' active' : ''}`}
                        onClick={() => setTemplateId(t.id)}
                        style={{ '--tpl-color': t.color } as React.CSSProperties}
                      >
                        <div className="boslei-tpl-icon">{t.icon}</div>
                        <div className="boslei-tpl-name">{t.name}</div>
                        <div className="boslei-tpl-desc">{t.description}</div>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {tab === 'external' && (
                <>
                  <label className="boslei-label">Proveedor</label>
                  <div className="boslei-provider-grid">
                    {EXTERNALS.map(e => (
                      <button key={e.id} className={`boslei-provider-card${provider === e.id ? ' active' : ''}`} onClick={() => setProvider(e.id)}>
                        <div className="boslei-provider-icon">{e.icon}</div>
                        <div className="boslei-provider-name">{e.name}</div>
                        <div className="boslei-provider-desc">{e.description}</div>
                      </button>
                    ))}
                  </div>
                  <label className="boslei-label">Referencia externa (ID del database / board)</label>
                  <input className="boslei-input" placeholder="p. ej. el database_id de Notion" value={sourceRef} onChange={e => setSourceRef(e.target.value)} />

                  <label className="boslei-label">Conexión existente</label>
                  {matchingIntegrations.length > 0 ? (
                    <select
                      className="boslei-input"
                      value={integrationId ?? ''}
                      onChange={e => setIntegrationId(e.target.value ? Number(e.target.value) : null)}
                    >
                      {matchingIntegrations.map(i => (
                        <option key={i.id} value={i.id}>{i.label || i.provider}</option>
                      ))}
                    </select>
                  ) : (
                    <p className="boslei-hint-text" style={{ color: '#fbbf24' }}>
                      No tenés ninguna integración de <strong>{provider}</strong> configurada. Andá a <strong>Integraciones</strong> y agregá una primero (necesitás un Internal Integration Token de Notion).
                    </p>
                  )}
                  <p className="boslei-hint-text">
                    Después de crear el proyecto, abrilo y tocá <strong>Sincronizar</strong> para traer los datos del proveedor.
                  </p>
                </>
              )}

              {error && <p className="boslei-error-text">{error}</p>}
              <div className="boslei-modal-actions">
                <button className="boslei-btn-ghost"  onClick={() => { setModalOpen(false); resetForm() }}>Cancelar</button>
                <button className="boslei-btn-primary" onClick={create} disabled={busy}>
                  {busy ? 'Creando…' : 'Crear proyecto'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
