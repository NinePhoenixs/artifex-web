import { expect, it } from 'vitest'
import type { ProductionJob } from '@/api/types'
import { canReuseTrial, promptVersions, reusableInput, userSource } from './reuseInput'

const job: ProductionJob = {
  jobId: 'j', appId: 'a', recipeId: 'r', subjectId: 'trial', status: 'success', currentStep: 'delivery',
  finalResultId: 'final', deliverable: null,
  topic: '收纳',
  variables: { 城市: '厦门', 风格: '已删除的变量' },
  steps: [{ step: 'material', attempt: 1, status: 'succeeded', costMs: 0, results: [{ resultId: 'm', files: [], format: 'material_list', content: { items: [
    { no: 1, url: '', publishedAt: '', title: '本次提供的资料', excerpt: '同名检索来源' },
    { no: 2, url: '', publishedAt: '', title: '本次提供的资料', origin: 'user', excerpt: '采访笔记' },
  ] } }] }],
}

it('明确勾选才带入用户资料，只复用当前配方需要的变量', () => {
  expect(reusableInput(job, ['城市', '人群'], false)).toEqual({ topic: '收纳', variables: { 城市: '厦门' }, sourceText: '' })
  expect(reusableInput(job, [], true)).toEqual({ topic: '收纳', variables: {}, sourceText: '采访笔记' })
})

it('指定来源只能带入当前应用、当前配方、已结束的同一条试产', () => {
  const matches = (over: Partial<ProductionJob>) => canReuseTrial({ ...job, ...over }, 'j', 'a', 'r')
  expect(matches({})).toBe(true)
  expect(matches({ status: 'failed' })).toBe(true)
  expect(matches({ status: 'generating' })).toBe(false)
  expect(matches({ subjectId: 'official' })).toBe(false)
  expect(matches({ subjectId: 'compare' })).toBe(false)
  expect(matches({ recipeId: 'other' })).toBe(false)
  expect(matches({ appId: 'other' })).toBe(false)
  expect(matches({ jobId: 'latest' })).toBe(false)
})

it('历史资料不按标题推断，不能把检索文本带入下一次试产', () => {
  const old = JSON.parse(JSON.stringify(job).replace('"user"', '"unknown"'))
  expect(userSource(old)).toBe('')
  expect(userSource({ ...job, steps: [] })).toBe('')
})

it('只取试产时对应步骤的提示词，不覆盖模型和工具，不把空白或坏快照当成可采用版本', () => {
  const snapshot = {
    ai: {
      generation: { prompt: '写给{{受众}}', agentId: 'old', grants: ['old-tool'] },
      retrieval: { prompt: '   ' },
      review: { prompt: '核对事实' },
    },
    illustration: { enabled: true, count: 2, prompt: '留白' },
  }
  const current = { generation: '写给读者', review: '核对事实', retrieval: '', illustration: '' }
  expect(promptVersions(snapshot, current)).toEqual([
    { stage: 'generation', text: '写给{{受众}}', current: '写给读者' },
    { stage: 'review', text: '核对事实', current: '核对事实' },
    { stage: 'illustration', text: '留白', current: '' },
  ])
  expect(promptVersions(undefined, current)).toEqual([])
  expect(promptVersions({ ai: { generation: { prompt: 5 } } }, current)).toEqual([])
  expect(promptVersions({ illustration: { enabled: false, count: 0, prompt: '未启用' } }, current)).toEqual([])
})
