import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { bosleiApi, type IntegrationProvider, type Integration } from '../api/boslei'

export default function Integrations() {
  const [providers, setProviders] = useState<IntegrationProvider[]>([])
  const [installed, setInstalled] = useState<Integration[]>([])
  const [loading, setLoading] = useState(true)
  const [addProvider, setAddProvider] = useState<IntegrationProvider | null>(null)
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastSyncMsg, setLastSyncMsg] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    try {
      const [{ providers }, { integrations }] = await Promise.all([
        bosleiApi.listProviders(),
        bosleiApi.listIntegrations(),
      ])
      setProviders(providers)
      setInstalled(integrations)
    } finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [])

  const openProvider = (p: IntegrationProvider) => {
    setAddProvider(p)
    setLabel(p.name)
    const init: Record<string, string> = {}
    p.fields.forEach(f => { init[f.key] = '' })
    setFormValues(init)
    setError(null)
  }

  const submit = async () => {
    if (!addProvider) return
    for (const f of addProvider.fields) {
      if (f.required && !formValues[f.key]) { setError(`Falta ${f.label}`); return }
    }
    try {
      setBusy(true); setError(null)
      await bosleiApi.createIntegration({
        provider: addProvider.id,
        label: label || addProvider.name,
        config: formValues,
      })
      setAddProvider(null)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conectar')
    } finally { setBusy(false) }
  }

  const sync = async (i: Integration) => {
    try {
      const r = await bosleiApi.syncIntegration(i.id)
      setLastSyncMsg(`${i.provider} → ${r.note}`)
      await refresh()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  const disconnect = async (i: Integration) => {
    if (!confirm(`Desconectar ${i.provider} · ${i.label}?`)) return
    await bosleiApi.deleteIntegration(i.id)
    await refresh()
  }

  return (
    <div className="boslei-page">
      <div className="boslei-page-head">
        <div>
          <h1 className="boslei-page-title">Integraciones</h1>
          <p className="boslei-page-sub">
            Boslei puede actuar como un conector: sincroniza datos de Notion, Trello, Jira, Monday y más.
            Elegí <strong>Native</strong> al crear un proyecto si querés que los datos vivan enteramente en Boslei.
          </p>
        </div>
      </div>

      {loading && <div className="boslei-loading">Cargando conectores…</div>}

      {lastSyncMsg && (
        <motion.div className="boslei-info-banner" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          {lastSyncMsg} <button className="boslei-icon-btn sm" onClick={() => setLastSyncMsg(null)}>✕</button>
        </motion.div>
      )}

      {installed.length > 0 && (
        <section className="boslei-integrations-section">
          <h3>Conectadas</h3>
          <div className="boslei-provider-grid">
            {installed.map(i => {
              const meta = providers.find(p => p.id === i.provider)
              return (
                <div key={i.id} className="boslei-provider-card installed">
                  <div className="boslei-provider-icon">{meta?.icon || '🔌'}</div>
                  <div className="boslei-provider-name">{i.label || meta?.name || i.provider}</div>
                  <div className="boslei-provider-desc">
                    {i.status} · {i.last_synced ? `Sync: ${new Date(i.last_synced).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Sin sync aún'}
                  </div>
                  <div className="boslei-tpl-actions">
                    <button className="boslei-btn-primary sm" onClick={() => sync(i)}>Sync</button>
                    <button className="boslei-btn-ghost sm" onClick={() => disconnect(i)}>Quitar</button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="boslei-integrations-section">
        <h3>Disponibles</h3>
        <div className="boslei-provider-grid">
          {providers.map(p => (
            <button key={p.id} className="boslei-provider-card" onClick={() => openProvider(p)}>
              <div className="boslei-provider-icon">{p.icon}</div>
              <div className="boslei-provider-name">{p.name}</div>
              <div className="boslei-provider-desc">{p.description}</div>
              <div className="boslei-provider-caps">
                {p.capabilities.map(c => <span key={c} className="boslei-chip small">{c}</span>)}
              </div>
            </button>
          ))}
        </div>
      </section>

      <AnimatePresence>
        {addProvider && (
          <motion.div className="boslei-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAddProvider(null)}>
            <motion.div className="boslei-modal" initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }} onClick={e => e.stopPropagation()}>
              <h2 className="boslei-modal-title">{addProvider.icon} Conectar {addProvider.name}</h2>
              <p className="boslei-modal-sub">{addProvider.description}</p>
              <label className="boslei-label">Nombre</label>
              <input className="boslei-input" value={label} onChange={e => setLabel(e.target.value)} />
              {addProvider.fields.map(f => (
                <div key={f.key}>
                  <label className="boslei-label">{f.label}{f.required ? ' *' : ''}</label>
                  <input
                    className="boslei-input"
                    type={f.type}
                    value={formValues[f.key] || ''}
                    onChange={e => setFormValues({ ...formValues, [f.key]: e.target.value })}
                  />
                </div>
              ))}
              {error && <p className="boslei-error-text">{error}</p>}
              <p className="boslei-hint-text">
                Los tokens se guardan sólo en tu cuenta. Boslei los usa para abrir el board o database en modo conector.
              </p>
              <div className="boslei-modal-actions">
                <button className="boslei-btn-ghost" onClick={() => setAddProvider(null)}>Cancelar</button>
                <button className="boslei-btn-primary" onClick={submit} disabled={busy}>{busy ? 'Guardando…' : 'Conectar'}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
