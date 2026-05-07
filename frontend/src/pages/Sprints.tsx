import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type Sprint, type Project } from '../api/boslei'
import type { AppState } from '../App'

export default function Sprints({ state }: { state: AppState }) {
  const [sprints, setSprints] = useState<Sprint[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [projectId, setProjectId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [starts, setStarts] = useState('')
  const [ends, setEnds] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    if (!state.activeWorkspace) return
    setLoading(true)
    try {
      const [{ projects }, { sprints }] = await Promise.all([
        bosleiApi.listProjects(state.activeWorkspace.id),
        bosleiApi.listSprints(),
      ])
      setProjects(projects)
      setSprints(sprints.filter(s => projects.some(p => p.id === s.project_id)))
      if (!projectId && projects[0]) setProjectId(projects[0].id)
    } finally { setLoading(false) }
  }
  useEffect(() => { refresh() /* eslint-disable-next-line */ }, [state.activeWorkspace?.id])

  const active = useMemo(() => sprints.filter(s => s.status === 'active'), [sprints])
  const planned = useMemo(() => sprints.filter(s => s.status === 'planned'), [sprints])
  const done = useMemo(() => sprints.filter(s => s.status === 'completed'), [sprints])

  const create = async () => {
    if (!name.trim() || !projectId) return
    setBusy(true)
    try {
      await bosleiApi.createSprint({
        projectId, name: name.trim(), goal: goal || undefined,
        startsAt: starts || undefined, endsAt: ends || undefined,
      })
      setModalOpen(false); setName(''); setGoal(''); setStarts(''); setEnds('')
      await refresh()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    } finally { setBusy(false) }
  }

  const updateStatus = async (s: Sprint, status: Sprint['status']) => {
    await bosleiApi.updateSprint(s.id, { status })
    await refresh()
  }

  const renderCard = (s: Sprint) => {
    const total = Number(s.ticket_count ?? 0)
    const d = Number(s.done_count ?? 0)
    const pct = total > 0 ? Math.round((d / total) * 100) : 0
    return (
      <motion.div key={s.id} className="boslei-sprint-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ '--s-color': s.project_color || '#34d399' } as React.CSSProperties}>
        <div className="boslei-sprint-head">
          <div className="boslei-sprint-proj">{s.project_name}</div>
          <span className={`boslei-sprint-badge ${s.status}`}>{s.status}</span>
        </div>
        <div className="boslei-sprint-name">{s.name}</div>
        {s.goal && <div className="boslei-sprint-goal">{s.goal}</div>}
        {(s.starts_at || s.ends_at) && (
          <div className="boslei-sprint-dates">
            {s.starts_at && new Date(s.starts_at).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
            {s.starts_at && s.ends_at && ' → '}
            {s.ends_at && new Date(s.ends_at).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
          </div>
        )}
        <div className="boslei-sprint-stats">
          <span>{d}/{total} completadas</span>
          <span>{pct}%</span>
        </div>
        <div className="boslei-progress-bar small"><div className="boslei-progress-fill" style={{ width: `${pct}%`, background: s.project_color || '#34d399' }} /></div>
        <div className="boslei-sprint-actions">
          {s.status === 'planned' && (
            <button className="boslei-btn-primary sm" onClick={() => updateStatus(s, 'active')}>Activar</button>
          )}
          {s.status === 'active' && (
            <button className="boslei-btn-primary sm" onClick={() => updateStatus(s, 'completed')}>Cerrar sprint</button>
          )}
          {s.status !== 'completed' && (
            <button className="boslei-btn-ghost sm" onClick={async () => {
              if (!confirm('¿Eliminar sprint?')) return
              await bosleiApi.deleteSprint(s.id); await refresh()
            }}>Borrar</button>
          )}
        </div>
      </motion.div>
    )
  }

  return (
    <div className="boslei-page">
      <div className="boslei-page-head">
        <div>
          <h1 className="boslei-page-title">Sprints</h1>
          <p className="boslei-page-sub">Ciclos planificados en todos los proyectos del workspace.</p>
        </div>
        <button className="boslei-btn-primary" onClick={() => setModalOpen(true)}>+ Nuevo sprint</button>
      </div>

      {loading && <div className="boslei-loading">Cargando sprints…</div>}

      {!loading && sprints.length === 0 && (
        <div className="boslei-empty">
          <div className="boslei-empty-icon">🏃</div>
          <h3>Aún no tenés sprints</h3>
          <p>Creá sprints para planificar iteraciones dentro de cada proyecto nativo.</p>
        </div>
      )}

      {active.length > 0 && (
        <section className="boslei-sprint-section">
          <h3>Activos</h3>
          <div className="boslei-sprint-grid">{active.map(renderCard)}</div>
        </section>
      )}
      {planned.length > 0 && (
        <section className="boslei-sprint-section">
          <h3>Planificados</h3>
          <div className="boslei-sprint-grid">{planned.map(renderCard)}</div>
        </section>
      )}
      {done.length > 0 && (
        <section className="boslei-sprint-section">
          <h3>Completados</h3>
          <div className="boslei-sprint-grid">{done.map(renderCard)}</div>
        </section>
      )}

      <AnimatePresence>
        {modalOpen && (
          <motion.div className="boslei-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setModalOpen(false)}>
            <motion.div className="boslei-modal" initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }} onClick={e => e.stopPropagation()}>
              <h2 className="boslei-modal-title">Nuevo sprint</h2>
              <label className="boslei-label">Proyecto</label>
              <select className="boslei-select" value={projectId ?? ''} onChange={e => setProjectId(Number(e.target.value))}>
                {projects.map(p => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
              </select>
              <label className="boslei-label">Nombre</label>
              <input className="boslei-input" value={name} onChange={e => setName(e.target.value)} placeholder="Sprint 1" />
              <label className="boslei-label">Objetivo</label>
              <input className="boslei-input" value={goal} onChange={e => setGoal(e.target.value)} placeholder="Opcional" />
              <div className="boslei-form-grid">
                <div>
                  <label className="boslei-label">Inicio</label>
                  <input type="date" className="boslei-input" value={starts} onChange={e => setStarts(e.target.value)} />
                </div>
                <div>
                  <label className="boslei-label">Fin</label>
                  <input type="date" className="boslei-input" value={ends} onChange={e => setEnds(e.target.value)} />
                </div>
              </div>
              <div className="boslei-modal-actions">
                <button className="boslei-btn-ghost" onClick={() => setModalOpen(false)}>Cancelar</button>
                <button className="boslei-btn-primary" onClick={create} disabled={busy}>{busy ? 'Creando…' : 'Crear sprint'}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
