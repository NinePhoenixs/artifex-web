import type { PipelineStage, ProductionJob, StagePrompts } from '@/api/types'
import { stepResults } from '@/components/jobArtifacts'
import { DONE } from '@/components/jobStatus'

export function canReuseTrial(job: ProductionJob, id: string, appId: string, recipeId: string) {
  return job.jobId === id && job.appId === appId && job.recipeId === recipeId &&
    job.subjectId === 'trial' && DONE.includes(job.status)
}

export function userSource(job: ProductionJob) {
  return stepResults(job, 'material_list').at(-1)?.content.items.find((m) => m.origin === 'user')?.excerpt ?? ''
}

export function reusableInput(job: ProductionJob, variables: string[], includeSource: boolean) {
  return {
    topic: job.topic,
    variables: Object.fromEntries(Object.entries(job.variables ?? {}).filter(([key]) => variables.includes(key))),
    sourceText: includeSource ? userSource(job) : '',
  }
}

export interface PromptVersion {
  stage: PipelineStage
  text: string
  current: string
}

/** 快照不是配方更新请求。只摘出非空要求，不一并恢复历史模型、工具授权和系统字段。 */
export function promptVersions(snapshot: ProductionJob['recipeSnapshot'], current?: StagePrompts): PromptVersion[] {
  const versions: PromptVersion[] = []
  const add = (stage: PipelineStage, value: unknown) => {
    if (typeof value === 'string' && value.trim()) versions.push({ stage, text: value, current: current?.[stage] ?? '' })
  }
  const ai = snapshot?.ai
  if (ai && typeof ai === 'object') {
    for (const key of ['retrieval', 'generation', 'review'] as const) {
      const step = (ai as Record<string, unknown>)[key]
      if (step && typeof step === 'object' && 'prompt' in step) add(key, step.prompt)
    }
  }
  if (snapshot?.illustration?.enabled) add('illustration', snapshot.illustration.prompt)
  return versions
}
