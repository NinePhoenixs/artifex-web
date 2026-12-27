/** @author Codex 观测请求与响应的字段浏览器 2026/12/27 */
import { useMemo, useState, type Key } from 'react'
import { Button, Input, Segmented, Tree, Typography } from 'antd'
import { ArrowUpOutlined, ArrowDownOutlined, DownSquareOutlined, MinusSquareOutlined, SearchOutlined, LinkOutlined, CheckOutlined } from '@ant-design/icons'
import { tryJSON } from './trace'

const names: Record<string, string> = {
  model: '模型', temperature: '温度', max_tokens: '最大输出', max_completion_tokens: '最大输出',
  messages: '消息', tools: '可用工具', stream: '流式输出', response_format: '输出格式',
  id: '响应编号', choices: '候选回复', usage: '用量', message: '消息', content: '内容',
  role: '角色', finish_reason: '结束原因', prompt_tokens: '输入 Token', completion_tokens: '输出 Token',
  total_tokens: '总 Token', title: '标题', body: '正文', tags: '标签', titleCandidates: '候选标题',
  visualPlan: '配图计划', imageHints: '配图提示', changes: '修改记录', items: '检查项',
}

interface Field {
  key: string
  name: string
  value: unknown
  summary: string
  children?: Field[]
}

// 只在展示时解开模型返回的 JSON 字符串，复制和原文仍以记录值为准。
function fields(data: unknown, path = '$', depth = 0): Field[] {
  const composite = data !== null && typeof data === 'object'
  const entries = composite ? Object.entries(data) : [['$', data] as const]
  return entries.map(([name, value]) => {
    const key = !composite ? path : Array.isArray(data) ? `${path}[${name}]` : `${path}[${JSON.stringify(name)}]`
    let inner = value
    if (typeof value === 'string' && depth < 32) {
      const text = value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
      if (text.startsWith('{') || text.startsWith('[')) inner = tryJSON(text) ?? value
    }
    if (inner && typeof inner === 'object' && depth < 32) {
      const children = fields(inner, key, depth + 1)
      const count = Array.isArray(inner) ? `[${children.length} 项]` : `{${children.length} 个字段}`
      return { key, name, value, summary: (inner !== value ? '内嵌 JSON ' : '') + count, children }
    }
    return { key, name, value, summary: typeof value === 'object' ? JSON.stringify(value) : String(value) }
  })
}

function filterTree(nodes: Field[], query: string, groups: string[]): Field[] {
  return nodes.flatMap(node => {
    const matches = `${node.name} ${Object.hasOwn(names, node.name) ? names[node.name] : ''} ${node.summary}`.toLowerCase().includes(query)
    const children = node.children && filterTree(node.children, matches ? '' : query, groups)
    if (!matches && !children?.length) return []
    if (children?.length) groups.push(node.key)
    return [{ ...node, children }]
  })
}

interface FieldRowProps {
  field: Field
  reading: boolean
  searching: boolean
  expanded: boolean
  toggle: () => void
}

function FieldRow({ field, reading, searching, expanded, toggle }: FieldRowProps) {
  const { name, summary, children, value, key } = field
  const friendly = reading && Object.hasOwn(names, name) ? names[name] : undefined
  const type = children ? 'group' : typeof value
  const long = !children && (summary.length > 100 || summary.includes('\n'))
  const label = <>{reading ? friendly || name : `${JSON.stringify(name)}:`}{friendly && <small>{name}</small>}</>
  return <div className="payload-field">
    {children?.length && !searching
      ? <button className="payload-key" aria-expanded={expanded} onClick={toggle}>{label}</button>
      : <span className="payload-key">{label}</span>}
    <div className={`payload-${type}`}>
      {long && !searching ? <details><summary>{summary.slice(0, 52)}…</summary>{summary}</details> :
        (!reading && type === 'string' ? JSON.stringify(summary) : summary || '""')}
    </div>
    <span className="payload-actions" onClick={e => e.stopPropagation()}>
      <Typography.Text copyable={{ text: () => typeof value === 'string' ? value : JSON.stringify(value, null, 2), tooltips: ['复制值', '已复制'] }} />
      <Typography.Text copyable={{ text: key, tooltips: ['复制路径', '已复制'], icon: [<LinkOutlined key="path" />, <CheckOutlined key="ok" />] }} />
    </span>
  </div>
}

const views = ['阅读', 'JSON', '原文']

interface ExchangeProps {
  input?: string
  output?: string
  children?: React.ReactNode
}

export function TraceExchange({ input, output, children }: ExchangeProps) {
  const [view, setView] = useState('阅读')
  return <div className="trace-exchange">
    <Segmented size="small" value={view} options={views} onChange={setView} />
    <TracePayload text={input} mode={view} label="请求">{view === '阅读' && children}</TracePayload>
    <TracePayload text={output} mode={view} label="响应" />
  </div>
}

interface PayloadProps {
  text?: string
  mode?: string
  label?: string
  children?: React.ReactNode
}

export default function TracePayload({ text, mode, label, children }: PayloadProps) {
  const [localView, setView] = useState('阅读')
  const [open, setOpen] = useState(true)
  const view = mode ?? localView
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Key[]>([])
  const query = search.trim().toLowerCase()
  const tree = useMemo(() => {
    const parsed = tryJSON(text)
    return parsed !== undefined ? fields(parsed) : null
  }, [text])
  const { nodes, groups } = useMemo(() => {
    const groups: string[] = []
    return { nodes: filterTree(tree ?? [], query, groups), groups }
  }, [query, tree])
  const raw = view === '原文' || !tree
  return <div className="trace-payload" aria-label={label} role={label ? 'region' : undefined}>
    <div className="payload-tools">
      {label ? <button className="payload-heading" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label === '请求' ? <ArrowUpOutlined /> : <ArrowDownOutlined />}{label}
      </button> : tree && <Segmented size="small" value={view} options={views} onChange={setView} />}
      {text && <Typography.Text copyable={{ text, tooltips: ['复制原文', '已复制'] }}>复制原文</Typography.Text>}
    </div>
    <div hidden={!open}>
    {children}
    {!text ? <Typography.Text type="secondary">未记录内容</Typography.Text> : raw ? <pre>{text}</pre> : <>
      <div className="payload-tools">
        <Input allowClear aria-label="搜索字段或内容" placeholder="搜索字段或内容" prefix={<SearchOutlined />}
          value={search} onChange={e => setSearch(e.target.value)} />
        <Button type="text" title="全部展开" aria-label="全部展开" disabled={!!query} icon={<DownSquareOutlined />} onClick={() => setExpanded(groups)} />
        <Button type="text" title="全部折叠" aria-label="全部折叠" disabled={!!query} icon={<MinusSquareOutlined />} onClick={() => setExpanded([])} />
      </div>
      {nodes.length ? <Tree<Field> treeData={nodes} blockNode selectable={false} virtual={false}
        expandedKeys={query ? groups : expanded} onExpand={setExpanded}
        titleRender={field => <FieldRow field={field} reading={view === '阅读'} searching={!!query}
          expanded={expanded.includes(field.key)} toggle={() => setExpanded(keys => keys.includes(field.key)
            ? keys.filter(key => key !== field.key) : [...keys, field.key])} />} />
        : <Typography.Text type="secondary">未找到匹配字段</Typography.Text>}
    </>}
    </div>
  </div>
}
