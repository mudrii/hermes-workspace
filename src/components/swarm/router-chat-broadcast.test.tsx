/** @vitest-environment jsdom */
import { getByRole } from '@testing-library/dom'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RouterChat } from './router-chat'
import type { CrewMember } from '@/hooks/use-crew-status'

const builder: CrewMember = {
  id: 'builder',
  displayName: 'Builder',
  role: 'Builder',
  profileFound: true,
  gatewayState: 'running',
  processAlive: true,
  platforms: {},
  model: 'test',
  provider: 'test',
  lastSessionTitle: null,
  lastSessionAt: null,
  sessionCount: 0,
  messageCount: 0,
  toolCallCount: 0,
  totalTokens: 0,
  estimatedCostUsd: null,
  cronJobCount: 0,
  assignedTaskCount: 0,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('RouterChat broadcast', () => {
  it.each([
    {roomIds: ['retired-worker','builder'], expected: ['builder']},
    {roomIds: ['retired-worker'], expected: []},
    {roomIds: [], expected: ['builder','second']},
  ])('limits recipients for room $roomIds', async ({roomIds,expected}) => {
    const send = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(Response.json({ results: [] })))
    vi.stubGlobal('fetch', send)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      await act(() => root.render(<RouterChat
        members={[builder, {...builder, id: 'second'}]}
        roomIds={roomIds}
        selectedId={null}
        open
        onClose={() => {}}
        onResults={() => {}}
        seedMode="broadcast"
        seedPrompt="Check the build"
      />))
      const button = getByRole(container, 'button', {name: 'Broadcast to ' + expected.length})
      expect(button.hasAttribute('disabled')).toBe(expected.length === 0)
      await act(() => button.click())
    } finally {
      await act(() => root.unmount())
    }
    if (!expected.length) {
      expect(send).not.toHaveBeenCalled()
      return
    }
    expect(send).toHaveBeenCalledOnce()
    const [[url, init]] = send.mock.calls
    expect(url).toBe('/api/swarm-dispatch')
    expect(JSON.parse(String(init.body)).assignments).toMatchObject(expected.map(workerId => ({workerId})))
  })
})
