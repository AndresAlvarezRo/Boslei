// Shared with Centro-Hogar: the same token works across portal, HomeLearN and Boslei.
// Boslei reads an SSO payload from the URL hash (`#sso=…`) if the portal
// launched it that way, otherwise falls back to its own login screen.

export interface User {
  id: number
  username: string
  email: string
  userCode: string
  isAdmin: boolean
  profilePic?: string | null
  biography?: string | null
  createdAt: string
}

export interface LoginResponse {
  success: boolean
  token: string
  user: User
}

const TOKEN_KEY = 'boslei_token'
const USER_KEY  = 'boslei_user'

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t)
      else localStorage.removeItem(TOKEN_KEY)
    } catch {}
  },
}

export const userStore = {
  get: (): User | null => {
    try {
      const raw = localStorage.getItem(USER_KEY)
      return raw ? JSON.parse(raw) as User : null
    } catch { return null }
  },
  set: (u: User | null) => {
    try {
      if (u) localStorage.setItem(USER_KEY, JSON.stringify(u))
      else localStorage.removeItem(USER_KEY)
    } catch {}
  },
}

// Consume SSO handoff from the portal — #sso=base64(JSON({token,user}))
export function consumeSSO(): boolean {
  try {
    const hash = window.location.hash
    if (!hash.startsWith('#sso=')) return false
    const payload = hash.slice(5)
    const json = decodeURIComponent(escape(atob(payload)))
    const data = JSON.parse(json) as { token: string; user: User }
    if (data.token && data.user) {
      tokenStore.set(data.token)
      userStore.set(data.user)
      // Strip the hash from the URL without a reload
      history.replaceState(null, '', window.location.pathname + window.location.search)
      return true
    }
  } catch { /* bad payload, ignore */ }
  return false
}

export class ApiError extends Error {
  status: number
  data: unknown
  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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
    throw new ApiError(msg, res.status, data)
  }
  return data as T
}

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (username: string, email: string, password: string) =>
    apiRequest<LoginResponse>('/auth/register', { method: 'POST', body: JSON.stringify({ username, email, password }) }),
  me: () => apiRequest<{ user: User }>('/auth/me'),
  bootstrap: () => apiRequest<{ workspace: Workspace | null; created: boolean }>('/bootstrap', { method: 'POST' }),
}

export interface Workspace {
  id: number
  name: string
  slug: string
  description: string | null
  color: string
  icon: string
  owner_id: number
  created_at: string
  project_count?: number
}
