import { useRef, useState } from 'react'
import { Drawer, Skeleton } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { getRecipe } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { ProductionJob } from '@/api/types'
import { useEnums } from '@/hooks/useEnums'
import { useJobWatch } from '@/hooks/useJobWatch'
import CrewProgress from './crew/CrewProgress'
import { revisionCount } from './crew/derive'
import { lastFailedStep } from './jobArtifacts'
import { DONE, JOB_STATUS } from './jobStatus'
import { secondsText } from './usage'
import ArticlePreview from './preview/ArticlePreview'
import NotePreview from './preview/NotePreview'
import ResultSide from './preview/ResultSide'
import RunningPane from './preview/RunningPane'
import { pickLayout, previewContent } from './preview/content'
import './preview/preview.css'

/** 生产详情：头部是成品标题，下面一排角色演生产过程，再往下左边成品预览、右边拿去用和过程。试产与生产记录共用。 */
export function JobDrawer({ jobId, onClose }: { jobId: string | null; onClose: () => void }) {
  const { job, runs } = useJobWatch(jobId)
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
      onClose={onClose}
      size={1120}
      title={job ? <JobHeader job={job} title={c?.title} /> : '生产详情'}
      destroyOnHidden
      styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
    >
      {!job ? (
        <div style={{ padding: 24 }}><Skeleton active paragraph={{ rows: 6 }} /></div>
      ) : (
        <div className="pv" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
          <div style={{ padding: '16px 24px 18px', borderBottom: '1px solid var(--line-2)' }}>
            <CrewProgress job={job} runs={runs} onShowProcess={showProcess} />
          </div>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', alignItems: 'stretch' }}>
            <div style={{ background: 'var(--paper)', padding: '28px 32px 64px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
              {c ? (c.layout === 'article' ? <ArticlePreview c={c} /> : <NotePreview c={c} />) : (
                <RunningPane job={job} runs={runs} layout={pickLayout(job)} ended={!running} />
              )}
            </div>
            <div style={{ alignSelf: 'stretch', borderLeft: '1px solid var(--line-2)' }}>
              <div ref={sideRef} style={{ position: 'sticky', top: 0, padding: 24 }}>
                <ResultSide job={job} runs={runs} c={c} processOpen={processOpen} onProcessToggle={setProcessOpen} />
              </div>
            </div>
          </div>
        </div>
      )}
    </Drawer>
  )
}

/** 头部：成品标题是主角，下面一行灰字（版式 · 配方 · 主题 · 用时），右边一个状态。 */
function JobHeader({ job, title }: { job: ProductionJob; title?: string }) {
  const { label } = useEnums()
  const { data: recipe } = useQuery({
    queryKey: qk.recipe(job.appId, job.recipeId),
    queryFn: () => getRecipe(job.appId, job.recipeId),
    enabled: Boolean(job.appId && job.recipeId),
    staleTime: 60_000,
  })
  const total = job.steps.reduce((s, x) => s + x.costMs, 0)
  const revisions = revisionCount(job)
  const meta = [
    label('layout', pickLayout(job)),
    recipe?.name && `配方「${recipe.name}」`,
    job.topic && `主题：${job.topic}`,
    total > 0 && `${secondsText(total)}，${revisions ? `返修 ${revisions} 次` : '没有返修'}`,
  ].filter(Boolean) as string[]
  const status = job.status === 'success' && job.needsReview
    ? { text: '已交付 · 需复核', fg: '#9A6A12', bg: '#FBF3E2' }
    : job.status === 'success'
    ? { text: '已交付', fg: '#2E7D4F', bg: '#EAF4EE' }
    : job.status === 'failed'
      ? { text: '没跑成', fg: '#C2412D', bg: '#FBEDEA' }
      : { text: JOB_STATUS[job.status].label, fg: '#2C4E92', bg: '#EDF1F8' }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {title || job.topic || '生产详情'}
        </div>
        <div style={{ marginTop: 2, color: 'rgba(0,0,0,.42)', fontSize: 12.5, fontWeight: 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {meta.join(' · ')}
        </div>
        {job.status === 'success' && job.needsReview && (
          <div style={{ marginTop: 4, color: '#9A6A12', fontSize: 12.5 }}>
            {lastFailedStep(job)?.errorMsg ?? '自动修改用完，仍有检查项没做到，请人工看一下'}
          </div>
        )}
      </div>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', borderRadius: 13, background: status.bg, color: status.fg, fontSize: 12.5, fontWeight: 500, flex: 'none' }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
        {status.text}
      </span>
    </div>
  )
}
