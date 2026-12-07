import { Tag, Typography } from 'antd'
import type { TraceKind, TraceSpan } from '@/api/types'
import { duration, failReason, jobResultOf, kindOf, labelOf, tryJSON } from './trace'

/** 观测详情右边「内容」页：生产、步骤节点把记下的 JSON 排成看得懂的样子。 */

/** 每类节点一句话说明：选中后显示在标题下面 */
export const KIND_HINT: Record<TraceKind, string> = {
  production: '一次完整的生产：这次的设置、结果，和每一步做得怎么样。点下面的步骤看它交出了什么。',
  stage: '生产里的一步：下面是这一步交出来的东西。展开左边看 AI 具体怎么做的。',
  agent: '一个 AI 助手做这一步：给它的工作说明（系统提示词）和它最后交的结果。',
  chat: '一次模型调用：发给模型的全部消息，和模型这次的回复。',
  tool: '一次工具调用：传给工具的参数，和工具返回的内容。',
  image: '一次生图：画什么、画出来的结果。',
  other: '其它记录。',
}

/** 「技术详情」里常见字段的中文名，没列的显示原名 */
export const ATTR_LABEL: Record<string, string> = {
  'artifex.job_status': '最终状态',
  'artifex.attempt': '返修次数 / 第几次',
  'artifex.stage': '步骤',
  'artifex.recipe_id': '配方编号',
  'artifex.recipe_name': '配方',
  'artifex.app_name': '应用',
  'artifex.needs_review': '需复核',
  'artifex.review_passed': '检查通过',
  'artifex.billing': '计费方式',
  'artifex.image_size': '图片尺寸',
  'gen_ai.request.model': '模型',
  'gen_ai.response.model': '厂商回报的模型',
  'gen_ai.system_instructions': '系统提示词',
  'gen_ai.tool.definitions': '可用工具的定义',
  'gen_ai.response.finish_reasons': '结束原因',
  'gen_ai.usage.input_tokens': '输入 token',
  'gen_ai.usage.output_tokens': '输出 token',
  'gen_ai.request.max_tokens': '单次输出上限',
  'gen_ai.request.temperature': '温度',
  'gen_ai.operation.name': '操作',
  'gen_ai.agent.name': 'Agent 名',
  'gen_ai.tool.name': '工具名',
  'gen_ai.tool.call.id': '工具调用编号',
}

const label: React.CSSProperties = { color: 'rgba(0,0,0,.45)', fontSize: 12.5, whiteSpace: 'nowrap' }
const section: React.CSSProperties = { fontSize: 12, color: 'rgba(0,0,0,.45)', margin: '14px 0 6px' }
const body: React.CSSProperties = { whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.75, background: '#F7F7F9', borderRadius: 8, padding: '10px 12px', maxHeight: 520, overflow: 'auto' }

function Fields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', alignItems: 'baseline' }}>
      {rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><span style={label}>{k}</span><span style={{ wordBreak: 'break-word' }}>{v}</span></div>)}
    </div>
  )
}

/** 步骤节点的结果：检查没过不算出错，显示「没通过」 */
export function stageOutcome(s: TraceSpan): { text: string; color: string } {
  if (s.status !== 'error') return { text: '完成', color: '#2E7D4F' }
  if (/^stage review/.test(s.name)) return { text: '没通过', color: '#9A6A12' }
  return { text: '失败', color: '#C2412D' }
}

// ---------- 生产节点 ----------

export function ProductionView({ span, node, onPick }: { span: TraceSpan; node?: TraceSpan; onPick: (id: string) => void }) {
  const a = span.attributes ?? {}
  const input = tryJSON(span.input) as { topic?: string; variables?: Record<string, string> | null } | undefined
  const vars = Object.entries(input?.variables ?? {})
  const result = jobResultOf(span)
  const attempt = Number(a['artifex.attempt'] ?? 0)
  const steps = (node?.children ?? []).filter((c) => kindOf(c) === 'stage')
  return <>
    <Fields rows={[
      ['主题', input?.topic || labelOf(span)],
      ['其它变量', vars.length ? vars.map(([k, v]) => `${k}：${v}`).join('；') : '没有'],
      ['应用 · 配方', [a['artifex.app_name'], a['artifex.recipe_name']].filter(Boolean).join(' · ') || '—'],
      ['结果', <><Tag color={result.color} style={{ margin: 0 }}>{result.label}</Tag>{attempt > 0 && <Typography.Text type="secondary" style={{ marginLeft: 8 }}>自动返修 {attempt} 次</Typography.Text>}</>],
      ...(span.errorMsg ? [['失败原因', <Typography.Text type="danger" key="e">{failReason(span.errorMsg)}</Typography.Text>] as [string, React.ReactNode]] : []),
    ]} />
    <div style={section}>每一步（点一下看它交出了什么）</div>
    {steps.length === 0 ? <Typography.Text type="secondary">没有记下步骤</Typography.Text> : (
      <div style={{ border: '1px solid #E6E6E8', borderRadius: 10, overflow: 'hidden' }}>
        {steps.map((st, i) => {
          const o = stageOutcome(st)
          return (
            <div key={st.spanId} onClick={() => onPick(st.spanId)}
              style={{ display: 'grid', gridTemplateColumns: '120px 70px 1fr', gap: 12, padding: '8px 12px', cursor: 'pointer', borderTop: i ? '1px solid #F0F0F2' : undefined, alignItems: 'baseline' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F7F9')} onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>
              <span>{labelOf(st)}</span>
              <span style={{ color: o.color, fontSize: 12.5 }}>{o.text}</span>
              <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0, fontSize: 12.5, color: 'rgba(0,0,0,.55)', minWidth: 0 }}>
                {duration(st.durationMs)}{st.errorMsg ? ` · ${failReason(st.errorMsg)}` : ''}
              </Typography.Paragraph>
            </div>
          )
        })}
      </div>
    )}
  </>
}

// ---------- 步骤节点：按步骤认交出来的东西 ----------

interface Material { no?: number; title?: string; url?: string; excerpt?: string; publishedAt?: string }
interface Draft { title?: string; titleCandidates?: string[]; body?: string; bodyCited?: string; tags?: string[]; changes?: { itemId?: string; done?: boolean; note?: string }[] }
interface ReviewItem { itemId?: string; text?: string; passed?: boolean; reason?: string; quote?: string; fix?: string; byRule?: boolean; reused?: boolean }
interface Image { no?: number; role?: string; caption?: string; status?: string; error?: string }

/** 返回 null 表示认不出，调用方退回显示原始数据 */
export function StageView({ span }: { span: TraceSpan }) {
  const stage = String(span.attributes?.['artifex.stage'] ?? span.name.match(/^stage (\w+)/)?.[1] ?? '')
  const out = tryJSON(span.output) as Record<string, unknown> | undefined
  if (!out) return <Typography.Text type="secondary">这一步没有交出东西{span.errorMsg ? '（失败了，原因见上面红框）' : ''}</Typography.Text>
  switch (stage) {
    case 'material': return <MaterialView items={(out.items as Material[]) ?? []} />
    case 'generation': return <DraftView d={out as Draft} />
    case 'review': return <ReviewView passed={Boolean(out.passed)} items={(out.items as ReviewItem[]) ?? []} />
    case 'illustration': return <ImagesView images={(out.images as Image[]) ?? []} />
    default: return null
  }
}

function MaterialView({ items }: { items: Material[] }) {
  if (!items.length) return <Typography.Text type="secondary">没找到资料</Typography.Text>
  return <>
    <div style={{ ...section, marginTop: 0 }}>找到 {items.length} 条资料；「写」用编号引用，如 [S1]</div>
    {items.map((m, i) => (
      <div key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid #F0F0F2' : undefined }}>
        <div><b style={{ color: '#5B6B8C', marginRight: 6 }}>S{m.no ?? i + 1}</b>{m.title}{m.publishedAt && <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>{m.publishedAt.slice(0, 10)}</Typography.Text>}</div>
        {m.url && <Typography.Link href={m.url} target="_blank" style={{ fontSize: 12, wordBreak: 'break-all' }}>{m.url}</Typography.Link>}
        {m.excerpt && <Typography.Paragraph type="secondary" ellipsis={{ rows: 3, expandable: true, symbol: '展开' }} style={{ margin: '4px 0 0', fontSize: 12.5 }}>{m.excerpt}</Typography.Paragraph>}
      </div>
    ))}
  </>
}

function DraftView({ d }: { d: Draft }) {
  const text = d.bodyCited || d.body || ''
  return <>
    <Fields rows={[
      ['标题', <b key="t">{d.title || '（没有标题）'}</b>],
      ...(d.titleCandidates?.length ? [['备选标题', d.titleCandidates.join(' / ')] as [string, React.ReactNode]] : []),
      ['字数', `${countChars(d.body ?? '')} 字（不算空白和格式符号）`],
      ...(d.tags?.length ? [['话题', d.tags.map((t) => `#${t}`).join(' ')] as [string, React.ReactNode]] : []),
    ]} />
    {d.changes && d.changes.length > 0 && <>
      <div style={section}>返修时对每条问题的回复</div>
      {d.changes.map((c, i) => <div key={i} style={{ fontSize: 13, padding: '2px 0' }}><b>{c.itemId}</b> {c.done ? '已改' : '没改'}：{c.note}</div>)}
    </>}
    <div style={section}>正文{d.bodyCited ? '（带来源编号的原稿，交付时会去掉编号）' : ''}</div>
    <div style={body}>{text}</div>
  </>
}

function ReviewView({ passed, items }: { passed: boolean; items: ReviewItem[] }) {
  const failed = items.filter((i) => !i.passed).length
  return <>
    <div style={{ marginBottom: 10 }}>
      <Tag color={passed ? 'success' : 'warning'} style={{ margin: 0 }}>{passed ? '通过' : '没通过'}</Tag>
      <Typography.Text type="secondary" style={{ marginLeft: 8 }}>共 {items.length} 条，{failed ? `${failed} 条没做到` : '都做到了'}</Typography.Text>
    </div>
    {items.map((it, i) => (
      <div key={i} style={{ padding: '8px 10px', marginBottom: 6, borderRadius: 8, background: it.passed ? '#F7F7F9' : '#FFF6EC' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <b style={{ color: it.passed ? '#2E7D4F' : '#C2412D', flex: 'none' }}>{it.passed ? '✓' : '✗'}</b>
          <span style={{ flex: 1 }}>{it.itemId && <Typography.Text type="secondary" style={{ marginRight: 6 }}>{it.itemId}</Typography.Text>}{it.text}</span>
          {it.byRule && <Tag style={{ margin: 0 }}>程序数</Tag>}
          {it.reused && <Tag style={{ margin: 0 }}>沿用上一轮</Tag>}
        </div>
        {it.reason && <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.6)', margin: '4px 0 0 20px' }}>{it.reason}</div>}
        {it.quote && <div style={{ fontSize: 12.5, margin: '4px 0 0 20px' }}><Typography.Text type="secondary">原句：</Typography.Text>「{it.quote}」</div>}
        {it.fix && <div style={{ fontSize: 12.5, margin: '4px 0 0 20px' }}><Typography.Text type="secondary">怎么改：</Typography.Text>{it.fix}</div>}
      </div>
    ))}
  </>
}

function ImagesView({ images }: { images: Image[] }) {
  if (!images.length) return <Typography.Text type="secondary">没有画图</Typography.Text>
  return <>{images.map((im, i) => (
    <div key={i} style={{ padding: '6px 0', borderTop: i ? '1px solid #F0F0F2' : undefined }}>
      <b>{im.role === 'cover' ? '封面' : `配图 ${im.no ?? i + 1}`}</b>
      <Typography.Text type={im.status === 'failed' ? 'danger' : 'secondary'} style={{ marginLeft: 8 }}>{im.status === 'failed' ? `没画出来：${im.error ?? ''}` : '画好了'}</Typography.Text>
      <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.6)' }}>{im.caption}</div>
    </div>
  ))}</>
}

/** 和后端检查数字数的口径一样：去掉 Markdown 符号和来源编号，不算空白 */
function countChars(s: string): number {
  const t = s
    .replace(/\s*[[［【(（]\s*(?:(?:来源|资料|出处|参考|引用|见)(?:编号)?\s*[:：]?\s*)?S\d+(?:\s*[,，、/和及]\s*(?:来源|资料)?\s*S\d+)*\s*[\]］】)）]/g, '')
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.、]\s+)|[*_`~|]/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  return [...t].filter((c) => !/\s/.test(c)).length
}
