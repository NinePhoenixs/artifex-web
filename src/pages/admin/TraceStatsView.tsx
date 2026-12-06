import { Card, Empty, Skeleton, Tooltip, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { getTraceStats } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { NameCount, TraceFilter } from '@/api/types'
import { STAGE, duration, money, tokens } from './trace'

// 状态色只给成功 / 失败用，排行条用强调色
const OK = '#2E7D4F'
const BAD = '#C2412D'
const ACCENT = '#2C4E92'

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <Card size="small">
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{label}</Typography.Text>
      <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sub && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{sub}</Typography.Text>}
    </Card>
  )
}

/** 排行：每行一个名字 + 一根条 + 次数 */
function Ranking({ title, items, label, empty }: { title: string; items: NameCount[]; label: (n: string) => string; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <Card size="small" title={title}>
      {items.length === 0 ? <Typography.Text type="secondary">{empty}</Typography.Text> : items.map((i) => (
        <div key={i.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 180px) 1fr 40px', gap: 10, alignItems: 'center', padding: '5px 0' }}>
          <Typography.Text ellipsis={{ tooltip: label(i.name) }}>{label(i.name)}</Typography.Text>
          <div style={{ height: 10, background: '#F0F0F2', borderRadius: 4 }}>
            <div style={{ height: 10, width: `${(i.count / max) * 100}%`, background: ACCENT, borderRadius: 4 }} />
          </div>
          <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{i.count}</span>
        </div>
      ))}
    </Card>
  )
}

/** 观测统计：成功率、卡在哪一步、耗时、token、花费，按天的成功 / 失败。 */
export default function TraceStatsView({ filter }: { filter: TraceFilter }) {
  const { data: s, isLoading } = useQuery({ queryKey: qk.admin('trace-stats', filter), queryFn: () => getTraceStats(filter) })
  if (isLoading) return <Skeleton active />
  if (!s || s.total === 0) return <Card><Empty description="这段时间没有生产记录" /></Card>

  const rate = Math.round((s.success / s.total) * 100)
  const maxDay = Math.max(1, ...s.daily.map((d) => d.total))
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>
        <Tile label="生产次数" value={s.total} sub={<><span style={{ color: OK }}>成功 {s.success}</span> · <span style={{ color: BAD }}>失败 {s.failed}</span></>} />
        <Tile label="成功率" value={`${rate}%`} />
        <Tile label="一般耗时（一半的生产在这之内）" value={duration(s.durationP50)} sub={`九成在 ${duration(s.durationP90)} 内 · 平均 ${duration(s.durationAvg)}`} />
        <Tile label="token" value={tokens(s.inputTokens + s.outputTokens)} sub={`输入 ${tokens(s.inputTokens)} · 输出 ${tokens(s.outputTokens)}`} />
        <Tile label="花费" value={money(s.cost)} sub="包月、免费模型不计" />
      </div>

      <Card size="small" title={<span>每天的生产 <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
        <span style={{ color: OK }}>■</span> 成功{'  '}<span style={{ color: BAD }}>■</span> 失败</Typography.Text></span>}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 160, paddingTop: 8 }}>
          {s.daily.map((d) => (
            <Tooltip key={d.date} title={<div>{d.date}<br />成功 {d.success} · 失败 {d.failed}<br />token {tokens(d.tokens)} · {money(d.cost)}</div>}>
              <div style={{ flex: '1 1 0', maxWidth: 48, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%', cursor: 'default' }}>
                {d.failed > 0 && <div style={{ height: `${(d.failed / maxDay) * 100}%`, background: BAD, borderRadius: '4px 4px 0 0', marginBottom: 2 }} />}
                {d.success > 0 && <div style={{ height: `${(d.success / maxDay) * 100}%`, background: OK, borderRadius: d.failed ? 0 : '4px 4px 0 0' }} />}
              </div>
            </Tooltip>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          {s.daily.map((d) => <div key={d.date} style={{ flex: '1 1 0', maxWidth: 48, textAlign: 'center', fontSize: 11, color: 'rgba(0,0,0,.45)' }}>{d.date.slice(5)}</div>)}
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Ranking title="失败停在哪一步" items={s.failedAt} label={(n) => STAGE[n] ?? (n === 'other' ? '其它' : n)} empty="这段时间没有失败的生产" />
        <Ranking title={`失败最多的工具（工具调用 ${s.tools} 次，失败 ${s.failedTools} 次）`} items={s.topFailedTools}
          label={(n) => n.replace(/^execute_tool\s*/, '')} empty="没有失败的工具调用" />
      </div>
      {s.truncated && <Typography.Text type="secondary">生产太多，只统计了前 2 万次，缩小时间范围看更准</Typography.Text>}
    </div>
  )
}
