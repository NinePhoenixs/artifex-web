/**
 * @name ProductionObservation
 * @description 空间内的稿件与配图执行记录
 * @author Codex
 * @date 2026/12/20
 */
import { Alert, Collapse, Divider, Space, Tag, Typography } from 'antd'
import type { ProductionJob } from '@/api/types'
import { VISUAL_METHODS } from '@/constants/illustration'
import { friendlyError, revisionSummary } from './crew/derive'
import { imageSummary, imageUrl, lastFailedStep, stepResults } from './jobArtifacts'

export default function ProductionObservation({ job }: { job: ProductionJob }) {
  const failure = job.status === 'failed' && lastFailedStep(job)?.errorMsg
  const settings = job.recipeSnapshot?.illustration
  const set = stepResults(job, 'image_set').at(-1)
  const drafts = job.steps.filter((s) => s.step === 'generation').flatMap((step) =>
    step.results.filter((result) => result.format === 'article_draft').map((draft) => {
      const review = job.steps.find((s) => s.step === 'review' && s.attempt === step.attempt)
      const report = review?.results.find((r) => r.format === 'review_report')?.content
      const issues = report?.items.filter((item) => !item.passed)
      return {
        key: draft.resultId,
        label: <Space wrap>
          <b>第 {step.attempt} 稿</b>
          {draft.resultId === job.finalResultId && <Tag color="blue">定稿</Tag>}
          {report ? issues?.length ? `${issues.length} 项未通过` : '检查通过' : '暂无检查结果'}
          <Typography.Text type="secondary">{draft.content.title}</Typography.Text>
        </Space>,
        children: <>
          {issues?.map((it, i) => <p key={i} style={{ color: '#955911' }}>{it.text}：{it.reason}</p>)}
          {!report && review?.errorMsg && <p>{friendlyError(review.errorMsg)}</p>}
          <div style={{ whiteSpace: 'pre-wrap' }}>{draft.content.body}</div>
        </>,
      }
    }))

  return (
    <div style={{ padding: '20px 24px', maxWidth: 940, width: '100%', margin: '0 auto', overflowWrap: 'anywhere' }}>
      <Space wrap>
        <Typography.Text strong>{revisionSummary(job)}</Typography.Text>
        {job.quotaReserved !== undefined && <Tag>{job.quotaReserved ? '提交时预扣 1 篇' : '提交时未预扣'}</Tag>}
        <Typography.Text type="secondary" copyable>{job.jobId}</Typography.Text>
      </Space>
      {failure && <Alert style={{ marginTop: 14 }} type="error" showIcon title={friendlyError(failure)} />}
      {drafts.length > 0 && <Collapse size="small" style={{ marginTop: 14 }} items={drafts} />}
      <Divider />
      <Typography.Title level={5}>图片制作</Typography.Title>
      <p>{imageSummary(job)}</p>
      {settings?.enabled && settings.notice && <Alert type="info" title={settings.notice} />}
      {set?.content.images.map((image) => {
        const file = set.files.find((f) => f.no === image.no)
        const label = image.method ? VISUAL_METHODS[image.method] : image.reason ? '未调用工具' : '旧记录未注明方式'
        return <div key={image.no} style={{ display: 'flex', gap: 14, padding: '14px 0', borderBottom: '1px solid #e7e7e7' }}>
          {file && <img src={imageUrl(file)} alt={image.caption} width={68} height={80} style={{ objectFit: 'contain' }} />}
          <div style={{ minWidth: 0 }}>
            <Space wrap>
              <b>{image.role === 'cover' ? '封面' : `插图 ${image.no - 1}`}</b>
              <Tag color={image.status === 'failed' ? 'warning' : 'green'}>{label}</Tag>
              {image.attempts != null && <span>尝试 {image.attempts} 次</span>}
            </Space>
            <div>{image.reason || image.caption}</div>
            {image.labels && <Typography.Text type="secondary">{image.labels.split('|').join(' · ')}</Typography.Text>}
            {image.retryReason && <div>首次失败：{friendlyError(image.retryReason)}</div>}
            {image.error && image.error !== image.reason && <div style={{ color: '#a13d25' }}>{friendlyError(image.error)}</div>}
          </div>
        </div>
      })}
    </div>
  )
}
