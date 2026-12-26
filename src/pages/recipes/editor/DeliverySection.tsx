/**
 * @name DeliverySection
 * @description 当前图文配方的成品检查与预计交付内容，实际试产结果由 TrialCard 展示
 * @author Codex
 * @date 2026/12/20 11:41
 */
import { Button, Typography } from 'antd'
import type { Layout } from '@/api/types'
import type { SectionKey } from './fieldVisibility'
import { imageSetting, type ImageForm } from './formMapping'

const level = { none: '不需要', optional: '可选', required: '必需' }

interface DeliverySectionProps {
  images: ImageForm
  layout: Layout
  onSelect: (section: SectionKey) => void
}

export function CheckSection({ images, layout, onSelect }: DeliverySectionProps) {
  const { enabled, imageRatio } = imageSetting(images)
  const article = layout === 'article'
  return (
    <>
      <div className="recipe-heading">
        <Typography.Title level={5} style={{ margin: 0 }}>{article ? '文章' : '笔记'}交付标准</Typography.Title>
        {enabled && <Button type="link" size="small" onClick={() => onSelect('illustration')}>配图设置</Button>}
      </div>
      <p className="recipe-note">{enabled ? '定稿通过或仅字数不符时自动配图。其他检查未通过时保留正文，标记为需复核。' : '草稿未通过时保留正文，标记为需复核。'}</p>
      <div className="recipe-line"><div><strong>标题和正文</strong><small>内容不为空{enabled && '，不保留失效的图片引用'}</small></div><span>必需</span></div>
      {enabled && images.cover !== 'none' && <div className="recipe-line"><div><strong>封面</strong><small>1 张 · 文件可打开 · 比例 {imageRatio}</small></div><span>{level[images.cover]}</span></div>}
      {enabled && images.inline !== 'none' && <div className="recipe-line"><div><strong>{article ? '正文插图' : '笔记配图'}</strong>
        <small>{images.inlineCount} 张 · 文件可打开 · 比例 {imageRatio}{article && ' · 正文有对应位置'}</small>
      </div><span>{level[images.inline]}</span></div>}
      {enabled && <p className="recipe-note">缺少必需图片会标记为「成品未齐」，缺少可选图片只提醒。图片与文字是否相符，需要人工确认。</p>}
      <Button style={{ padding: 0 }} type="link" onClick={() => onSelect('delivery')}>查看交付清单</Button>
    </>
  )
}

export default function DeliverySection({ images, layout, onSelect }: DeliverySectionProps) {
  const { enabled, imageCount } = imageSetting(images)
  const article = layout === 'article'
  return (
    <>
      <div className="recipe-heading">
        <Typography.Title level={5} style={{ margin: 0 }}>预计交付</Typography.Title>
        <Button type="link" size="small" onClick={() => onSelect('basic')}>成品版式</Button>
      </div>
      <p className="recipe-note">成品保存在生产记录中，不自动发布。</p>
      <div className="recipe-line">
        <div>
          <strong>{article ? '文章' : '小红书笔记'}</strong>
          <small>{article ? '复制全文，或导出 Markdown' : '复制标题、正文和话题，也可单独复制标题或话题'}</small>
        </div>
        <span>{enabled ? '图文' : '纯文字'}</span>
      </div>
      {enabled && (
        <div className="recipe-line">
          <div>
            <strong>图片 · 最多 {imageCount} 张</strong>
            <small>
              {[
                images.cover !== 'none' && '封面 1 张',
                images.inline !== 'none' && `${article ? '正文插图' : '笔记配图'} ${images.inlineCount} 张`,
                '可单独下载图片',
              ].filter(Boolean).join(' · ')}
            </small>
          </div>
          <Button type="link" size="small" onClick={() => onSelect('illustration')}>配图设置</Button>
        </div>
      )}
      <div className="recipe-line">
        <div>
          <strong>成品包</strong>
          <small>正文.md{enabled && ' · 有可用图片时包含 images/ 目录'}</small>
          <small>检查发现问题时附上「检查说明.txt」</small>
        </div>
        <span>ZIP</span>
      </div>
      <Button style={{ padding: 0 }} type="link" onClick={() => onSelect('check')}>查看成品检查标准</Button>
    </>
  )
}
