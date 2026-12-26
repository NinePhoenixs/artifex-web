/**
 * @name EmailCodeField.test
 * @description 验证码发送反馈、重试与邮箱切换
 * @author Codex
 * @date 2026/12/20 12:14
 */
import { useState } from 'react'
import { Form } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { qk } from '@/api/queryKeys'
import EmailWithCode from './EmailCodeField'

function EmailForm({ purpose }: { purpose: 'login' | 'reset_password' }) {
  const [form] = Form.useForm()
  const [error, setError] = useState('')
  return (
    <Form form={form} initialValues={{ email: 'first@example.org' }}>
      {error && <div role="alert">{error}</div>}
      <EmailWithCode form={form} purpose={purpose} onFeedback={setError} />
    </Form>
  )
}

function setup(purpose: 'login' | 'reset_password' = 'login') {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(qk.authOptions(), { registration: 'open', emailCodeResendSeconds: 45 })
  render(<QueryClientProvider client={client}><EmailForm purpose={purpose} /></QueryClientProvider>)
  return user
}

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  // antd Form 卸载后仍有 10ms 的校验提示防抖回调，须在 jsdom 退出前执行完。
  await new Promise((resolve) => setTimeout(resolve, 10))
})

it('发送失败不倒计时，重试成功后清除旧错误并使用服务端的重发间隔', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'EMAIL_UNAVAILABLE', message: '发信未配置' }), { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  const user = setup()
  const button = screen.getByRole('button', { name: '发验证码' })
  await user.click(button)
  expect(await screen.findByText('发信未配置')).toBeInTheDocument()
  expect(button).toBeEnabled()
  expect(screen.queryByText(/秒后重发/)).not.toBeInTheDocument()
  await user.click(button)
  expect(await screen.findByRole('status')).toHaveTextContent('已发送')
  expect(button).toHaveTextContent('45 秒后重发')
  expect(button).toBeDisabled()
  expect(screen.queryByText('发信未配置')).not.toBeInTheDocument()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('更换邮箱后清除旧验证码与成功反馈，回到原邮箱仍需等候', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
  const user = setup()
  const button = screen.getByRole('button', { name: '发验证码' })
  await user.click(button)
  await screen.findByRole('status')
  const code = screen.getByPlaceholderText('6 位数字')
  await user.type(code, '123456')
  const email = screen.getByDisplayValue('first@example.org')
  await user.clear(email)
  await user.type(email, 'other@example.org')
  expect(code).toHaveValue('')
  expect(button).toBeEnabled()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  await user.clear(email)
  await user.type(email, 'first@example.org')
  expect(button).toBeDisabled()
})

it('找回密码不显示账号是否存在', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
  const user = setup('reset_password')
  await user.click(screen.getByRole('button', { name: '发验证码' }))
  expect(await screen.findByRole('status')).toHaveTextContent('如果该邮箱已注册')
})
