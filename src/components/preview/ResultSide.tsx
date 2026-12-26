/** @author Codex 成品检查、复制与过程记录 */
import { useState, type ReactNode } from 'react'
import { CopyOutlined } from '@ant-design/icons'
import { App, Button, Modal, Tooltip } from 'antd'
import PackageActions, { DownloadImages } from './PackageActions'
import type { AiRun, ProductionJob } from '@/api/types'
import { deliveryIssues, finalReview, stepResults } from '@/components/jobArtifacts'
import { DONE, jobTag } from '@/components/jobStatus'
import RunTrace from '@/components/RunTrace'
import { sumUsage, usageText } from '@/components/usage'
import { CREW } from '@/components/crew/characters'
import { CREW_OF, type CrewStep, clock, friendlyError, isRevision } from '@/components/crew/derive'
import { useSession } from '@/session/SessionContext'
import { type PreviewContent, absUrl, articleHtml, articleMarkdown, downloadText, noteText, topicsText } from './content'
import DraftReview from './ReviewItems'

/** 成品右侧：拿去用、检查、资料、生产过程。 */
export default function ResultSide({ job, runs, c, processOpen, onProcessToggle }: {
  job: ProductionJob
  runs: AiRun[]
  c: PreviewContent | null
  /** 生产过程这一块展开没有（窄带上的「看生产过程」会把它打开） */
  processOpen: boolean
  onProcessToggle: (open: boolean) => void
}) {
  const check = job.deliverable?.content.check
  const report = finalReview(job)
  const materials = stepResults(job, 'material_list').at(-1)?.content.items ?? []
  const [refsOpen, setRefsOpen] = useState(false)
  const [traceOpen, setTraceOpen] = useState(false)
  const { isPlatformAdmin } = useSession()

  return (
    <div className="pv-side">
      {check && (
        <section className="block">
          <div className="label">成品检查</div>
          <div style={{ fontSize: 13, lineHeight: 1.7 }}>
            {deliveryIssues(job).map((issue) => <div key={issue} style={{ color: check.status === 'incomplete' ? '#b13c26' : '#95640b' }}>{issue}</div>)}
            {check.status !== 'review' && <div>正文可用{check.verifiedImages > 0 && ` · ${check.verifiedImages} 张图片已核对`}。</div>}
            {check.verifiedImages > 0 && (
              <div style={{ color: '#687486' }}>图片内容与文字是否相符：未检查</div>
            )}
          </div>
        </section>
      )}
      {report && !report.passed && <DraftReview report={report} />}
      {c && (
        <section className="block">
          <div className="label">拿去用</div>
          {c.layout === 'article' ? <ArticleActions job={job} c={c} /> : <NoteActions job={job} c={c} />}
          {c.delivered && <PackageActions key={job.jobId} job={job} />}
        </section>
      )}

      {report?.passed && <DraftReview report={report} />}

      {materials.length > 0 && (
        <Fold title="资料" aside={`${materials.length} 条`} open={refsOpen} onToggle={setRefsOpen}>
          <ul className="pv-refs">
            {materials.map((m) => (
              <li key={m.no}>
                {hostOf(m.url) ? <a href={m.url} target="_blank" rel="noreferrer">{m.title || m.url}</a> : m.title}
                {!hostOf(m.url) && m.excerpt && <small style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.excerpt}</small>}
                <small>{[hostOf(m.url), m.publishedAt].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {job.steps.length > 0 && (
        <Fold title="生产过程" aside={processAside(runs, job)} open={processOpen} onToggle={onProcessToggle}>
          <ul className="pv-steps">
            {job.steps.map((s, i) => {
              const crew = s.step === 'delivery' && check ? '成品检查' : s.step in CREW_OF ? CREW[CREW_OF[s.step as CrewStep]].name : '决策'
              const revision = isRevision(s)
              const what = s.status === 'running' ? '进行中'
                : revision ? '没过，退回去改'
                  : s.status === 'failed' ? clip(friendlyError(s.errorMsg ?? '') || '没做成', 60)
                    : s.step === 'delivery' ? jobTag(job.status, job.needsReview, job.deliveryStatus).label
                      : s.errorMsg ? friendlyError(s.errorMsg) : s.attempt > 1 ? `第 ${s.attempt} 次 · 完成` : '完成'
              return (
                <li key={i} className={s.status === 'running' ? 'now' : s.status === 'failed' && !revision ? 'bad' : ''}>
                  <b>{crew}</b><span>{what}</span><span className="t">{s.status === 'running' ? '' : clock(s.costMs)}</span>
                </li>
              )
            })}
          </ul>
          <div className="pv-links">
            {runs.length > 0 && <button type="button" className="pv-more" onClick={() => setTraceOpen(true)}>看 AI 每一步做了什么 ›</button>}
            {/* 观测只给平台管理员看：完整的提示词、模型回复、工具参数，新标签页打开，不丢当前这篇 */}
            {isPlatformAdmin && <a className="pv-more" href={`/admin/traces/production/${job.jobId}`} target="_blank" rel="noreferrer">在观测里看完整调用 ↗</a>}
          </div>
        </Fold>
      )}

      <Modal open={traceOpen} onCancel={() => setTraceOpen(false)} footer={null} width={760} title="AI 每一步做了什么" destroyOnHidden>
        <RunTrace runs={runs} />
      </Modal>
    </div>
  )
}

function NoteActions({ job, c }: { job: ProductionJob; c: PreviewContent }) {
  const copy = useCopy()
  return (
    <div className="actions">
      <Button type="primary" size="large" icon={<CopyOutlined />} onClick={() => copy(noteText(c), '已复制标题 + 正文 + 话题')}>复制文案</Button>
      <div className="row2">
        <Button onClick={() => copy(c.title, '已复制标题')}>复制标题</Button>
        <Button disabled={!c.tags.length} onClick={() => copy(topicsText(c.tags), '已复制话题')}>复制话题</Button>
      </div>
      {c.files.length > 0 && <DownloadImages job={job} count={c.files.length} />}
      <p className="tip">文案连标题和话题一起复制，粘进小红书正文即可</p>
    </div>
  )
}

function ArticleActions({ job, c }: { job: ProductionJob; c: PreviewContent }) {
  const { message } = App.useApp()
  const copyRich = async () => {
    const md = articleMarkdown(c, (f) => absUrl(f))
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([articleHtml(c, (f) => absUrl(f))], { type: 'text/html' }),
          'text/plain': new Blob([md], { type: 'text/plain' }),
        })])
      } else {
        await navigator.clipboard.writeText(md)
      }
      message.success('已复制全文')
    } catch {
      message.error('复制失败，浏览器没给剪贴板权限')
    }
  }
  const exportMd = () => {
    downloadText(c.title, articleMarkdown(c, (f) => absUrl(f)), 'md')
  }
  return (
    <div className="actions">
      <Button type="primary" size="large" icon={<CopyOutlined />} onClick={copyRich}>复制全文</Button>
      <div className={c.files.length ? 'row2' : undefined}>
        <Tooltip title={c.files.length ? '图片链接需要登录。离线使用请下载成品包。' : undefined}>
          <Button block onClick={exportMd}>导出 Markdown</Button>
        </Tooltip>
        {c.files.length > 0 && <DownloadImages job={job} />}
      </div>
    </div>
  )
}

function useCopy() {
  const { message } = App.useApp()
  return async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text)
      message.success(ok)
    } catch {
      message.error('复制失败，浏览器没给剪贴板权限')
    }
  }
}

function Fold({ title, aside, open, onToggle, children }: {
  title: string; aside?: string; open: boolean; onToggle: (v: boolean) => void; children: ReactNode
}) {
  return (
    <section className={`block pv-fold${open ? ' open' : ''}`}>
      <button type="button" onClick={() => onToggle(!open)} aria-expanded={open}>
        {title}{aside && <span className="aside">{aside}</span>}
        <svg className="chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3l5 5-5 5" /></svg>
      </button>
      <div className="inner">{children}</div>
    </section>
  )
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

function hostOf(url: string): string {
  try { return /^https?:\/\//i.test(url) ? new URL(url).host : '' } catch { return '' }
}

/** 生产过程那一行的小字：还没有一步做完时写「进行中」，不显示 0 秒 0 token。 */
function processAside(runs: Parameters<typeof sumUsage>[0], job: ProductionJob) {
  const u = sumUsage(runs)
  return u.tokens === 0 && u.ms === 0 ? (DONE.includes(job.status) ? '已结束' : '进行中') : usageText(u)
}
