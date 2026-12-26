/**
 * @name CopyEditor.test
 * @description 笔记副本的对照、复制和离开提醒
 * @author Codex
 * @date 2026/12/20
 */
import { App } from 'antd'
import { afterEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CopyGuardContext } from './CopyGuardContext'
import CopyEditor from './CopyEditor'
import type { PreviewContent } from './content'

afterEach(() => vi.unstubAllGlobals())

it('笔记副本：切换预览不丢修改，只复制纯文本，复制后解除离开提醒', async () => {
  // jsdom 没有尺寸观察器和伪元素样式，弹窗与话题选择器会读取它们。
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const styleOf = window.getComputedStyle.bind(window)
  vi.stubGlobal('getComputedStyle', (el: Element) => styleOf(el))
  const user = userEvent.setup()
  const dirty = vi.fn()
  const close = vi.fn()
  const original: PreviewContent = {
    layout: 'note', title: '玄关', body: '**先放钥匙**\n![图](image:2)', files: [], tags: ['收纳'], delivered: true,
  }
  render(
    <App>
      <CopyGuardContext.Provider value={dirty}>
        <CopyEditor original={original} onClose={close} />
      </CopyGuardContext.Provider>
    </App>,
  )
  const title = screen.getByRole('textbox', { name: '副本标题' })
  const body = screen.getByRole('textbox', { name: '副本正文' })
  expect(body).toHaveValue('先放钥匙')
  await user.type(title, '收纳')
  await user.type(body, '再挂外套')
  expect(dirty).toHaveBeenLastCalledWith(true)
  await user.click(screen.getByText('原稿'))
  expect(screen.getByText('玄关')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /复制文案/ })).toBeDisabled()
  await user.click(screen.getByText('副本预览'))
  expect(screen.getByText('玄关收纳')).toBeInTheDocument()
  expect(screen.getByText('先放钥匙再挂外套')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /复制文案/ }))
  expect(await navigator.clipboard.readText()).toBe('玄关收纳\n\n先放钥匙再挂外套\n\n#收纳')
  expect(dirty).toHaveBeenLastCalledWith(false)
  await user.click(screen.getByRole('button', { name: /关\s*闭/ }))
  expect(close).toHaveBeenCalledTimes(1)
  expect(original.title).toBe('玄关')
})
