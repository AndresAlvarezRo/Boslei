import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  applyPalette,
  themeCache,
  themesApi,
  type Theme,
} from './api'

const APP_SLUG = 'boslei'

interface ThemeState {
  catalog: Theme[]
  current: Theme | null
  preferences: Record<string, string>
  loading: boolean
  setAppTheme: (themeSlug: string) => Promise<void>
  clearAppTheme: () => Promise<void>
  refresh: () => Promise<void>
}

const ThemeCtx = createContext<ThemeState | null>(null)

export function useThemeState() {
  const ctx = useContext(ThemeCtx)
  if (!ctx) throw new Error('useThemeState must be used inside <ThemeProvider>')
  return ctx
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth()
  const [catalog, setCatalog] = useState<Theme[]>([])
  const [current, setCurrent] = useState<Theme | null>(() => themeCache.get(APP_SLUG))
  const [preferences, setPreferences] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState<boolean>(false)
  const lastSyncedUserRef = useRef<number | null>(null)

  // Apply cached palette immediately on mount so the first paint matches the
  // user's last-known choice before the API responds.
  useEffect(() => {
    if (current) applyPalette(current.palette)
  }, [current])

  const refresh = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [catRes, prefRes] = await Promise.all([
        themesApi.list(),
        themesApi.getUserThemes(APP_SLUG),
      ])
      setCatalog(catRes.themes)
      setPreferences(prefRes.preferences)
      if (prefRes.effective) {
        const t: Theme = {
          slug: prefRes.effective.slug,
          name: prefRes.effective.name,
          isDark: prefRes.effective.isDark,
          palette: prefRes.effective.palette,
        }
        setCurrent(t)
        applyPalette(t.palette)
        themeCache.set(APP_SLUG, t)
      }
    } catch (err) {
      console.warn('[boslei] theme refresh failed:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  // Sync only when the logged-in user changes, not on every token re-render.
  useEffect(() => {
    if (!user) {
      lastSyncedUserRef.current = null
      return
    }
    if (lastSyncedUserRef.current === user.id) return
    lastSyncedUserRef.current = user.id
    refresh()
  }, [user, refresh])

  const setAppTheme = useCallback(
    async (themeSlug: string) => {
      const theme = catalog.find((t) => t.slug === themeSlug)
      if (!theme) throw new Error(`Unknown theme: ${themeSlug}`)
      await themesApi.setUserTheme(APP_SLUG, themeSlug)
      setPreferences((p) => ({ ...p, [APP_SLUG]: themeSlug }))
      setCurrent(theme)
      applyPalette(theme.palette)
      themeCache.set(APP_SLUG, theme)
    },
    [catalog],
  )

  const clearAppTheme = useCallback(async () => {
    await themesApi.clearUserTheme(APP_SLUG)
    setPreferences((p) => {
      const next = { ...p }
      delete next[APP_SLUG]
      return next
    })
    await refresh()
  }, [refresh])

  const value = useMemo<ThemeState>(
    () => ({ catalog, current, preferences, loading, setAppTheme, clearAppTheme, refresh }),
    [catalog, current, preferences, loading, setAppTheme, clearAppTheme, refresh],
  )

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>
}
