import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { bosleiApi, type StatsOverview } from '../api/boslei'
import { useAuth } from '../auth/AuthContext'
import type { AppState } from '../App'

function useClock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

function greeting(date: Date) {
  const h = date.getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

function verbLabel(verb: string) {
  return ({
    created: 'creó',
    updated: 'actualizó',
    deleted: 'borró',
    moved: 'movió',
    assigned: 'asignó',
    commented: 'comentó',
  } as Record<string, string>)[verb] ?? verb
}

function timeAgo(iso: string) {
  const then = new Date(iso).getTime()
  const diff = Math.max(0, Date.now() - then)
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'hace un momento'
  if (m < 60) return `hace ${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `hace ${h}h`
  const d = Math.floor(h / 24)
  return `hace ${d}d`
}

const PRIORITY_COLOR = {
  urgent: '#ef4444',
  high:   '#f59e0b',
  medium: '#0ea5e9',
  low:    '#64748b',
} as Record<string, string>

export default function Dashboard({ state }: { state: AppState }) {
  const { user } = useAuth()
  const now = useClock()
  const [data, setData] = useState<StatsOverview | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const d = await bosleiApi.overview()
        if (!cancelled) setData(d)
      } finally { if (!cancelled) setLoading(false) }
    })()
    return () => { cancelled = true }
  }, [])

  const timeStr = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

  const pct = data && data.counts.tickets > 0
    ? Math.round((data.counts.done_tickets / data.counts.tickets) * 100)
    : 0

  return (
    <div className="boslei-page boslei-dashboard">
      <motion.div
        className="boslei-hero"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div>
          <div className="boslei-hero-greeting">{greeting(now)}, {user?.username}</div>
          <div className="boslei-hero-title">Planificar hace la diferencia.</div>
          <div className="boslei-hero-sub">{dateStr} · {timeStr}</div>
        </div>
        <div className="boslei-hero-actions">
          <button className="boslei-btn-primary" onClick={() => state.setPage('projects')}>+ Nuevo proyecto</button>
          <button className="boslei-btn-ghost"    onClick={() => state.setPage('calendar')}>Abrir calendario</button>
        </div>
      </motion.div>

      <div className="boslei-stats-row">
        {[
          { label: 'Workspaces', value: data?.counts.workspaces ?? 0,  color: '#34d399', icon: '🏗️' },
          { label: 'Proyectos',  value: data?.counts.projects  ?? 0,   color: '#0ea5e9', icon: '📦' },
          { label: 'Tickets',    value: data?.counts.tickets   ?? 0,   color: '#a78bfa', icon: '🎫' },
          { label: 'Sprints act.', value: data?.counts.active_sprints ?? 0, color: '#f59e0b', icon: '🏃' },
          { label: 'Conectores',   value: data?.counts.integrations ?? 0,    color: '#f472b6', icon: '🔌' },
        ].map((s, i) => (
          <motion.div
            key={s.label}
            className="boslei-stat-card"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i }}
            style={{ '--stat-color': s.color } as React.CSSProperties}
          >
            <div className="boslei-stat-icon">{s.icon}</div>
            <div className="boslei-stat-value">{s.value}</div>
            <div className="boslei-stat-label">{s.label}</div>
          </motion.div>
        ))}
      </div>

      <div className="boslei-progress-row">
        <div className="boslei-progress-card">
          <div className="boslei-progress-head">
            <span>Progreso global</span>
            <strong>{pct}%</strong>
          </div>
          <div className="boslei-progress-bar"><div className="boslei-progress-fill" style={{ width: `${pct}%` }} /></div>
          <div className="boslei-progress-foot">
            {data?.counts.done_tickets ?? 0} completados · {data?.counts.tickets ?? 0} totales
          </div>
        </div>
      </div>

      <div className="boslei-grid-2">
        <div className="boslei-panel">
          <div className="boslei-panel-head">
            <h3>Mis tareas</h3>
            <span className="boslei-pill">{data?.myTickets.length ?? 0}</span>
          </div>
          {loading && <div className="boslei-empty-mini">Cargando…</div>}
          {!loading && (data?.myTickets.length ?? 0) === 0 && (
            <div className="boslei-empty-mini">Sin tareas asignadas. ¡A respirar! 🌿</div>
          )}
          <ul className="boslei-list">
            {data?.myTickets.map(t => (
              <li key={t.id} className="boslei-list-row" onClick={() => state.openProject(t.project_id)}>
                <span className="boslei-dot" style={{ background: PRIORITY_COLOR[t.priority] }} />
                <span className="boslei-key" style={{ background: t.project_color + '22', color: t.project_color }}>
                  {t.project_key}-{t.ticket_num}
                </span>
                <span className="boslei-row-title">{t.title}</span>
                {t.due_date && (
                  <span className="boslei-row-date">
                    {new Date(t.due_date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="boslei-panel">
          <div className="boslei-panel-head">
            <h3>Vence esta semana</h3>
            <span className="boslei-pill">{data?.dueSoon.length ?? 0}</span>
          </div>
          {!loading && (data?.dueSoon.length ?? 0) === 0 && (
            <div className="boslei-empty-mini">Nada vence pronto. Respirá 😌</div>
          )}
          <ul className="boslei-list">
            {data?.dueSoon.map(t => (
              <li key={t.id} className="boslei-list-row">
                <span className="boslei-dot" style={{ background: PRIORITY_COLOR[t.priority] }} />
                <span className="boslei-key" style={{ background: t.project_color + '22', color: t.project_color }}>
                  {t.project_key}-{t.ticket_num}
                </span>
                <span className="boslei-row-title">{t.title}</span>
                <span className="boslei-row-date">
                  {new Date(t.due_date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="boslei-panel">
        <div className="boslei-panel-head">
          <h3>Actividad reciente</h3>
        </div>
        {!loading && (data?.activity.length ?? 0) === 0 && (
          <div className="boslei-empty-mini">Todavía no hay actividad. Creá tu primer ticket.</div>
        )}
        <ul className="boslei-activity">
          {data?.activity.map(a => (
            <li key={a.id} className="boslei-activity-row">
              <span className="boslei-activity-avatar">{a.actor?.[0]?.toUpperCase() ?? '·'}</span>
              <div className="boslei-activity-body">
                <span><strong>{a.actor}</strong> {verbLabel(a.verb)} </span>
                {a.ticket_num && a.project_key && (
                  <span className="boslei-key" style={{ background: (a.project_color || '#34d399') + '22', color: a.project_color || '#34d399' }}>
                    {a.project_key}-{a.ticket_num}
                  </span>
                )}
                {a.ticket_title && <span className="boslei-activity-title"> {a.ticket_title}</span>}
              </div>
              <span className="boslei-activity-time">{timeAgo(a.created_at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
