/** @author Codex 生产记录和工作台共用的状态、标题 */
import type { AiRun, DeliveryStatus, JobListItem, JobStatus } from '@/api/types'

/** 生产任务与 AI 运行的状态文案和 antd Tag 颜色。 */

/** 走到这些状态就不会再变，停止轮询。 */
export const DONE: JobStatus[] = ['success', 'skipped', 'rejected', 'failed', 'waiting_human']

export const JOB_STATUS: Record<JobStatus, { label: string; color: string }> = {
  received: { label: '排队中', color: 'default' },
  planned: { label: '排队中', color: 'default' },
  materializing: { label: '找资料', color: 'processing' },
  generating: { label: '写作中', color: 'processing' },
  reviewing: { label: '检查草稿', color: 'processing' },
  illustrating: { label: '配图中', color: 'processing' },
  delivering: { label: '检查成品与交付', color: 'processing' },
  success: { label: '已完成', color: 'success' },
  skipped: { label: '已跳过', color: 'default' },
  rejected: { label: '已拒绝', color: 'warning' },
  failed: { label: '失败', color: 'error' },
  waiting_human: { label: '需复核', color: 'warning' },
}

export const RUN_STATUS: Record<AiRun['status'], { label: string; color: string }> = {
  running: { label: '运行中', color: 'processing' },
  succeeded: { label: '完成', color: 'success' },
  failed: { label: '失败', color: 'error' },
  over_limit: { label: '超出上限', color: 'warning' },
}

export function jobTitle({ title, topic, status }: Pick<JobListItem, 'title' | 'topic' | 'status'>) {
  return title || topic || (DONE.includes(status) ? '（没有成稿）' : JOB_STATUS[status].label)
}

/** 列表、卡片上的状态标签：交付了但要复核的单独标出来。 */
export function jobTag(status: JobStatus, needsReview?: boolean, delivery?: DeliveryStatus): { label: string; color: string } {
  if (status !== 'success') return JOB_STATUS[status]
  if (needsReview || delivery === 'review') return { label: '需复核', color: 'warning' }
  if (delivery === 'incomplete') return { label: '成品未齐', color: 'error' }
  if (delivery === 'warning') return { label: '可交付，有提醒', color: 'warning' }
  if (delivery === 'ready') return { label: '可交付', color: 'success' }
  return JOB_STATUS[status]
}
