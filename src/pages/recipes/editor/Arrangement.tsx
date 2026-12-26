/**
 * @name Arrangement
 * @description 按文章阅读页、笔记图集的实际顺序展示配图位置。
 * @author Codex
 * @date 2026/12/21 10:03
 */
import type { CSSProperties } from 'react'
import { CheckCircleFilled } from '@ant-design/icons'
import { Form } from 'antd'
import type { Layout, VisualMethod } from '@/api/types'
import { IMAGE_COUNT_MAX } from '@/constants/limits'
import { LAYOUT_RATIO } from '@/constants/illustration'
import { changeImageMode, type ImageForm, type ImageMode } from './formMapping'
import './arrangement.css'

const arrangements = [
  { mode: 'text', label: '纯文字' }, { mode: 'cover', label: '仅封面' },
  { mode: 'both', label: '封面和插图' }, { mode: 'inline', label: '仅插图' },
] as const

interface LayoutSampleProps {
  layout: Layout
  cover: boolean
  inline: number
  methods?: VisualMethod[]
}

function describe({ layout, cover, inline }: LayoutSampleProps) {
  if (!cover && !inline) return '只有标题和正文'
  if (layout === 'article') {
    const head = cover ? '标题下放封面' : '无封面'
    return `${head}，${inline ? `正文穿插 ${inline} 张插图` : '正文无插图'}`
  }
  if (!inline) return '顶部只放封面'
  return cover ? `顶部图集共 ${inline + 1} 张，封面在前` : `顶部放 ${inline} 张配图，无封面`
}

function LayoutSample({ layout, cover, inline, methods }: LayoutSampleProps) {
  const count = Number(cover) + inline
  const title = <span className="sample-title" />
  const copy = <span className="sample-copy" />
  // 只在所选类型内取样；实际每张图的类型要等成稿后才能确定。
  const head = <span className="sample-image" data-art={methods?.[0] ?? 'scene'}><i /><i /><i /></span>
  const figure = <span className="sample-image sample-figure" data-art={methods?.[1] ?? methods?.[0] ?? 'chart'}><i /><i /><i /></span>

  if (layout === 'note') {
    return (
      <span className="sample-page sample-note" aria-hidden>
        <span className="sample-account" />
        {count > 0 && <span className="sample-album">
          {cover ? head : figure}
          {count > 1 && figure}
        </span>}
        {count > 1 && <span className="sample-pages">
          {Array.from({ length: Math.min(count, IMAGE_COUNT_MAX) }, (_, i) => <i key={i} />)}
        </span>}
        {title}
        {copy}
        <span className="sample-tags" />
      </span>
    )
  }
  // 文章小样只截取前两处插图，完整张数由标题栏和读屏描述提供。
  const frames = Number(cover) + Math.min(inline, 2)
  return (
    <span className="sample-page sample-article" data-frames={frames} aria-hidden>
      {title}
      {cover && head}
      {copy}
      {inline > 0 && figure}
      {copy}
      {inline > 1 && <>{figure}{copy}</>}
    </span>
  )
}

interface ArrangementProps {
  images: ImageForm
  layout: Layout
  templateColor?: string
  disabled: boolean
  onChange?: (enabled: boolean) => void
}

export default function Arrangement({ images, layout, templateColor, disabled, onChange }: ArrangementProps) {
  const form = Form.useFormInstance()
  const active: ImageMode = !images.enabled ? 'text' : images.cover === 'none' ? 'inline' : images.inline === 'none' ? 'cover' : 'both'
  const style = {
    '--sample-color': templateColor ?? 'var(--accent)',
    '--sample-ratio': (images.imageRatio || LAYOUT_RATIO[layout]).replace(':', ' / '),
  } as CSSProperties
  return (
    <div role="radiogroup" aria-label="配图排版" className="recipe-arrangements" style={style}>
      {arrangements.map(({ mode, label }) => {
        const next = changeImageMode(images, mode)
        const sample = {
          layout, methods: next.methods, cover: next.enabled && next.cover !== 'none',
          inline: next.enabled && next.inline !== 'none' ? next.inlineCount : 0,
        }
        return (
          <label key={mode}>
            <input type="radio" name="image-mode" value={mode} disabled={disabled} checked={active === mode}
              aria-description={describe(sample)}
              onChange={() => {
                form.setFieldsValue({ illustration: next })
                onChange?.(next.enabled)
              }} />
            <LayoutSample {...sample} />
            {label}
            {active === mode && <CheckCircleFilled className="recipe-mode-check" aria-hidden />}
          </label>
        )
      })}
    </div>
  )
}
