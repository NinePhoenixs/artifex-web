/**
 * @name PackageActions
 * @description 成品包与单次导出的补图
 * @author Codex
 * @date 2026/12/20
 */
import { useEffect, useRef, useState } from 'react'
import { CloseOutlined, DownloadOutlined, FileZipOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, App, Button, Modal, Tooltip, Typography } from 'antd'
import { jobArchive } from '@/api/endpoints'
import { ApiError } from '@/api/client'
import type { ProductionJob } from '@/api/types'

type Kind = 'images' | 'package'
type Slot = NonNullable<ProductionJob['missingImages']>[number]

function saveZip(blob: Blob, job: ProductionJob, kind: Kind) {
  const name = job.deliverable?.content.title.replace(/[\\/:*?"<>|]/g, '').trim() || '成稿'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${name}-${kind === 'images' ? '图片' : '成品'}.zip`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function DownloadImages({ job, count }: { job: ProductionJob; count?: number }) {
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      saveZip(await jobArchive(job.jobId, 'images'), job, 'images')
    } catch (err) {
      message.error(err instanceof ApiError ? err.message : '下载中断，请重试')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button icon={<DownloadOutlined aria-hidden />} disabled={!job.deliverable} loading={busy} onClick={download}>
      下载图片{count ? ` · ${count} 张` : ''}
    </Button>
  )
}

export default function PackageActions({ job }: { job: ProductionJob }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Record<number, File>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const slots = job.missingImages ?? []
  const close = () => {
    setOpen(false)
    setSelected({})
    setError('')
  }
  const download = async (images?: Record<number, File>) => {
    setBusy(true)
    setError('')
    try {
      saveZip(await jobArchive(job.jobId, 'package', images), job, 'package')
      close()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '下载中断，请重试')
    } finally {
      setBusy(false)
    }
  }
  const choose = (no: number, file?: File) => {
    const next = { ...selected }
    if (file) next[no] = file
    else delete next[no]
    setError('')
    setSelected(next)
  }
  const files = Object.values(selected)
  const tooLarge = files.some((f) => f.size > 8 * 1024 * 1024) || files.reduce((sum, f) => sum + f.size, 0) >= 32 * 1024 * 1024
  return (
    <div className="actions" style={{ marginTop: 8 }}>
      <Tooltip title="正文.md 和现有图片，解压后可离线使用">
        <Button icon={<FileZipOutlined aria-hidden />} loading={busy && !open} onClick={() => download()}>下载成品包</Button>
      </Tooltip>
      {error && !open && <Alert type="error" title={error} />}
      {slots.length > 0 && (
        <Button type="link" disabled={busy} icon={<PictureOutlined aria-hidden />} onClick={() => { setOpen(true); setError('') }}>
          补图后下载
        </Button>
      )}
      <Modal open={open} title="补图后下载" destroyOnHidden onCancel={() => !busy && close()}
        okText="下载成品包" cancelText="取消" confirmLoading={busy} closable={!busy}
        cancelButtonProps={{ disabled: busy }} okButtonProps={{ disabled: !files.length || tooLarge }}
        onOk={() => download(selected)}>
        <Typography.Paragraph type="secondary">
          图片会发送到服务器，仅用于这次打包，不改原稿、不扣额度。
        </Typography.Paragraph>
        {slots.map((s) => (
          <SlotInput key={s.no} slot={s} file={selected[s.no]} disabled={busy} onChange={(file) => choose(s.no, file)} />
        ))}
        <Typography.Text type={tooLarge ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
          PNG / JPEG，单张不超过 8 MB，合计小于 32 MB。未选择的图位仍会留空。
        </Typography.Text>
        {error && <Alert style={{ marginTop: 12 }} type="error" title={error} />}
      </Modal>
    </div>
  )
}

function SlotInput({ slot, file, disabled, onChange }: {
  slot: Slot; file?: File; disabled: boolean; onChange: (file?: File) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const name = slot.role === 'cover' ? '封面' : `插图 ${slot.no - 1}`
  return (
    <div className="pv-slot">
      {file && <img src={preview || undefined} alt={name} />}
      <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        <b>{name}</b> · {slot.required ? '必需' : '可选'}{slot.ratio && ` · ${slot.ratio}`}
        <div style={{ fontSize: 12, color: '#6b6862' }}>{file?.name || slot.caption}</div>
      </div>
      <input type="file" hidden ref={input} aria-label={name} accept="image/png,image/jpeg"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) onChange(picked)
          e.target.value = ''
        }} />
      <Button size="small" disabled={disabled} onClick={() => input.current?.click()}>{file ? '更换' : '选图'}</Button>
      {file && <Tooltip title="移除"><Button aria-label={`移除${name}`} size="small" type="text" disabled={disabled} icon={<CloseOutlined />} onClick={() => onChange()} /></Tooltip>}
    </div>
  )
}
