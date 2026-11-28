import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getRouter } from './router'

describe('router route generation invalidation', () => {
  it('does not tell Vite to ignore the generated TanStack route tree', () => {
    const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8')

    expect(viteConfig).not.toContain("'**/routeTree.gen.ts'")
    expect(viteConfig).not.toContain('"**/routeTree.gen.ts"')
  })
})

describe('task detail routes', () => {
  it('registers each task detail under its own parent route', () => {
    const { routesById } = getRouter()

    expect(routesById['/api/claude-tasks/$taskId'].fullPath).toBe(
      '/api/claude-tasks/$taskId',
    )
    expect(routesById['/api/hermes-tasks/$taskId'].fullPath).toBe(
      '/api/hermes-tasks/$taskId',
    )
  })
})
