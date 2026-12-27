/** @author Codex 观测记录展示 */
import type { TraceKind, TraceSpan } from '@/api/types'
import { friendlyError } from '@/components/crew/derive'

/** 观测页共用：节点的中文名、颜色、耗时和 token 的写法。 */

export const STAGE: Record<string, string> = {
  planning: '决策',
  material: '找资料',
  generation: '写',
  review: '检查',
  illustration: '配图',
  delivery: '交付',
}

const AGENT_STAGE: Record<string, string> = {
  stage_retrieval: '找资料',
  stage_generation: '写',
  stage_review: '检查',
  stage_illustration: '配图',
}

export const KIND: Record<TraceKind, { label: string; color: string; bar: string }> = {
  production: { label: '生产', color: '#1D1D1F', bar: '#5C5C60' },
  stage: { label: '步骤', color: '#5B6B8C', bar: '#9AA6BF' },
  agent: { label: 'Agent', color: '#7A5BA6', bar: '#B9A6D6' },
  chat: { label: '模型', color: '#2C4E92', bar: '#2C4E92' },
  tool: { label: '工具', color: '#9A6A12', bar: '#D9B56A' },
  image: { label: '生图', color: '#2E7D4F', bar: '#8CC9A4' },
  other: { label: '其它', color: '#8A8A8E', bar: '#C7C7CC' },
}

/** 框架并行调工具时多开的汇总节点，不是一次真的调用，树里不显示。 */
export const MERGED_TOOLS = 'execute_tool (merged tools)'

/** 老数据里工具节点可能记成 other，按名字认回来。 */
export function kindOf(s: TraceSpan): TraceKind {
  if (s.kind === 'other' && s.name.startsWith('execute_tool ')) return 'tool'
  return s.kind
}

/** 节点名换成业务说法：stage review #2 → 检查 · 第 2 次 */
export function labelOf(s: TraceSpan): string {
  const name = s.name
  switch (kindOf(s)) {
    case 'production':
      return name.replace(/^production\s*/, '') || '一次生产'
    case 'stage': {
      const m = name.match(/^stage (\w+) #(\d+)/)
      return m ? `${STAGE[m[1]] ?? m[1]} · 第 ${m[2]} 次` : name
    }
    case 'agent': {
      const a = name.replace(/^invoke_agent\s*/, '')
      return AGENT_STAGE[a] ? `Agent · ${AGENT_STAGE[a]}` : `Agent · ${a}`
    }
    case 'chat':
      return name.replace(/^chat\s*/, '')
    case 'tool': {
      const tool = name.replace(/^execute_tool\s*/, '')
      // 树上只带参数开头（可能被截断，不是完整 JSON），直接找搜索词或网址
      const arg = s.input?.match(/"(?:query|url|q|keyword|skill)"\s*:\s*"([^"]*)/)?.[1]
      return arg ? `${tool} ${readable(arg).replace(/^https?:\/\/(www\.)?/, '')}` : tool
    }
    case 'image':
      return name.replace(/^image\s*/, '')
    default:
      return name
  }
}

/** 网址里的 %E7%9D%A1 这类转成汉字，转不了原样返回 */
function readable(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** 263毫秒 / 38.4秒 / 14分57秒 */
export function duration(ms: number): string {
  if (ms < 1000) return `${ms}毫秒`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}秒`
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`
}

/** 花费（微元）→ ¥0.0123；不到一分钱多留几位 */
export function money(micro: number): string {
  if (!micro) return '¥0'
  const y = micro / 1_000_000
  return y >= 1 ? `¥${y.toFixed(2)}` : `¥${y.toFixed(4)}`
}

/** 1.2 万 / 860 */
export function tokens(n: number): string {
  return n >= 10_000 ? `${(n / 10_000).toFixed(1)} 万` : n.toLocaleString()
}

/** 生产任务最终状态 → 中文 */
export const JOB_RESULT: Record<string, { label: string; color: string }> = {
  success: { label: '成功', color: 'success' },
  failed: { label: '失败', color: 'error' },
  skipped: { label: '跳过', color: 'default' },
  rejected: { label: '拒绝', color: 'warning' },
}

/** 一次生产的结果：取生产节点记的最终状态，旧记录没有时按节点成败；返修用完交付的标「需复核」 */
export function jobResultOf(root: TraceSpan): { label: string; color: string } {
  const st = JOB_RESULT[String(root.attributes?.['artifex.job_status'] ?? '')] ?? (root.status === 'error' ? JOB_RESULT.failed : JOB_RESULT.success)
  return root.attributes?.['artifex.needs_review'] === true ? { label: `${st.label} · 需复核`, color: 'warning' } : st
}

/** 失败原因里的步骤名换成中文：「generation: 超过…」→「写：超过…」 */
const fields: Record<string, string> = {
  title: '标题', titleCandidates: '候选标题', body: '正文', tags: '标签', imageHints: '配图提示', items: '检查项',
}

export function failReason(msg?: string): string {
  if (!msg) return ''
  const m = msg.match(/^(\w+):\s*([\s\S]*)$/)
  if (!m || !STAGE[m[1]]) return msg
  const step = m[1] === 'generation' ? '写作' : STAGE[m[1]]
  const reason = m[2].replace(/^(?:AI 生成[:：]\s*)?运行 run-[\w-]+ failed:\s*/, '')
  const missing = reason.match(/^结果格式不符合阶段要求[:：]\s*缺少\s*([\w、,， ]+)$/)
  if (!missing) return `${step}失败：${friendlyError(reason)}`
  const names = missing[1].split(/[、,，]\s*/).map(k => fields[k] ?? k)
  return `${step}失败：未识别到${names.join('、')}`
}

/** 把字符串当 JSON 解开，解不开返回 undefined。 */
export function tryJSON(s?: string): unknown {
  if (!s) return undefined
  try {
    return JSON.parse(s)
  } catch {
    return undefined
  }
}

/** 好读的文本：JSON 缩进，其它原样。 */
export function pretty(s?: string): string {
  if (!s) return ''
  const v = tryJSON(s)
  return v === undefined ? s : JSON.stringify(v, null, 2)
}
