/**
 * @name DeliverySection.test
 * @description 检查标准与交付清单跟随当前配方，不沿用历史试产的版式和图片要求
 * @author Codex
 * @date 2026/12/20 11:41
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import DeliverySection, { CheckSection } from './DeliverySection'
import { imageForm } from './formMapping'

const illustrated = imageForm({
  enabled: true, imageCount: 3, imageRatio: '4:3', cover: 'required', inline: 'optional',
})
const textOnly = { ...illustrated, enabled: false }

it('交付按版式列出可拿到的文件，关闭配图后不残留图片目录', async () => {
  const user = userEvent.setup()
  const goTo = vi.fn()
  const view = render(<DeliverySection layout="article" images={illustrated} onSelect={goTo} />)
  expect(screen.getByText(/导出 Markdown/)).toBeInTheDocument()
  expect(screen.getByText(/最多 3 张/)).toBeInTheDocument()
  expect(screen.getByText(/images\//)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '配图设置' }))
  expect(goTo).toHaveBeenCalledWith('illustration')
  view.rerender(<DeliverySection layout="note" images={textOnly} onSelect={goTo} />)
  expect(screen.getByText(/标题、正文和话题/)).toBeInTheDocument()
  expect(screen.getByText(/正文\.md/)).toBeInTheDocument()
  expect(screen.getByText(/检查说明\.txt/)).toBeInTheDocument()
  expect(screen.queryByText(/导出 Markdown|images\/|下载图片/)).not.toBeInTheDocument()
})

it('成品检查区分封面、文章插图和笔记配图，只检查启用的项', () => {
  const view = render(<CheckSection layout="article" images={illustrated} onSelect={vi.fn()} />)
  expect(screen.getByText('封面')).toBeInTheDocument()
  expect(screen.getByText('正文插图')).toBeInTheDocument()
  expect(screen.getByText(/2 张.*4:3.*正文有对应位置/)).toBeInTheDocument()
  view.rerender(<CheckSection layout="note" images={{ ...illustrated, cover: 'none' }} onSelect={vi.fn()} />)
  expect(screen.getByText('笔记配图')).toBeInTheDocument()
  expect(screen.queryByText(/封面|正文有对应位置/)).not.toBeInTheDocument()
  view.rerender(<CheckSection layout="note" images={textOnly} onSelect={vi.fn()} />)
  expect(screen.getByText('标题和正文')).toBeInTheDocument()
  expect(screen.queryByText(/图片|配图|封面|插图/)).not.toBeInTheDocument()
})
