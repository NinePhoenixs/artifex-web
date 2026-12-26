import { expect, it } from 'vitest'
import type { JobListItem } from '@/api/types'
import { filterJobs } from './jobFilters'
import { jobTag } from '@/components/jobStatus'

const rows = [
  { jobId: 'a', topic: 'AI 收纳', title: '案例', status: 'success', deliveryStatus: 'ready' },
  { jobId: 'b', topic: '新家', title: '收纳案例', status: 'success', deliveryStatus: 'incomplete', trial: true },
  { jobId: 'c', status: 'success', needsReview: true },
  { jobId: 'd', status: 'success' },
  { jobId: 'e', status: 'illustrating', trial: true },
] as JobListItem[]

it('按标题或主题匹配，再按试产与检查状态过滤；旧记录不能算成检查通过', () => {
  expect(filterJobs(rows, '  收纳 ', 'all', 'trial')).toEqual([rows[1]])
  expect(filterJobs(rows, 'ai', 'ready', 'production')).toEqual([rows[0]])
  expect(filterJobs(rows, ' B ', 'all', 'trial')).toEqual([rows[1]])
  expect(filterJobs(rows, '', 'ready', 'all')).toEqual([rows[0]])
  expect(filterJobs(rows, '', 'review', 'all')).toEqual([rows[2]])
  expect(filterJobs(rows, '', 'running', 'all')).toEqual([rows[4]])
  expect(filterJobs(rows, '', 'incomplete', 'all')).toEqual([rows[1]])
})

it('需复核列表与状态标签一致，支持只看试产，不混入缺图和失败记录', () => {
  const jobs = [
    { status: 'waiting_human', topic: '旧记录' },
    { status: 'success', deliveryStatus: 'review', trial: true, topic: '收纳' },
    { status: 'success', deliveryStatus: 'incomplete', needsReview: true },
    { status: 'success', deliveryStatus: 'incomplete' },
    { status: 'failed', needsReview: true },
  ] as JobListItem[]
  const review = filterJobs(jobs, '', 'review', 'all')
  expect(review).toEqual(jobs.slice(0, 3))
  expect(review.map((j) => jobTag(j.status, j.needsReview, j.deliveryStatus).label)).toEqual(['需复核', '需复核', '需复核'])
  expect(filterJobs(jobs, '收纳', 'review', 'trial')).toEqual([jobs[1]])
  expect(filterJobs(jobs, '收纳', 'review', 'production')).toEqual([])
})
