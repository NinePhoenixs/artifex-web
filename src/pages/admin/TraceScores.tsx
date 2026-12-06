import { useState } from 'react'
import { Button, Input, Popconfirm, Space, Tag, Typography } from 'antd'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addTraceScore, deleteTraceScore } from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { TraceScore } from '@/api/types'
import { useApiError } from '@/hooks/useApiError'
import { useSession } from '@/session/SessionContext'
import { formatDateTime } from '@/utils/time'

/** 常见的问题类型，点选即可；没有合适的写在备注里。以后看标注多了再调整这份清单。 */
export const PROBLEM_TAGS = ['编造事实', '资料不对 / 搜偏了', '没按要求写', '字数不对', '格式不对', '工具用错 / 读错网页', '太慢 / 绕远路', '检查判错了', '其它']

const SOURCE: Record<TraceScore['source'], string> = { human: '人工', llm: '模型自动', rule: '规则' }

/** 一个节点的标注：已有的列出来，下面可以再标一条。 */
export function ScorePanel({ spanId, bizType, bizId, scores }: { spanId: string; bizType: string; bizId: string; scores: TraceScore[] }) {
  const qc = useQueryClient()
  const onError = useApiError()
  const { me } = useSession()
  const [label, setLabel] = useState<'good' | 'bad'>()
  const [tags, setTags] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.admin('trace-scores', bizType, bizId) })
    void qc.invalidateQueries({ queryKey: qk.admin('traces') })
  }
  const add = useMutation({
    mutationFn: () => addTraceScore(spanId, { label: label!, tags: label === 'bad' ? tags : [], comment }),
    onSuccess: () => { setLabel(undefined); setTags([]); setComment(''); refresh() },
    onError: (e) => onError(e, { onNotFound: () => undefined }),
  })
  const del = useMutation({ mutationFn: deleteTraceScore, onSuccess: refresh, onError: (e) => onError(e, { onNotFound: refresh }) })

  return (
    <div>
      {scores.map((s) => (
        <div key={s.scoreId} style={{ border: '1px solid #E6E6E8', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
          <Space size={6} wrap>
            <Tag color={s.label === 'bad' ? 'error' : s.label === 'good' ? 'success' : 'default'} style={{ margin: 0 }}>{s.label === 'bad' ? '有问题' : s.label === 'good' ? '好' : s.value}</Tag>
            {s.tags.map((t) => <Tag key={t} style={{ margin: 0 }}>{t}</Tag>)}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {SOURCE[s.source]} · {s.scorer === me.user.userId ? '我' : s.scorer} · {formatDateTime(s.createdAt)}
            </Typography.Text>
            <Popconfirm title="删掉这条标注？" onConfirm={() => del.mutate(s.scoreId)}><a style={{ fontSize: 12 }}>删除</a></Popconfirm>
          </Space>
          {s.comment && <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{s.comment}</div>}
        </div>
      ))}
      <div style={{ background: '#FAFAFB', borderRadius: 8, padding: 10 }}>
        <Space size={8}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>这一步做得怎么样</Typography.Text>
          <Button size="small" type={label === 'good' ? 'primary' : 'default'} onClick={() => setLabel('good')}>好</Button>
          <Button size="small" danger type={label === 'bad' ? 'primary' : 'default'} onClick={() => setLabel('bad')}>有问题</Button>
        </Space>
        {label === 'bad' && (
          <div style={{ marginTop: 8 }}>
            {PROBLEM_TAGS.map((t) => (
              <Tag.CheckableTag key={t} checked={tags.includes(t)} style={{ marginBottom: 6 }}
                onChange={(on) => setTags(on ? [...tags, t] : tags.filter((x) => x !== t))}>{t}</Tag.CheckableTag>
            ))}
          </div>
        )}
        {label && (
          <>
            <Input.TextArea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} autoSize={{ minRows: 2, maxRows: 6 }}
              placeholder={label === 'bad' ? '哪里有问题、应该怎样（选填）' : '备注（选填）'} style={{ marginTop: 8 }} />
            <Space style={{ marginTop: 8 }}>
              <Button size="small" type="primary" loading={add.isPending} onClick={() => add.mutate()}>保存标注</Button>
              <Button size="small" onClick={() => { setLabel(undefined); setTags([]); setComment('') }}>取消</Button>
            </Space>
          </>
        )}
      </div>
    </div>
  )
}
