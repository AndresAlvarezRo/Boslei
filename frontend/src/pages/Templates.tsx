import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type Template } from '../api/boslei'
import type { AppState } from '../App'

export default function Templates({ state }: { state: AppState }) {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [category, setCategory] = useState<'all' | string>('all')
  const [previewing, setPreviewing] = useState<Template | null>(null)

  const refresh = async () => {
    setLoading(true)
    try {
      const { templates } = await bosleiApi.listTemplates()
      setTemplates(templates)
    } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])

  const categories = useMemo(() => {
    const set = new Set<string>()
    templates.forEach(t => set.add(t.category))
    return ['all', ...Array.from(set)]
  }, [templates])

  const filtered = useMemo(() => {
    if (category === 'all') return templates
    return templates.filter(t => t.category === category)
  }, [templates, category])

  const useTemplate = async (t: Template) => {
    if (!state.activeWorkspace) { alert('Seleccioná un workspace'); return }
    const name = prompt(`Nombre del nuevo proyecto (a partir de "${t.name}")`, t.name)
    if (!name?.trim()) return
    try {
      const { project } = await bosleiApi.createProject({
        workspaceId: state.activeWorkspace.id,
        name: name.trim(),
        color: t.color, icon: t.icon,
        methodology: t.methodology,
        templateId: t.id,
      })
      state.openProject(project.id)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  const deleteTemplate = async (t: Template) => {
    if (t.is_official) return
    if (!confirm(`¿Eliminar plantilla "${t.name}"?`)) return
    await bosleiApi.deleteTemplate(t.id)
    await refresh()
  }

  return (
    <div className="boslei-page">
      <div className="boslei-page-head">
        <div>
          <h1 className="boslei-page-title">Plantillas</h1>
          <p className="boslei-page-sub">
            Blueprints reutilizables. Oficiales vienen con Boslei; las privadas las creás vos.
          </p>
        </div>
      </div>

      <div className="boslei-chip-row">
        {categories.map(c => (
          <button key={c} className={`boslei-chip${category === c ? ' active' : ''}`} onClick={() => setCategory(c)}>
            {c === 'all' ? 'Todas' : c}
          </button>
        ))}
      </div>

      {loading && <div className="boslei-loading">Cargando plantillas…</div>}

      <div className="boslei-tpl-grid boslei-tpl-grid-lg">
        {filtered.map((t, i) => (
          <motion.div
            key={t.id}
            className="boslei-tpl-card boslei-tpl-card-lg"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 * i }}
            style={{ '--tpl-color': t.color } as React.CSSProperties}
          >
            <div className="boslei-tpl-head">
              <div className="boslei-tpl-icon-lg" style={{ background: t.color + '22', color: t.color }}>{t.icon}</div>
              <div>
                <div className="boslei-tpl-name">{t.name}</div>
                <div className="boslei-tpl-cat">{t.is_official ? '⭐ Oficial' : 'Mía'} · {t.methodology} · {t.category}</div>
              </div>
            </div>
            <p className="boslei-tpl-desc">{t.description}</p>
            <div className="boslei-tpl-actions">
              <button className="boslei-btn-ghost sm" onClick={() => setPreviewing(t)}>Ver detalle</button>
              <button className="boslei-btn-primary sm" onClick={() => useTemplate(t)}>Usar plantilla</button>
              {!t.is_official && <button className="boslei-btn-ghost sm" onClick={() => deleteTemplate(t)}>🗑</button>}
            </div>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {previewing && <PreviewModal template={previewing} onClose={() => setPreviewing(null)} onUse={() => { useTemplate(previewing); setPreviewing(null) }} />}
      </AnimatePresence>
    </div>
  )
}

function PreviewModal({ template, onClose, onUse }: { template: Template; onClose: () => void; onUse: () => void }) {
  const bp = template.blueprint as {
    columns?: Array<{ name: string; color?: string; is_done?: boolean }>
    labels?: Array<{ name: string; color?: string }>
    sprints?: Array<{ name: string; goal?: string }>
    tickets?: Array<{ title: string; column?: string; sprint?: string }>
  }
  return (
    <motion.div className="boslei-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="boslei-modal boslei-modal-wide" initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 10 }} onClick={e => e.stopPropagation()}>
        <h2 className="boslei-modal-title">{template.icon} {template.name}</h2>
        <p className="boslei-modal-sub">{template.description}</p>
        <div className="boslei-form-grid">
          <div>
            <label className="boslei-label">Columnas</label>
            <div className="boslei-chip-row wrap">
              {bp.columns?.map((c, i) => (
                <span key={i} className="boslei-chip" style={{ background: (c.color || '#64748b') + '22', color: c.color || '#64748b' }}>
                  {c.is_done ? '✓ ' : ''}{c.name}
                </span>
              ))}
            </div>
          </div>
          <div>
            <label className="boslei-label">Etiquetas</label>
            <div className="boslei-chip-row wrap">
              {bp.labels?.length ? bp.labels.map((l, i) => (
                <span key={i} className="boslei-tag" style={{ '--tag-color': l.color } as React.CSSProperties}>{l.name}</span>
              )) : <span className="boslei-hint-text">Sin etiquetas predefinidas.</span>}
            </div>
          </div>
        </div>
        {bp.sprints?.length ? (
          <>
            <label className="boslei-label">Sprints</label>
            <ul className="boslei-list">
              {bp.sprints.map((s, i) => (
                <li key={i} className="boslei-list-row">
                  <span className="boslei-dot" style={{ background: '#a78bfa' }} />
                  <span className="boslei-row-title">{s.name}</span>
                  {s.goal && <span className="boslei-row-date">{s.goal}</span>}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {bp.tickets?.length ? (
          <>
            <label className="boslei-label">Tickets iniciales</label>
            <ul className="boslei-list">
              {bp.tickets.slice(0, 20).map((t, i) => (
                <li key={i} className="boslei-list-row">
                  <span className="boslei-dot" style={{ background: '#0ea5e9' }} />
                  <span className="boslei-row-title">{t.title}</span>
                  {t.column && <span className="boslei-row-date">{t.column}</span>}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <div className="boslei-modal-actions">
          <button className="boslei-btn-ghost" onClick={onClose}>Cerrar</button>
          <button className="boslei-btn-primary" onClick={onUse}>Usar esta plantilla</button>
        </div>
      </motion.div>
    </motion.div>
  )
}
