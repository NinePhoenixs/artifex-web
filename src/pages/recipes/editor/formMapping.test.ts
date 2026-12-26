/** @author Codex 配方试产和保存时的设置转换回归测试 */
import { describe, expect, it } from 'vitest'
import type { IllustrationSetting, Recipe } from '@/api/types'
import { changeImageMode, imageForm, imageSetting, outputChanged, ratioAfterLayoutChange, toAiSetting, toFormValues, toPayload, trialVariables } from './formMapping'

describe('成品要求', () => {
  it('仅封面、仅插图、纯文字来回切换，不丢失原来的必需项、比例、张数和指定图型', () => {
    const saved: IllustrationSetting = { enabled: true, cover: 'required', inline: 'required', imageCount: 9, imageRatio: '1:1', methods: ['flow'] }
    const original = imageForm(saved)
    const cover = changeImageMode(original, 'cover')
    expect(imageSetting(cover)).toEqual({ ...saved, inline: 'none', imageCount: 1 })
    const inline = changeImageMode(cover, 'inline')
    expect(imageSetting(inline)).toEqual({ ...saved, cover: 'none', imageCount: 8 })
    const text = changeImageMode(inline, 'text')
    expect(imageSetting(text)).toMatchObject({ enabled: false, cover: 'none', inline: 'none' })
    expect(imageSetting(changeImageMode(text, 'both'))).toEqual(saved)
  })

  it('纯文字文章首次加图用横图，已有的自定义比例不变', () => {
    const base = { enabled: false, imageCount: 1, imageRatio: '3:4' } as const
    const form = toFormValues({ illustration: base, layout: 'article' } as Recipe)
    expect(imageSetting(changeImageMode(form.illustration, 'both'))).toEqual({
      enabled: true, imageCount: 3, imageRatio: '16:9', cover: 'optional', inline: 'optional',
    })
    const custom = toFormValues({ illustration: { ...base, imageRatio: '1:1' }, layout: 'article' } as Recipe)
    expect(imageSetting(changeImageMode(custom.illustration, 'cover')).imageRatio).toBe('1:1')
  })

  it('只选图卡时不提交隐藏的素材，恢复自动时保留主动添加的素材', () => {
    const form = imageForm({ enabled: true, imageCount: 1, imageRatio: '3:4', methods: ['card'], assetIds: ['photo'] })
    expect(imageSetting(form)).not.toHaveProperty('assetIds')
    form.methods = []
    expect(imageSetting(form)).not.toHaveProperty('methods')
    expect(imageSetting(form).assetIds).toEqual(['photo'])
  })

  it('临时尝试绘图风格后恢复纯文字，保存不会改写原配方的画师和画面风格', () => {
    const recipe = { illustration: { enabled: false, imageCount: 3, imageRatio: '3:4' },
      aiSetting: { prompts: { illustration: '旧风格' }, agents: { illustration: 'old' } } } as Recipe
    const form = toFormValues(recipe)
    form.aiSetting = { ...form.aiSetting, prompts: { ...form.aiSetting.prompts, illustration: '新风格', generation: '新正文' },
      agents: { ...form.aiSetting.agents, illustration: 'new' } }
    expect(toPayload(form, recipe).aiSetting).toMatchObject({
      agents: { illustration: 'old' }, prompts: { illustration: '旧风格', generation: '新正文' },
    })
  })

  it('保存和试产保留制作方式、品牌及素材，切换方式后不沿用上次结论', () => {
    const form = imageForm({ enabled: true, imageCount: 1, imageRatio: '3:4', methods: ['asset'], theme: 'ink', brand: '稿谱', assetIds: ['f'] })
    const setting = imageSetting(form)
    expect(setting).toMatchObject({ methods: ['asset'], theme: 'ink', brand: '稿谱', assetIds: ['f'] })
    const last = { illustration: { ...setting, count: 1 } }
    expect(outputChanged(last, 'note', setting)).toBe(false)
    expect(outputChanged(last, 'note', { ...setting, methods: ['card'] })).toBe(true)
  })
  it('纯文字配方临时开启配图、修改比例再关闭后，不提交隐藏的修改', () => {
    const recipe = { layout: 'article', illustration: { enabled: false, imageRatio: '16:9', imageCount: 1 } } as Recipe
    const form = toFormValues(recipe)
    const original = toPayload(form, recipe)
    form.illustration.enabled = true
    form.illustration.imageRatio = '3:4'
    form.illustration.inline = 'required'
    expect(toPayload(form, recipe).illustration).toMatchObject({ enabled: true, imageRatio: '3:4', imageCount: 2 })
    form.illustration.enabled = false
    expect(toPayload(form, recipe)).toEqual(original)
    expect(form.illustration.imageRatio).toBe('3:4')
    form.name = '修改过的标题'
    expect(toPayload(form, recipe)).not.toEqual(original)
  })

  it('关闭配图只暂停出图，重新打开时仍然是仅插图', () => {
    const saved = { enabled: true, cover: 'none', inline: 'required', imageCount: 2, imageRatio: '16:9' } as const
    const form = imageForm(saved)
    form.enabled = false
    expect(imageSetting(form)).toEqual({ ...saved, enabled: false, inline: 'none' })
    form.enabled = true
    expect(imageSetting(form)).toEqual(saved)
  })

  it('旧配方关闭状态不出图，首次开启恢复默认可选张数', () => {
    const form = imageForm({ enabled: false, imageCount: 3, imageRatio: '3:4', cover: 'none', inline: 'none' })
    expect(imageSetting(form).enabled).toBe(false)
    form.enabled = true
    expect(imageSetting(form)).toEqual({ enabled: true, imageCount: 3, imageRatio: '3:4', cover: 'optional', inline: 'optional' })
  })

  it('试产只收集当前配方会用到的变量', () => {
    const prompts = { retrieval: '{{来源}}', generation: '{{主题}} {{受众}}', review: '{{受众}}', illustration: '{{配色}}' }
    expect(trialVariables(prompts, false, 'user_only')).toEqual(['受众'])
    expect(trialVariables(prompts, true, 'user_first')).toEqual(['来源', '受众', '配色'])
    expect(trialVariables(prompts, false, 'automatic')).toEqual(['来源', '受众'])
  })

  it('按试产时的版式和图片要求识别旧结果，兼容没有角色要求的旧任务', () => {
    const last = { layout: 'article', illustration: { enabled: true, count: 2, ratio: '3:4' } } as const
    const current = imageSetting(imageForm({ enabled: true, imageCount: 2, imageRatio: '3:4' }))
    expect(outputChanged(last, 'article', current)).toBe(false)
    expect(outputChanged(last, 'note', current)).toBe(true)
    expect(outputChanged(last, 'article', { ...current, enabled: false })).toBe(true)
    expect(outputChanged(last, 'article', { ...current, inline: 'required' })).toBe(true)
    expect(outputChanged(undefined, 'article', current)).toBe(false)
    expect(outputChanged({ illustration: { enabled: false, count: 1 } }, 'article', { ...current, enabled: false })).toBe(false)
  })

  it('旧配方默认可选，不改变总数；关闭封面时只算插图', () => {
    const form = toFormValues({ illustration: { enabled: true, imageCount: 3, imageRatio: '3:4' } } as Recipe)
    expect(form.illustration).toMatchObject({ cover: 'optional', inline: 'optional', inlineCount: 2 })
    expect(toPayload(form, undefined).illustration?.imageCount).toBe(3)
    form.illustration.cover = 'none'
    expect(toPayload(form, undefined).illustration).toEqual({ enabled: true, imageCount: 2, imageRatio: '3:4', cover: 'none', inline: 'optional' })
    form.illustration.inline = 'none'
    expect(toPayload(form, undefined).illustration?.enabled).toBe(false)
    form.illustration.cover = 'required'
    expect(toPayload(form, undefined).illustration?.imageCount).toBe(1)
  })
})

describe('提交 AI 装配', () => {
  it('缺的步骤补成空：Agent / 提示词空串，能力空数组，动作空对象', () => {
    const partial = {
      agents: { generation: 'zhibi-pro' },
      grants: { retrieval: ['web_search'] },
      prompts: { generation: '围绕「{{主题}}」写一篇' },
    }
    expect(toAiSetting(partial, undefined)).toEqual({
      agents: { retrieval: '', generation: 'zhibi-pro', review: '', illustration: '' },
      grants: { retrieval: ['web_search'], generation: [], review: [] },
      prompts: { retrieval: '', generation: '围绕「{{主题}}」写一篇', review: '', illustration: '' },
      actions: { retrieval: {}, generation: {}, review: {} },
    })
  })

  it('表单里没有就用配方原来的；两边都没有则不传（= 不改）', () => {
    const recipe = { aiSetting: { prompts: { review: '逐条核对' } } } as unknown as Recipe
    expect(toAiSetting(undefined, recipe)?.prompts.review).toBe('逐条核对')
    expect(toAiSetting(undefined, undefined)).toBeUndefined()
  })
})

describe('换版式时图片比例跟着换', () => {
  it('还是旧版式的默认比例就换成新版式的默认；用户改过的不动', () => {
    expect(ratioAfterLayoutChange('note', 'article', '3:4')).toBe('16:9')
    expect(ratioAfterLayoutChange('article', 'note', '16:9')).toBe('3:4')
    expect(ratioAfterLayoutChange('note', 'article', '1:1')).toBe('1:1')
    expect(ratioAfterLayoutChange('note', 'note', '1:1')).toBe('1:1')
  })
})
