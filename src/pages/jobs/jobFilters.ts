import { DONE } from '@/components/jobStatus'
import type { JobListItem } from '@/api/types'

export const statusOptions = [
  { value: 'all', label: '全部状态' },
  { value: 'running', label: '进行中' },
  { value: 'ready', label: '可交付' },
  { value: 'warning', label: '可交付，有提醒' },
  { value: 'incomplete', label: '成品未齐' },
  { value: 'review', label: '需复核' },
  { value: 'failed', label: '失败' },
  { value: 'other', label: '其他状态' },
] as const
export type StatusFilter = typeof statusOptions[number]['value']
export type KindFilter = 'all' | 'trial' | 'production'

function group(job: JobListItem): StatusFilter {
  if (!DONE.includes(job.status)) return 'running'
  if (job.status === 'waiting_human') return 'review'
  if (job.status === 'failed') return 'failed'
  if (job.status !== 'success') return 'other'
  return job.needsReview ? 'review' : job.deliveryStatus ?? 'other'
}

export function filterJobs(rows: JobListItem[], text: string, status: StatusFilter, kind: KindFilter) {
  const q = text.trim().toLowerCase()
  return rows.filter((j) =>
    (kind === 'all' || Boolean(j.trial) === (kind === 'trial')) &&
    (status === 'all' || group(j) === status) &&
    (!q || [j.title, j.topic, j.jobId].some((t) => t?.toLowerCase().includes(q))),
  )
}
