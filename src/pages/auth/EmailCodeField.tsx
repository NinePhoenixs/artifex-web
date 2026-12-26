/**
 * @name EmailCodeField
 * @description 邮箱验证码发送、重试和按邮箱计算的等待时间
 * @author Codex
 * @date 2026/12/20 12:19
 */
import { useEffect, useState } from 'react'
import { Button, Form, Input, type FormInstance } from 'antd'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import { getAuthOptions, sendEmailCode } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import { emailRules } from './formErrors'

interface EmailWithCodeProps {
  form: FormInstance
  purpose: 'login' | 'register' | 'reset_password'
  onFeedback: (message: string) => void
}

/** 登录、注册、重设密码共用。等待时间按邮箱计算，切换到后台也不延长。 */
export default function EmailWithCode({ form, purpose, onFeedback }: EmailWithCodeProps) {
  const { data: options } = useQuery({ queryKey: qk.authOptions(), queryFn: getAuthOptions })
  const email = (Form.useWatch<string>('email', form) ?? '').trim().toLowerCase()
  const [deadlines, setDeadlines] = useState(() => new Map<string, number>())
  const [now, setNow] = useState(Date.now)
  const left = Math.max(0, Math.ceil(((deadlines.get(email) ?? 0) - now) / 1000))
  const waiting = [...deadlines.values()].some((until) => until > now)
  const delivery = useMutation({
    mutationFn: (address: string) => sendEmailCode(address, purpose),
    networkMode: 'always',
    retry: false,
  })

  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [waiting])

  const clearCode = () => {
    form.setFieldValue('emailCode', '')
    onFeedback('')
  }

  const send = async () => {
    if (delivery.isPending || left > 0) return
    onFeedback('')
    try {
      await form.validateFields(['email'])
    } catch {
      return
    }
    delivery.mutate(email, {
      onSuccess: () => {
        clearCode()
        const sentAt = Date.now()
        const until = sentAt + (options?.emailCodeResendSeconds ?? 60) * 1000
        setNow(sentAt)
        setDeadlines((prev) => new Map([...prev].filter(([, end]) => end > sentAt)).set(email, until))
      },
      onError: (err) => {
        if (err instanceof ApiError && err.field === 'email') {
          form.setFields([{ name: 'email', errors: [err.message] }])
        } else {
          onFeedback(err instanceof ApiError ? err.message : '验证码发送失败，请稍后重试')
        }
      },
    })
  }

  const success = purpose === 'reset_password'
    ? '如果该邮箱已注册，验证码将发送至该邮箱。'
    : '验证码已发送，10 分钟内有效。'

  return (
    <>
      <Form.Item label="邮箱" required extra={left > 0 && <span role="status">{success}</span>}>
        <div style={{ display: 'flex', gap: 8 }}>
          <Form.Item name="email" rules={emailRules} noStyle>
            <Input size="large" aria-label="邮箱" autoComplete="email" inputMode="email" readOnly={delivery.isPending}
              onChange={clearCode} style={{ flex: 1, minWidth: 0 }} />
          </Form.Item>
          <Button size="large" onClick={send} loading={delivery.isPending} disabled={left > 0} style={{ minWidth: 116 }}>
            {left > 0 ? `${left} 秒后重发` : '发验证码'}
          </Button>
        </div>
      </Form.Item>
      <Form.Item label="邮箱验证码" name="emailCode" preserve={false} rules={[
        { required: true, message: '请填写验证码' },
        { pattern: /^\d{6}$/, message: '请填写 6 位数字验证码', validateTrigger: 'onBlur' },
      ]} validateTrigger={['onChange', 'onBlur']}>
        <Input size="large" inputMode="numeric" maxLength={6} placeholder="6 位数字" autoComplete="one-time-code" />
      </Form.Item>
    </>
  )
}
