/**
 * @name TrialCard
 * @description 试产输入、进度与最近一次成品
 * @author Codex
 * @date 2026/12/19 23:55
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CaretRightOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Input, Skeleton, Space, Tag, Typography } from 'antd'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listJobs, submitJob } from '@/api/endpoints'
import type { IllustrationSetting, Layout, StagePrompts, SubmitJobRequest } from '@/api/types'
import { SOURCE_TEXT_MAX_LEN } from '@/constants/limits'
import { ApiError } from '@/api/client'
import { qk } from '@/api/queryKeys'
import { JobDrawer } from '@/components/JobView'
import { DONE, JOB_STATUS, jobTag } from '@/components/jobStatus'
import { UNTITLED, imageUrl, lastFailedStep, imageSummary, finalReview, reviewSummary, stepResults } from '@/components/jobArtifacts'
import { VISUAL_METHODS } from '@/constants/illustration'
import CrewProgress from '@/components/crew/CrewProgress'
import { friendlyError, revisionSummary } from '@/components/crew/derive'
import { headImage, noteBody, noteText, previewContent } from '@/components/preview/content'
import { useJobWatch } from '@/hooks/useJobWatch'
import { useQuotaExceeded } from '@/components/billing/useQuotaExceeded'
import { useApiError } from '@/hooks/useApiError'
import { formatRelativeTime } from '@/utils/time'
import { brand } from '@/theme'
import { sumUsage, usageText } from '@/components/usage'
import { outputChanged } from './formMapping'
import TrialHistory, { ReuseTrialModal } from './TrialHistory'
import type { PromptVersion, reusableInput } from './reuseInput'

interface TrialCardProps {
  appId: string
  recipeId: string
  ready: boolean
  dirty: boolean
  pending: boolean
  active: boolean
  layout: Layout
  drawing: IllustrationSetting
  userOnly: boolean
  prompts?: StagePrompts
  onAdopt?: (version: PromptVersion) => void
  onTrial?: (input: Pick<SubmitJobRequest, 'topic' | 'variables' | 'sourceText'>) => Promise<{ jobId: string } | undefined>
  variables?: string[]
}

export default function TrialCard({ appId, recipeId, ready, dirty, pending, active, layout, drawing, userOnly, onTrial, onAdopt, prompts, variables = [] }: TrialCardProps) {
  const qc = useQueryClient()
  const handleError = useApiError()
  const quotaExceeded = useQuotaExceeded()
  const { message } = App.useApp()
  const [topic, setTopic] = useState('')
  const [source, setSource] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const reuseId = params.get('reuse')
  const inputsRef = useRef<HTMLDivElement>(null)
  const closeReuse = () => {
    const next = new URLSearchParams(params)
    next.delete('reuse')
    navigate({ search: next.toString() }, { replace: true })
  }
  const applyInput = (input: ReturnType<typeof reusableInput>) => {
    setTopic(input.topic)
    setSource(input.sourceText)
    setValues(input.variables)
    setAsking(true)
    requestAnimationFrame(() => inputsRef.current?.scrollIntoView({ block: 'center' }))
  }

  const query = { appId, recipeId, subjectId: 'trial', limit: 1 }
  const { data: jobs, isLoading, isError, refetch } = useQuery({
    queryKey: qk.jobs(query),
    queryFn: () => listJobs(query),
  })
  const latest = jobs?.items[0]
  const { job, finished, runs, loadError, retry } = useJobWatch(latest?.jobId ?? null)

  const start = useMutation({
    mutationFn: async () => {
      const inputs = Object.fromEntries(variables.map((v) => [v, (values[v] ?? '').trim()]).filter(([, x]) => x))
      const input = { topic: topic.trim(), variables: inputs, sourceText: source.trim() || undefined }
      if (onTrial) return onTrial(input)
      return submitJob({ appId, recipeId, subjectId: 'trial', ...input })
    },
    onSuccess: async (submitted) => {
      if (!submitted) return
      setSource('')
      setTopic('')
      setValues({})
      setAsking(false)
      qc.invalidateQueries({ queryKey: ['quota'] })
      await qc.invalidateQueries({ queryKey: ['jobs'] })
    },
    onError: (e) => {
      if (e instanceof ApiError && e.isFormError) message.warning(e.message)
      else if (!quotaExceeded(e)) handleError(e)
    },
  })

  // 以正在轮询的任务状态为准：列表只在提交时刷新一次，它的状态会一直停在「产的时候」
  const status = job?.status ?? latest?.status
  const running = Boolean(latest && status && !DONE.includes(status))
  // 产完刷新列表，工作台 / 生产记录里的这一条也跟着变
  useEffect(() => {
    if (finished) qc.invalidateQueries({ queryKey: ['jobs'] })
  }, [finished, qc])
  const c = previewContent(job)
  const cover = c && (headImage(c.files) ?? c.files[0])
  const result = job && jobTag(job.status, job.needsReview, job.deliveryStatus)
  const check = job?.deliverable?.content.check
  const usage = sumUsage(runs)
  const skills = runs.flatMap((r) => r.steps).filter((s) => s.kind === 'skill' || s.kind === 'tool')
  const visuals = stepResults(job, 'image_set').at(-1)?.content.images.flatMap((im) => im.method ? [VISUAL_METHODS[im.method]] : []) ?? []
  const usedNames = [...new Set([...skills.map((s) => s.name.replace(/^run_skill_script:/, '运行脚本 ')), ...visuals])]

  const disabled = pending || start.isPending || running
  const reuseProps = {
    appId, recipeId, variables, onApply: applyInput,
    disabled: disabled || isLoading || isError || (!onTrial && !ready),
    replacing: Boolean(topic || source || Object.values(values).some(Boolean)),
  }
  const sourceLength = Array.from(source.trim()).length
  const tooLong = sourceLength > SOURCE_TEXT_MAX_LEN
  const canStart = !disabled && !tooLong && Boolean(topic.trim())
  const ask = (
    <div ref={inputsRef}>
    {latest && <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>本次试产</Typography.Text>}
    {variables.length > 0 && (
      <div style={{ display: 'grid', gap: 6, marginBottom: 8 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>提示词里的变量，这次填什么：</Typography.Text>
        {variables.map((v) => (
          <label key={v} className="recipe-note" style={{ overflowWrap: 'anywhere' }}>
            {v}
            <Input
              size="small"
              disabled={disabled}
              maxLength={500}
              placeholder="不填就原样留给 AI"
              value={values[v] ?? ''}
              onChange={(e) => setValues({ ...values, [v]: e.target.value })}
            />
          </label>
        ))}
      </div>
    )}
    <Space.Compact style={{ width: '100%' }}>
      <Input
        maxLength={255}
        aria-label="试产主题"
        disabled={disabled}
        placeholder="这次写什么，比如：周末露营装备"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        onPressEnter={(e) => !e.nativeEvent.isComposing && canStart && start.mutate()}
      />
      <Button type="primary" disabled={!canStart} loading={start.isPending} onClick={() => start.mutate()}>
        试产
      </Button>
    </Space.Compact>
    <Input.TextArea
      aria-label="本次参考资料"
      placeholder="参考资料（选填），如产品说明、采访笔记"
      status={tooLong ? 'error' : undefined}
      disabled={disabled}
      value={source}
      autoSize={{ minRows: 2, maxRows: 6 }}
      style={{ marginTop: 8 }}
      onChange={(e) => setSource(e.target.value)}
    />
    <p className="recipe-note">
      {tooLong ? <Typography.Text type="danger">请将资料缩短至 {SOURCE_TEXT_MAX_LEN} 字以内，当前 {sourceLength} 字。</Typography.Text>
        : sourceLength > 0 && `资料随生产记录保存（${sourceLength}/${SOURCE_TEXT_MAX_LEN}）。`}
      {userOnly && !sourceLength && '本次不联网，未填写资料时只依据主题和提示词写作。'}
      {onTrial && '试产不会保存或启用配方。'}使用平台模型会消耗额度。
    </p>
    {latest && <Button type="link" size="small" onClick={() => setAsking(false)} disabled={start.isPending}>收起</Button>}
    </div>
  )

  return (
    <Card style={{ background: brand.paper, borderColor: brand.line }} styles={{ body: { padding: 20 } }}>
      <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 12 }}>
        <Typography.Text strong style={{ fontSize: 15 }}>最近一次试产</Typography.Text>
        {latest && (
          <div style={{ marginLeft: 'auto' }}>
            <TrialHistory {...reuseProps} prompts={prompts} drawing={drawing.enabled} userOnly={userOnly} onAdopt={onAdopt} />
          </div>
        )}
      </div>

      {dirty && active && <p className="recipe-note">保存后，后续生产将使用新设置。可先试产。</p>}
      {isLoading ? <Skeleton active paragraph={{ rows: 2 }} /> : isError ? (
        <Alert type="warning" title="试产记录加载失败" action={<Button size="small" onClick={() => refetch()}>重试</Button>} />
      ) : !ready && !onTrial ? (
        <Typography.Text type="secondary">配方尚未就绪，请联系编辑者。</Typography.Text>
      ) : !latest ? ask : (
        <>
          <div className="recipe-note" style={{ marginBottom: 8, overflowWrap: 'anywhere' }}>
            <div>{formatRelativeTime(latest.createdAt)}</div>
            {latest.topic && <div>试产主题：{latest.topic}</div>}
          </div>
          {loadError && <Alert type="warning" title="试产详情加载失败" action={<Button size="small" onClick={() => retry()}>重试</Button>} />}
          {running && job && (
            <div style={{ margin: '0 -8px 12px' }}>
              <CrewProgress job={job} runs={runs} size="sm" />
            </div>
          )}
          {finished && job?.status === 'success' && c && (
            <>
            <div className="trial-preview">
              {cover && <img src={imageUrl(cover)} alt={cover.caption || (cover.role === 'cover' ? '封面' : '插图')} />}
              <div style={{ minWidth: 0 }}>
                <Typography.Text strong style={{ display: 'block', fontSize: 14.5, lineHeight: 1.45, marginBottom: 6 }}>{c.title || UNTITLED}</Typography.Text>
                <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ fontSize: 13, margin: 0 }}>
                  {noteBody(c.body)}
                </Typography.Paragraph>
              </div>
            </div>
            <div className="trial-result">
              <Tag variant="filled" color={result?.color}>{result?.label}</Tag>
              {check && <span>{c.layout === 'article' ? '文章' : '笔记'} · {imageSummary(job)}</span>}
              <small>{revisionSummary(job)}</small>
              {!check && <span>没有成品检查记录</span>}
              {check?.issues.filter((text) => text !== '本次未配图。' || !job.recipeSnapshot?.illustration).slice(0, 2).map((text) => <small key={text}>{text}</small>)}
              {job.needsReview && <small>{reviewSummary(finalReview(job)) || friendlyError(lastFailedStep(job)?.errorMsg ?? '')}</small>}
            </div>
            </>
          )}
          {finished && job && job.status !== 'success' && (
            <Typography.Paragraph>
              <Tag color={JOB_STATUS[job.status].color}>{JOB_STATUS[job.status].label}</Tag>
              <Typography.Text type="secondary">
                {friendlyError(lastFailedStep(job)?.errorMsg ?? '')}
              </Typography.Text>
            </Typography.Paragraph>
          )}
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 12, gap: 6, flexWrap: 'wrap' }}>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              {running ? '正在产…' : usageText(usage)}
            </Typography.Text>
            <Space size={8} style={{ marginLeft: 'auto' }}>
              {finished && c?.layout === 'note' && (
                <Button
                  size="small"
                  onClick={() => navigator.clipboard.writeText(noteText(c)).then(() => message.success('已复制标题 + 正文 + 话题'), () => message.error('复制失败，浏览器没给剪贴板权限'))}
                >
                  复制文案
                </Button>
              )}
              <Button size="small" type={job?.status === 'success' ? 'primary' : 'default'} onClick={() => setViewing(latest.jobId)}>
                {job?.status === 'success' ? '看成品' : running ? '看进度' : '看详情'}
              </Button>
            </Space>
          </div>
          {usedNames.length > 0 && (
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>
              用到了：{usedNames.join('、')}
            </Typography.Paragraph>
          )}
          <div style={{ borderTop: `1px solid ${brand.line}`, margin: '14px 0' }} />
          {finished && outputChanged(job?.recipeSnapshot, layout, drawing) && (
            <p className="recipe-note">
              上次试产与当前设置不同。当前为{layout === 'article' ? '文章' : '笔记'}，{drawing.enabled ? `最多配 ${drawing.imageCount} 张图` : '纯文字'}。
            </p>
          )}
          {asking ? (
            ask
          ) : (
            <Button block icon={<CaretRightOutlined />} disabled={disabled} loading={start.isPending} onClick={() => {
              if (!reuseProps.replacing) setTopic(latest.topic)
              setAsking(true)
            }}>
              {reuseProps.replacing ? '继续填写' : dirty ? '用当前设置试产' : '再试一篇'}
            </Button>
          )}
        </>
      )}
      <JobDrawer jobId={viewing} onClose={() => setViewing(null)} />
      {reuseId && <ReuseTrialModal key={reuseId} {...reuseProps} jobId={reuseId} onClose={closeReuse} />}
    </Card>
  )
}
