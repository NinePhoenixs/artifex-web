/** @author Codex 观测参数浏览器测试 2026/12/27 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TracePayload from './TracePayload'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

it('嵌套 JSON 能按字段展开、搜索和折叠，原文保持不变', async () => {
  const text = JSON.stringify({ content: '```json\n{"title":"整理书桌","tags":["整理"]}\n```' })
  const { container } = render(<TracePayload text={text} />)
  expect(screen.queryByText('整理书桌')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /内容/ }))
  await waitFor(() => expect(screen.getByText('整理书桌')).toBeVisible())
  fireEvent.click(screen.getByLabelText('全部折叠'))
  await waitFor(() => expect(screen.queryByText('整理书桌')).toBeNull())
  fireEvent.change(screen.getByPlaceholderText('搜索字段或内容'), { target: { value: '书桌' } })
  await waitFor(() => expect(screen.getByText('整理书桌')).toBeVisible())
  fireEvent.click(screen.getByText('原文'))
  expect(container.querySelector('pre')?.textContent).toBe(text)
})

it('截断的响应只显示记录原文，不推断缺失字段', () => {
  const text = '{"choices": [{"message":'
  const { container } = render(<TracePayload text={text} />)
  expect(container.querySelector('pre')?.textContent).toBe(text)
  expect(screen.queryByRole('tree')).toBeNull()
})
