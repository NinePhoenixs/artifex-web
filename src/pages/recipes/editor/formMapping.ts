/** @author Codex 配方编辑、试产与保存共用的字段转换。 */
import type { IllustrationSetting, ImageRatio, ImageRequirement, Layout, ProductionJob, Recipe, SourceMode, StagePrompts, UpdateRecipeRequest, VisualMethod } from '@/api/types'
import { IMAGE_RATIOS, LAYOUT_RATIO } from '@/constants/illustration'
import { IMAGE_COUNT_DEFAULT } from '@/constants/limits'
import { findVariables } from './variables'

export interface ImageForm extends IllustrationSetting {
  cover: ImageRequirement
  inline: ImageRequirement
  inlineCount: number
  // 切换排版时记住暂时移除的检查要求，只在本次编辑中保留。
  coverWasRequired?: boolean
  inlineWasRequired?: boolean
}

export type ImageMode = 'text' | 'cover' | 'both' | 'inline'

export function changeImageMode(value: ImageForm, mode: ImageMode): ImageForm {
  if (mode === 'text') return { ...value, enabled: false }
  const coverWasRequired = value.cover === 'none' ? value.coverWasRequired : value.cover === 'required'
  const inlineWasRequired = value.inline === 'none' ? Boolean(value.inlineWasRequired) : value.inline === 'required'
  return {
    ...value, enabled: true, coverWasRequired, inlineWasRequired,
    inlineCount: value.inline === 'none' && value.inlineWasRequired === undefined ? IMAGE_COUNT_DEFAULT - 1 : value.inlineCount,
    cover: mode === 'inline' ? 'none' : coverWasRequired ? 'required' : 'optional',
    inline: mode === 'cover' ? 'none' : inlineWasRequired ? 'required' : 'optional',
  }
}

export function usesPainter(methods?: VisualMethod[]): boolean {
  return !methods?.length || methods.includes('scene') || methods.includes('hybrid')
}

export function usesAssets(methods?: VisualMethod[]): boolean {
  return !methods?.length || methods.includes('asset') || methods.includes('screenshot')
}

export function imageForm(setting?: IllustrationSetting): ImageForm {
  const value = setting ?? { enabled: false, imageCount: IMAGE_COUNT_DEFAULT, imageRatio: IMAGE_RATIOS[0].value }
  // 关闭时保留一组可重新开启的默认值；提交时始终以开关为准。
  const cover = value.enabled ? value.cover ?? 'optional' : 'optional'
  const inline = (value.enabled && value.inline) || (value.imageCount > 1 ? 'optional' : 'none')
  const inlineCount = Math.max(1, value.imageCount - Number(cover !== 'none'))
  return { ...value, cover, inline, inlineCount }
}

export function imageSetting(value: ImageForm): IllustrationSetting {
  const { cover, inline, imageRatio } = value
  const options = {
    ...(value.methods?.length && { methods: value.methods }),
    ...(value.brand?.trim() && { brand: value.brand.trim() }),
    ...(value.theme && { theme: value.theme }),
    ...(usesAssets(value.methods) && value.assetIds?.length && { assetIds: value.assetIds }),
  }
  if (!value.enabled) return { ...options, enabled: false, imageCount: value.imageCount, imageRatio, cover: 'none', inline: 'none' }
  const count = Number(cover !== 'none') + (inline === 'none' ? 0 : value.inlineCount)
  return { ...options, enabled: count > 0, imageCount: count || value.imageCount, imageRatio, cover, inline }
}

export function trialVariables(prompts: StagePrompts | undefined, drawing: boolean, mode: SourceMode): string[] {
  return findVariables(mode === 'user_only' ? undefined : prompts?.retrieval, prompts?.generation, prompts?.review, drawing ? prompts?.illustration : undefined)
}

/** 最近一次试产的结论只适用于当时的版式和图片要求。老任务缺少的字段不作推断。 */
export function outputChanged(last: ProductionJob['recipeSnapshot'], layout: Layout, current: IllustrationSetting): boolean {
  if (last?.layout && last.layout !== layout) return true
  const previous = last?.illustration
  if (!previous) return false
  if (previous.enabled !== current.enabled) return true
  if (!current.enabled) return false
  return previous.count !== current.imageCount || (previous.ratio !== undefined && previous.ratio !== current.imageRatio)
    || previous.brand !== current.brand || previous.theme !== current.theme
    || [...(previous.methods ?? [])].sort().join() !== [...(current.methods ?? [])].sort().join()
    || (previous.assetIds ?? []).join() !== (current.assetIds ?? []).join()
    || (previous.cover ?? 'optional') !== current.cover
    || (previous.inline ?? (previous.count > 1 ? 'optional' : 'none')) !== current.inline
}

/** 配方详情 → 表单初值。老配方没有配图设置时给默认值（关着）。 */
export function toFormValues(r: Recipe) {
  const illustration = imageForm(r.illustration)
  if (!illustration.enabled && r.layout === 'article' && illustration.imageRatio === LAYOUT_RATIO.note) {
    illustration.imageRatio = LAYOUT_RATIO.article
  }
  return {
    name: r.name,
    description: r.description,
    materialSpec: r.materialSpec,
    reviewPolicy: r.reviewPolicy,
    illustration,
    layout: r.layout ?? 'note',
    aiSetting: r.aiSetting,
  }
}

/** 全量提交：状态、类型、系统管理字段不在其中。 */
export function toPayload(
  values: Record<string, unknown>,
  recipe: Recipe | undefined,
): UpdateRecipeRequest {
  const images = values.illustration as ImageForm | undefined
  const layout = (values.layout as Layout | undefined) ?? recipe?.layout
  // 临时开启再关闭时，隐藏的比例只留在编辑器里，不改原纯文字配方。
  const unchangedTextOnly = recipe && !recipe.illustration?.enabled && !images?.enabled && layout === (recipe.layout ?? 'note')
  const aiSetting = toAiSetting(values.aiSetting, recipe)
  if (!images?.enabled && aiSetting) {
    aiSetting.agents.illustration = recipe?.aiSetting?.agents?.illustration ?? ''
    aiSetting.prompts.illustration = recipe?.aiSetting?.prompts?.illustration ?? ''
  }
  return {
    name: String(values.name ?? ''),
    description: String(values.description ?? ''),
    materialSpec: values.materialSpec as UpdateRecipeRequest['materialSpec'],
    reviewPolicy: values.reviewPolicy as UpdateRecipeRequest['reviewPolicy'],
    illustration: images ? imageSetting(unchangedTextOnly ? imageForm(recipe.illustration) : images) : undefined,
    layout,
    aiSetting,
  }
}

/** 换版式时：图片比例还是旧版式的默认值，就跟着换成新版式的默认值；用户自己改过的不动。 */
export function ratioAfterLayoutChange(prev: Layout, next: Layout, ratio: ImageRatio | undefined): ImageRatio | undefined {
  if (prev === next) return ratio
  return !ratio || ratio === LAYOUT_RATIO[prev] ? LAYOUT_RATIO[next] : ratio
}

/** AI 装配原样提交；各步的清单缺省补成空数组，没选 Agent 是空串（= 平台自带）。配图不带能力。 */
export function toAiSetting(v: unknown, recipe: Recipe | undefined): UpdateRecipeRequest['aiSetting'] {
  const a = (v ?? recipe?.aiSetting) as Recipe['aiSetting'] | undefined
  if (!a) return undefined
  return {
    agents: {
      retrieval: a.agents?.retrieval ?? '',
      generation: a.agents?.generation ?? '',
      review: a.agents?.review ?? '',
      illustration: a.agents?.illustration ?? '',
    },
    grants: {
      retrieval: a.grants?.retrieval ?? [],
      generation: a.grants?.generation ?? [],
      review: a.grants?.review ?? [],
    },
    prompts: {
      retrieval: a.prompts?.retrieval ?? '',
      generation: a.prompts?.generation ?? '',
      review: a.prompts?.review ?? '',
      illustration: a.prompts?.illustration ?? '',
    },
    actions: {
      retrieval: a.actions?.retrieval ?? {},
      generation: a.actions?.generation ?? {},
      review: a.actions?.review ?? {},
    },
  }
}
