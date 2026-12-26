/**
 * 字段可见性按当前取值联动：**看用户此刻选的是不是「自定义」**。
 * 不能看响应——用户在页面上刚改成 custom 时，响应里可没有配套字段。
 */
export function needsCustom(value: string | null | undefined): boolean {
  return value === 'custom'
}

/** 左栏按用户任务分组。子页保留表单使用的键，方便错误和历史提示词直接定位。 */
export const RECIPE_STEPS = [
  { label: '基本信息', sections: ['basic'] },
  { label: '搜集资料', sections: ['retrieval'] },
  { label: '创作', sections: ['generation', 'illustration'] },
  { label: '检查', sections: ['review', 'check'] },
  { label: '交付', sections: ['delivery'] },
] as const

export type SectionKey = typeof RECIPE_STEPS[number]['sections'][number]

/** 后端字段路径 → 属于哪一段，用于 422 时跳到第一个出错的段。 */
export function sectionOfField(field: string): SectionKey {
  const stage = /^aiSetting\.(?:prompts|grants|agents|actions)\.(retrieval|generation|review|illustration)/.exec(field)
  if (stage) return stage[1] as SectionKey
  // 各步自己的设置跟着那一步；档位 / 模型 / 上限对整份配方生效，放在基本信息
  if (field.startsWith('materialSpec')) return 'retrieval'
  if (field.startsWith('reviewPolicy')) return 'review'
  if (field.startsWith('illustration')) return 'illustration'
  return 'basic'
}

/**
 * 后端字段路径 → 表单项路径。授权清单是一个整体控件，
 * `aiSetting.grants.generation[1]` 这类下标错误标到整个阶段的清单上。
 */
export function formFieldOf(field: string): string {
  if (field === 'illustration.imageCount') return 'illustration.inlineCount'
  return field.startsWith('aiSetting.grants.') ? field.replace(/\[\d+\]$/, '') : field
}
