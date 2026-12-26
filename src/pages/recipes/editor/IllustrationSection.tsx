/**
 * @name IllustrationSection
 * @description 先选成品排版，按需指定图型、检查要求与视觉风格。
 * @author Codex
 * @date 2026/12/21 09:38
 */
import type { CSSProperties } from 'react'
import { DownOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Form, Input, Segmented, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { listProviders } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { Layout } from '@/api/types'
import { useAgents } from '@/hooks/useAgents'
import { DEFAULT_AGENT } from '@/constants/stage'
import { IMAGE_RATIOS } from '@/constants/illustration'
import { IMAGE_COUNT_MAX, PROMPT_MAX_LEN } from '@/constants/limits'
import { brand as palette } from '@/theme'
import AgentSelect from './AgentSelect'
import Arrangement from './Arrangement'
import AssetPicker from './AssetPicker'
import ImageMethods from './ImageMethods'
import { imageSetting, type ImageForm, usesAssets, usesPainter } from './formMapping'

const requirements = [
  { label: '缺图仅提醒', value: 'optional' },
  { label: '必需', value: 'required' },
]

const themes = {
  jade: { label: '青绿', color: '#007664' },
  ink: { label: '墨蓝', color: '#34559d' },
  coral: { label: '珊瑚', color: '#b13b3f' },
}

const panelStyle = {
  '--accent': palette.ink, '--selected': palette.inkSoft, '--rule': `1px solid ${palette.line}`,
} as CSSProperties

interface InlineCountProps {
  value?: number
  onChange?: (value: number) => void
  disabled: boolean
}

function InlineCount({ value = 1, onChange, disabled }: InlineCountProps) {
  return (
    <span className="recipe-counter">
      <Button type="text" aria-label="减少插图" icon={<MinusOutlined />} disabled={disabled || value <= 1} onClick={() => onChange?.(value - 1)} />
      <span aria-live="polite">{value} 张</span>
      <Button type="text" aria-label="增加插图" icon={<PlusOutlined />} disabled={disabled || value >= IMAGE_COUNT_MAX - 1} onClick={() => onChange?.(value + 1)} />
    </span>
  )
}

interface IllustrationSectionProps {
  images: ImageForm
  layout: Layout
  disabled: boolean
  expanded: boolean
  onExpand: (open: boolean) => void
}

export default function IllustrationSection({ images, layout, disabled, expanded, onExpand }: IllustrationSectionProps) {
  const form = Form.useFormInstance()
  const { enabled, imageCount, imageRatio, assetIds, brand, theme } = imageSetting(images)
  const cover = enabled && images.cover !== 'none'
  const inline = enabled && images.inline !== 'none'
  const methods = images.methods ?? []
  const painter = usesPainter(methods)
  const source = usesAssets(methods) && methods.length > 0
  const template = !methods.length || methods.some((m) => !['scene', 'asset', 'screenshot'].includes(m))
  const selected = Form.useWatch(['aiSetting', 'agents', 'illustration'])
  const prompt = Form.useWatch(['aiSetting', 'prompts', 'illustration'])
  const { data: agents } = useAgents()
  const { data: providers } = useQuery({
    queryKey: qk.providers(), queryFn: listProviders, enabled: enabled && painter && (expanded || methods.length > 0),
  })
  const agent = agents?.items.find((a) => a.agentId === (selected || DEFAULT_AGENT.illustration))
  const provider = providers?.items.find((p) => p.models.some((m) => m.modelId === agent?.modelId))
  const unavailable = Boolean(enabled && painter && agents && providers && (!provider?.secretConfigured || provider.status !== 'active' ||
    agent?.status !== 'active' || !provider.models.some((m) => m.modelId === agent.modelId && m.modality === 'image' && m.status === 'active')))
  const inlineLabel = layout === 'article' ? '正文插图' : '笔记配图'
  const required = [cover && images.cover === 'required' && '封面', inline && images.inline === 'required' && '插图'].filter(Boolean)
  const summary = [
    imageRatio, required.length ? `${required.join('、')}必需` : '缺图仅提醒',
    template && brand, template && theme && themes[theme]?.label,
    painter && selected && agent?.name, painter && prompt && '自定义画风',
    !source && assetIds?.length && `素材 ${assetIds.length} 张`,
  ].filter(Boolean).join(' · ')
  const assetKinds = methods.filter((m) => m === 'asset' || m === 'screenshot')
  const minAssets = methods.length === 1 ? imageCount : assetKinds.length
  const assetType = assetKinds.length > 1 ? '授权图片和真实截图' : assetKinds[0] === 'screenshot' ? '真实截图' : '授权图片'
  const amount = assetKinds.length > 1 ? '各至少 1 张' : `至少 ${minAssets} 张`
  const assetPicker = (
    <Form.Item name={['illustration', 'assetIds']} label={source ? `${assetType}（${amount}）` : '自带素材（选填）'}
      className="recipe-asset-field" hidden={!usesAssets(methods)}
      rules={source && enabled ? [{
        required: true, type: 'array', min: minAssets,
        message: assetKinds.length > 1 ? '请选择授权图片和真实截图，各至少 1 张' : `请选择${amount}${assetType}`,
      }] : []}>
      {enabled && (source || (expanded && !methods.length)) ? <AssetPicker only={assetKinds.length === 1 ? assetKinds[0] : undefined} /> : <Input />}
    </Form.Item>
  )

  return (
    <div className="recipe-illustration" style={panelStyle}>
      <div className="recipe-heading">
        <Typography.Title level={5} style={{ margin: 0 }}>{layout === 'article' ? '文章配图' : '笔记配图'}</Typography.Title>
        {enabled && <span className="recipe-note" aria-live="polite">{[
          cover && '封面 1 张', inline && `${inlineLabel} ${images.inlineCount} 张`,
        ].filter(Boolean).join(' + ')}</span>}
      </div>
      <Form.Item name={['illustration', 'enabled']} style={{ marginBottom: 16 }}>
        <Arrangement images={images} layout={layout} disabled={disabled} templateColor={template ? themes[theme || 'jade']?.color : undefined} />
      </Form.Item>
      <div hidden={!enabled}>
        <div className="recipe-line" hidden={!inline}>
          <span>{inlineLabel}张数</span>
          <Form.Item name={['illustration', 'inlineCount']} style={{ margin: 0 }}
            rules={inline ? [{ required: true, type: 'integer', min: 1, max: IMAGE_COUNT_MAX - 1, message: `插图须为 1 到 ${IMAGE_COUNT_MAX - 1} 张` }] : []}>
            <InlineCount disabled={disabled} />
          </Form.Item>
        </div>
        <Form.Item className="recipe-method-field" name={['illustration', 'methods']} style={{ marginBottom: 0 }}>
          <ImageMethods unavailable={unavailable} onChange={() => {
            form.setFields([{ name: ['illustration', 'assetIds'], errors: [] }])
          }} />
        </Form.Item>
        {source && assetPicker}
        <div className="recipe-options">
          <button type="button" className="recipe-disclosure" aria-expanded={expanded} onClick={() => onExpand(!expanded)}>
            更多设置<DownOutlined aria-hidden />
          </button>
          {!expanded && <small>{summary}</small>}
        </div>
        <div hidden={!expanded}>
          <div className="recipe-line">
            <span>图片比例</span>
            <Form.Item name={['illustration', 'imageRatio']} style={{ margin: 0 }}>
              <Segmented aria-label="图片比例" options={IMAGE_RATIOS} />
            </Form.Item>
          </div>
          <div className="recipe-line" hidden={!cover}>
            <span>封面要求</span>
            <Form.Item name={['illustration', 'cover']} style={{ margin: 0 }}>
              <Segmented aria-label="封面要求" options={requirements} />
            </Form.Item>
          </div>
          <div className="recipe-line" hidden={!inline}>
            <span>{inlineLabel}要求</span>
            <Form.Item name={['illustration', 'inline']} style={{ margin: 0 }}>
              <Segmented aria-label={`${inlineLabel}要求`} options={requirements} />
            </Form.Item>
          </div>
          <p className="recipe-note">缺少必需图片时，成品会标记为「成品未齐」。</p>
          <div hidden={!template} className="recipe-visual-style">
            <Form.Item label="品牌署名" name={['illustration', 'brand']}>
              <Input maxLength={20} placeholder="不署名" allowClear />
            </Form.Item>
            <Form.Item label="模板配色" name={['illustration', 'theme']} getValueProps={(value) => ({ value: value || 'jade' })}>
              <Segmented aria-label="模板配色"
                options={Object.entries(themes).map(([value, { label, color }]) =>
                  ({ value, label: <><i className="recipe-swatch" style={{ backgroundColor: color }} />{label}</> }))} />
            </Form.Item>
          </div>
          <div hidden={!painter}>
            <div className="recipe-heading recipe-painter">
              <span>AI 画面风格</span>
              <Form.Item name={['aiSetting', 'agents', 'illustration']} style={{ margin: 0 }}>
                <AgentSelect stage="illustration" />
              </Form.Item>
            </div>
            <Form.Item name={['aiSetting', 'prompts', 'illustration']}
              extra={expanded && unavailable && !methods.length ? '当前画师不可用，自动匹配仍可使用图卡、流程图等。' : undefined}
              rules={enabled && painter ? [{ max: PROMPT_MAX_LEN, message: `提示词最多 ${PROMPT_MAX_LEN} 字` }] : []}>
              <Input.TextArea aria-label="AI 画面风格" autoSize={{ minRows: 2, maxRows: 20 }} placeholder="例如：自然光，浅色背景，画面留白。" />
            </Form.Item>
          </div>
          {!source && assetPicker}
        </div>
      </div>
    </div>
  )
}
