import { describe, expect, it, vi } from 'vitest'
import { isAuthenticated } from '../../server/auth-middleware'
import { listKanbanCards } from '../../server/kanban-backend'
import { Route } from './swarm-kanban'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => options,
}))
vi.mock('../../server/auth-middleware', () => ({
  isAuthenticated: vi.fn(() => true),
}))
vi.mock('../../server/kanban-backend', () => ({
  listKanbanCards: vi.fn(),
  getKanbanBackendMeta: () => ({ id: 'hermes-proxy' }),
}))

type KanbanMethod = 'GET' | 'POST' | 'PATCH'
const handlers = (
  Route as unknown as {
    server: {
      handlers: Record<
        KanbanMethod,
        (context: { request: Request }) => Promise<Response>
      >
    }
  }
).server.handlers

function requestKanban(method: KanbanMethod = 'GET'): Promise<Response> {
  const request = new Request('http://localhost/api/swarm-kanban', { method })
  return handlers[method]({ request })
}

describe('/api/swarm-kanban', () => {
  it.each(['GET', 'POST', 'PATCH'] as const)(
    'requires a Workspace session for %s',
    async (method) => {
      vi.mocked(isAuthenticated).mockReturnValueOnce(false)
      expect((await requestKanban(method)).status).toBe(401)
    },
  )

  it('returns a 504 response when the board backend times out', async () => {
    vi.mocked(listKanbanCards).mockRejectedValueOnce(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError',
      ),
    )

    const response = await requestKanban()
    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Kanban backend timed out',
    })
  })

  it('returns the recovered board from the same backend', async () => {
    vi.mocked(listKanbanCards).mockResolvedValueOnce([])

    const response = await requestKanban()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      ok: true,
      cards: [],
      backend: { id: 'hermes-proxy' },
    })
  })
})
