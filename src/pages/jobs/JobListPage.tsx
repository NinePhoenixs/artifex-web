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

/** 应用筛选交给服务端，避免从全空间最近记录里漏掉较早的任务。 */
export default function JobListPage({ reviewOnly = false }: { reviewOnly?: boolean }) {
  const compact = !Grid.useBreakpoint().lg
  const [params, setParams] = useSearchParams()
  const { appId: currentApp } = useParams()
  const canSelectApp = !currentApp && !reviewOnly
  const appFilter = canSelectApp ? params.get('appId') || undefined : undefined
  const appId = currentApp ?? appFilter
  const selectApp = (id?: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('appId', id)
    else next.delete('appId')
    setParams(next, { replace: true })
  }
  const linkedJob = params.get('jobId')
  const invalidLink = linkedJob !== null && !validJobId(linkedJob)
  const viewing = invalidLink ? null : linkedJob
  const setViewing = (id: string | null) => {
    const next = new URLSearchParams(params)
    next.delete('view')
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
  const { data: apps } = useQuery({ queryKey: qk.apps(), queryFn: listApps, enabled: !currentApp })
  const appName = (id: string) => apps?.items.find((a) => a.appId === id)?.name ?? id
  const rows = filterJobs(data?.items ?? [], search, reviewOnly ? 'review' : status, kind)
  const filtering = Boolean(appFilter || search || status !== 'all' || kind !== 'all')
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
        {canSelectApp && <Select aria-label="筛选应用" placeholder="全部应用" allowClear value={appFilter} onChange={selectApp}
          options={apps?.items.map(a => ({ label: a.name, value: a.appId }))} style={{ width: compact ? '100%' : 180 }} />}
        <Segmented<KindFilter> value={kind} onChange={setKind}
          options={[{ label: '全部', value: 'all' }, { label: '正式', value: 'production' }, { label: '试产', value: 'trial' }]} />
        {!reviewOnly && <Select<StatusFilter> aria-label="筛选状态" value={status} options={[...statusOptions]} onChange={setStatus}
          style={{ minWidth: 132, flex: compact ? '1 0 132px' : undefined }} />}
        <Input prefix={<SearchOutlined />} allowClear value={search} onChange={(e) => setSearch(e.target.value)}
          aria-label="搜索生产记录" placeholder="搜索标题、主题或任务编号" style={{ flex: '1 1 192px', maxWidth: compact ? undefined : 340 }} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {limited ? `最近 ${query.limit} 条中 ` : ''}{rows.length} 条
        </Typography.Text>
        {filtering && <Button type="link" size="small" onClick={() => { if (appFilter) selectApp(); setKind('all'); setStatus('all'); setSearch('') }}>清空筛选</Button>}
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
      {currentApp ? table : (
        <div style={{ padding: compact ? 12 : 24, maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography.Title level={3} style={{ margin: 0 }}>{reviewOnly ? '需复核' : '生产记录'}</Typography.Title>
            {reviewOnly && <Link to="/jobs">全部生产记录</Link>}
            {appId && <Link to={`/apps/${encodeURIComponent(appId)}/recipes`}>返回应用配方</Link>}
          </div>
          {table}
        </div>
      )}
      <JobDrawer key={viewing ?? ''} jobId={viewing} observing={params.get('view') === 'process'} onClose={() => setViewing(null)} />
    </>
  )
}
