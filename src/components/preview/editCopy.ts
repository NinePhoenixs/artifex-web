/**
 * @name editCopy
 * @description 副本文字与固定插图的拆分、还原和导出校验
 * @author Codex
 * @date 2026/12/20
 */
import type { JobFile } from '@/api/types'
import { IMAGE, noteBody, referencedImages, wordCount, type PreviewContent } from './content'

export interface CopyPart {
  text: string
  image?: { alt: string; file?: JobFile }
}

export function editableParts(c: PreviewContent): CopyPart[] {
  if (c.layout === 'note') return [{ text: noteBody(c.body) }]
  const parts: CopyPart[] = []
  let offset = 0
  for (const match of c.body.matchAll(IMAGE)) {
    const file = c.files.find((f) => f.no === Number(match[2]))
    parts.push({ text: c.body.slice(offset, match.index).trim(), image: { alt: match[1], file } })
    offset = match.index + match[0].length
  }
  parts.push({ text: c.body.slice(offset).trim() })
  return parts
}

export function copyTags(tags: string[]) {
  return [...new Set(tags.map((t) => t.trim().replace(/^[#＃]+/, '').trim()).filter(Boolean))]
}

export function editedContent(original: PreviewContent, title: string, parts: CopyPart[], tags = original.tags): PreviewContent {
  const body = parts.flatMap(({ text, image }) => [
    text.trim(), image?.file ? `![${image.alt}](image:${image.file.no})` : '',
  ]).filter(Boolean).join('\n\n')
  return { ...original, title: title.trim(), body, tags }
}

export function copyIssue(c: PreviewContent, parts: CopyPart[]) {
  if (!c.title) return '请补充标题'
  if (parts.some(({ text }) => referencedImages(text).length)) return '正文不能手动插入内部图片编号'
  if (!wordCount(c.body)) return '请补充正文'
  return ''
}
