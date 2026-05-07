import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type Project, type Column, type Label, type Sprint, type Ticket, type SyncDirection } from '../api/boslei'
import type { AppState } from '../App'
import TicketModal from '../components/TicketModal'

interface ProjectSnapshot {
  project: Project
  columns: Column[]
  labels: Label[]
  sprints: Sprint[]
  tickets: Ticket[]
}

const PRIORITY_COLOR = {
  urgent: '#ef4444',
  high:   '#f59e0b',
  medium: '#0ea5e9',
  low:    '#64748b',
} as Record<string, string>

export default function Board({ state }: { state: AppState }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(state.activeProjectId)
  const [snap, setSnap] = useState<ProjectSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null)
  const [newTicketCol, setNewTicketCol] = useState<number | null>(null)
  const [newTicketTitle, setNewTicketTitle] = useState('')
  const [dragTicketId, setDragTicketId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [sprintFilter, setSprintFilter] = useState<number | 'all' | 'none'>('all')
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncMsg, setSyncMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const refreshProjects = async () => {
    if (!state.activeWorkspace) return
    const { projects } = await bosleiApi.listProjects(state.activeWorkspace.id)
    setProjects(projects)
    if (!selectedId && projects.length > 0) setSelectedId(projects[0].id)
    if (selectedId && !projects.some(p => p.id === selectedId)) {
      setSelectedId(projects[0]?.id ?? null)
    }
  }
  useEffect(() => { refreshProjects() /* eslint-disable-next-line */ }, [state.activeWorkspace?.id])

  useEffect(() => { setSelectedId(state.activeProjectId) }, [state.activeProjectId])

  const refreshSnap = async () => {
    if (!selectedId) { setSnap(null); return }
    setLoading(true)
    try {
      const data = await bosleiApi.getProject(selectedId)
      setSnap(data)
    } finally { setLoading(false) }
  }
  useEffect(() => { refreshSnap() }, [selectedId])

  const ticketsByColumn = useMemo(() => {
    if (!snap) return new Map<number, Ticket[]>()
    const m = new Map<number, Ticket[]>()
    for (const c of snap.columns) m.set(c.id, [])
    const q = query.trim().toLowerCase()
    for (const t of snap.tickets) {
      if (q && !(t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q))) continue
      if (sprintFilter === 'none' && t.sprint_id != null) continue
      if (typeof sprintFilter === 'number' && t.sprint_id !== sprintFilter) continue
      if (t.column_id && m.has(t.column_id)) m.get(t.column_id)!.push(t)
    }
    for (const arr of m.values()) arr.sort((a, b) => a.position - b.position)
    return m
  }, [snap, query, sprintFilter])

  const addTicket = async (columnId: number) => {
    if (!newTicketTitle.trim() || !snap) return
    try {
      await bosleiApi.createTicket({
        projectId: snap.project.id,
        title: newTicketTitle.trim(),
        columnId,
      })
      setNewTicketTitle('')
      setNewTicketCol(null)
      await refreshSnap()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  const onDropToColumn = async (colId: number) => {
    if (dragTicketId == null || !snap) return
    const t = snap.tickets.find(x => x.id === dragTicketId)
    setDragTicketId(null)
    if (!t || t.column_id === colId) return
    await bosleiApi.updateTicket(t.id, { columnId: colId })
    await refreshSnap()
  }

  const addColumn = async () => {
    if (!snap) return
    const name = prompt('Nombre de la nueva columna')
    if (!name) return
    await bosleiApi.createColumn(snap.project.id, { name })
    await refreshSnap()
  }

  const addLabel = async () => {
    if (!snap) return
    const name = prompt('Nombre de la etiqueta')
    if (!name) return
    await bosleiApi.createLabel(snap.project.id, { name })
    await refreshSnap()
  }

  const runSync = async (direction: SyncDirection) => {
    if (!snap?.project) return
    setSyncBusy(true); setSyncMsg(null)
    try {
      const { result } = await bosleiApi.syncProject(snap.project.id, { direction })
      const summarize = (r: typeof result) => {
        if (!r?.counts) return ''
        const t = r.counts.tickets as { created?: number; updated?: number; skipped?: number } | undefined
        const parts: string[] = []
        if (r.counts.columns != null) parts.push(`${r.counts.columns} columnas`)
        if (r.counts.labels  != null) parts.push(`${r.counts.labels} etiquetas`)
        if (t?.created != null) parts.push(`${t.created} nuevos`)
        if (t?.updated != null) parts.push(`${t.updated} actualizados`)
        if (t?.skipped) parts.push(`${t.skipped} saltados`)
        return parts.join(' · ')
      }
      const text = direction === 'both'
        ? `Pull: ${summarize(result.pull!)}  ·  Push: ${summarize(result.push!)}`
        : summarize(result)
      setSyncMsg({ kind: 'ok', text: text || `Sincronización ${direction} OK` })
      await refreshSnap()
    } catch (err) {
      setSyncMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Error desconocido' })
    } finally {
      setSyncBusy(false)
    }
  }

  if (!state.activeWorkspace) {
    return <div className="boslei-page"><div className="boslei-empty"><h3>Seleccioná un workspace en la parte superior.</h3></div></div>
  }

  if (projects.length === 0) {
    return (
      <div className="boslei-page">
        <div className="boslei-empty">
          <div className="boslei-empty-icon">📋</div>
          <h3>Sin proyectos en este workspace</h3>
          <p>Creá un proyecto desde la sección <strong>Proyectos</strong> para empezar a trabajar.</p>
          <button className="boslei-btn-primary" onClick={() => state.setPage('projects')}>Ir a Proyectos</button>
        </div>
      </div>
    )
  }

  const project = snap?.project

  return (
    <div className="boslei-page boslei-board-page">
      <div className="boslei-board-head">
        <select
          className="boslei-select boslei-project-select"
          value={selectedId ?? ''}
          onChange={e => setSelectedId(Number(e.target.value))}
        >
          {projects.map(p => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
        </select>

        {project && project.source !== 'native' && (
          <span className="boslei-board-external">
            🔌 Conector · {project.source}
          </span>
        )}

        <div className="boslei-board-filters">
          <input className="boslei-input sm" placeholder="Buscar tickets…" value={query} onChange={e => setQuery(e.target.value)} />
          <select className="boslei-select sm" value={sprintFilter as any} onChange={e => {
            const v = e.target.value
            if (v === 'all' || v === 'none') setSprintFilter(v)
            else setSprintFilter(Number(v))
          }}>
            <option value="all">Todos los sprints</option>
            <option value="none">Sin sprint</option>
            {snap?.sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="boslei-btn-ghost sm" onClick={addLabel}>+ Etiqueta</button>
          <button className="boslei-btn-ghost sm" onClick={addColumn}>+ Columna</button>
        </div>
      </div>

      {loading && <div className="boslei-loading">Cargando tablero…</div>}

      {snap && project && project.source !== 'native' && (
        <div className="boslei-external-banner">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div>
              Conectado a <strong>{project.source}</strong>
              {project.source_ref && <> · <code>{project.source_ref}</code></>}
              {project.last_synced_at && (
                <> · última sync: {new Date(project.last_synced_at).toLocaleString()}</>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="boslei-btn-ghost sm" disabled={syncBusy} onClick={() => runSync('pull')}>
                {syncBusy ? '…' : '⬇ Pull'}
              </button>
              <button className="boslei-btn-ghost sm" disabled={syncBusy} onClick={() => runSync('push')}>
                {syncBusy ? '…' : '⬆ Push'}
              </button>
              <button className="boslei-btn-primary sm" disabled={syncBusy} onClick={() => runSync('both')}>
                {syncBusy ? 'Sync…' : '⇅ Sincronizar'}
              </button>
            </div>
          </div>
          {syncMsg && (
            <div style={{ marginTop: 8, fontSize: 13, color: syncMsg.kind === 'ok' ? '#22c55e' : '#ef4444' }}>
              {syncMsg.kind === 'ok' ? '✓ ' : '✗ '}{syncMsg.text}
            </div>
          )}
        </div>
      )}

      <div className="boslei-board">
        {snap?.columns.map(col => (
          <div
            key={col.id}
            className="boslei-board-col"
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => onDropToColumn(col.id)}
          >
            <div className="boslei-board-col-head" style={{ borderColor: col.color }}>
              <div className="boslei-board-col-title">
                <span className="boslei-board-col-dot" style={{ background: col.color }} />
                {col.name}
                <span className="boslei-pill small">{ticketsByColumn.get(col.id)?.length ?? 0}</span>
              </div>
              <button className="boslei-icon-btn sm" onClick={() => setNewTicketCol(col.id)}>+</button>
            </div>

            <div className="boslei-board-col-body">
              {newTicketCol === col.id && (
                <div className="boslei-board-new-ticket">
                  <input
                    className="boslei-input sm"
                    placeholder="Título del ticket…"
                    autoFocus
                    value={newTicketTitle}
                    onChange={e => setNewTicketTitle(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') addTicket(col.id)
                      if (e.key === 'Escape') { setNewTicketCol(null); setNewTicketTitle('') }
                    }}
                  />
                  <div className="boslei-board-new-ticket-actions">
                    <button className="boslei-btn-ghost sm" onClick={() => { setNewTicketCol(null); setNewTicketTitle('') }}>Cancelar</button>
                    <button className="boslei-btn-primary sm" onClick={() => addTicket(col.id)}>Crear</button>
                  </div>
                </div>
              )}
              {ticketsByColumn.get(col.id)?.map(t => (
                <motion.div
                  key={t.id}
                  className="boslei-ticket-card"
                  draggable
                  onDragStart={() => setDragTicketId(t.id)}
                  onClick={() => setOpenTicket(t)}
                  layout
                >
                  <div className="boslei-ticket-card-head">
                    <span className="boslei-key" style={{ background: (project?.color || '#34d399') + '22', color: project?.color || '#34d399' }}>
                      {project?.key}-{t.ticket_num}
                    </span>
                    <span className="boslei-dot" style={{ background: PRIORITY_COLOR[t.priority] }} title={t.priority} />
                    <span className="boslei-ticket-card-type">{t.type}</span>
                  </div>
                  <div className="boslei-ticket-card-title">{t.title}</div>
                  {(t.labels?.length ?? 0) > 0 && (
                    <div className="boslei-ticket-card-labels">
                      {t.labels!.map(l => (
                        <span key={l.id} className="boslei-tag small" style={{ '--tag-color': l.color } as React.CSSProperties}>{l.name}</span>
                      ))}
                    </div>
                  )}
                  <div className="boslei-ticket-card-foot">
                    {t.assignee_username && <span className="boslei-ticket-card-user">{t.assignee_username[0]?.toUpperCase()}</span>}
                    {t.due_date && (
                      <span className="boslei-ticket-card-date">
                        {new Date(t.due_date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                    {(t.comment_count ?? 0) > 0 && <span className="boslei-ticket-card-meta">💬 {t.comment_count}</span>}
                  </div>
                </motion.div>
              ))}
              {(ticketsByColumn.get(col.id)?.length ?? 0) === 0 && newTicketCol !== col.id && (
                <button className="boslei-board-col-empty" onClick={() => setNewTicketCol(col.id)}>
                  + Agregar un ticket
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {openTicket && snap && (
          <TicketModal
            ticket={openTicket}
            columns={snap.columns}
            labels={snap.labels}
            sprints={snap.sprints}
            onClose={() => setOpenTicket(null)}
            onChange={refreshSnap}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
