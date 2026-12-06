import { useState } from 'react'
import { Button, Card, Space, Switch, Table, Tag, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { listTraces } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { TraceSummary } from '@/api/types'
import { formatDateTime } from '@/utils/time'
import { JOB_RESULT, duration, failReason, labelOf, tokens } from './trace'

/** 观测：最近的生产，每一行一次。点进去看这次生产里 AI 每一步调了什么、传了什么、拿回什么。 */
export default function TracesPage() {
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: qk.admin('traces', { failed }),
    queryFn: () => listTraces({ failed, limit: 100 }),
  })
  return (
    <div style={{ paddingBottom: 24 }}>
      <Space style={{ marginBottom: 16 }} size={16}>
        <Space size={6}><Switch size="small" checked={failed} onChange={setFailed} /><Typography.Text>只看失败的</Typography.Text></Space>
        <Button size="small" onClick={() => void refetch()} loading={isFetching}>刷新</Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>一次生产跑完才出现在这里；记录留 90 天</Typography.Text>
      </Space>
      <Card styles={{ body: { padding: 0 } }}>
        <Table<TraceSummary>
          rowKey="spanId"
          dataSource={data?.items ?? []}
          loading={isLoading}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 1100 }}
          onRow={(r) => ({ onClick: () => navigate(`/admin/traces/${r.bizType}/${r.bizId}`), style: { cursor: 'pointer' } })}
          columns={[
            {
              title: '主题', key: 'topic', width: 280,
              render: (_, r) => <><Typography.Text strong>{labelOf(r)}</Typography.Text><br /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.bizId}</Typography.Text></>,
            },
            {
              title: '结果', key: 'result', width: 280,
              render: (_, r) => {
                const st = JOB_RESULT[String(r.attributes?.['artifex.job_status'] ?? '')] ?? (r.status === 'error' ? JOB_RESULT.failed : JOB_RESULT.success)
                const attempt = Number(r.attributes?.['artifex.attempt'] ?? 0)
                return <>
                  <Tag color={st.color}>{st.label}</Tag>
                  {attempt > 0 && <Typography.Text type="secondary" style={{ fontSize: 12 }}>返修 {attempt} 次</Typography.Text>}
                  {r.errorMsg && <Typography.Paragraph type="danger" ellipsis={{ rows: 1, tooltip: failReason(r.errorMsg) }} style={{ margin: '2px 0 0', fontSize: 12 }}>{failReason(r.errorMsg)}</Typography.Paragraph>}
                </>
              },
            },
            { title: '耗时', dataIndex: 'durationMs', width: 100, align: 'right', render: (ms: number) => duration(ms) },
            { title: '模型调用', dataIndex: 'chats', width: 90, align: 'right' },
            {
              title: '工具调用', key: 'tools', width: 110, align: 'right',
              render: (_, r) => <>{r.tools}{r.failedTools > 0 && <Typography.Text type="danger" style={{ fontSize: 12 }}>（{r.failedTools} 失败）</Typography.Text>}</>,
            },
            { title: 'token', key: 'tok', width: 100, align: 'right', render: (_, r) => tokens(r.totalInputTokens + r.totalOutputTokens) },
            { title: '开始时间', dataIndex: 'startedAt', width: 170, render: (d: string) => formatDateTime(d) },
          ]}
        />
      </Card>
    </div>
  )
}
