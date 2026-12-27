/** @author Codex 生产任务的资料、草稿与交付文件 */
import { apiUrl } from '@/api/client'
import type { ArticleDraft, FileRole, ImageSet, JobFile, JobStepRecord, MaterialList, ProductionJob, ReviewReport, StepResult } from '@/api/types'

export const validJobId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)

/** 从生产任务里取东西。任务没跑完、没有这样东西时一律给空值，调用处不用判空。 */

/** 某种格式的全部步骤结果，按先后。 */
export function stepResults<F extends StepResult['format']>(job: ProductionJob | undefined, format: F) {
  return (job?.steps ?? []).flatMap((s) => s.results).filter((r): r is Extract<StepResult, { format: F }> => r.format === format)
}

/** 返修后可能选回较早的稿件。没有定稿时也只展示当前预览稿的检查。 */
export function finalReview(job: ProductionJob) {
  const draft = job.steps.filter((s) => s.results.some((r) =>
    r.format === 'article_draft' && (!job.finalResultId || r.resultId === job.finalResultId))).at(-1)
  if (!draft) return job.finalResultId ? undefined : stepResults(job, 'review_report').at(-1)?.content
  return job.steps.find((s) => s.step === 'review' && s.attempt === draft.attempt)
    ?.results.find((r) => r.format === 'review_report')?.content
}

export function reviewSummary(report?: ReviewReport) {
  const failed = report?.items.filter((it) => !it.passed) ?? []
  if (!failed.length) return ''
  const first = failed[0]
  const text = (first.reason?.trim() || first.text).replace(/（系统计数）$/, '').replace('anchor 和 purpose', '位置和用途')
  const chars = Array.from(text)
  const brief = chars.length > 52 ? `${chars.slice(0, 52).join('')}…` : text
  return failed.length === 1 ? brief : `${brief}，另有 ${failed.length - 1} 项未通过`
}

export function imageSummary(job: ProductionJob) {
  const options = job.recipeSnapshot?.illustration
  const actual = job.deliverable?.files.length ?? 0
  if (!options) return actual ? `有 ${actual} 张图片` : '没有配图设置记录'
  if (!options.enabled) return '本次为纯文字'
  const expected = `要求 ${options.count} 张`
  const drawing = job.steps.filter((s) => s.step === 'illustration').at(-1)
  if (!job.deliverable && drawing?.status === 'running') return `${expected}，正在制作`
  if (!job.deliverable && drawing?.status === 'succeeded') return `${expected}，尚未交付`
  if (actual || drawing) {
    return `${expected}，交付 ${actual} 张`
  }
  if (job.needsReview) return `${expected}，草稿检查未通过或中断，未启动配图`
  return `${expected}，尚未配图`
}

/** 旧记录只写了“未配图”。任务快照与步骤可还原原因，原始报告保持不变。 */
export function deliveryIssues(job: ProductionJob) {
  const issues = job.deliverable?.content.check?.issues ?? []
  if (!job.needsReview || !job.recipeSnapshot?.illustration?.enabled ||
    job.deliverable?.files.length || job.steps.some((s) => s.step === 'illustration')) return issues
  return issues.map((issue) => issue === '本次未配图。' ? `${imageSummary(job)}。` : issue)
}

export function materialSummary(items: MaterialList['items']) {
  if (!items.length) return '没有可用资料'
  const provided = items.filter((item) => item.origin === 'user').length
  if (!provided) return `找到 ${items.length} 条资料`
  if (provided === items.length) return `使用你提供的 ${provided} 条资料`
  return `你提供 ${provided} 条，另找到 ${items.length - provided} 条`
}

/** 文案：交付了取交付物，没交付取最新一稿。 */
export function jobArticle(job: ProductionJob | undefined): Pick<ArticleDraft, 'title' | 'body' | 'tags'> {
  const c = job?.deliverable?.content ?? stepResults(job, 'article_draft').at(-1)?.content
  return { title: c?.title ?? '', body: c?.body ?? '', tags: c?.tags ?? [] }
}

/** 图集里的一张：画好的带文件，没画出来的带原因。 */
export interface GalleryImage {
  no: number
  role: FileRole
  caption: string
  file?: JobFile
  error?: string
}

/** 新流程按定稿轮次选图，旧流程只有定稿后的一组图。 */
export function draftImages(job: ProductionJob) {
  const first = job.steps.find((s) => s.step === 'illustration' || s.step === 'review')
  const draft = job.steps.filter((s) => s.results.some((r) =>
    r.format === 'article_draft' && (!job.finalResultId || r.resultId === job.finalResultId))).at(-1)
  if (!draft || first?.step === 'review') return stepResults(job, 'image_set').at(-1)
  return job.steps.find((s) => s.step === 'illustration' && s.attempt === draft.attempt)
    ?.results.find((r) => r.format === 'image_set')
}

export function jobImages(job: ProductionJob): GalleryImage[] {
  const set = draftImages(job)
  if (!set) {
    return [...(job.deliverable?.files ?? [])]
      .sort((a, b) => a.no - b.no)
      .map((f) => ({ no: f.no, role: f.role, caption: f.caption ?? '', file: f }))
  }
  const fileOf = new Map(set.files.map((f) => [f.no, f]))
  return [...(set.content as ImageSet).images]
    .sort((a, b) => a.no - b.no)
    .map((im) => ({ no: im.no, role: im.role, caption: im.caption, file: fileOf.get(im.no), error: im.error }))
}

/** 最后一次失败的步骤（前面的可能是自动修改前没通过的检查）。 */
export function lastFailedStep(job: ProductionJob | undefined): JobStepRecord | undefined {
  return [...(job?.steps ?? [])].reverse().find((s) => s.status === 'failed')
}

/** 图片地址；download = true 时让浏览器直接下载而不是打开。 */
export const imageUrl = (f: JobFile, download = false) => apiUrl(f.url + (download ? '?download=true' : ''))

/** 标题为空时的占位。 */
export const UNTITLED = '（无标题）'
