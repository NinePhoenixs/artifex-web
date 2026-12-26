/**
 * @name AssetPicker
 * @author Codex
 * @date 2026/12/20
 * @description 配方选用当前空间的授权图片，截图先在本地预览。
 */
import { useEffect, useRef, useState } from 'react'
import { CameraOutlined, UploadOutlined } from '@ant-design/icons'
import { App, Button, Checkbox, Modal, Segmented, Select, Space } from 'antd'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listVisualAssets, uploadVisualAsset } from '@/api/endpoints'
import type { VisualAsset } from '@/api/types'
import { apiUrl, getCurrentSpace } from '@/api/client'
import { useSession } from '@/session/SessionContext'
import { VISUAL_METHODS } from '@/constants/illustration'

async function capture() {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
  try {
    const video = document.createElement('video')
    video.srcObject = stream
    video.muted = true
    await video.play()
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('截图失败')
    return new File([blob], `截图-${Date.now()}.png`, { type: 'image/png' })
  } finally {
    stream.getTracks().forEach((track) => track.stop())
  }
}

interface AssetPickerProps {
  value?: string[]
  onChange?: (ids: string[]) => void
  only?: VisualAsset['kind']
}

export default function AssetPicker({ value = [], onChange, only }: AssetPickerProps) {
  const { space, can } = useSession()
  const { message } = App.useApp()
  const client = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<VisualAsset['kind']>('asset')
  const [authorized, setAuthorized] = useState(false)
  const [pending, setPending] = useState<{ file: File; url: string }>()
  const key = ['visual-assets', space.spaceId]
  const assets = useQuery({ queryKey: [...key, query], queryFn: () => listVisualAssets(query) })
  const options = assets.data?.filter((a) => !only || only === a.kind || value.includes(a.fileId))
  const fileLabel = only === 'screenshot' ? '截图' : '图片'
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url) }, [pending])

  function preview(file: File, type: VisualAsset['kind']) {
    if (file.size > 8 * 1024 * 1024 || !['image/png', 'image/jpeg'].includes(file.type)) {
      message.warning('请选择 8 MB 以内的 PNG 或 JPEG 图片')
      return
    }
    setKind(type)
    setAuthorized(false)
    setPending({ file, url: URL.createObjectURL(file) })
  }

  async function screenshot() {
    setBusy(true)
    try {
      preview(await capture(), 'screenshot')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) message.warning('截图失败，可以上传已有截图')
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!pending || !authorized || getCurrentSpace() !== space.spaceId) return
    setBusy(true)
    try {
      const asset = await uploadVisualAsset(pending.file, kind, authorized)
      if (space.spaceId !== getCurrentSpace()) return
      onChange?.([...value, asset.fileId])
      setPending(undefined)
      setQuery('')
      await client.invalidateQueries({ queryKey: key })
    } catch (error) {
      message.error(error instanceof Error ? error.message : '素材上传失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Select mode="multiple" allowClear maxCount={9} value={value} onChange={onChange}
        placeholder={only ? `查找已授权的${fileLabel}` : '按文件名查找空间素材'} aria-label="已授权素材"
        showSearch={{ filterOption: false, onSearch: setQuery }} loading={assets.isFetching}
        options={options?.map((a) => ({ value: a.fileId, label: `${VISUAL_METHODS[a.kind]} · ${a.name}` }))}
        optionRender={(opt) => <Space><img width={40} height={36} style={{ objectFit: 'contain' }} alt="" src={apiUrl(`/v1/files/${opt.value}/content`)} />{opt.label}</Space>}
        notFoundContent={assets.isError ? '素材加载失败' : '没有匹配的素材'} />
      {can.edit && <Space wrap style={{ marginTop: 8 }}>
        <input style={{ display: 'none' }} type="file" ref={input} accept="image/png,image/jpeg" onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) preview(file, only ?? 'asset')
        }} />
        <Button icon={<UploadOutlined />} disabled={busy || value.length >= 9} onClick={() => input.current?.click()}>上传{fileLabel}</Button>
        {only !== 'asset' && typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
          <Button icon={<CameraOutlined />} disabled={busy || value.length >= 9} onClick={screenshot}>截取画面</Button>}
      </Space>}
      <Modal title="添加到空间素材" open={Boolean(pending)} confirmLoading={busy} okText="上传并选用"
        onOk={save} okButtonProps={{ disabled: !authorized }} onCancel={() => !busy && setPending(undefined)}>
        {pending && <img src={pending.url} alt="本地预览" style={{ width: '100%', maxHeight: 320, objectFit: 'contain' }} />}
        {only ? <p>{VISUAL_METHODS[only]} · {pending?.file.name}</p>
          : <Segmented style={{ margin: '12px 0' }} value={kind} onChange={setKind}
            options={[{ label: '授权图片', value: 'asset' }, { label: '真实截图', value: 'screenshot' }]} />}
        <div><Checkbox checked={authorized} onChange={(e) => setAuthorized(e.target.checked)}>
          我有权使用这张图片，确认可供当前空间成员查看及制作内容
        </Checkbox></div>
      </Modal>
    </div>
  )
}
