/** @author Codex 平台观测入口与返回筛选，2026/12/26 22:02 */
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import ConsoleLayout from './ConsoleLayout'
import TracesPage from '@/pages/admin/TracesPage'
import TraceDetailPage from '@/pages/admin/TraceDetailPage'

const session = vi.hoisted(() => ({ isPlatformAdmin: false }))
vi.mock('@/session/SessionContext', () => ({ useSession: () => session }))
vi.mock('@/components/space/SpaceSwitcher', () => ({ default: () => null }))
vi.mock('@/components/space/UserMenu', () => ({ default: () => null }))
vi.mock('@/components/OfflineBanner', () => ({ default: () => null }))
vi.mock('@/api/endpoints', () => ({
  listAdminSpaces: async () => ({ items: [] }),
  getTraceTree: async () => ({ items: [] }),
  listTraceScores: async () => ({ items: [] }),
  listTraces: async ({ failed }: { failed: boolean }) => ({
    items: failed ? [{
      name: 'production 试产失败样本', kind: 'production', status: 'error',
      spanId: 's', bizId: 'job-1', bizType: 'production', startedAt: '2026-12-26T00:00:00Z',
      totalCost: 0, totalInputTokens: 1, totalOutputTokens: 1, durationMs: 20,
    }] : [],
  }),
}))

afterEach(() => vi.unstubAllGlobals())

function mount(admin: boolean) {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  session.isPlatformAdmin = admin
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/jobs']}>
      <Routes>
        <Route element={<ConsoleLayout />}>
          <Route path="/jobs" element={<div>任务列表</div>} />
          <Route path="/admin/traces" element={<TracesPage />} />
          <Route path="/admin/traces/:bizType/:bizId" element={<TraceDetailPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>)
}

it('成员只有生产记录，没有重复的观测菜单', () => {
  mount(false)
  expect(screen.getByText('任务列表')).toBeVisible()
  expect(screen.queryByText(/空间观测|平台观测|平台管理/)).toBeNull()
})

it('管理员从侧栏直达平台观测，查看任务后返回仍只看失败', async () => {
  mount(true)
  fireEvent.click(screen.getByText('平台管理'))
  fireEvent.click(await screen.findByRole('switch'))
  fireEvent.click(await screen.findByText('job-1'))
  fireEvent.click(await screen.findByText(/返回观测列表/))
  expect(await screen.findByRole('switch')).toBeChecked()
  expect(await screen.findByText('job-1')).toBeVisible()
})
