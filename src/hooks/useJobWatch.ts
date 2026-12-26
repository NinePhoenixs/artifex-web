/** @author Codex 生产详情与执行记录轮询 */
import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import { getJob, listAiRuns } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import { DONE } from '@/components/jobStatus'

/** 跟踪一个任务：没结束就轮询任务与 AI 运行记录。 */
export function useJobWatch(jobId: string | null) {
  const qc = useQueryClient()
  const { data: job, isError, error, refetch } = useQuery({
    queryKey: qk.job(jobId ?? ''),
    queryFn: () => getJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => (q.state.status === 'error' || (q.state.data && DONE.includes(q.state.data.status)) ? false : 2000),
  })
  const finished = Boolean(job && DONE.includes(job.status))
  useEffect(() => {
    // 任务和用量的轮询间隔不同，结束时再取一次，避免把上一步的用量当成最终结果。
    if (jobId && finished) qc.invalidateQueries({ queryKey: qk.aiRuns(jobId) })
  }, [finished, jobId, qc])
  const { data: runs } = useQuery({
    queryKey: qk.aiRuns(jobId ?? ''),
    queryFn: () => listAiRuns(jobId!),
    enabled: Boolean(jobId && job && !isError),
    refetchInterval: finished ? false : 3000,
  })
  const inaccessible = error instanceof ApiError && (error.status === 404 || error.status === 403)
  return { job, finished, runs: runs?.items ?? [], loadError: isError, inaccessible, retry: refetch }
}
