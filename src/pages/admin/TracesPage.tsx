import { useState } from 'react'
import { Button, Card, Input, Segmented, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { listAdminSpaces, listTraces } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { TraceFilter, TraceSummary } from '@/api/types'
import { formatDateTime } from '@/utils/time'
import TraceStatsView from './TraceStatsView'
import { JOB_RESULT, duration, failReason, labelOf, money, tokens } from './trace'

const RANGES = [
  { value: '1', label: '今天' },
  { value: '3', label: '最近 3 天' },
  { value: '7', label: '最近 7 天' },
  { value: '30', label: '最近 30 天' },
  { value: 'all', label: '全部' },
]

const SLOW = [
  { value: 0, label: '耗时不限' },
  { value: 60_000, label: '超过 1 分钟' },
  { value: 300_000, label: '超过 5 分钟' },
  { value: 600_000, label: '超过 10 分钟' },
]

/** 最近 N 天的起始日期（本地时间，含今天） */
function since(days: string): string | undefined {
  if (days === 'all') return undefined
  const d = new Date()
  d.setDate(d.getDate() - (Number(days) - 1))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 观测：生产列表和统计共用一排筛选。列表每行一次生产，点进去看 AI 每一步调了什么、传了什么、拿回什么。 */
export default function TracesPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'stats' ? 'stats' : 'list'
  const [range, setRange] = useState('7')
  const [spaceId, setSpaceId] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [minDurationMs, setMinDurationMs] = useState(0)
  const [q, setQ] = useState('')
  const filter: TraceFilter = { from: since(range), spaceId, failed, minDurationMs, q: q || undefined }

  const spaces = useQuery({ queryKey: qk.admin('spaces', { limit: 200 }), queryFn: () => listAdminSpaces({ limit: 200 }) })
  const spaceName = new Map((spaces.data?.items ?? []).map((s) => [s.spaceId, s.name]))

  return (
    <div style={{ paddingBottom: 24 }}>
      <Space wrap size={10} style={{ marginBottom: 16 }}>
        <Segmented value={view} onChange={(v) => setParams(v === 'stats' ? { view: 'stats' } : {})}
          options={[{ label: '生产列表', value: 'list' }, { label: '统计', value: 'stats' }]} />
        <Select value={range} onChange={setRange} options={RANGES} style={{ width: 120 }} />
        <Select allowClear showSearch placeholder="全部空间" value={spaceId} onChange={setSpaceId} style={{ width: 200 }} optionFilterProp="label"
          options={(spaces.data?.items ?? []).map((s) => ({ value: s.spaceId, label: s.name }))} />
        {view === 'list' && <>
          <Select value={minDurationMs} onChange={setMinDurationMs} options={SLOW} style={{ width: 130 }} />
          <Space size={6}><Switch size="small" checked={failed} onChange={setFailed} /><Typography.Text>只看失败的</Typography.Text></Space>
          <Input.Search allowClear placeholder="主题、生产编号" style={{ width: 220 }} onSearch={setQ} />
        </>}
      </Space>
      {view === 'stats' ? <TraceStatsView filter={{ from: filter.from, spaceId }} />
        : <TraceList filter={filter} spaceName={spaceName} onOpen={(r) => navigate(`/admin/traces/${r.bizType}/${r.bizId}`)} />}
    </div>
  )
}

function TraceList({ filter, spaceName, onOpen }: { filter: TraceFilter; spaceName: Map<string, string>; onOpen: (r: TraceSummary) => void }) {
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: qk.admin('traces', filter),
    queryFn: ({ pageParam }) => listTraces({ ...filter, cursor: pageParam, limit: 50 }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor || undefined,
  })
  const rows = data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Card styles={{ body: { padding: 0 } }}>
      <Table<TraceSummary>
        rowKey="spanId"
        dataSource={rows}
        loading={isLoading}
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: 1240 }}
        locale={{ emptyText: '没有符合条件的生产。一次生产跑完才出现在这里，记录留 90 天' }}
        onRow={(r) => ({ onClick: () => onOpen(r), style: { cursor: 'pointer' } })}
        columns={[
          {
            title: '主题', key: 'topic', width: 260,
            render: (_, r) => <><Typography.Text strong>{labelOf(r)}</Typography.Text><br /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.bizId}</Typography.Text></>,
          },
          {
            title: '空间 · 应用 · 配方', key: 'where', width: 200,
            render: (_, r) => {
              const a = r.attributes ?? {}
              const sub = [a['artifex.app_name'], a['artifex.recipe_name']].filter(Boolean).join(' · ')
              return <><Typography.Text ellipsis style={{ maxWidth: 180 }}>{spaceName.get(r.spaceId ?? '') ?? r.spaceId}</Typography.Text><br /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{sub || '—'}</Typography.Text></>
            },
          },
          {
            title: '结果', key: 'result', width: 240,
            render: (_, r) => {
              const st = JOB_RESULT[String(r.attributes?.['artifex.job_status'] ?? '')] ?? (r.status === 'error' ? JOB_RESULT.failed : JOB_RESULT.success)
              const attempt = Number(r.attributes?.['artifex.attempt'] ?? 0)
              return <>
                <Tag color={st.color}>{st.label}</Tag>
                {attempt > 0 && <Typography.Text type="secondary" style={{ fontSize: 12 }}>返修 {attempt} 次</Typography.Text>}
                {r.badCount > 0 && <Tag color="error" style={{ marginLeft: 6 }}>标了 {r.badCount} 处有问题</Tag>}
                {r.errorMsg && <Typography.Paragraph type="danger" ellipsis={{ rows: 1, tooltip: failReason(r.errorMsg) }} style={{ margin: '2px 0 0', fontSize: 12 }}>{failReason(r.errorMsg)}</Typography.Paragraph>}
              </>
            },
          },
          { title: '耗时', dataIndex: 'durationMs', width: 90, align: 'right', render: (ms: number) => duration(ms) },
          { title: '模型调用', dataIndex: 'chats', width: 80, align: 'right' },
          {
            title: '工具调用', key: 'tools', width: 100, align: 'right',
            render: (_, r) => <>{r.tools}{r.failedTools > 0 && <Typography.Text type="danger" style={{ fontSize: 12 }}>（{r.failedTools} 失败）</Typography.Text>}</>,
          },
          { title: 'token', key: 'tok', width: 80, align: 'right', render: (_, r) => tokens(r.totalInputTokens + r.totalOutputTokens) },
          { title: '花费', dataIndex: 'totalCost', width: 80, align: 'right', render: (c: number) => money(c) },
          { title: '开始时间', dataIndex: 'startedAt', width: 160, render: (d: string) => formatDateTime(d) },
        ]}
      />
      {hasNextPage && <div style={{ textAlign: 'center', padding: 12 }}><Button onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>加载更多</Button></div>}
    </Card>
  )
}
