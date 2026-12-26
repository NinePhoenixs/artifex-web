/**
 * @name ImageMethods
 * @description 按内容用途限定图型；空列表表示每张图交给系统选择。
 * @author Codex
 * @date 2026/12/21 09:38
 */
import { useState } from 'react'
import {
  ApartmentOutlined, BarChartOutlined, CameraOutlined, DownOutlined, FileTextOutlined,
  LayoutOutlined, NodeIndexOutlined, PictureOutlined, UploadOutlined,
} from '@ant-design/icons'
import { Button, Checkbox } from 'antd'
import type { VisualMethod } from '@/api/types'
import { VISUAL_METHODS } from '@/constants/illustration'

const choices = [
  { key: 'card', use: '要点清单', icon: FileTextOutlined },
  { key: 'flow', use: '操作步骤', icon: NodeIndexOutlined },
  { key: 'diagram', use: '层级关系', icon: ApartmentOutlined },
  { key: 'chart', use: '数据对比', icon: BarChartOutlined },
  { key: 'asset', use: '自带图片', icon: UploadOutlined },
  { key: 'screenshot', use: '界面演示', icon: CameraOutlined },
  { key: 'scene', use: '场景插画', icon: PictureOutlined },
  { key: 'hybrid', use: '标题海报', icon: LayoutOutlined },
] as const

interface ImageMethodsProps {
  value?: VisualMethod[]
  onChange?: (value: VisualMethod[]) => void
  unavailable: boolean
}

export default function ImageMethods({ value = [], onChange, unavailable }: ImageMethodsProps) {
  const [open, setOpen] = useState(false)
  const auto = value.length === 0
  const onlyAI = !auto && value.every((m) => m === 'scene' || m === 'hybrid')
  return (
    <>
      <div className="recipe-method-heading">
        <div>
          <strong>{auto ? '自动匹配' : `仅用${value.map((m) => VISUAL_METHODS[m]).join('、')}`}</strong>
          <small>{auto ? '要点用图卡，步骤用流程图，数据用柱状图。'
            : value.length === 1 ? '所有配图使用同一类型。' : '每张图从选中的类型中自动匹配。'}</small>
        </div>
        <div className="recipe-method-actions">
          {!auto && <Button type="link" size="small" onClick={() => { onChange?.([]); setOpen(false) }}>恢复自动</Button>}
          <button type="button" className="recipe-disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '收起选项' : auto ? '指定类型' : '修改类型'}<DownOutlined aria-hidden />
          </button>
        </div>
      </div>
      {open && (
        <div className="recipe-methods" role="group" aria-label="图片类型，可多选">
          {choices.map(({ key, use, icon: Icon }) => (
            <Checkbox key={key} checked={value.includes(key)} onChange={(e) =>
              onChange?.(e.target.checked ? [...value, key] : value.filter((m) => m !== key))}>
              <Icon aria-hidden />
              <span>{use}<small>{VISUAL_METHODS[key]}</small></span>
            </Checkbox>
          ))}
        </div>
      )}
      {unavailable && !auto && <div className="recipe-painter-notice">
        {onlyAI ? '当前画师不可用。请恢复自动匹配，或在更多设置里更换画师。'
          : '当前画师不可用，将从其余已选类型中匹配。'}
      </div>}
    </>
  )
}
