/** @author Codex 成品预览、正文计数和导出回归测试 */
import { describe, expect, it } from 'vitest'
import type { JobFile, JobStepRecord, ProductionJob } from '@/api/types'
import { finalReview, reviewSummary } from '../jobArtifacts'
import { copyIssue, copyTags, editableParts, editedContent } from './editCopy'
import { articleHtml, articleMarkdown, noteText, parseBlocks, pickLayout, previewContent, topicsText, trailingImages, wordCount } from './content'

const file = (no: number, role: JobFile['role'] = 'illustration'): JobFile =>
  ({ no, role, fileId: `f${no}`, url: `/v1/files/f${no}/content`, caption: `图${no}` })
const job = (over: Partial<ProductionJob> = {}): ProductionJob => ({
  jobId: 'j1', appId: 'a', recipeId: 'r', subjectId: 's', topic: 't', status: 'success', currentStep: 'delivery',
  finalResultId: '', steps: [], deliverable: null, ...over,
})
const url = (f: JobFile) => `https://x.test${f.url}`

describe('版式', () => {
  it('交付物上记着就用它；没交付看配方快照；都没有按小红书笔记', () => {
    const d = { deliverableId: 'd', format: 'article' as const, files: [], content: { layout: 'article' as const, title: 't', body: 'b', tags: [], files: [] } }
    expect(pickLayout(job({ deliverable: d }))).toBe('article')
    expect(pickLayout(job({ recipeSnapshot: { layout: 'article' } }))).toBe('article')
    expect(pickLayout(job())).toBe('note')
  })

  it('没交付时预览最新一稿', () => {
    const c = previewContent(job({ status: 'reviewing', steps: [{ step: 'generation', attempt: 1, status: 'succeeded', costMs: 1, results: [
      { resultId: 'r', format: 'article_draft', files: [], content: { title: '稿', titleCandidates: [], body: '正文', tags: ['露营'], imageHints: [] } }] }] }))
    expect(c).toMatchObject({ title: '稿', delivered: false, layout: 'note' })
  })
})

describe('文章正文', () => {
  it('阅读预览与草稿检查一致：不算序号、插图和链接地址，保留链接文字', () => {
    const text = '## 标题\n- **收纳**\n1. 正文\n> [链接](https://example.com)\n\n![玄关收纳](image:2)'
    expect(wordCount(text)).toBe('标题收纳正文链接'.length)
    expect(wordCount('甲\u{20000}乙')).toBe(3)
  })
  const body = '开头一段\n\n## 一、睡垫\n| 环境 | R 值 |\n| --- | --- |\n| 冬季 | 4 以上 |\n\n![睡垫对比](image:2)\n\n- 第一条\n- 第二条\n\n> 两张垫子叠着用'
  it('按块解析：标题、表格、放图、列表、引用', () => {
    expect(parseBlocks(body).map((b) => b.type)).toEqual(['p', 'h', 'table', 'img', 'ul', 'quote'])
    expect(parseBlocks(body)[3]).toEqual({ type: 'img', no: 2, alt: '睡垫对比' })
  })

  it('导出 Markdown：头图放在标题下，image:N 换成完整地址，没引用的图放文末', () => {
    const c = { layout: 'article' as const, title: '保暖指南', body, tags: ['露营'], files: [file(1, 'cover'), file(2), file(3)], delivered: true }
    const md = articleMarkdown(c, url)
    expect(md.startsWith('# 保暖指南\n\n![图1](https://x.test/v1/files/f1/content)')).toBe(true)
    expect(md).toContain('![睡垫对比](https://x.test/v1/files/f2/content)')
    expect(md).not.toContain('image:')
    expect(trailingImages(c).map((f) => f.no)).toEqual([3])
    expect(md.endsWith('#露营')).toBe(true)
  })

  it('复制全文的 HTML：转义文字，图用完整地址', () => {
    const c = { layout: 'article' as const, title: 'A<B', body: '## 小节\n![x](image:2)', tags: [], files: [file(2)], delivered: true }
    const html = articleHtml(c, url)
    expect(html).toContain('<h1>A&lt;B</h1>')
    expect(html).toContain('<h2>小节</h2>')
    expect(html).toContain('src="https://x.test/v1/files/f2/content"')
  })
})

describe('小红书文案', () => {
  it('标题 + 纯文本正文 + 话题', () => {
    expect(noteText({ title: '冬天露营不挨冻', body: '**第一次**露营\n\n1. 睡垫', tags: ['冬季露营', '#露营装备'] }))
      .toBe('冬天露营不挨冻\n\n第一次露营\n\n1. 睡垫\n\n#冬季露营 #露营装备')
    expect(topicsText(['a', '＃b'])).toBe('#a #b')
  })
})

describe('对照原稿修改副本', () => {
  const original = { layout: 'article' as const, title: '原稿', body: '开头\n\n![正文图](image:2)\n\n结尾',
    files: [file(1, 'cover'), file(2)], tags: ['收纳'], delivered: true }

  it('原稿问题按定稿的轮次查找，找不到定稿不展示其他稿的检查', () => {
    const steps: JobStepRecord[] = []
    for (const attempt of [1, 2]) {
      steps.push({ step: 'generation', attempt, status: 'succeeded', costMs: 1, results: [
        { resultId: `d${attempt}`, format: 'article_draft', files: [], content: { ...original, titleCandidates: [], imageHints: [] } },
      ] }, { step: 'review', attempt, status: 'failed', costMs: 1, results: [
        { resultId: `r${attempt}`, format: 'review_report', files: [], content: { score: attempt, passed: false, items: [] } },
      ] })
    }
    expect(finalReview(job({ steps, finalResultId: 'd1' }))?.score).toBe(1)
    expect(finalReview(job({ steps, finalResultId: 'unknown' }))).toBeUndefined()
    expect(finalReview(job({ steps }))?.score).toBe(2)
    expect(finalReview(job({ steps: steps.slice(0, 3) }))).toBeUndefined()
  })

  it('首屏提取未通过的原因，不重复系统计数标识，完整建议仍保留在原报告里', () => {
    const item = { text: '字数要求', passed: false, quote: '', reason: '正文 138 字，还差 862 字（系统计数）', byRule: true }
    const report = { passed: false, score: 0, items: [{ ...item, passed: true, reason: '通过' }, item] }
    expect(reviewSummary(report)).toBe('正文 138 字，还差 862 字')
    expect(item.reason).toContain('（系统计数）')
    expect(reviewSummary({ ...report, items: [item, item] })).toBe('正文 138 字，还差 862 字，另有 1 项未通过')
    expect(reviewSummary({ ...report, items: [{ ...item, reason: '' }] })).toBe('字数要求')
    expect(reviewSummary({ ...report, items: [] })).toBe('')
  })

  it('编辑时不露出内部图号，导出保留头图、插图位置、话题，原稿不变', () => {
    const parts = editableParts(original)
    expect(parts.map((p) => p.text)).toEqual(['开头', '结尾'])
    expect(parts[0].image?.alt).toBe('正文图')
    const copy = editedContent(original, '新的标题', [{ ...parts[0], text: '新段落' }, parts[1]])
    expect(articleMarkdown(copy, url)).toBe('# 新的标题\n\n![图1](https://x.test/v1/files/f1/content)\n\n新段落\n\n![正文图](https://x.test/v1/files/f2/content)\n\n结尾\n\n#收纳')
    expect(original.title).toBe('原稿')
    expect(original.body).toBe('开头\n\n![正文图](image:2)\n\n结尾')
    expect(copyIssue(copy, parts)).toBe('')
  })

  it('不接受空标题、只有配图的正文或手工插入的内部图号', () => {
    const parts = editableParts(original)
    expect(copyIssue(editedContent(original, '  ', parts), parts)).toBeTruthy()
    const onlyImages = parts.map((p) => ({ ...p, text: '' }))
    expect(copyIssue(editedContent(original, '标题', onlyImages), onlyImages)).toBeTruthy()
    const injected = [{ text: '![新图](image:2)' }, ...parts]
    expect(copyIssue(editedContent(original, '标题', injected), injected)).toBeTruthy()
  })

  it('笔记用纯文字，缺失的图不导出内部地址，长文不截断', () => {
    const text = '访谈'.repeat(5000)
    const note = { ...original, layout: 'note' as const, files: [], body: text + '\n![图](image:3)' }
    expect(editableParts(note)).toEqual([{ text }])
    expect(noteText(editedContent(note, '新稿', editableParts(note)))).toBe(`新稿\n\n${text}\n\n#收纳`)
    expect(articleMarkdown({ ...original, files: [] }, url)).not.toContain('image:')
  })

  it('副本话题去掉多余的井号、重复值和空项，保留话题内的空格', () => {
    const tags = copyTags(['#收纳', '##收纳', ' ＃家居 ', ' # ', '   ', 'Small Home'])
    expect(tags).toEqual(['收纳', '家居', 'Small Home'])
    const copy = editedContent(original, '副本', editableParts(original), tags)
    expect(noteText(copy)).toMatch(/#收纳 #家居 #Small Home$/)
    expect(articleMarkdown(copy, url)).toMatch(/#收纳 #家居 #Small Home$/)
    expect(original.tags).toEqual(['收纳'])
  })
})
