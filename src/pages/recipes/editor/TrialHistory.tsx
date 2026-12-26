/**
 * @name TrialHistory
 * @description 当前配方的试产记录和输入复用
 * @author Codex
 * @date 2026/12/20
 */
import { useState } from 'react'
import { HistoryOutlined, SearchOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, Drawer, Empty, Input, Modal, Skeleton, Tabs, Tag, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { getJob, listJobs } from '@/api/endpoints'
import type { PipelineStage, StagePrompts } from '@/api/types'
import { qk } from '@/api/queryKeys'
import { JobDrawer } from '@/components/JobView'
import { DONE, jobTag } from '@/components/jobStatus'
import { formatDateTime } from '@/utils/time'
import { filterJobs } from '@/pages/jobs/jobFilters'
import { validJobId } from '@/components/jobArtifacts'
import { canReuseTrial, promptVersions, reusableInput, userSource, type PromptVersion } from './reuseInput'

const promptLabels = { generation: '写作要求', review: '草稿检查', retrieval: '搜集资料', illustration: '画面风格' }

interface Props {
  appId: string
  recipeId: string
  variables: string[]
  disabled: boolean
  replacing: boolean
  prompts?: StagePrompts
  drawing: boolean
  userOnly: boolean
  onAdopt?: (version: PromptVersion) => void
  onApply: (input: ReturnType<typeof reusableInput>) => void
}

export default function TrialHistory(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="link" size="small" icon={<HistoryOutlined aria-hidden />} onClick={() => setOpen(true)} style={{ paddingInline: 2 }}>试产历史</Button>
      <Drawer title="试产历史" open={open} size={510} onClose={() => setOpen(false)} destroyOnHidden>
        <HistoryList {...props} onApply={(input) => { setOpen(false); props.onApply(input) }}
          onAdopt={props.onAdopt && ((version) => { setOpen(false); props.onAdopt?.(version) })} />
      </Drawer>
    </>
  )
}

function HistoryList({ appId, recipeId, variables, disabled, replacing, onApply, prompts, drawing, userOnly, onAdopt }: Props) {
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [reuseId, setReuseId] = useState('')
  const [stage, setStage] = useState<PipelineStage>('generation')
  const query = { appId, recipeId, subjectId: 'trial', limit: 100 }
  const list = useQuery({
    queryKey: qk.jobs(query),
    queryFn: () => listJobs(query),
    refetchInterval: (q) => q.state.data?.items.some((j) => !DONE.includes(j.status)) ? 4000 : false,
  })
  const detail = useQuery({
    queryKey: qk.job(selected ?? ''),
    queryFn: () => getJob(selected!),
    enabled: Boolean(selected),
  })
  const rows = filterJobs(list.data?.items ?? [], search, 'all', 'all')
  const job = detail.data
  const match = job && job.jobId === selected && job.appId === appId && job.recipeId === recipeId && job.subjectId === 'trial'
  const versions = match ? promptVersions(job.recipeSnapshot, prompts) : []
  const version = versions.find((v) => v.stage === stage) ?? versions[0]
  const blockedReason = version?.stage === 'illustration' && !drawing ? '当前配方未开启配图，不能替换画面风格。'
    : version?.stage === 'retrieval' && userOnly ? '当前配方仅使用用户资料，不使用检索提示词。' : ''
  const same = version && version.current === version.text
  const unavailable = <Alert type="error" title="无法读取本次试产" action={<Button onClick={() => detail.refetch()}>重试</Button>} />
  return (
    <>
      <Input allowClear prefix={<SearchOutlined />} value={search} onChange={(e) => setSearch(e.target.value)}
        placeholder="搜索最近 100 次试产的标题或主题" aria-label="搜索试产历史" />
      {list.isLoading ? <Skeleton active /> : list.isError ? (
        <Alert type="warning" title="试产历史加载失败" action={<Button size="small" onClick={() => list.refetch()}>重试</Button>} />
      ) : rows.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的试产" />
      ) : rows.map((item) => {
        const tag = jobTag(item.status, item.needsReview, item.deliveryStatus)
        return (
          <section key={item.jobId} className="trial-history-row">
            <div className="recipe-heading">
              <Tag color={tag.color}>{tag.label}</Tag>
              <time className="recipe-note">{formatDateTime(item.createdAt)}</time>
            </div>
            <strong>{item.title || item.topic || '未命名'}</strong>
            {item.title && item.topic !== item.title && item.topic && <div className="recipe-note">主题：{item.topic}</div>}
            <div className="trial-history-actions">
              <Button size="small" onClick={() => setViewing(item.jobId)}>{item.status === 'success' ? '看成品' : '看详情'}</Button>
              <Button size="small" type="link" disabled={disabled || !DONE.includes(item.status)}
                onClick={() => setReuseId(item.jobId)}>复用输入</Button>
              {onAdopt && <Button size="small" type="link" onClick={() => {
                setStage('generation')
                setSelected(item.jobId)
              }}>对照提示词</Button>}
            </div>
          </section>
        )
      })}
      <JobDrawer jobId={viewing} onClose={() => setViewing(null)} />
      <Modal title="对照提示词" width={760} open={Boolean(selected)} destroyOnHidden
        cancelText="关闭" okText={same ? '内容相同' : '采用这段提示词'} onCancel={() => setSelected(null)}
        okButtonProps={{ disabled: !version || disabled || same || Boolean(blockedReason) || detail.isError || !onAdopt }}
        onOk={() => { if (version && onAdopt && !blockedReason) { setSelected(null); onAdopt(version) } }}>
        {detail.isLoading ? <Skeleton active /> : detail.isError || !match ? unavailable : !version ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这次试产没有保留自定义提示词" />
        ) : (
          <>
            <Tabs activeKey={version.stage} onChange={(v) => setStage(v as PipelineStage)}
              items={versions.map((v) => ({ label: promptLabels[v.stage], key: v.stage }))} />
            <div className="trial-compare">
              <div><b>当前编辑</b><div className="trial-source">{version.current || '未填写'}</div></div>
              <div><b>这次试产</b><div className="trial-source">{version.text}</div></div>
            </div>
            <p className="recipe-note">{blockedReason || '只替换当前步骤的提示词，模型和工具保持不变。采用后仍需保存。'}</p>
          </>
        )}
      </Modal>
      {reuseId && <ReuseTrialModal key={reuseId} jobId={reuseId} appId={appId} recipeId={recipeId}
        variables={variables} disabled={disabled} replacing={replacing} onApply={onApply} onClose={() => setReuseId('')} />}
    </>
  )
}

type ReuseProps = Pick<Props, 'appId' | 'recipeId' | 'variables' | 'disabled' | 'replacing' | 'onApply'> & {
  jobId: string
  onClose: () => void
}

export function ReuseTrialModal({ jobId, appId, recipeId, variables, disabled, replacing, onApply, onClose }: ReuseProps) {
  const [withSource, setWithSource] = useState(false)
  const valid = validJobId(jobId)
  const detail = useQuery({
    queryKey: qk.job(jobId),
    queryFn: () => getJob(jobId),
    enabled: valid,
  })
  const job = valid && detail.data && canReuseTrial(detail.data, jobId, appId, recipeId) ? detail.data : null
  const input = job && reusableInput(job, variables, withSource)
  const source = job && userSource(job)
  const startedAt = job?.steps.find((step) => step.startedAt)?.startedAt
  const missing = variables.filter((name) => !input?.variables[name])
  const blocked = !input || disabled || detail.isError || detail.isFetching
  return (
    <Modal title="复用试产输入" open okText={replacing ? '替换输入' : '带入试产'}
      cancelText="取消" onCancel={onClose} okButtonProps={{ disabled: blocked }}
      onOk={() => { if (!blocked && input) { onClose(); onApply(input) } }}>
      {detail.isLoading ? <Skeleton active /> : detail.isError ? (
        <Alert type="error" title="无法读取本次试产" action={<Button onClick={() => detail.refetch()}>重试</Button>} />
      ) : !input ? (
        <Alert type="warning" title="只能复用当前配方已结束的试产记录" />
      ) : (
        <div className="trial-reuse">
          {startedAt && <div className="recipe-note">试产时间：{formatDateTime(startedAt)}</div>}
          <div>主题：{input.topic}</div>
          {Object.entries(input.variables).map(([name, value]) => <div key={name}>{name}：{value}</div>)}
          {missing.length > 0 && <div className="recipe-note">未填写：{missing.join('、')}</div>}
          {source && <>
            <Checkbox checked={withSource} onChange={(e) => setWithSource(e.target.checked)}>同时带入当时提供的参考资料</Checkbox>
            <div className="trial-source">{source}</div>
          </>}
          <Typography.Text type="secondary">
            {replacing && '将替换当前主题、变量和资料。'}沿用当前配方设置，不会自动开始试产。
          </Typography.Text>
          {disabled && <div className="recipe-note">当前无法试产，请先检查配方和最近一次试产状态。</div>}
        </div>
      )}
    </Modal>
  )
}
