/** @author Codex 生产记录筛选与详情 */
import { useState } from 'react'
import { SearchOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Grid, Input, Segmented, Select, Table, Tag, Typography } from 'antd'
import type { TableColumnsType } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { listApps, listJobs } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { JobListItem } from '@/api/types'
import { JobDrawer } from '@/components/JobView'
import { validJobId } from '@/components/jobArtifacts'
import { DONE, jobTag, jobTitle } from '@/components/jobStatus'
import { formatRelativeTime } from '@/utils/time'
import { filterJobs, statusOptions, type KindFilter, type StatusFilter } from './jobFilters'

/**
 * 生产记录：最近 100 条，新的在前。点一条看成稿与 AI 做了什么。
 * 全局入口列出所有应用；应用详情的「生产记录」标签只列这个应用的。
 */
export default function JobListPage({ reviewOnly = false, observing = false }: { reviewOnly?: boolean; observing?: boolean }) {
  const { appId } = useParams<{ appId?: string }>()
  const compact = !Grid.useBreakpoint().lg
  const [params, setParams] = useSearchParams()
  const [localJob, setLocalJob] = useState<string | null>(null)
  const linkedJob = observing ? params.get('jobId') : null
  const invalidLink = linkedJob !== null && !validJobId(linkedJob)
  const viewing = observing ? (invalidLink ? null : linkedJob) : localJob
  const setViewing = (id: string | null) => {
    if (!observing) return setLocalJob(id)
    const next = new URLSearchParams(params)
    if (id) next.set('jobId', id)
    else next.delete('jobId')
    setParams(next, { replace: true })
  }
  const [kind, setKind] = useState<KindFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const query = { appId, limit: 100 }
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.jobs(query),
    queryFn: () => listJobs(query),
    // 有在跑的就隔几秒刷一次，让状态自己走完
    refetchInterval: (q) => (q.state.data?.items.some((j) => !DONE.includes(j.status)) ? 4000 : false),
  })
  const { data: apps } = useQuery({ queryKey: qk.apps(), queryFn: listApps, enabled: !appId })
  const appName = (id: string) => apps?.items.find((a) => a.appId === id)?.name ?? id
  const rows = filterJobs(data?.items ?? [], search, reviewOnly ? 'review' : status, kind)
  const filtering = Boolean(search || status !== 'all' || kind !== 'all')
  const limited = data?.items.length === query.limit
  const empty = reviewOnly ? (limited ? `最近 ${query.limit} 条记录中没有需复核的稿件` : '没有需复核的稿件') : '还没有生产记录。'

  const columns: TableColumnsType<JobListItem> = [
    {
      title: '内容',
      key: 'title',
      render: (_, j) => (
        <>
          {j.trial && <Tag variant="filled">试产</Tag>}
          <Typography.Text strong={Boolean(j.title || j.topic)}>{jobTitle(j)}</Typography.Text>
          {compact && <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
            {!appId && `${appName(j.appId)} · `}{formatRelativeTime(j.createdAt)}
          </Typography.Text>}
          {j.title && j.topic && j.topic !== j.title && (
            <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>主题：{j.topic}</Typography.Text>
          )}
        </>
      ),
    },
    ...(appId || compact ? [] : [{ title: '应用', key: 'app', width: 180, render: (_: unknown, j: JobListItem) => appName(j.appId) }]),
    {
      title: '状态',
      dataIndex: 'status',
      width: compact ? 132 : 148,
      render: (s: JobListItem['status'], j: JobListItem) => { const t = jobTag(s, j.needsReview, j.deliveryStatus); return <Tag color={t.color}>{t.label}</Tag> },
    },
    {
      title: '开始时间',
      responsive: ['lg'],
      dataIndex: 'createdAt',
      width: 160,
      render: (t: string) => (
        <Typography.Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatRelativeTime(t)}</Typography.Text>
      ),
    },
  ]

  const table = (
    <Card styles={{ body: { padding: 0 } }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: 16 }}>
        <Segmented<KindFilter> value={kind} onChange={setKind}
          options={[{ label: '全部', value: 'all' }, { label: '正式', value: 'production' }, { label: '试产', value: 'trial' }]} />
        {!reviewOnly && <Select<StatusFilter> aria-label="筛选状态" value={status} options={[...statusOptions]} onChange={setStatus}
          style={{ minWidth: 132, flex: compact ? '1 0 132px' : undefined }} />}
        <Input prefix={<SearchOutlined />} allowClear value={search} onChange={(e) => setSearch(e.target.value)}
          aria-label="搜索生产记录" placeholder="搜索标题、主题或任务编号" style={{ flex: '1 1 192px', maxWidth: compact ? undefined : 340 }} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {limited ? `最近 ${query.limit} 条中 ` : ''}{rows.length} 条
        </Typography.Text>
        {filtering && <Button type="link" size="small" onClick={() => { setKind('all'); setStatus('all'); setSearch('') }}>清空筛选</Button>}
      </div>
      {invalidLink && <Alert type="warning" title="链接中的任务编号无效" action={<Button onClick={() => setViewing(null)}>清除</Button>} />}
      {isError && <Alert type="warning" title="生产记录加载失败" action={<Button onClick={() => refetch()}>重试</Button>} />}
      <Table
      rowKey="jobId"
      tableLayout="fixed"
      size={compact ? 'small' : 'middle'}
      columns={columns}
      dataSource={rows}
      loading={isLoading}
      pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
      onRow={(j) => ({
        onClick: () => setViewing(j.jobId), style: { cursor: 'pointer', overflowWrap: 'anywhere' }, tabIndex: 0,
        onKeyDown: (e) => { if (e.key === 'Enter') setViewing(j.jobId) },
      })}
      locale={{ emptyText: isError ? '暂无数据' : filtering ? '没有匹配的生产记录' : empty }}
      />
    </Card>
  )

  return (
    <>
      {appId ? (
        table
      ) : (
        <div style={{ padding: compact ? 12 : 24, maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography.Title level={3} style={{ margin: 0 }}>{observing ? '空间观测' : reviewOnly ? '需复核' : '生产记录'}</Typography.Title>
            {observing && <Link to="/jobs">生产记录</Link>}
            {reviewOnly && <Link to="/jobs">全部生产记录</Link>}
          </div>
          {table}
        </div>
      )}
      <JobDrawer jobId={viewing} observing={observing} onClose={() => setViewing(null)} />
    </>
  )
}
