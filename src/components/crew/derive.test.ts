/** @author Codex 生产步骤、进度与异常说明回归测试 */
import { describe, expect, it } from 'vitest'
import type { AiRun, JobStepRecord, ProductionJob } from '@/api/types'
import { clock, crewProgress, crewSlots, crewSteps, friendlyError, liveCaption, revisionCount } from './derive'

const job = (over: Partial<ProductionJob> = {}): ProductionJob => ({
  jobId: 'j1', appId: 'a', recipeId: 'r', subjectId: 's', topic: '露营', status: 'generating', currentStep: 'generation',
  finalResultId: '', steps: [], deliverable: null, ...over,
})
const step = (s: Partial<JobStepRecord> & Pick<JobStepRecord, 'step'>): JobStepRecord =>
  ({ attempt: 1, status: 'succeeded', costMs: 177000, results: [], ...s })

describe('进度角色的状态', () => {
  it('没开配图就没有画师；开了或已有配图这一步才有', () => {
    expect(crewSteps(job())).toEqual(['material', 'generation', 'review', 'delivery'])
    expect(crewSteps(job({ recipeSnapshot: { illustration: { enabled: true, count: 2 } } })))
      .toEqual(['material', 'generation', 'illustration', 'review', 'delivery'])
    expect(crewSteps(job({ steps: [step({ step: 'review' }), step({ step: 'illustration' })] })))
      .toEqual(['material', 'generation', 'review', 'illustration', 'delivery'])
  })

  it('做完的写结果，正在做的写实时说明，没轮到的在等', () => {
    const j = job({
      steps: [
        step({ step: 'material', results: [{ resultId: 'r1', format: 'material_list', files: [], content: { items: [
          { no: 1, title: 'a', url: '', excerpt: '', publishedAt: '' }, { no: 2, title: 'b', url: '', excerpt: '', publishedAt: '' }] } }] }),
        step({ step: 'generation', status: 'running', costMs: 0 }),
      ],
    })
    const slots = crewSlots(j, [])
    expect(slots.map((s) => s.state)).toEqual(['done', 'work', 'wait', 'wait'])
    expect(slots[0].caption).toBe('找到 2 条资料 · 2:57')
    expect(slots[1].caption).toBe('正在写第 1 稿')
    expect(crewProgress(slots)).toBeCloseTo(1 / 3)
  })

  it('检查没过、自动返修：校审等下一稿，执笔写第 2 稿', () => {
    const j = job({
      steps: [
        step({ step: 'material' }),
        step({ step: 'generation' }),
        step({ step: 'review', status: 'failed', errorMsg: '评审不通过: 用了「最」；自动修改第 1 次' }),
        step({ step: 'generation', attempt: 2, status: 'running', costMs: 0 }),
      ],
    })
    const slots = crewSlots(j, [])
    expect(slots[1]).toMatchObject({ state: 'work', attempt: 2, caption: '正在写第 2 稿' })
    expect(slots[2]).toMatchObject({ state: 'ready', caption: '退回去改了，等第 2 稿' })
    expect(revisionCount(j)).toBe(1)
  })

  it('真失败：那一步出错，写原因', () => {
    const j = job({ status: 'failed', steps: [step({ step: 'material', status: 'failed', errorMsg: '没找到能用的资料' })] })
    const slots = crewSlots(j, [])
    expect(slots[0]).toMatchObject({ state: 'fail', caption: '没找到能用的资料' })
    expect(slots[1].caption).toBe('没轮到')
  })

  it('找资料时按 AI 最后一个动作说在干什么', () => {
    const run = (steps: AiRun['steps']): AiRun => ({ runId: 'x', stage: 'retrieval', attempt: 1, agentId: '', modelId: '', model: '',
      status: 'running', granted: [], skipped: [], inputTokens: 0, outputTokens: 0, cost: '0', costMs: 0, errorMsg: '', steps, createdAt: '' })
    const tool = (name: string, seq: number) => ({ seq, kind: 'tool' as const, name, inputSummary: '', outputSummary: '', status: 'succeeded' as const, costMs: 1 })
    expect(liveCaption('material', 1, [])).toBe('准备找资料')
    expect(liveCaption('material', 1, [run([tool('web_search', 1)])])).toBe('正在搜索资料')
    expect(liveCaption('material', 1, [run([tool('web_search', 1), tool('web_fetch', 2), tool('web_fetch', 3)])])).toBe('正在读第 2 篇资料')
  })

  it('失败原因去掉技术前缀', () => {
    expect(friendlyError('AI 检查: 运行 run-17938761 failed: 模型的输出被截断')).toBe('模型的输出被截断')
    expect(friendlyError('没找到能用的资料')).toBe('没找到能用的资料')
  })

  it('模型没有按格式返回资料和草稿时，不把字段名当成操作提示', () => {
    expect(friendlyError('找资料没完成: 运行 run-123-1 failed: 结果格式不符合阶段要求：缺少 materials'))
      .toBe('未识别到资料清单')
    expect(friendlyError('AI 生成: 结果格式不符合阶段要求：缺少 title, body')).toBe('未识别到标题、正文')
    expect(friendlyError('AI 生成: 结果格式不符合阶段要求：缺少 title、body')).toBe('未识别到标题、正文')
    expect(friendlyError('结果格式不符合阶段要求：缺少 items')).toBe('未识别到检查结果')
    expect(friendlyError('结果格式不对: 内容不合格式：配图计划序号必须连续，第 1 张实际是 1')).toBe('插图编号错误：1 号留给封面，插图应从 2 号开始')
    expect(friendlyError('结果格式不符合阶段要求：不是 JSON 对象')).toBe('AI 返回的内容格式有误，系统无法读取')
    expect(friendlyError('没有找到 materials 相关的文章')).toBe('没有找到 materials 相关的文章')
  })

  it('用户提供的资料不能算成系统找到的资料', () => {
    const user = { no: 1, title: '采访', origin: 'user' as const, excerpt: '示例', publishedAt: '', url: '' }
    const search = { no: 2, title: '来源', excerpt: '示例', publishedAt: '', url: '' }
    const caption = (items: (typeof user | typeof search)[]) => crewSlots(job({
      steps: [step({ step: 'material', results: [{ format: 'material_list', content: { items }, resultId: 'm', files: [] }] })],
    }), [])[0].caption
    expect(caption([user])).toBe('使用你提供的 1 条资料 · 2:57')
    expect(caption([user, search])).toBe('你提供 1 条，另找到 1 条 · 2:57')
    expect(caption([])).toBe('没有可用资料 · 2:57')
  })

  it('返修中断时保留交付稿次和复核要求，隐藏运行编号和内部字段', () => {
    expect(friendlyError('写没做完：AI 生成: 运行 run-123-22 failed: 结果格式不符合阶段要求：缺少 title、titleCandidates、body、tags、imageHints；交付第 1 稿，需人工复核'))
      .toBe('返修未完成，已保留第 1 稿，请人工复核。')
    expect(friendlyError('检查没做完：AI 检查: 运行 run-234 failed: 结果格式不符合阶段要求：缺少 items；交付第 2 稿，需人工复核'))
      .toBe('草稿检查未完成，已保留第 2 稿，请人工复核。')
  })

  it('用时写成分:秒', () => {
    expect(clock(177000)).toBe('2:57')
    expect(clock(11000)).toBe('0:11')
  })
})
