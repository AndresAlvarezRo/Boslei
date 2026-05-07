import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type CalendarPayload } from '../api/boslei'
import type { AppState } from '../App'

const DAY_NAMES = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']

function startOfMonthMatrix(year: number, month: number) {
  // month is 1..12
  const first = new Date(Date.UTC(year, month - 1, 1))
  const firstDay = (first.getUTCDay() + 6) % 7 // Monday-first
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: Array<{ date: Date; inMonth: boolean }> = []
  for (let i = 0; i < firstDay; i++) {
    const d = new Date(Date.UTC(year, month - 1, 1 - (firstDay - i)))
    cells.push({ date: d, inMonth: false })
  }
  for (let i = 1; i <= daysInMonth; i++) {
    cells.push({ date: new Date(Date.UTC(year, month - 1, i)), inMonth: true })
  }
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1].date
    const n = new Date(last); n.setUTCDate(last.getUTCDate() + 1)
    cells.push({ date: n, inMonth: false })
  }
  while (cells.length < 42) {
    const last = cells[cells.length - 1].date
    const n = new Date(last); n.setUTCDate(last.getUTCDate() + 1)
    cells.push({ date: n, inMonth: false })
  }
  return cells
}

const EVENT_COLORS = ['#0ea5e9','#34d399','#a78bfa','#f59e0b','#f472b6','#ef4444','#22c55e']

export default function Calendar({ state: _state }: { state: AppState }) {
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1)
  const [data, setData] = useState<CalendarPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDate, setNewDate] = useState<string>('')
  const [newColor, setNewColor] = useState('#0ea5e9')
  const [selectedDay, setSelectedDay] = useState<Date | null>(null)

  const refresh = async () => {
    setLoading(true)
    try {
      setData(await bosleiApi.getCalendar(year, month))
    } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [year, month])

  const eventsByDay = useMemo(() => {
    const map = new Map<string, Array<{ title: string; color: string; kind: string; meta?: string; onClick?: () => void; id?: string }>>()
    if (!data) return map
    const push = (d: Date, entry: { title: string; color: string; kind: string; meta?: string; id?: string }) => {
      const key = d.toISOString().slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(entry)
    }
    for (const e of data.events) push(new Date(e.starts_at), { id: `e${e.id}`, title: e.title, color: e.color, kind: e.kind })
    for (const t of data.dueTickets) push(new Date(t.due_date + 'T00:00:00'), {
      id: `t${t.id}`, title: `${t.project_key}-${t.ticket_num} · ${t.title}`, color: t.project_color, kind: 'deadline',
    })
    for (const s of data.sprints) {
      const start = new Date(s.starts_at)
      const end = new Date(s.ends_at)
      for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        push(new Date(d), { id: `s${s.id}-${d.toISOString().slice(0,10)}`, title: `Sprint · ${s.name}`, color: s.project_color, kind: 'sprint' })
      }
    }
    return map
  }, [data])

  const cells = useMemo(() => startOfMonthMatrix(year, month), [year, month])
  const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })

  const nav = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1))
    setYear(d.getUTCFullYear())
    setMonth(d.getUTCMonth() + 1)
  }

  const todayKey = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())).toISOString().slice(0,10)

  const createEvent = async () => {
    if (!newTitle.trim() || !newDate) return
    try {
      await bosleiApi.createEvent({
        title: newTitle.trim(),
        startsAt: new Date(newDate + 'T12:00:00').toISOString(),
        allDay: true,
        color: newColor,
      })
      setNewTitle(''); setNewDate(''); setAddOpen(false)
      await refresh()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  const selectedDayKey = selectedDay?.toISOString().slice(0,10) ?? null
  const selectedEntries = selectedDayKey ? eventsByDay.get(selectedDayKey) ?? [] : []

  return (
    <div className="boslei-page boslei-calendar-page">
      <div className="boslei-calendar-head">
        <div className="boslei-calendar-nav">
          <button className="boslei-btn-ghost sm" onClick={() => nav(-1)}>‹</button>
          <div className="boslei-calendar-title">{monthLabel}</div>
          <button className="boslei-btn-ghost sm" onClick={() => nav(1)}>›</button>
          <button className="boslei-btn-ghost sm" onClick={() => { setYear(today.getFullYear()); setMonth(today.getMonth()+1) }}>Hoy</button>
        </div>
        <button className="boslei-btn-primary" onClick={() => setAddOpen(true)}>+ Nuevo evento</button>
      </div>

      {loading && <div className="boslei-loading">Cargando calendario…</div>}

      <div className="boslei-calendar-grid">
        {DAY_NAMES.map(n => <div key={n} className="boslei-calendar-header-day">{n}</div>)}
        {cells.map((c, i) => {
          const key = c.date.toISOString().slice(0,10)
          const entries = eventsByDay.get(key) ?? []
          return (
            <button
              key={i}
              className={`boslei-calendar-cell${c.inMonth ? '' : ' out'}${key === todayKey ? ' today' : ''}${selectedDayKey === key ? ' selected' : ''}`}
              onClick={() => setSelectedDay(c.date)}
            >
              <div className="boslei-calendar-cell-num">{c.date.getUTCDate()}</div>
              <div className="boslei-calendar-cell-events">
                {entries.slice(0,3).map((e, j) => (
                  <span key={j} className={`boslei-calendar-event kind-${e.kind}`} style={{ '--ev-color': e.color } as React.CSSProperties}>
                    {e.title}
                  </span>
                ))}
                {entries.length > 3 && <span className="boslei-calendar-more">+{entries.length - 3}</span>}
              </div>
            </button>
          )
        })}
      </div>

      {selectedDay && (
        <div className="boslei-calendar-detail">
          <div className="boslei-calendar-detail-head">
            <h3>{selectedDay.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <button className="boslei-icon-btn" onClick={() => setSelectedDay(null)}>✕</button>
          </div>
          {selectedEntries.length === 0 && <div className="boslei-empty-mini">Nada planificado este día.</div>}
          {selectedEntries.map((e, i) => (
            <div key={i} className="boslei-calendar-detail-row">
              <span className="boslei-dot" style={{ background: e.color }} />
              <span className="boslei-calendar-detail-kind">{e.kind}</span>
              <span>{e.title}</span>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {addOpen && (
          <motion.div
            className="boslei-modal-backdrop"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setAddOpen(false)}
          >
            <motion.div
              className="boslei-modal"
              initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }}
              onClick={e => e.stopPropagation()}
            >
              <h2 className="boslei-modal-title">Nuevo evento</h2>
              <label className="boslei-label">Título</label>
              <input className="boslei-input" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Ej. Demo con equipo" autoFocus />
              <label className="boslei-label">Fecha</label>
              <input className="boslei-input" type="date" value={newDate} onChange={e => setNewDate(e.target.value)} />
              <label className="boslei-label">Color</label>
              <div className="boslei-picker-row">
                {EVENT_COLORS.map(c => (
                  <button key={c} className={`boslei-picker-color${newColor === c ? ' active' : ''}`} style={{ background: c }} onClick={() => setNewColor(c)} />
                ))}
              </div>
              <div className="boslei-modal-actions">
                <button className="boslei-btn-ghost" onClick={() => setAddOpen(false)}>Cancelar</button>
                <button className="boslei-btn-primary" onClick={createEvent}>Guardar</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
