import { useMemo, useState } from 'react'
import { Alert, Button, Card, Empty, Segmented, Skeleton, Tabs, Tag, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { getTraceSpan, getTraceTree, listTraceScores } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { TraceLog, TraceScore, TraceSpan } from '@/api/types'
import { formatDateTime } from '@/utils/time'
import { ScorePanel } from './TraceScores'
import { ATTR_LABEL, KIND_HINT, ProductionView, StageView, stageOutcome } from './TraceSpanContent'
import { jobResultOf, KIND, MERGED_TOOLS, duration, failReason, kindOf, labelOf, money, pretty, tokens, tryJSON } from './trace'

interface Row {
  span: TraceSpan
  depth: number
  hasKids: boolean
}

/** 去掉框架的汇总节点，按层摊平成一行一行；折起来的节点不展开它的下级。 */
function flatten(nodes: TraceSpan[], folded: Set<string>, depth = 0, out: Row[] = []): Row[] {
  for (const n of nodes) {
    if (n.name === MERGED_TOOLS) continue
    const kids = (n.children ?? []).filter((c) => c.name !== MERGED_TOOLS)
    out.push({ span: n, depth, hasKids: kids.length > 0 })
    if (!folded.has(n.spanId)) flatten(kids, folded, depth + 1, out)
  }
  return out
}

function walk(nodes: TraceSpan[], fn: (s: TraceSpan) => void) {
  for (const n of nodes) {
    fn(n)
    walk(n.children ?? [], fn)
  }
}

/** 一次生产的完整链路：左边调用树 + 时间条，右边选中节点的完整输入输出和参数。 */
export default function TraceDetailPage() {
  const { bizType = '', bizId = '' } = useParams()
  const navigate = useNavigate()
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<string>()
  const { data, isLoading } = useQuery({ queryKey: qk.admin('trace', bizType, bizId), queryFn: () => getTraceTree(bizType, bizId) })
  const roots = useMemo(() => data?.items ?? [], [data])
  const { data: scoreData } = useQuery({ queryKey: qk.admin('trace-scores', bizType, bizId), queryFn: () => listTraceScores(bizType, bizId) })
  const scoresBySpan = useMemo(() => {
    const m = new Map<string, TraceScore[]>()
    for (const s of scoreData?.items ?? []) m.set(s.spanId, [...(m.get(s.spanId) ?? []), s])
    return m
  }, [scoreData])
  const badTotal = (scoreData?.items ?? []).filter((s) => s.label === 'bad').length

  const sum = useMemo(() => {
    let start = Infinity, end = 0, chats = 0, tools = 0, failedTools = 0, inTok = 0, outTok = 0, cost = 0
    walk(roots, (s) => {
      const t = Date.parse(s.startedAt)
      start = Math.min(start, t)
      end = Math.max(end, t + s.durationMs)
      const k = kindOf(s)
      if (k === 'chat') { chats++; inTok += s.inputTokens; outTok += s.outputTokens }
      if (k === 'chat' || k === 'image') cost += s.cost ?? 0
      if (k === 'tool' && s.name !== MERGED_TOOLS) { tools++; if (s.status === 'error') failedTools++ }
    })
    return { start, total: Math.max(end - start, 1), chats, tools, failedTools, inTok, outTok, cost }
  }, [roots])

  const rows = useMemo(() => flatten(roots, folded), [roots, folded])
  const byId = useMemo(() => { const m = new Map<string, TraceSpan>(); walk(roots, (s) => m.set(s.spanId, s)); return m }, [roots])
  const root = roots.find((r) => r.kind === 'production') ?? roots[0]
  const current = selected ?? rows.find((r) => kindOf(r.span) === 'chat')?.span.spanId ?? root?.spanId

  if (isLoading) return <Skeleton active />
  if (!root) return <Empty description="这次生产没有链路记录" />

  const result = jobResultOf(root)
  const toggle = (id: string) => setFolded((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div style={{ paddingBottom: 24 }}>
      <Button type="link" style={{ padding: 0, marginBottom: 8 }} onClick={() => navigate('/admin/traces')}>← 返回列表</Button>
      <Card size="small" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 28, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ marginRight: 'auto' }}>
            <Typography.Title level={5} style={{ margin: 0 }}>{labelOf(root)}</Typography.Title>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{bizId} · {formatDateTime(root.startedAt)}{root.spaceId ? ` · ${root.spaceId}` : ''}</Typography.Text>
          </div>
          <Stat label="结果"><Tag color={result.color} style={{ margin: 0 }}>{result.label}</Tag></Stat>
          <Stat label="总耗时">{duration(root.durationMs)}</Stat>
          <Stat label="模型调用">{sum.chats}</Stat>
          <Stat label="工具调用">{sum.tools}{sum.failedTools > 0 && <Typography.Text type="danger" style={{ fontSize: 12 }}> {sum.failedTools} 失败</Typography.Text>}</Stat>
          <Stat label="token 输入 / 输出">{tokens(sum.inTok)} / {tokens(sum.outTok)}</Stat>
          <Stat label="花费">{money(sum.cost)}</Stat>
          <Stat label="标注有问题">{badTotal > 0 ? <Typography.Text type="danger">{badTotal}</Typography.Text> : 0}</Stat>
        </div>
        {root.errorMsg && <Alert type="error" showIcon style={{ marginTop: 12 }} title={failReason(root.errorMsg)} />}
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 46fr) minmax(0, 54fr)', gap: 12, alignItems: 'start' }}>
        <Card size="small" styles={{ body: { padding: '4px 0' } }} title={<span>调用过程 <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>点一行看右边</Typography.Text></span>}
          extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>时间轴 0～{duration(sum.total)}</Typography.Text>}>
          {rows.map(({ span: s, depth, hasKids }) => {
            const k = KIND[kindOf(s)]
            const left = ((Date.parse(s.startedAt) - sum.start) / sum.total) * 100
            const width = Math.max((s.durationMs / sum.total) * 100, 0.4)
            const bad = s.status === 'error'
            const outcome = kindOf(s) === 'stage' ? stageOutcome(s) : undefined
            return (
              <div key={s.spanId} onClick={() => setSelected(s.spanId)}
                style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 10, alignItems: 'center', padding: '4px 12px', cursor: 'pointer',
                  background: current === s.spanId ? '#EDF1F8' : undefined, borderLeft: `3px solid ${current === s.spanId ? '#2C4E92' : 'transparent'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, paddingLeft: depth * 14, whiteSpace: 'nowrap' }}>
                  <span onClick={(e) => { if (hasKids) { e.stopPropagation(); toggle(s.spanId) } }} style={{ width: 12, color: 'rgba(0,0,0,.38)', flex: 'none' }}>
                    {hasKids ? (folded.has(s.spanId) ? '▸' : '▾') : ''}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: k.color, background: `${k.bar}26`, borderRadius: 4, padding: '0 6px', lineHeight: '18px', flex: 'none' }}>{k.label}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{labelOf(s)}</span>
                  <ScoreDot scores={scoresBySpan.get(s.spanId)} />
                  <span style={{ marginLeft: 'auto', paddingLeft: 8, fontSize: 12, flex: 'none', color: bad ? (outcome?.color ?? '#C2412D') : 'rgba(0,0,0,.38)' }}>
                    {bad ? (outcome?.text ?? '失败') : kindOf(s) === 'chat' ? `${duration(s.durationMs)} · ${tokens(s.inputTokens + s.outputTokens)}` : duration(s.durationMs)}
                  </span>
                </div>
                <div style={{ position: 'relative', height: 10, background: '#F0F0F2', borderRadius: 3 }}>
                  <i style={{ position: 'absolute', top: 0, height: 10, borderRadius: 3, left: `${left}%`, width: `${width}%`, background: bad ? (outcome?.color ?? '#C2412D') : k.bar }} />
                </div>
              </div>
            )
          })}
        </Card>
        {/* 右边固定在屏幕里，内容再长也只在这一块里滚动，左边的调用过程一直看得到 */}
        {current && (
          <div style={{ position: 'sticky', top: 12, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', borderRadius: 8 }}>
            <SpanDetail spanId={current} node={byId.get(current)} onPick={setSelected} bizType={bizType} bizId={bizId} scores={scoresBySpan.get(current) ?? []} />
          </div>
        )}
      </div>
      <LogList roots={roots} onPick={setSelected} />
    </div>
  )
}

const LEVEL: Record<TraceLog['level'], { label: string; color: string }> = {
  info: { label: '信息', color: 'rgba(0,0,0,.45)' },
  warn: { label: '警告', color: '#9A6A12' },
  error: { label: '错误', color: '#C2412D' },
}

/** 去掉日志开头的「[production]」这类模块标记，页面上不需要。 */
/** 去掉日志开头的「[production] job job-xxx」，页面上已经知道是哪次生产 */
const cleanMsg = (m: string) => m.replace(/^\[\w+\]\s*/, '').replace(/^job \S+\s*/, '')

function LogLine({ l, at, onPick }: { l: TraceLog; at?: TraceSpan; onPick?: () => void }) {
  const lv = LEVEL[l.level] ?? LEVEL.info
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '80px 44px minmax(0,1fr) auto', gap: 10, padding: '6px 16px', borderTop: '1px solid #F0F0F2', fontSize: 12.5 }}>
      <span style={{ color: 'rgba(0,0,0,.38)', fontFamily: 'ui-monospace,Menlo,monospace' }}>{new Date(l.time).toLocaleTimeString('zh-CN', { hour12: false })}</span>
      <span style={{ color: lv.color, fontWeight: l.level === 'info' ? 400 : 600 }}>{lv.label}</span>
      <span style={{ wordBreak: 'break-all' }}>{cleanMsg(l.message)}</span>
      {at && onPick && <a onClick={onPick} style={{ whiteSpace: 'nowrap' }}>→ {KIND[kindOf(at)].label} · {labelOf(at)}</a>}
    </div>
  )
}

/** 整次生产的日志，按时间排；点右边跳到发生它的节点。 */
function LogList({ roots, onPick }: { roots: TraceSpan[]; onPick: (id: string) => void }) {
  // 点树上的节点会重渲染整页，日志没变就不重新收集、排序
  const all = useMemo(() => {
    const out: { l: TraceLog; s: TraceSpan }[] = []
    walk(roots, (s) => (s.logs ?? []).forEach((l) => out.push({ l, s })))
    return out.sort((a, b) => Date.parse(a.l.time) - Date.parse(b.l.time))
  }, [roots])
  return (
    <Card size="small" style={{ marginTop: 12 }} styles={{ body: { padding: '0 0 4px' } }}
      title={<span>日志 <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>重跑、整理格式、连不上工具、检查没过、失败原因等；{all.length} 条</Typography.Text></span>}>
      {all.length === 0 ? <div style={{ padding: 16 }}><Typography.Text type="secondary">这次生产没有记日志（新代码上线前的生产没有）</Typography.Text></div>
        : all.map(({ l, s }, i) => <LogLine key={i} l={l} at={s} onPick={() => onPick(s.spanId)} />)}
    </Card>
  )
}

/** 树上的标注小标记：有问题红点、好绿点 */
function ScoreDot({ scores }: { scores?: TraceScore[] }) {
  if (!scores?.length) return null
  const bad = scores.some((s) => s.label === 'bad')
  return <span title={bad ? '标了有问题' : '标了好'} style={{ flex: 'none', width: 8, height: 8, borderRadius: 4, background: bad ? '#C2412D' : '#2E7D4F' }} />
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{label}</Typography.Text><span style={{ fontSize: 16, fontWeight: 600 }}>{children}</span></div>
}

// ---------- 右边：一个节点的详情 ----------

interface Msg {
  role?: string
  content?: string
  reasoning_content?: string
  tool_name?: string
  tool_calls?: { function?: { name?: string; arguments?: string } }[]
}

const ROLE: Record<string, { label: string; color: string }> = {
  system: { label: '系统提示词 system', color: '#5B6B8C' },
  user: { label: '输入 user', color: '#2E7D4F' },
  assistant: { label: 'AI assistant', color: '#2C4E92' },
  tool: { label: '工具返回 tool', color: '#9A6A12' },
}

/** 模型怎么收费：包月、免费的花费是 0，注明一下免得以为没算 */
const BILLING: Record<string, string> = { plan: '（包月模型）', free: '（免费模型）', metered: '' }

const pre: React.CSSProperties = { margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', font: '12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace', background: '#F7F7F9', borderRadius: 8, padding: '10px 12px', maxHeight: 480, overflow: 'auto' }

const section: React.CSSProperties = { fontSize: 12, color: 'rgba(0,0,0,.45)', margin: '14px 0 6px' }

function Pre({ text }: { text?: string }) {
  return text ? <pre style={pre}>{text}</pre> : <Typography.Text type="secondary">（空）</Typography.Text>
}

function MessageCard({ m, open }: { m: Msg; open?: boolean }) {
  const r = ROLE[m.role ?? ''] ?? { label: m.role ?? '?', color: '#555' }
  const calls = m.tool_calls ?? []
  const preview = m.content?.trim() || (calls.length ? `调用 ${calls.map((c) => c.function?.name).join('、')}` : m.reasoning_content ? '（只有思考过程）' : '（空）')
  return (
    <details open={open} style={{ border: '1px solid #E6E6E8', borderRadius: 10, marginBottom: 8, background: '#fff' }}>
      <summary style={{ cursor: 'pointer', padding: '8px 12px', display: 'flex', gap: 10, listStyle: 'none' }}>
        <span style={{ fontWeight: 700, fontSize: 12.5, color: r.color, width: 140, flex: 'none', whiteSpace: 'nowrap' }}>{r.label}{m.tool_name ? ` · ${m.tool_name}` : ''}</span>
        <span style={{ color: 'rgba(0,0,0,.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{preview.slice(0, 200)}</span>
      </summary>
      <div style={{ padding: '0 12px 12px' }}>
        {m.reasoning_content && (
          // 思考过程常有几千字：默认收起，点开后在框里滚动
          <details style={{ background: '#F7F5FB', borderLeft: '3px solid #B9A6D6', borderRadius: 6, padding: '8px 10px', marginBottom: 8, color: '#4E3E68' }}>
            <summary style={{ cursor: 'pointer', fontSize: 12, color: '#7A5BA6', display: 'flex', gap: 8, minWidth: 0 }}>
              <b style={{ flex: 'none' }}>思考过程</b>
              <span style={{ flex: 'none', fontWeight: 400 }}>{m.reasoning_content.length} 字，点开看</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, color: 'rgba(78,62,104,.6)' }}>{m.reasoning_content.slice(0, 80)}</span>
            </summary>
            <div style={{ whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto', marginTop: 6 }}>{m.reasoning_content}</div>
          </details>
        )}
        {m.content && <Pre text={pretty(m.content)} />}
        {calls.map((c, i) => (
          <div key={i} style={{ border: '1px dashed #D9B56A', background: '#FFFCF5', borderRadius: 8, padding: '6px 10px', marginTop: 6, fontSize: 12.5 }}>
            <b style={{ color: '#9A6A12' }}>调用工具 {c.function?.name}</b>
            <pre style={{ ...pre, background: 'transparent', padding: '4px 0 0', maxHeight: 200 }}>{pretty(c.function?.arguments)}</pre>
          </div>
        ))}
      </div>
    </details>
  )
}

/** 工具返回有时被框架包成 tool.response，取出里面真正的内容。 */
function toolOutput(raw?: string): string {
  const v = tryJSON(raw) as { choices?: { message?: { content?: string } }[] } | undefined
  const inner = v?.choices?.[0]?.message?.content
  return pretty(inner ?? raw)
}

function SpanDetail({ spanId, node, onPick, bizType, bizId, scores }: {
  spanId: string; node?: TraceSpan; onPick: (id: string) => void; bizType: string; bizId: string; scores: TraceScore[]
}) {
  const [raw, setRaw] = useState(false)
  const { data: s, isLoading } = useQuery({ queryKey: qk.admin('trace-span', spanId), queryFn: () => getTraceSpan(spanId) })
  if (isLoading || !s) return <Card><Skeleton active /></Card>
  const kind = kindOf(s)
  const k = KIND[kind]
  const attrs = s.attributes ?? {}
  const finish = attrs['gen_ai.response.finish_reasons']

  const rawView = <>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>原始数据：平台记下的原样内容，排查问题时看</Typography.Text>
    <div style={section}>输入</div><Pre text={pretty(s.input)} />
    <div style={section}>输出</div><Pre text={pretty(s.output)} />
  </>
  let io: React.ReactNode = rawView
  const stageView = kind === 'stage' ? <StageView span={s} /> : null
  if (raw) {
    io = rawView
  } else if (kind === 'production') {
    io = <ProductionView span={s} node={node} onPick={onPick} />
  } else if (kind === 'stage' && stageView) {
    io = stageView
  } else if (kind === 'chat') {
    const req = tryJSON(s.input) as { messages?: Msg[] } | undefined
    const rsp = tryJSON(s.output) as { choices?: { message?: Msg }[] } | undefined
    const msgs = req?.messages ?? []
    io = <>
      <div style={{ ...section, marginTop: 0 }}>发给模型的全部消息（{msgs.length} 条，点开看全文）</div>
      <div>{msgs.map((m, i) => <MessageCard key={i} m={m} />)}</div>
      <div style={section}>模型这次的回复</div>
      <div>{rsp?.choices?.[0]?.message ? <MessageCard m={rsp.choices[0].message} open /> : <Pre text={pretty(s.output)} />}</div>
    </>
  } else if (kind === 'tool') {
    io = <>
      <div style={{ ...section, marginTop: 0 }}>传给工具的参数</div><Pre text={pretty(s.input)} />
      <div style={section}>工具返回的内容</div><Pre text={toolOutput(s.output)} />
    </>
  } else if (kind === 'agent') {
    const sys = String(attrs['gen_ai.system_instructions'] ?? '')
    io = <>
      {sys && <details><summary style={{ cursor: 'pointer', ...section, marginTop: 0 }}>工作说明（系统提示词，{sys.length} 字，点开看全文）</summary><Pre text={sys} /></details>}
      <div style={section}>交给它的任务</div><Pre text={pretty(s.input)} />
      <div style={section}>它最后交的结果</div><Pre text={pretty(s.output)} />
    </>
  }
  const canToggle = ['production', 'stage', 'chat', 'tool', 'agent'].includes(kind)

  const meta = [
    duration(s.durationMs),
    s.model,
    s.inputTokens || s.outputTokens ? `输入 ${s.inputTokens.toLocaleString()} token · 输出 ${s.outputTokens.toLocaleString()} token` : '',
    kind === 'chat' || kind === 'image' ? `花费 ${money(s.cost)}${BILLING[String(attrs['artifex.billing'] ?? '')] ?? ''}` : '',
    finish ? `结束原因 ${Array.isArray(finish) ? finish.join(',') : String(finish)}` : '',
  ].filter(Boolean).join(' · ')

  return (
    <Card size="small" styles={{ body: { paddingTop: 0 } }} title={
      <div style={{ padding: '8px 0' }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: k.color, background: `${k.bar}26`, borderRadius: 4, padding: '0 6px', marginRight: 8 }}>{k.label}</span>
        {labelOf(s)}
        <div style={{ fontSize: 12, fontWeight: 400, color: 'rgba(0,0,0,.45)', whiteSpace: 'normal' }}>{meta}</div>
        <div style={{ fontSize: 12, fontWeight: 400, color: 'rgba(0,0,0,.6)', whiteSpace: 'normal', marginTop: 2 }}>{KIND_HINT[kind]}</div>
      </div>
    }>
      {s.status === 'error' && (kind === 'stage' && stageOutcome(s).text === '没通过'
        ? <Alert type="warning" showIcon style={{ margin: '12px 0' }} title="这一轮检查没通过，退回去重写；每条结论见下面" />
        : <Alert type="error" showIcon style={{ margin: '12px 0' }} title={s.errorMsg || '失败'} />)}
      <Tabs items={[
        {
          key: 'io', label: '内容',
          children: <>
            {canToggle && <Segmented size="small" style={{ marginBottom: 10 }} value={raw ? 'raw' : 'msg'} onChange={(v) => setRaw(v === 'raw')}
              options={[{ label: '整理过', value: 'msg' }, { label: '原始数据', value: 'raw' }]} />}
            {io}
          </>,
        },
        {
          key: 'scores', label: `标注${scores.length ? `（${scores.length}）` : ''}`,
          children: <ScorePanel spanId={spanId} bizType={bizType} bizId={bizId} scores={scores} />,
        },
        {
          key: 'logs', label: `日志${s.logs?.length ? `（${s.logs.length}）` : ''}`,
          children: s.logs?.length ? <div style={{ margin: '0 -12px' }}>{s.logs.map((l, i) => <LogLine key={i} l={l} />)}</div>
            : <Typography.Text type="secondary">这一步没有日志</Typography.Text>,
        },
        {
          key: 'attrs', label: '技术详情',
          children: Object.keys(attrs).length === 0 ? <Typography.Text type="secondary">没有其它字段</Typography.Text> : (<>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>平台和 AI 框架记下的其它字段（模型参数、工具定义、计费方式等），排查问题时看。</Typography.Paragraph>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 220px) 1fr', gap: '6px 12px', fontSize: 12.5 }}>
              {Object.entries(attrs).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => (
                <div key={key} style={{ display: 'contents' }}>
                  <span style={{ color: 'rgba(0,0,0,.45)', wordBreak: 'break-all' }}>{ATTR_LABEL[key] ? <>{ATTR_LABEL[key]}<br /><span style={{ fontSize: 11 }}>{key}</span></> : key}</span>
                  {typeof v === 'string' && v.length > 120 ? <details><summary style={{ cursor: 'pointer' }}>{v.slice(0, 80)}…（{v.length} 字，点开看全文）</summary><Pre text={pretty(v)} /></details>
                    : <span style={{ wordBreak: 'break-all' }}>{typeof v === 'string' ? v : JSON.stringify(v)}</span>}
                </div>
              ))}
            </div>
          </>),
        },
      ]} />
      {s.runId && <Typography.Text type="secondary" style={{ fontSize: 12 }}>所在 AI 运行：{s.runId}</Typography.Text>}
    </Card>
  )
}
