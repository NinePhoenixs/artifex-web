/** @author Codex 生产详情、成品检查和复核提示 */
import { useRef, useState } from 'react'
import { EditOutlined, RedoOutlined } from '@ant-design/icons'
import { TraceWorkspace } from '@/pages/admin/TraceDetailPage'
import '@/pages/admin/traces.css'
import RunTrace from './RunTrace'
import { useSession } from '@/session/SessionContext'
import { Alert, Button, Drawer, Segmented, Skeleton } from 'antd'
import ProductionObservation from './ProductionObservation'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { getRecipe } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { ProductionJob } from '@/api/types'
import { useEnums } from '@/hooks/useEnums'
import { useJobWatch } from '@/hooks/useJobWatch'
import CrewProgress from './crew/CrewProgress'
import { friendlyError, revisionSummary } from './crew/derive'
import { finalReview, lastFailedStep, reviewSummary } from './jobArtifacts'
import { DONE, jobTag } from './jobStatus'
import { secondsText } from './usage'
import ArticlePreview from './preview/ArticlePreview'
import CopyEditor from './preview/CopyEditor'
import NotePreview from './preview/NotePreview'
import ResultSide from './preview/ResultSide'
import RunningPane from './preview/RunningPane'
import { pickLayout, previewContent, type PreviewContent } from './preview/content'
import './preview/preview.css'

/** 生产详情：头部是成品标题，下面一排角色演生产过程，再往下左边成品预览、右边拿去用和过程。试产与生产记录共用。 */
export function JobDrawer({ jobId, observing = false, onClose }: { jobId: string | null; observing?: boolean; onClose: () => void }) {
  const initialView = observing ? '稿件与配图' : '成品与进度'
  const [view, setView] = useState(initialView)
  const { isPlatformAdmin } = useSession()
  const { job, runs, loadError, inaccessible, retry } = useJobWatch(jobId)
  // 「生产过程」展开没有：还在生产时默认展开，做完默认收起；人点过就按人的来（只对当前这个任务）
  const [processPref, setProcessPref] = useState<{ jobId: string | null; open: boolean } | null>(null)
  const running = Boolean(job && !DONE.includes(job.status))
  const processOpen = processPref?.jobId === jobId ? processPref.open : running
  const setProcessOpen = (open: boolean) => setProcessPref({ jobId, open })
  const sideRef = useRef<HTMLDivElement>(null)
  const c = previewContent(job)

  const showProcess = () => {
    setProcessOpen(true)
    requestAnimationFrame(() => sideRef.current?.querySelector('.pv-fold:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }

  return (
    <Drawer
      open={Boolean(jobId)}
      onClose={() => { setView(initialView); onClose() }}
      size={1120}
      title={job ? <JobHeader key={job.jobId} job={job} content={c} /> : '生产详情'}
      destroyOnHidden
      styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
    >
      {!job && loadError ? (
        <Alert type="warning" title={inaccessible ? '当前空间没有这条记录或你无权查看，请确认所在空间。' : '生产详情加载失败'}
          action={<Button onClick={() => retry()}>重试</Button>} />
      ) : !job ? (
        <div style={{ padding: 24 }}><Skeleton active paragraph={{ rows: 6 }} /></div>
      ) : <>
        <div style={{ padding: '10px 20px', borderBottom: '1px solid #e7e7e7', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <Segmented aria-label="生产详情视图" options={['成品与进度', '稿件与配图', '调用过程']} value={view} onChange={setView} />
          {isPlatformAdmin && view === '调用过程' && <Link to={`/admin/traces/production/${encodeURIComponent(job.jobId)}`} target="_blank" rel="noreferrer">
            在平台管理中打开
          </Link>}
        </div>
        {view === '调用过程' ? <div className="admin-traces" style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
          {isPlatformAdmin && !running
            ? <TraceWorkspace key={job.jobId} bizType="production" bizId={job.jobId}
                fallback={<><Alert type="info" title="暂无完整调用链" /><RunTrace runs={runs} /></>} />
            : <RunTrace runs={runs} />}
        </div> : view === '稿件与配图' ? <ProductionObservation job={job} /> :
        <div className="pv" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="pv-progress">
            <CrewProgress job={job} runs={runs} onShowProcess={showProcess} />
          </div>
          <div className="pv-columns">
            <div className="pv-content">
              {c ? (c.layout === 'article' ? <ArticlePreview c={c} /> : <NotePreview c={c} />) : (
                <RunningPane job={job} runs={runs} layout={pickLayout(job)} ended={!running} />
              )}
            </div>
            <div style={{ minWidth: 0, borderLeft: '1px solid var(--line-2)' }}>
              <div ref={sideRef} className="pv-actions">
                <ResultSide job={job} runs={runs} c={c} processOpen={processOpen} onProcessToggle={setProcessOpen} />
              </div>
            </div>
          </div>
        </div>}
      </>}
    </Drawer>
  )
}

/** 头部：成品标题是主角，下面一行灰字（版式 · 配方 · 主题 · 用时），右边一个状态。 */
function JobHeader({ job, content }: { job: ProductionJob; content: PreviewContent | null }) {
  const { label } = useEnums()
  const { recipeId, appId } = useParams()
  const [editing, setEditing] = useState(false)
  const ended = DONE.includes(job.status)
  const recipePath = job.appId && job.recipeId && (job.recipeId !== recipeId || job.appId !== appId)
    ? `/apps/${encodeURIComponent(job.appId)}/recipes/${encodeURIComponent(job.recipeId)}` : ''
  const canReuse = job.subjectId === 'trial' && Boolean(recipePath)
  const review = job.status === 'success' && (job.needsReview || job.deliveryStatus === 'review')
  const report = finalReview(job)
  const reason = reviewSummary(report)
  const retained = review && friendlyError(lastFailedStep(job)?.errorMsg ?? '')
  const { data: recipe } = useQuery({
    queryKey: qk.recipe(job.appId, job.recipeId),
    queryFn: () => getRecipe(job.appId, job.recipeId),
    enabled: Boolean(job.appId && job.recipeId && !job.recipeSnapshot?.recipeName),
    staleTime: 60_000,
  })
  const total = job.steps.reduce((s, x) => s + x.costMs, 0)
  const name = job.recipeSnapshot?.recipeName || recipe?.name
  const meta = [
    (job.recipeSnapshot?.trial || job.subjectId === 'trial' || job.subjectId === 'compare') && '试产',
    label('layout', pickLayout(job)),
    name && `配方「${name}」`,
    job.topic && `主题：${job.topic}`,
    total > 0 && secondsText(total),
    revisionSummary(job),
  ].filter(Boolean) as string[]
  const tag = jobTag(job.status, job.needsReview, job.deliveryStatus)
  const status = tag.color === 'warning'
    ? { fg: '#9A6A12', bg: '#FBF3E2' }
    : tag.color === 'success'
    ? { fg: '#2E7D4F', bg: '#EAF4EE' }
    : tag.color === 'error'
      ? { fg: '#C2412D', bg: '#FBEDEA' }
      : { fg: '#2C4E92', bg: '#EDF1F8' }

  return (
    <div className="pv-job-header">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {content?.title || job.topic || '生产详情'}
        </div>
        <div style={{ marginTop: 2, color: 'rgba(0,0,0,.42)', fontSize: 12.5, fontWeight: 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {meta.join(' · ')}
        </div>
        {review && (
          <div style={{ marginTop: 4, color: '#90600C', fontSize: 13, overflowWrap: 'anywhere' }}>
            {reason || retained || '请人工复核保留的草稿。'}
            {reason && retained && retained !== reason && <div style={{ fontWeight: 400 }}>{retained}</div>}
          </div>
        )}
        {ended && (content || canReuse || (review && recipePath)) && (
          <div className="pv-job-tools">
            {content && <Button size="small" type="link" icon={<EditOutlined aria-hidden />} onClick={() => setEditing(true)}>修改副本</Button>}
            {canReuse && <Link to={`${recipePath}?reuse=${encodeURIComponent(job.jobId)}`}><RedoOutlined aria-hidden /> 复用这次输入</Link>}
            {review && recipePath && <Link to={recipePath}>打开配方</Link>}
          </div>
        )}
        {editing && content && <CopyEditor original={content} report={report} onClose={() => setEditing(false)} />}
      </div>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', borderRadius: 13, background: status.bg, color: status.fg, fontSize: 12.5, fontWeight: 500, flex: 'none' }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
        {tag.label}
      </span>
    </div>
  )
}
