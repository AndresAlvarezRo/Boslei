// Thin typed client for every Boslei endpoint. All requests go through
// /api/* which the nginx container proxies to the Node backend.

import { apiRequest } from '../auth/api'

// ── Types ────────────────────────────────────────────────────────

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

export type ProjectSource = 'native' | 'notion' | 'trello' | 'jira' | 'monday' | 'github' | 'linear' | 'asana'
export type Methodology = 'kanban' | 'scrum' | 'timeline' | 'none'

export interface Project {
  id: number
  workspace_id: number
  name: string
  key: string
  description: string | null
  color: string
  icon: string
  source: ProjectSource
  source_ref: string | null
  integration_id: number | null
  methodology: Methodology
  status: string
  created_by: number
  next_ticket_num: number
  last_synced_at: string | null
  created_at: string
  workspace_name?: string
  ticket_count?: number
  done_count?: number
  active_sprints?: number
}

export type SyncDirection = 'pull' | 'push' | 'both'

export interface SyncResult {
  direction: SyncDirection
  remoteName?: string
  counts?: {
    columns?: number
    labels?: number
    tickets?: { created: number; updated: number } | { created: number; updated: number; skipped: number }
  }
  pull?: SyncResult
  push?: SyncResult
}

export interface Column {
  id: number
  project_id: number
  name: string
  color: string
  position: number
  is_done: boolean
}

export interface Label {
  id: number
  project_id: number
  name: string
  color: string
}

export interface Sprint {
  id: number
  project_id: number
  name: string
  goal: string | null
  status: 'planned' | 'active' | 'completed'
  starts_at: string | null
  ends_at: string | null
  created_at: string
  completed_at: string | null
  project_name?: string
  project_color?: string
  ticket_count?: number
  done_count?: number
}

export interface Ticket {
  id: number
  project_id: number
  ticket_num: number
  title: string
  description: string | null
  type: 'task' | 'bug' | 'story' | 'epic' | 'subtask'
  status: string
  priority: 'low' | 'medium' | 'high' | 'urgent'
  column_id: number | null
  sprint_id: number | null
  parent_id: number | null
  assignee_id: number | null
  reporter_id: number | null
  estimate: number | null
  progress: number
  position: number
  due_date: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
  assignee_username?: string | null
  reporter_username?: string | null
  labels?: Label[]
  comment_count?: number
}

export interface Comment {
  id: number
  ticket_id: number
  author_id: number
  body: string
  created_at: string
  updated_at: string
  author_username?: string
}

export interface CalendarEvent {
  id: number
  workspace_id: number | null
  project_id: number | null
  user_id: number
  title: string
  description: string | null
  color: string
  kind: 'event' | 'deadline' | 'milestone' | 'sprint'
  starts_at: string
  ends_at: string | null
  all_day: boolean
  linked_ticket: number | null
  project_name?: string
  project_color?: string
}

export interface CalendarPayload {
  events: CalendarEvent[]
  dueTickets: Array<{
    id: number; ticket_num: number; title: string; priority: string; due_date: string;
    project_id: number; project_name: string; project_color: string; project_key: string;
  }>
  sprints: Array<{
    id: number; name: string; starts_at: string; ends_at: string;
    project_name: string; project_color: string; project_key: string;
  }>
}

export interface Template {
  id: number
  owner_id: number | null
  name: string
  description: string | null
  icon: string
  color: string
  methodology: Methodology
  category: string
  is_official: boolean
  blueprint: unknown
  created_at: string
}

export interface IntegrationProvider {
  id: string
  name: string
  icon: string
  color: string
  description: string
  fields: Array<{ key: string; label: string; type: string; required?: boolean }>
  capabilities: string[]
}

export interface Integration {
  id: number
  provider: string
  label: string | null
  status: string
  last_synced: string | null
  created_at: string
  summary?: { hasToken: boolean; label: string | null }
}

export interface StatsOverview {
  counts: {
    workspaces: number
    projects: number
    tickets: number
    done_tickets: number
    active_sprints: number
    integrations: number
  }
  myTickets: Array<Ticket & { project_key: string; project_name: string; project_color: string; column_name: string; column_done: boolean }>
  dueSoon: Array<{ id: number; ticket_num: number; title: string; priority: string; due_date: string; project_key: string; project_name: string; project_color: string }>
  activity: Array<{
    id: number; verb: string; meta: Record<string, unknown>; created_at: string;
    actor: string; project_name: string | null; project_key: string | null; project_color: string | null;
    ticket_title: string | null; ticket_num: number | null;
  }>
}

// ── API ──────────────────────────────────────────────────────────

export const bosleiApi = {
  // Workspaces
  listWorkspaces:   () => apiRequest<{ workspaces: Workspace[] }>('/workspaces'),
  getWorkspace:     (id: number) => apiRequest<{ workspace: Workspace }>(`/workspaces/${id}`),
  createWorkspace:  (body: { name: string; description?: string; color?: string; icon?: string }) =>
    apiRequest<{ workspace: Workspace }>('/workspaces', { method: 'POST', body: JSON.stringify(body) }),
  updateWorkspace:  (id: number, body: Partial<Workspace>) =>
    apiRequest<{ workspace: Workspace }>(`/workspaces/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteWorkspace:  (id: number) => apiRequest<{ success: true }>(`/workspaces/${id}`, { method: 'DELETE' }),

  // Projects
  listProjects: (workspaceId?: number) => apiRequest<{ projects: Project[] }>(`/projects${workspaceId ? `?workspaceId=${workspaceId}` : ''}`),
  getProject:   (id: number) => apiRequest<{ project: Project; columns: Column[]; labels: Label[]; sprints: Sprint[]; tickets: Ticket[] }>(`/projects/${id}`),
  createProject: (body: {
    workspaceId: number; name: string; description?: string; color?: string; icon?: string;
    source?: ProjectSource; sourceRef?: string; integrationId?: number | null;
    methodology?: Methodology; templateId?: number | null;
  }) => apiRequest<{ project: Project }>('/projects', { method: 'POST', body: JSON.stringify(body) }),
  syncProject: (id: number, body: { integrationId?: number | null; direction?: SyncDirection }) =>
    apiRequest<{ success: true; result: SyncResult }>(`/projects/${id}/sync`, { method: 'POST', body: JSON.stringify(body) }),
  updateProject: (id: number, body: Partial<Project>) =>
    apiRequest<{ project: Project }>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteProject: (id: number) => apiRequest<{ success: true }>(`/projects/${id}`, { method: 'DELETE' }),

  // Columns / labels
  createColumn: (projectId: number, body: { name: string; color?: string; is_done?: boolean }) =>
    apiRequest<{ column: Column }>(`/projects/${projectId}/columns`, { method: 'POST', body: JSON.stringify(body) }),
  updateColumn: (projectId: number, colId: number, body: Partial<Column>) =>
    apiRequest<{ column: Column }>(`/projects/${projectId}/columns/${colId}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteColumn: (projectId: number, colId: number) =>
    apiRequest<{ success: true }>(`/projects/${projectId}/columns/${colId}`, { method: 'DELETE' }),
  createLabel:  (projectId: number, body: { name: string; color?: string }) =>
    apiRequest<{ label: Label }>(`/projects/${projectId}/labels`, { method: 'POST', body: JSON.stringify(body) }),
  deleteLabel:  (projectId: number, labelId: number) =>
    apiRequest<{ success: true }>(`/projects/${projectId}/labels/${labelId}`, { method: 'DELETE' }),

  // Tickets
  createTicket: (body: {
    projectId: number; title: string; description?: string; type?: string; priority?: string;
    columnId?: number | null; sprintId?: number | null; assigneeId?: number | null;
    dueDate?: string | null; estimate?: number | null; labelIds?: number[]; parentId?: number | null;
  }) => apiRequest<{ ticket: Ticket }>('/tickets', { method: 'POST', body: JSON.stringify(body) }),
  getTicket: (id: number) => apiRequest<{ ticket: Ticket; comments: Comment[]; labels: Label[] }>(`/tickets/${id}`),
  updateTicket: (id: number, body: Partial<Ticket> & { columnId?: number | null; sprintId?: number | null }) =>
    apiRequest<{ ticket: Ticket }>(`/tickets/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteTicket: (id: number) => apiRequest<{ success: true }>(`/tickets/${id}`, { method: 'DELETE' }),
  setTicketLabels: (id: number, labelIds: number[]) =>
    apiRequest<{ success: true }>(`/tickets/${id}/labels`, { method: 'PUT', body: JSON.stringify({ labelIds }) }),
  reorderTickets: (columnId: number, orderedIds: number[]) =>
    apiRequest<{ success: true }>(`/tickets/reorder`, { method: 'POST', body: JSON.stringify({ columnId, orderedIds }) }),
  addComment: (ticketId: number, body: string) =>
    apiRequest<{ comment: Comment }>(`/tickets/${ticketId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),

  // Sprints
  listSprints: (projectId?: number) =>
    apiRequest<{ sprints: Sprint[] }>(`/sprints${projectId ? `?projectId=${projectId}` : ''}`),
  createSprint: (body: { projectId: number; name: string; goal?: string; startsAt?: string; endsAt?: string; status?: string }) =>
    apiRequest<{ sprint: Sprint }>('/sprints', { method: 'POST', body: JSON.stringify(body) }),
  updateSprint: (id: number, body: Partial<Sprint> & { startsAt?: string; endsAt?: string }) =>
    apiRequest<{ sprint: Sprint }>(`/sprints/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteSprint: (id: number) => apiRequest<{ success: true }>(`/sprints/${id}`, { method: 'DELETE' }),
  addSprintTickets: (id: number, ticketIds: number[]) =>
    apiRequest<{ success: true }>(`/sprints/${id}/tickets`, { method: 'POST', body: JSON.stringify({ ticketIds }) }),

  // Calendar
  getCalendar: (year: number, month: number) =>
    apiRequest<CalendarPayload>(`/calendar?year=${year}&month=${month}`),
  createEvent: (body: {
    title: string
    startsAt: string
    endsAt?: string
    allDay?: boolean
    color?: string
    kind?: CalendarEvent['kind']
    description?: string
    workspaceId?: number | null
    projectId?: number | null
    linkedTicket?: number | null
  }) =>
    apiRequest<{ event: CalendarEvent }>('/calendar', { method: 'POST', body: JSON.stringify(body) }),
  deleteEvent: (id: number) => apiRequest<{ success: true }>(`/calendar/${id}`, { method: 'DELETE' }),

  // Templates
  listTemplates:  () => apiRequest<{ templates: Template[] }>('/templates'),
  createTemplate: (body: Partial<Template> & { name: string; blueprint: unknown }) =>
    apiRequest<{ template: Template }>('/templates', { method: 'POST', body: JSON.stringify(body) }),
  deleteTemplate: (id: number) => apiRequest<{ success: true }>(`/templates/${id}`, { method: 'DELETE' }),
  exportProjectTemplate: (projectId: number, body: { name?: string; description?: string }) =>
    apiRequest<{ template: Template }>(`/templates/from-project/${projectId}`, { method: 'POST', body: JSON.stringify(body) }),

  // Integrations
  listProviders: () => apiRequest<{ providers: IntegrationProvider[] }>('/integrations/providers'),
  listIntegrations: () => apiRequest<{ integrations: Integration[] }>('/integrations'),
  createIntegration: (body: { provider: string; label?: string; config: Record<string, unknown> }) =>
    apiRequest<{ integration: Integration }>('/integrations', { method: 'POST', body: JSON.stringify(body) }),
  syncIntegration: (id: number) =>
    apiRequest<{ success: true; synced: string; pulled: Record<string, number>; note: string }>(`/integrations/${id}/sync`, { method: 'POST' }),
  deleteIntegration: (id: number) => apiRequest<{ success: true }>(`/integrations/${id}`, { method: 'DELETE' }),

  // Stats
  overview: () => apiRequest<StatsOverview>('/stats/overview'),
}
