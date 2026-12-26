/**
 * @name CopyEditor
 * @description 在当前窗口对照原稿改文字，复制或导出独立副本
 * @author Codex
 * @date 2026/12/20
 */
import { useContext, useEffect, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons'
import { App, Button, Input, Modal, Segmented, Select } from 'antd'
import type { ReviewReport } from '@/api/types'
import { imageUrl } from '@/components/jobArtifacts'
import ArticlePreview from './ArticlePreview'
import NotePreview from './NotePreview'
import { ReviewItems } from './ReviewItems'
import { CopyGuardContext } from './CopyGuardContext'
import { type PreviewContent, absUrl, articleMarkdown, downloadText, noteText, wordCount } from './content'
import { copyIssue, copyTags, editableParts, editedContent } from './editCopy'

type View = 'edit' | 'preview' | 'original'

export default function CopyEditor({ original, report, onClose }: {
  original: PreviewContent
  report?: ReviewReport
  onClose: () => void
}) {
  const { message, modal } = App.useApp()
  const [view, setView] = useState<View>('edit')
  const [title, setTitle] = useState(original.title)
  const [parts, setParts] = useState(() => editableParts(original))
  const [tags, setTags] = useState(() => copyTags(original.tags))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState({ title, parts, tags })
  const dirty = title !== saved.title || parts.some((p, i) => p.text !== saved.parts[i].text) ||
    tags.length !== saved.tags.length || tags.some((t, i) => t !== saved.tags[i])
  const notifyPage = useContext(CopyGuardContext)
  const draft = editedContent(original, title, parts, tags)
  const displayed = view === 'original' ? original : draft
  const article = original.layout === 'article'
  const failed = report?.items.filter((it) => !it.passed) ?? []
  const error = copyIssue(draft, parts)
  const locked = Boolean(error) || busy || view === 'original'
  const exportText = () => article ? articleMarkdown(draft, (f) => absUrl(f)) : noteText(draft)

  useEffect(() => {
    if (!dirty) return
    notifyPage?.(true)
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      notifyPage?.(false)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty, notifyPage])

  const close = () => {
    if (busy) return
    if (!dirty) return onClose()
    modal.confirm({
      title: '放弃尚未导出的修改？',
      content: '关闭后无法找回这次修改，原稿不会改变。',
      okText: '放弃修改', okButtonProps: { danger: true }, cancelText: '继续编辑', onOk: onClose,
    })
  }
  const take = async (mode: 'copy' | 'download') => {
    if (locked) return
    setBusy(true)
    try {
      if (mode === 'copy') await navigator.clipboard.writeText(exportText())
      else downloadText(title, exportText(), article ? 'md' : 'txt', '-副本')
      setSaved({ title, parts, tags })
      message.success(mode === 'copy' ? '已复制副本' : '已请求浏览器下载副本')
    } catch {
      message.error(mode === 'copy' ? '复制失败，请检查剪贴板权限或导出副本' : '下载失败，请重试或复制副本')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open width={760} centered title="修改副本" onCancel={close} footer={
      <div className="pv-copy-footer">
        <Button className="pv-copy-close" onClick={close}>关闭</Button>
        <Button icon={<CopyOutlined />} disabled={locked} onClick={() => take('copy')}>{article ? '复制 Markdown' : '复制文案'}</Button>
        <Button icon={<DownloadOutlined />} type="primary" disabled={locked} onClick={() => take('download')}>导出副本</Button>
      </div>
    }>
      <div className="pv pv-copy">
        {!notifyPage && dirty && <LeaveCopyGuard />}
        <div className="pv-copy-bar">
          <Segmented<View> value={view} onChange={setView} options={[
            { label: '编辑', value: 'edit' }, { label: '副本预览', value: 'preview' }, { label: '原稿', value: 'original' },
          ]} />
          <span>正文 {wordCount(displayed.body)} 字</span>
        </div>
        <div className="pv-copy-scroll" key={view}>
          {view === 'edit' ? (
            <div className="pv-copy-fields">
              {failed.length > 0 && <section className="pv-copy-issues">
                <strong>原稿未通过的检查</strong>
                <ReviewItems items={failed} />
              </section>}
              <label>标题
                <Input aria-label="副本标题" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <div>
                <div>正文{article && ' · Markdown'}</div>
                {parts.map(({ text, image }, i) => (
                  <div key={i}>
                    <Input.TextArea aria-label={parts.length === 1 ? '副本正文' : `副本正文第 ${i + 1} 段`}
                      autoSize={{ minRows: parts.length === 1 ? 9 : 2, maxRows: 18 }}
                      value={text} onChange={(e) => {
                        const value = e.target.value
                        setParts((prev) => prev.map((p, index) => i === index ? { ...p, text: value } : p))
                      }} />
                    {image && <div className="pv-copy-img">
                      {image.file && <img src={imageUrl(image.file)} alt="" />}
                      <span>{image.file ? '插图' : '缺图，导出时略过'} · {image.alt || image.file?.caption || '未命名'}</span>
                    </div>}
                  </div>
                ))}
              </div>
              <label>话题
                <Select mode="tags" aria-label="副本话题" open={false} value={tags} placeholder="添加话题"
                  style={{ width: '100%', marginTop: 4 }} onChange={(values) => setTags(copyTags(values))} />
              </label>
            </div>
          ) : <div className="pv-content">{article ? <ArticlePreview c={displayed} /> : <NotePreview c={displayed} />}</div>}
        </div>
        <div className="pv-copy-notice">
          {error && view !== 'original' ? <span role="alert">{error}</span> : view === 'original'
            ? '正在对照原稿。切回副本后可导出。'
            : <>
              仅本次编辑，不改原稿。副本未重新检查。
              {article ? original.files.length > 0 && '图片链接需登录。' : '导出为纯文本。'}
            </>}
        </div>
      </div>
    </Modal>
  )
}

function LeaveCopyGuard() {
  const blocker = useBlocker(({ nextLocation }) => nextLocation.pathname !== '/login')
  return (
    <Modal open={blocker.state === 'blocked'} title="副本有未导出的修改"
      okText="放弃修改并离开" cancelText="继续编辑" okButtonProps={{ danger: true }}
      onOk={() => blocker.proceed?.()} onCancel={() => blocker.reset?.()}>
      离开后无法找回本次修改，原稿不会改变。
    </Modal>
  )
}
