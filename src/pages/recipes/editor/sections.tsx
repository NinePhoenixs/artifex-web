/**
 * @name sections
 * @description 配方基本信息、资料范围和草稿返修
 * @author Codex
 * @date 2026/12/20 11:41
 */
import {
  Col, Form, Input, InputNumber, Row, Segmented, Select, Typography,
} from 'antd'
import type { FormInstance } from 'antd'
import type { EnumOption } from '@/api/types'
import { LAYOUT_DESC, SOURCE_MODE_DESC } from '@/constants/enums'
import { DESCRIPTION_MAX_LEN, LONG_NAME_MAX_LEN } from '@/constants/limits'
import { useEnums } from '@/hooks/useEnums'
import { useSession } from '@/session/SessionContext'
import { brand } from '@/theme'
import { needsCustom } from './fieldVisibility'

export function BasicSection() {
  const { dict } = useEnums()
  return (
    <>
      <Typography.Title level={4} style={{ margin: '0 0 18px' }}>基本信息</Typography.Title>
      <Form.Item
        name="name"
        label="配方名称"
        rules={[{ required: true, message: '请填写配方名称' }, { max: LONG_NAME_MAX_LEN, message: `最多 ${LONG_NAME_MAX_LEN} 字` }]}
      >
        <Input allowClear />
      </Form.Item>
      <Form.Item
        name="layout"
        label="成品版式"
      >
        <CardPicker options={dict.layout} desc={LAYOUT_DESC} />
      </Form.Item>
      <Form.Item
        name="description"
        label="配方说明（选填）"
        rules={[{ max: DESCRIPTION_MAX_LEN, message: `最多 ${DESCRIPTION_MAX_LEN} 字` }]}
        style={{ marginBottom: 0 }}
      >
        <Input.TextArea rows={3} />
      </Form.Item>
    </>
  )
}

export function MaterialSource() {
  const { dict } = useEnums()
  return (
    <Form.Item
      name={['materialSpec', 'sourceMode']}
      label="资料从哪来"
      rules={[{ required: true, message: '请选择资料获取方式' }]}
    >
      <CardPicker options={dict.sourceMode} desc={SOURCE_MODE_DESC} />
    </Form.Item>
  )
}

export function MaterialSection({ form }: { form: FormInstance }) {
  const freshness = Form.useWatch(['materialSpec', 'freshness'], form)
  const { options } = useEnums()
  return (
    <>
      <Row gutter={16}>
        <Col xs={24} sm={12}>
          <Form.Item
            name={['materialSpec', 'allowedSources']}
            label="指定来源"
            extra="选填，不填就不限。输入后按回车添加。"
          >
            <Select mode="tags" open={false} placeholder="网站、平台、账号或知识库范围" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item
            name={['materialSpec', 'excludedSources']}
            label="排除来源"
            extra="选填。不能和「指定来源」重复。"
          >
            <Select mode="tags" open={false} placeholder="不希望被引用的来源" />
          </Form.Item>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col flex="1 1 140px">
          <Form.Item
            name={['materialSpec', 'freshness']}
            label="时效要求"
            rules={[{ required: true, message: '请选择时效要求' }]}
          >
            <Select options={options('freshness')} />
          </Form.Item>
        </Col>
        {needsCustom(freshness) && (
          <Col flex="1 1 120px">
            <Form.Item
              name={['materialSpec', 'customFreshness']}
              label="自定义天数"
              rules={[{ required: true, message: '请填写天数' }]}
            >
              <InputNumber min={1} style={{ width: '100%' }} addonAfter="天" />
            </Form.Item>
          </Col>
        )}
        <Col flex="1 1 180px">
          <Form.Item
            name={['materialSpec', 'maxSearchRounds']}
            label="最多检索轮数"
            extra="资料不够时，换个说法再搜几轮。"
          >
            <Segmented
              options={[
                { label: '1 轮', value: 1 },
                { label: '2 轮', value: 2 },
                { label: '3 轮', value: 3 },
              ]}
            />
          </Form.Item>
        </Col>
      </Row>
    </>
  )
}

/** 大卡片单选：资料从哪来、版式。 */
function CardPicker({
  value, onChange, options, desc,
}: { value?: string; onChange?: (v: string) => void; options: EnumOption[]; desc: Record<string, string> }) {
  const { can } = useSession()
  return (
    <div className="recipe-choices">
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            type="button"
            className="recipe-choice"
            disabled={!can.edit}
            aria-pressed={active}
            key={opt.value}
            onClick={() => onChange?.(opt.value)}
            style={{
              border: `1.5px solid ${active ? '#2C4E92' : '#E2DED5'}`,
              background: active ? '#F3F5FA' : '#fff',
              borderRadius: 8, padding: '12px 14px', textAlign: 'left', color: brand.text, font: 'inherit',
            }}
          >
            <span style={{ fontWeight: 600 }}>{opt.label}</span>
            <span style={{ display: 'block', fontSize: 12, color: '#666', marginTop: 4, lineHeight: 1.5 }}>
              {desc[opt.value] ?? ''}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function ReviewSection({ drawing }: { drawing: boolean }) {
  return (
    <Form.Item
      name={['reviewPolicy', 'autoRevisionCount']}
      label="草稿未通过时自动修改几次"
      extra={drawing ? '达到上限后保留检查结果最好的稿件。仅字数不符时仍配图，其他问题未解决时保留文字。' : '达到上限后保留检查结果最好的稿件，标记为需复核。'}
    >
      <Segmented
        options={[
          { label: '不修改', value: 0 },
          { label: '1 次', value: 1 },
          { label: '2 次', value: 2 },
        ]}
      />
    </Form.Item>
  )
}
