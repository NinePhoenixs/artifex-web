/** @author Codex 任务观测、原稿与交付物 */
import { describe, expect, it } from 'vitest'
import type { ProductionJob } from '@/api/types'
import { deliveryIssues, imageSummary, jobArticle, jobImages, lastFailedStep, validJobId } from './jobArtifacts'
import { revisionSummary } from './crew/derive'

const base: ProductionJob = {
  jobId: 'j1', appId: 'a1', recipeId: 'r1', subjectId: 's', topic: '露营', status: 'reviewing', currentStep: 'review',
  finalResultId: '', steps: [], deliverable: null,
}

const draft = (n: number) => ({
  resultId: `res-${n}`, format: 'article_draft' as const, files: [],
  content: { title: `第 ${n} 稿`, titleCandidates: [], body: '正文', tags: ['露营'], imageHints: [] },
})

describe('任务观测', () => {
  it('观测链接与复用链接只接受单个任务编号', () => {
    expect(validJobId('job-abc_123')).toBe(true)
    for (const id of ['', '../files', '%2f', 'a?b', 'j#', 'a/b', 'a'.repeat(129)]) expect(validJobId(id)).toBe(false)
  })

  it('旧任务开了配图但未执行，展示草稿原因和返修上限', () => {
    const job: ProductionJob = {
      ...base, needsReview: true, status: 'success',
      recipeSnapshot: { illustration: { enabled: true, count: 3 }, autoRevisionCount: 1 },
      deliverable: { deliverableId: 'd', format: 'article', files: [], content: {
        title: '文章', body: '内容', tags: [], files: [],
        check: { status: 'review', issues: ['本次未配图。'], verifiedImages: 0 },
      } },
      steps: [{ step: 'review', attempt: 1, status: 'failed', costMs: 1, results: [], errorMsg: '自动修改第 1 次' }],
    }
    expect(imageSummary(job)).toBe('要求 3 张，草稿检查未通过或中断，未启动配图')
    expect(deliveryIssues(job)).toEqual(['要求 3 张，草稿检查未通过或中断，未启动配图。'])
    expect(deliveryIssues({ ...job, recipeSnapshot: undefined })).toEqual(['本次未配图。'])
    expect(job.deliverable?.content.check?.issues).toEqual(['本次未配图。'])
    expect(revisionSummary(job)).toBe('返修 1 / 1 次，已达上限')
    expect(imageSummary(base)).toBe('没有配图设置记录')
  })

  it('配图和核对文件期间不提前报告交付零张', () => {
    const job: ProductionJob = {
      ...base, status: 'illustrating', recipeSnapshot: { illustration: { enabled: true, count: 1 } },
      steps: [{ step: 'illustration', attempt: 1, status: 'running', costMs: 0, results: [] }],
    }
    expect(imageSummary(job)).toBe('要求 1 张，正在制作')
    job.steps[0].status = 'succeeded'
    expect(imageSummary(job)).toBe('要求 1 张，尚未交付')
  })
})

describe('文案', () => {
  it('没交付取最新一稿，交付了取交付物', () => {
    const job: ProductionJob = {
      ...base,
      steps: [
        { step: 'generation', attempt: 1, status: 'succeeded', costMs: 1, results: [draft(1)] },
        { step: 'review', attempt: 1, status: 'failed', costMs: 1, errorMsg: '没过', results: [] },
        { step: 'generation', attempt: 2, status: 'succeeded', costMs: 1, results: [draft(2)] },
      ],
    }
    expect(jobArticle(job).title).toBe('第 2 稿')
    expect(lastFailedStep(job)?.step).toBe('review')
    const delivered = { ...job, deliverable: { deliverableId: 'd', format: 'article' as const, files: [],
      content: { title: '成品', body: 'b', tags: [], files: [] } } }
    expect(jobArticle(delivered).title).toBe('成品')
  })
})

describe('图集', () => {
  it('按序号排，封面在前，没画出来的也留着、不带文件', () => {
    const job: ProductionJob = {
      ...base,
      steps: [{
        step: 'illustration', attempt: 1, status: 'succeeded', costMs: 1,
        results: [{
          resultId: 'res-3', format: 'image_set',
          files: [
            { no: 1, role: 'cover', fileId: 'f1', url: '/v1/files/f1/content', width: 3, height: 4 },
            { no: 3, role: 'illustration', fileId: 'f3', url: '/v1/files/f3/content' },
          ],
          content: { images: [
            { no: 3, role: 'illustration', caption: '星空', fileId: 'f3', status: 'succeeded' },
            { no: 1, role: 'cover', caption: '帐篷', fileId: 'f1', status: 'succeeded' },
            { no: 2, role: 'illustration', caption: '篝火', status: 'failed', error: '超时' },
          ] },
        }],
      }],
    }
    const imgs = jobImages(job)
    expect(imgs.map((a) => `${a.role}${a.no}`)).toEqual(['cover1', 'illustration2', 'illustration3'])
    expect(imgs[0].file?.width).toBe(3)
    expect(imgs[1].file).toBeUndefined()
    expect(imgs[1].error).toBe('超时')
  })

  it('没有图片组时取交付物里的图', () => {
    const job: ProductionJob = { ...base, deliverable: { deliverableId: 'd', format: 'article',
      content: { title: 't', body: 'b', tags: [], files: [] },
      files: [{ no: 2, role: 'illustration', fileId: 'f2', url: '/f2' }, { no: 1, role: 'cover', fileId: 'f1', url: '/f1' }] } }
    expect(jobImages(job).map((a) => a.file?.fileId)).toEqual(['f1', 'f2'])
  })
})
