// Theme API client for Boslei. Centro-Hogar's backend is the source of truth
// for the catalog and per-user, per-app preferences. Same shape as the portal,
// but applyPalette also writes Boslei's legacy var names so existing CSS keeps
// working without a full sweep.

import { tokenStore } from '../auth/api'

export interface ThemePalette {
  bg: string
  surface: string
  surfaceAlt: string
  border: string
  borderHover: string
  text: string
  textSecondary: string
  textMuted: string
  accent1: string
  accent1Rgb: string
  accent2: string
  accent2Rgb: string
  accent3: string
  accent3Rgb: string
  success: string
  warning: string
  error: string
}

export interface Theme {
  slug: string
  name: string
  isDark: boolean
  palette: ThemePalette
}

export interface UserThemesResponse {
  preferences: Record<string, string>
  effective: (Theme & { source: 'app' | 'centro-hogar' | 'default' }) | null
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  }
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`/api${path}`, { ...init, headers, cache: 'no-store' })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`
    throw new Error(msg)
  }
  return data as T
}

export const themesApi = {
  list: () => request<{ themes: Theme[] }>('/themes'),
  getUserThemes: (appSlug?: string) =>
    request<UserThemesResponse>(
      `/user/themes${appSlug ? `?app=${encodeURIComponent(appSlug)}` : ''}`,
    ),
  setUserTheme: (appSlug: string, themeSlug: string) =>
    request<{ success: boolean }>(`/user/themes/${appSlug}`, {
      method: 'PUT',
      body: JSON.stringify({ themeSlug }),
    }),
  clearUserTheme: (appSlug: string) =>
    request<{ success: boolean }>(`/user/themes/${appSlug}`, {
      method: 'DELETE',
    }),
}

// Maps a palette JSON to CSS custom properties on :root. Writes both the
// canonical names every sibling app shares AND Boslei's legacy var names
// (--bg-0…4, --line, --accent, --accent-grad, --danger, --warn) so the
// existing stylesheet picks up the new theme without per-rule rewrites.
export function applyPalette(palette: ThemePalette) {
  const root = document.documentElement
  // Canonical palette
  root.style.setProperty('--bg', palette.bg)
  root.style.setProperty('--surface', palette.surface)
  root.style.setProperty('--surface-alt', palette.surfaceAlt)
  root.style.setProperty('--border', palette.border)
  root.style.setProperty('--border-hover', palette.borderHover)
  root.style.setProperty('--text', palette.text)
  root.style.setProperty('--text-secondary', palette.textSecondary)
  root.style.setProperty('--text-muted', palette.textMuted)
  root.style.setProperty('--accent1', palette.accent1)
  root.style.setProperty('--accent1-rgb', palette.accent1Rgb)
  root.style.setProperty('--accent2', palette.accent2)
  root.style.setProperty('--accent2-rgb', palette.accent2Rgb)
  root.style.setProperty('--accent3', palette.accent3)
  root.style.setProperty('--accent3-rgb', palette.accent3Rgb)
  root.style.setProperty('--success', palette.success)
  root.style.setProperty('--warning', palette.warning)
  root.style.setProperty('--error', palette.error)

  // Boslei legacy aliases — the existing globals.css references these.
  root.style.setProperty('--bg-0', palette.bg)
  root.style.setProperty('--bg-1', palette.bg)
  root.style.setProperty('--bg-2', palette.surface)
  root.style.setProperty('--bg-3', palette.surfaceAlt)
  root.style.setProperty('--bg-4', palette.borderHover)
  root.style.setProperty('--line', palette.border)
  root.style.setProperty('--line-strong', palette.borderHover)
  root.style.setProperty('--text-dim', palette.textSecondary)
  root.style.setProperty('--text-mute', palette.textMuted)
  root.style.setProperty('--accent', palette.accent1)
  root.style.setProperty('--accent-2', palette.accent2)
  root.style.setProperty(
    '--accent-grad',
    `linear-gradient(135deg, ${palette.accent1} 0%, ${palette.accent2} 100%)`,
  )
  root.style.setProperty('--danger', palette.error)
  root.style.setProperty('--warn', palette.warning)

  document.documentElement.style.colorScheme = palette ? (paletteIsDark(palette) ? 'dark' : 'light') : 'dark'
}

function paletteIsDark(p: ThemePalette): boolean {
  // Crude luminance check on the bg color. Good enough to pick light vs dark
  // for color-scheme without threading the catalog flag down to every caller.
  const m = /^#?([0-9a-f]{6})$/i.exec(p.bg.replace('#', ''))
  if (!m) return true
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum < 0.5
}

const CACHE_KEY = 'boslei_theme_cache_v1'

export const themeCache = {
  get(appSlug: string): Theme | null {
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      if (!raw) return null
      const map = JSON.parse(raw) as Record<string, Theme>
      return map[appSlug] || null
    } catch {
      return null
    }
  },
  set(appSlug: string, theme: Theme) {
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      const map = raw ? (JSON.parse(raw) as Record<string, Theme>) : {}
      map[appSlug] = theme
      localStorage.setItem(CACHE_KEY, JSON.stringify(map))
    } catch {}
  },
}
