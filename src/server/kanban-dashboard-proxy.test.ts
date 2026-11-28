import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
let stateDir: string

beforeEach(() => {
  stateDir = mkdtempSync(join(tmpdir(), 'workspace-kanban-test-'))
  vi.stubEnv('HERMES_WORKSPACE_STATE_DIR', stateDir)
  vi.stubEnv('HERMES_DASHBOARD_TOKEN', '')
  vi.stubEnv('HERMES_DASHBOARD_TOKEN_FILE', '')
  vi.stubEnv('CLAUDE_DASHBOARD_TOKEN', '')
  vi.stubEnv('HERMES_API_URL', 'http://127.0.0.1:35996')
  vi.resetModules()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  rmSync(stateDir, { recursive: true, force: true })
})

async function loadProxy() {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })))
  const { probeGateway } = await import('./gateway-capabilities')
  await probeGateway()
  fetchMock.mockReset()
  return import('./kanban-dashboard-proxy')
}

describe('Kanban dashboard transport', () => {
  it('uses the configured dashboard base and bearer for board reads and task writes', async () => {
    vi.stubEnv('HERMES_DASHBOARD_URL', 'https://dashboard.example/hermes/')
    vi.stubEnv('HERMES_DASHBOARD_TOKEN', 'test-dashboard-token')
    const { fetchDashboardKanbanBoard, createDashboardKanbanTask, updateDashboardKanbanTask } = await loadProxy()
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const task = { id: 'task-123', title: 'Example', status: 'ready' }
    fetchMock.mockResolvedValueOnce(Response.json({ columns: [] }))
    fetchMock.mockResolvedValueOnce(Response.json({ task }))
    fetchMock.mockResolvedValueOnce(Response.json({ task }))

    expect(await fetchDashboardKanbanBoard('project & tasks')).toEqual({ columns: [] })
    expect(await createDashboardKanbanTask({ title: 'Example' }, 'project & tasks')).toEqual(task)
    expect(await updateDashboardKanbanTask('task-123', { status: 'ready' }, 'project & tasks')).toEqual(task)

    const requests = fetchMock.mock.calls.map(([url, init]) => {
      const target = new URL(String(url))
      const headers = new Headers(init?.headers)
      expect(target.origin).toBe('https://dashboard.example')
      expect(target.searchParams.get('board')).toBe('project & tasks')
      expect(headers.get('Authorization')).toBe('Bearer test-dashboard-token')
      expect(headers.get('Content-Type')).toBe('application/json')
      expect(init?.redirect).toBe('error')
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      return [init?.method, target.pathname, init?.body]
    })
    expect(requests).toEqual([
      ['GET', '/hermes/api/plugins/kanban/board', undefined],
      ['POST', '/hermes/api/plugins/kanban/tasks', JSON.stringify({ title: 'Example' })],
      ['PATCH', '/hermes/api/plugins/kanban/tasks/task-123', JSON.stringify({ status: 'ready' })],
    ])
    expect(timeout.mock.calls).toEqual([[10_000], [10_000], [10_000]])
  })

  it('does not reuse the provisioned bearer for a runtime dashboard override', async () => {
    vi.stubEnv('HERMES_DASHBOARD_URL', 'https://dashboard.example/hermes')
    vi.stubEnv('HERMES_DASHBOARD_TOKEN', 'test-dashboard-token')
    const { listDashboardKanbanBoards } = await loadProxy()
    const { setDashboardUrl } = await import('./gateway-capabilities')
    setDashboardUrl('http://127.0.0.1:35998')
    fetchMock.mockResolvedValueOnce(Response.json({ boards: [], current: 'default' }))

    expect(await listDashboardKanbanBoards()).toEqual({ boards: [], current: 'default' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, request] = fetchMock.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:35998/api/plugins/kanban/boards')
    expect(new Headers(request?.headers).has('Authorization')).toBe(false)
    expect(request?.redirect).toBe('error')
  })

  it('uses the legacy loopback plugin without a bearer when its public page has no token', async () => {
    vi.stubEnv('HERMES_DASHBOARD_URL', 'http://127.0.0.1:35999')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fetchDashboardKanbanTask } = await loadProxy()
    fetchMock.mockResolvedValueOnce(new Response('<html>Legacy dashboard</html>'))
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 404 }))

    expect(await fetchDashboardKanbanTask('task-missing')).toBeNull()
    const [url, request] = fetchMock.mock.calls[1]
    expect(url).toBe('http://127.0.0.1:35999/api/plugins/kanban/tasks/task-missing')
    expect(new Headers(request?.headers).has('Authorization')).toBe(false)
    expect(request?.redirect).toBe('error')
  })
})
