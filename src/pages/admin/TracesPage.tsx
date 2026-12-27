/** @author Codex 平台观测列表与筛选 */
import { Button, Card, Input, Segmented, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { listAdminSpaces, listTraces } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { TraceFilter, TraceSummary } from '@/api/types'
import { formatDateTime, formatShortDateTime } from '@/utils/time'
import TraceStatsView from './TraceStatsView'
import { jobResultOf, duration, failReason, labelOf, money, tokens } from './trace'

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
  const range = RANGES.find(r => r.value === params.get('days'))?.value ?? '7'
  const spaceId = params.get('spaceId') || undefined
  const failed = params.get('failed') === '1'
  const minDurationMs = SLOW.find(s => String(s.value) === params.get('slow'))?.value ?? 0
  const q = params.get('q') ?? ''
  function change(key: string, value?: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const filter: TraceFilter = { from: since(range), spaceId, failed, minDurationMs, q: q || undefined }

  const spaces = useQuery({ queryKey: qk.admin('spaces', { limit: 200 }), queryFn: () => listAdminSpaces({ limit: 200 }) })
  const spaceName = new Map((spaces.data?.items ?? []).map((s) => [s.spaceId, s.name]))

  return (
    <div style={{ paddingBottom: 24 }}>
      <Space wrap size={10} style={{ marginBottom: 16, maxWidth: '100%' }}>
        <Segmented value={view} onChange={(v) => change('view', v === 'stats' ? 'stats' : undefined)}
          options={[{ label: '生产列表', value: 'list' }, { label: '统计', value: 'stats' }]} />
        <Select value={range} onChange={v => change('days', v)} options={RANGES} style={{ width: 120 }} />
        <Select allowClear showSearch placeholder="全部空间" value={spaceId} onChange={v => change('spaceId', v)} style={{ width: 200 }} optionFilterProp="label"
          options={(spaces.data?.items ?? []).map((s) => ({ value: s.spaceId, label: s.name }))} />
        {view === 'list' && <>
          <Select value={minDurationMs} onChange={v => change('slow', String(v))} options={SLOW} style={{ width: 130 }} />
          <Space size={6}><Switch aria-label="只看失败" size="small" checked={failed} onChange={v => change('failed', v ? '1' : undefined)} /><Typography.Text>只看失败</Typography.Text></Space>
          <Input.Search key={q} defaultValue={q} allowClear placeholder="主题、生产编号" style={{ width: 220 }} onSearch={v => change('q', v)} />
        </>}
      </Space>
      {view === 'stats' ? <TraceStatsView filter={{ from: filter.from, spaceId }} />
        : <TraceList filter={filter} spaceName={spaceName} onOpen={(r) => navigate(`/admin/traces/${r.bizType}/${r.bizId}`, { state: { fromTraceList: true } })} />}
    </div>
  )
}

/** 短内容不折行：耗时「14分19秒」、列名「模型调用」 */
const NOWRAP = { whiteSpace: 'nowrap' } as const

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
        size="middle"
        rowKey="spanId"
        dataSource={rows}
        loading={isLoading}
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: 960 }}
        style={{ fontVariantNumeric: 'tabular-nums' }}
        locale={{ emptyText: '没有符合条件的生产。一次生产跑完才出现在这里，记录留 90 天' }}
        onRow={(r) => ({ onClick: () => onOpen(r), style: { cursor: 'pointer' } })}
        columns={[
          {
            title: '主题', key: 'topic',
              render: (_, r) => <><Typography.Paragraph strong ellipsis={{ rows: 2, tooltip: labelOf(r) }} style={{ margin: 0 }}>{labelOf(r)}</Typography.Paragraph><Typography.Text type="secondary" ellipsis={{ tooltip: r.bizId }} style={{ display: 'block', fontSize: 12 }}>{r.bizId}</Typography.Text></>,
          },
          {
            title: '空间 · 应用 · 配方', key: 'where', width: 176,
            render: (_, r) => {
              const a = r.attributes ?? {}
              const sub = [a['artifex.app_name'], a['artifex.recipe_name']].filter(Boolean).join(' · ')
              return <><Typography.Text ellipsis style={{ display: 'block' }}>{spaceName.get(r.spaceId ?? '') ?? r.spaceId}</Typography.Text><Typography.Text type="secondary" ellipsis={{ tooltip: sub }} style={{ display: 'block', fontSize: 12 }}>{sub || '—'}</Typography.Text></>
            },
          },
          {
            title: '结果', key: 'result', width: 200,
            render: (_, r) => {
              const st = jobResultOf(r)
              const attempt = Number(r.attributes?.['artifex.attempt'] ?? 0)
              return <>
                <Tag color={st.color}>{st.label}</Tag>
                {attempt > 0 && <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 2 }}>返修 {attempt} 次</Typography.Text>}
                {r.badCount > 0 && <Tag color="error" style={{ marginLeft: 6 }}>标了 {r.badCount} 处有问题</Tag>}
                {r.errorMsg && <Typography.Paragraph ellipsis={{ rows: 2, tooltip: r.errorMsg }} style={{ margin: '3px 0 0', fontSize: 13, color: '#713b32' }}>{failReason(r.errorMsg)}</Typography.Paragraph>}
              </>
            },
          },
          { title: '耗时', dataIndex: 'durationMs', width: 92, align: 'right', render: (ms: number) => <span style={NOWRAP}>{duration(ms)}</span> },
          {
            title: '调用', key: 'calls', width: 108, align: 'right',
            render: (_, r) => <>
              <div style={NOWRAP}>模型 {r.chats}</div>
              <div style={NOWRAP}>工具 {r.tools}{r.failedTools > 0 && <Typography.Text type="danger" style={{ fontSize: 12 }}> · {r.failedTools} 失败</Typography.Text>}</div>
            </>,
          },
          {
            title: <span style={NOWRAP}>token · 花费</span>, key: 'tok', width: 96, align: 'right',
            render: (_, r) => <>
              <div style={NOWRAP}>{tokens(r.totalInputTokens + r.totalOutputTokens)}</div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{money(r.totalCost)}</Typography.Text>
            </>,
          },
          { title: '开始时间', dataIndex: 'startedAt', width: 108, render: (d: string) => <span style={NOWRAP} title={formatDateTime(d)}>{formatShortDateTime(d)}</span> },
        ]}
      />
      {hasNextPage && <div style={{ textAlign: 'center', padding: 12 }}><Button onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>加载更多</Button></div>}
    </Card>
  )
}
