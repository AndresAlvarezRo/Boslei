import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { bosleiApi, type Ticket, type Column, type Label, type Sprint, type Comment } from '../api/boslei'

interface Props {
  ticket: Ticket
  columns: Column[]
  labels: Label[]
  sprints: Sprint[]
  onClose: () => void
  onChange: () => void
}

const PRIORITIES = ['low','medium','high','urgent'] as const
const TYPES = ['task','bug','story','epic','subtask'] as const

export default function TicketModal({ ticket: initialTicket, columns, labels, sprints, onClose, onChange }: Props) {
  const [ticket, setTicket] = useState(initialTicket)
  const [comments, setComments] = useState<Comment[]>([])
  const [ticketLabels, setTicketLabels] = useState<Label[]>([])
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    ;(async () => {
      const { ticket, comments, labels } = await bosleiApi.getTicket(initialTicket.id)
      setTicket(ticket)
      setComments(comments)
      setTicketLabels(labels)
    })()
  }, [initialTicket.id])

  const save = async (patch: Partial<Ticket> & { columnId?: number | null; sprintId?: number | null }) => {
    setSaving(true)
    try {
      const { ticket: next } = await bosleiApi.updateTicket(ticket.id, patch)
      setTicket(next)
      onChange()
    } finally { setSaving(false) }
  }

  const addComment = async () => {
    if (!comment.trim()) return
    const { comment: c } = await bosleiApi.addComment(ticket.id, comment.trim())
    setComments(cs => [...cs, c])
    setComment('')
    onChange()
  }

  const toggleLabel = async (id: number) => {
    const next = ticketLabels.some(l => l.id === id)
      ? ticketLabels.filter(l => l.id !== id)
      : [...ticketLabels, labels.find(l => l.id === id)!]
    setTicketLabels(next)
    await bosleiApi.setTicketLabels(ticket.id, next.map(l => l.id))
    onChange()
  }

  return (
    <motion.div className="boslei-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="boslei-modal boslei-ticket-modal"
        initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 10 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="boslei-ticket-head">
          <span className="boslei-ticket-num">#{ticket.ticket_num}</span>
          <input
            className="boslei-ticket-title-input"
            value={ticket.title}
            onChange={e => setTicket({ ...ticket, title: e.target.value })}
            onBlur={() => save({ title: ticket.title })}
          />
          <button className="boslei-icon-btn" onClick={onClose}>✕</button>
        </div>

        <div className="boslei-ticket-grid">
          <div className="boslei-ticket-main">
            <label className="boslei-label">Descripción</label>
            <textarea
              className="boslei-textarea"
              rows={6}
              value={ticket.description || ''}
              onChange={e => setTicket({ ...ticket, description: e.target.value })}
              onBlur={() => save({ description: ticket.description })}
            />

            <label className="boslei-label">Comentarios</label>
            <div className="boslei-comments">
              {comments.map(c => (
                <div key={c.id} className="boslei-comment">
                  <span className="boslei-comment-author">{c.author_username}</span>
                  <span className="boslei-comment-date">
                    {new Date(c.created_at).toLocaleString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <p className="boslei-comment-body">{c.body}</p>
                </div>
              ))}
              {comments.length === 0 && <div className="boslei-empty-mini">Sin comentarios todavía.</div>}
            </div>
            <div className="boslei-comment-form">
              <input className="boslei-input" placeholder="Dejá un comentario…" value={comment} onChange={e => setComment(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addComment() } }}
              />
              <button className="boslei-btn-primary small" onClick={addComment}>Comentar</button>
            </div>
          </div>

          <div className="boslei-ticket-side">
            <label className="boslei-label small">Estado</label>
            <select
              className="boslei-select"
              value={ticket.column_id ?? ''}
              onChange={e => save({ columnId: e.target.value ? Number(e.target.value) : null })}
            >
              {columns.map(c => (<option key={c.id} value={c.id}>{c.name}</option>))}
            </select>

            <label className="boslei-label small">Tipo</label>
            <select className="boslei-select" value={ticket.type} onChange={e => save({ type: e.target.value as Ticket['type'] })}>
              {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>

            <label className="boslei-label small">Prioridad</label>
            <select className="boslei-select" value={ticket.priority} onChange={e => save({ priority: e.target.value as Ticket['priority'] })}>
              {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>

            <label className="boslei-label small">Sprint</label>
            <select className="boslei-select" value={ticket.sprint_id ?? ''} onChange={e => save({ sprintId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— sin sprint —</option>
              {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>

            <label className="boslei-label small">Vence</label>
            <input
              type="date"
              className="boslei-input"
              value={ticket.due_date ? ticket.due_date.slice(0,10) : ''}
              onChange={e => setTicket({ ...ticket, due_date: e.target.value || null })}
              onBlur={() => save({ due_date: ticket.due_date })}
            />

            <label className="boslei-label small">Estimación</label>
            <input
              type="number"
              className="boslei-input"
              value={ticket.estimate ?? ''}
              onChange={e => setTicket({ ...ticket, estimate: e.target.value ? Number(e.target.value) : null })}
              onBlur={() => save({ estimate: ticket.estimate })}
              placeholder="puntos / horas"
            />

            <label className="boslei-label small">Etiquetas</label>
            <div className="boslei-label-row">
              {labels.length === 0 && <span className="boslei-hint-text">No hay etiquetas en este proyecto.</span>}
              {labels.map(l => {
                const active = ticketLabels.some(tl => tl.id === l.id)
                return (
                  <button
                    key={l.id}
                    className={`boslei-tag${active ? ' active' : ''}`}
                    style={{ '--tag-color': l.color } as React.CSSProperties}
                    onClick={() => toggleLabel(l.id)}
                  >{l.name}</button>
                )
              })}
            </div>

            {saving && <div className="boslei-hint-text">Guardando…</div>}
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}
