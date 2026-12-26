/** @author Codex 生产记录与工作台的成品状态 */
import { expect, it } from 'vitest'
import { jobTag, jobTitle } from './jobStatus'

it('任务完成不代表成品已齐，旧任务不补推结论', () => {
  expect(jobTag('success').label).toBe('已完成')
  expect(jobTag('success', false, 'incomplete').label).toBe('成品未齐')
  expect(jobTag('success', false, 'warning').label).toBe('可交付，有提醒')
  expect(jobTag('success', false, 'ready').label).toBe('可交付')
  expect(jobTag('success', true, 'incomplete').label).toBe('需复核')
  expect(jobTag('failed', false, 'ready').label).toBe('失败')
})

it('工作台与生产记录都用原主题识别没有成稿的任务', () => {
  expect(jobTitle({ title: '', topic: '收纳', status: 'failed' })).toBe('收纳')
  expect(jobTitle({ title: '定稿', topic: '收纳', status: 'success' })).toBe('定稿')
  expect(jobTitle({ title: '', topic: '', status: 'failed' })).toBe('（没有成稿）')
  expect(jobTitle({ title: '', topic: '', status: 'materializing' })).toBe('找资料')
})
