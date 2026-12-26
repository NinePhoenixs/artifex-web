/**
 * @name IllustrationSection.test
 * @description 常用配图路径、旧配方和指定图型的表单交互
 * @author Codex
 * @date 2026/12/21 09:36
 */
import { useState } from 'react'
import { Form } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { IllustrationSetting, Layout } from '@/api/types'
import IllustrationSection from './IllustrationSection'
import { imageForm, imageSetting, type ImageForm } from './formMapping'

vi.mock('@/hooks/useAgents', () => ({ useAgents: () => ({ data: { items: [] } }) }))
vi.mock('@/api/endpoints', () => ({ listProviders: async () => ({ items: [] }) }))
vi.mock('./AssetPicker', () => ({ default: () => <span>素材选择区</span> }))

const base: IllustrationSetting = { enabled: true, imageRatio: '3:4', imageCount: 3 }

afterEach(() => vi.unstubAllGlobals())

interface EditorProps {
  data?: IllustrationSetting
  disabled?: boolean
  layout?: Layout
}

function Editor({ data = base, disabled = false, layout = 'note' }: EditorProps) {
  const [form] = Form.useForm()
  const [expanded, setExpanded] = useState(false)
  const images = Form.useWatch('illustration', { form, preserve: true }) as ImageForm | undefined
  return (
    <Form form={form} initialValues={{ illustration: imageForm(data) }} disabled={disabled}>
      <IllustrationSection images={images ?? imageForm(data)} layout={layout} disabled={disabled}
        expanded={expanded} onExpand={setExpanded} />
      <output>{JSON.stringify(imageSetting(images ?? imageForm(data)))}</output>
      <button type="button" onClick={() => form.validateFields().catch(() => {})}>检查设置</button>
    </Form>
  )
}

function setup(data?: IllustrationSetting, disabled?: boolean, layout?: Layout) {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  render(<QueryClientProvider client={new QueryClient()}><Editor data={data} disabled={disabled} layout={layout} /></QueryClientProvider>)
  return userEvent.setup()
}

it('笔记把封面计入顶部图集，加减和去掉封面都更新排版示意', async () => {
  const user = setup()
  const both = screen.getByRole('radio', { name: '封面和插图' })
  const inline = screen.getByRole('radio', { name: '仅插图' })
  expect(both).toHaveAttribute('aria-description', '顶部图集共 3 张，封面在前')
  await user.click(screen.getByRole('button', { name: '减少插图' }))
  expect(both).toHaveAttribute('aria-description', '顶部图集共 2 张，封面在前')
  await user.click(inline)
  expect(inline).toHaveAttribute('aria-description', '顶部放 1 张配图，无封面')
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":1')
})

it('文章在标题下放封面，插图放在正文中，预览其他选项不修改仅封面的老配方', async () => {
  const user = setup({ ...base, imageCount: 1, imageRatio: '16:9' }, false, 'article')
  const both = screen.getByRole('radio', { name: '封面和插图' })
  expect(screen.getByRole('radio', { name: '仅封面' })).toHaveAttribute('aria-description', '标题下放封面，正文无插图')
  expect(both).toHaveAttribute('aria-description', '标题下放封面，正文穿插 2 张插图')
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":1')
  await user.click(both)
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":3')
  await user.click(screen.getByRole('button', { name: '增加插图' }))
  expect(both).toHaveAttribute('aria-description', '标题下放封面，正文穿插 3 张插图')
})

it('指定图型后笔记小样只用选中的类型，恢复自动不改动比例和模板配色', async () => {
  const user = setup({ ...base, methods: ['card'], theme: 'coral', imageRatio: '9:16' })
  const group = screen.getByRole('radiogroup', { name: '配图排版' })
  expect(group.querySelector('[data-art="card"]')).toBeInTheDocument()
  expect(group.querySelector('[data-art]:not([data-art="card"])')).toBeNull()
  await user.click(screen.getByRole('button', { name: '恢复自动' }))
  expect(group.querySelector('[data-art="scene"]')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('"theme":"coral"')
  expect(screen.getByRole('status')).toHaveTextContent('"imageRatio":"9:16"')
})

it('只选成品布局就能自动配图，不用选择画师、图型和素材', async () => {
  const user = setup({ ...base, enabled: false })
  expect(screen.getByRole('radio', { name: '纯文字' })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: '封面和插图' }))
  expect(screen.getByText('自动匹配')).toBeVisible()
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.queryByText(/图片模型未/)).toBeNull()
  expect(screen.queryByText('素材选择区')).toBeNull()
  expect(screen.getByText('品牌署名')).not.toBeVisible()
  await user.click(screen.getByRole('button', { name: '增加插图' }))
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":4')
  await user.click(screen.getByRole('radio', { name: '仅封面' }))
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":1')
  await user.click(screen.getByRole('radio', { name: '仅插图' }))
  expect(screen.getByRole('status')).toHaveTextContent('"imageCount":3')
})

it('按用途选多种图型，恢复自动后不保留图型限制', async () => {
  const user = setup()
  await user.click(screen.getByRole('button', { name: '指定类型' }))
  expect(screen.getAllByRole('checkbox')).toHaveLength(8)
  await user.click(screen.getByRole('checkbox', { name: /操作步骤/ }))
  await user.click(screen.getByRole('checkbox', { name: /数据对比/ }))
  expect(screen.getByRole('status')).toHaveTextContent('"methods":["flow","chart"]')
  await user.click(screen.getByRole('button', { name: '恢复自动' }))
  expect(screen.getByRole('status')).not.toHaveTextContent('methods')
  expect(screen.getByText('自动匹配')).toBeVisible()
})

it('旧配方的仅插图和必需要求按原样显示，缺少指定素材时直接提示', async () => {
  const user = setup({ ...base, cover: 'none', inline: 'required', methods: ['screenshot'] })
  expect(screen.getByRole('radio', { name: '仅插图' })).toBeChecked()
  expect(screen.getByText(/插图必需/)).toBeVisible()
  expect(screen.getByText('素材选择区')).toBeVisible()
  await user.click(screen.getByRole('button', { name: '检查设置' }))
  await waitFor(() => expect(screen.getByText(/请选择.*真实截图/)).toBeVisible())
  await user.click(screen.getByRole('button', { name: '恢复自动' }))
  await waitFor(() => expect(screen.queryByText(/请选择.*真实截图/)).not.toBeInTheDocument())
})

it('只选 AI 但没有可用画师时，提示恢复自动', async () => {
  const user = setup({ ...base, methods: ['scene'] })
  expect(await screen.findByText(/当前画师不可用/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: '恢复自动' }))
  expect(screen.queryByText(/当前画师不可用/)).toBeNull()
})

it('只读配方允许查看设置，但不能更改成品、插图数量或指定图型', async () => {
  const user = setup(base, true)
  expect(screen.getByRole('radio', { name: '纯文字' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '减少插图' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: '指定类型' }))
  expect(screen.getByRole('checkbox', { name: /要点清单/ })).toBeDisabled()
})
