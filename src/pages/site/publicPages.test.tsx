/**
 * @name publicPages.test
 * @description 未登录时的注册策略和不同内容的生产示例
 * @author Codex
 * @date 2026/12/20 12:27
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { qk } from '@/api/queryKeys'
import { CONTENT_STEPS } from '@/constants/stage'
import LoginPage from '@/pages/auth/LoginPage'
import HomePage from './HomePage'

vi.mock('./parts', async (original) => ({
  ...await original<typeof import('./parts')>(),
  REDUCE: true,
}))

function setup(path: string, registration: 'open' | 'invite_only') {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(qk.authOptions(), { registration, emailCodeResendSeconds: 60 })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        {path === '/' ? <HomePage /> : <LoginPage />}
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

it('仅邀请注册时普通入口不承诺自动注册', () => {
  setup('/login', 'invite_only')
  expect(screen.getByText(/新用户请从团队邀请链接进入/)).toBeVisible()
  expect(screen.queryByText(/自动注册/)).not.toBeInTheDocument()
  expect(screen.queryByText('登录 / 注册')).not.toBeInTheDocument()
})

it('通过团队邀请打开登录页时说明加入团队', () => {
  setup('/login?next=%2Fjoin%2Fexample', 'invite_only')
  expect(screen.getByText(/将加入邀请你的团队/)).toBeVisible()
  expect(screen.getByText('登录 / 注册')).toBeVisible()
})

it('切换生产示例时同时切换正文、检查标准和交付内容，保留相同的四个步骤', async () => {
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
  const user = userEvent.setup()
  const { container } = setup('/', 'open')
  const preview = () => container.querySelector<HTMLElement>('.ws-win')!
  for (const [label, body, check, output] of [
    ['每周行业简报', '本周跟踪的家居品牌', '只保留本周信息', '复制简报正文'],
    ['新品上架种草笔记', '午休时把毯子搭在肩上', '描述符合商品资料', '正文和封面打包下载'],
    ['港校新开专业介绍', '准备申请人工智能硕士', '申请要求有出处', '正文和配图打包下载'],
  ]) {
    preview().scrollIntoView = vi.fn()
    await user.click(screen.getByRole('button', { name: label }))
    const panel = preview()
    expect(panel).toHaveTextContent(body)
    expect(within(panel).getByText(check)).toBeInTheDocument()
    expect(panel.querySelector('.ws-aw-steps')).toHaveTextContent(output)
    expect(panel.querySelector('.ws-demo-status')).toHaveTextContent(output)
    expect([...panel.querySelectorAll('.ws-step b')].map((el) => el.textContent)).toEqual(CONTENT_STEPS)
  }
  const input = screen.getByRole('textbox', { name: '描述你要持续产出的内容' })
  await user.clear(input)
  await user.type(input, '读书分享{Enter}')
  expect(screen.getByRole('status')).toHaveTextContent('暂时没有匹配这个主题的示例')
})
