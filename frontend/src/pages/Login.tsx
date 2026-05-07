import { useState, type FormEvent } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../auth/AuthContext'

type Mode = 'login' | 'register'

export default function Login() {
  const { login, register } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null); setBusy(true)
    try {
      if (mode === 'login') await login(email.trim(), password)
      else await register(username.trim(), email.trim(), password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="boslei-login-screen">
      <div className="boslei-login-aurora" aria-hidden>
        <span className="boslei-login-blob boslei-login-blob-1" />
        <span className="boslei-login-blob boslei-login-blob-2" />
        <span className="boslei-login-blob boslei-login-blob-3" />
      </div>

      <motion.form
        className="boslei-login-card"
        onSubmit={submit}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
      >
        <div className="boslei-login-brand">
          <div className="boslei-login-logo">B</div>
          <h1 className="boslei-login-title">Boslei</h1>
          <p className="boslei-login-subtitle">
            {mode === 'login'
              ? 'Entrá para planificar proyectos, sprints y calendario.'
              : 'Creá tu cuenta y empezá a planificar.'}
          </p>
        </div>

        <AnimatePresence mode="wait">
          {mode === 'register' && (
            <motion.div
              key="username-field"
              className="boslei-login-field"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
            >
              <label htmlFor="username">Usuario</label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="tu_usuario"
                required
              />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="boslei-login-field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="tu@email.com"
            required
          />
        </div>

        <div className="boslei-login-field">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="••••••••"
            minLength={6}
            required
          />
        </div>

        <AnimatePresence>
          {error && (
            <motion.p
              className="boslei-login-error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
            >{error}</motion.p>
          )}
        </AnimatePresence>

        <button type="submit" className="boslei-login-submit" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </button>

        <button
          type="button"
          className="boslei-login-switch"
          onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null) }}
        >
          {mode === 'login' ? '¿No tenés cuenta? Registrate' : '¿Ya tenés cuenta? Iniciá sesión'}
        </button>

        <div className="boslei-login-hint">
          <span>También podés entrar desde Centro-Hogar.</span>
          <code>admin@homelearn.com / admin123</code>
        </div>
      </motion.form>
    </div>
  )
}
