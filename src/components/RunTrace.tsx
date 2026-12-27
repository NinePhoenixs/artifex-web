/** @author Codex 成员可见的阶段摘要 */
import { Alert, Empty, Space, Tag, Typography } from 'antd'
import { friendlyError } from './crew/derive'
import type { AiRun, AiRunStep } from '@/api/types'
import { STAGE_LABEL } from '@/constants/stage'
import { useAgents } from '@/hooks/useAgents'
import { brand } from '@/theme'
import { RUN_STATUS } from './jobStatus'
import { secondsText, sumUsage, usageText } from './usage'

export default function RunTrace({ runs }: { runs: AiRun[] }) {
  const { data: agents } = useAgents()
  const agentName = (id: string) => agents?.items.find((a) => a.agentId === id)?.name ?? id
  return (
    <>
      {runs.length > 0 && (
        <Typography.Paragraph type="secondary" style={{ fontSize: 13, marginTop: -4, fontVariantNumeric: 'tabular-nums' }}>
          合计 {usageText(sumUsage(runs))}
        </Typography.Paragraph>
      )}
      {runs.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无运行记录" />
      ) : (
        runs.map((r) => (
          <div key={r.runId} style={{ marginBottom: 16 }}>
            <Space size={8} wrap style={{ marginBottom: 8 }}>
              <Typography.Text strong>{STAGE_LABEL[r.stage]}</Typography.Text>
              {r.agentId && <Tag style={{ marginInlineEnd: 0 }}>{agentName(r.agentId)}</Tag>}
              {r.stage === 'illustration'
                ? <Typography.Text type="secondary">第 {r.attempt} 张</Typography.Text>
                : r.attempt > 1 && <Typography.Text type="secondary">第 {r.attempt} 轮</Typography.Text>}
              <Tag color={RUN_STATUS[r.status].color}>{RUN_STATUS[r.status].label}</Tag>
              <Typography.Text type="secondary" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                {r.model} · {usageText(sumUsage([r]))}
              </Typography.Text>
            </Space>
            {r.skipped.length > 0 && (
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
                没带上：{r.skipped.map(skipText).join('、')}
              </Typography.Paragraph>
            )}
            {r.errorMsg && <Alert type="warning" showIcon title={friendlyError(r.errorMsg)} style={{ marginBottom: 8 }} />}
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              {r.steps.map((s) => <StepLine key={s.seq} step={s} />)}
            </ol>
          </div>
        ))
      )}
    </>
  )
}

function StepLine({ step: s }: { step: AiRunStep }) {
  const what = { model: '模型调用', tool: '工具', skill: '技能' }[s.kind]
  return (
    <li style={{ marginBottom: 4, color: s.status === 'failed' ? brand.danger : undefined }}>
      <Typography.Text>{what} {s.name} {s.skillVersion && `v${s.skillVersion}`} · {s.status === 'failed' ? '失败' : '成功'}</Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 8, fontVariantNumeric: 'tabular-nums' }}>
        {secondsText(s.costMs)}
        {s.errorMsg && ` · ${friendlyError(s.errorMsg)}`}
      </Typography.Text>
    </li>
  )
}

const SKIP_REASON: Record<string, string> = {
  not_found: '已删除',
  disabled: '已停用',
  not_applicable: '不适用',
}

function skipText(s: string) {
  const [id, reason] = s.split(':')
  return `${id}（${SKIP_REASON[reason] ?? reason}）`
}
