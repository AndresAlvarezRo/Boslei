import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { authApi, tokenStore, userStore, consumeSSO, type User } from './api'

interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (username: string, email: string, password: string) => Promise<void>
  logout: () => void
  token: string | null
}

const AuthCtx = createContext<AuthState | null>(null)

export function useAuth() {
  const ctx = useContext(AuthCtx)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Consume any SSO handoff *before* reading the initial state from storage.
  const [sso] = useState(() => consumeSSO())
  const [user, setUser] = useState<User | null>(() => userStore.get())
  const [token, setToken] = useState<string | null>(() => tokenStore.get())
  const [loading, setLoading] = useState<boolean>(!!tokenStore.get())

  useEffect(() => {
    if (!token) { setLoading(false); return }
    let cancelled = false
    authApi.me()
      .then(({ user }) => { if (!cancelled) { setUser(user); userStore.set(user) } })
      .catch(() => {
        if (cancelled) return
        tokenStore.set(null); userStore.set(null)
        setUser(null); setToken(null)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const handleAuth = async (token: string, user: User) => {
    tokenStore.set(token); userStore.set(user)
    setToken(token); setUser(user)
  }

  const value: AuthState = {
    user, token, loading,
    login: async (email, password) => {
      const r = await authApi.login(email, password)
      await handleAuth(r.token, r.user)
    },
    register: async (username, email, password) => {
      const r = await authApi.register(username, email, password)
      await handleAuth(r.token, r.user)
    },
    logout: () => {
      tokenStore.set(null); userStore.set(null)
      setToken(null); setUser(null)
    },
  }

  if (sso) { /* read side-effect: handoff consumed in constructor */ }

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}
