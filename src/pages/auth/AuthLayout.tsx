/**
 * @name AuthLayout
 * @description 登录与邀请页的共用布局和生产流程示例
 * @author Codex
 * @date 2026/12/20 12:19
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CONTENT_STEPS } from '@/constants/stage'
import { Logo, REDUCE } from '@/pages/site/parts'

interface AuthLayoutProps {
  title: ReactNode
  subtitle?: ReactNode
  panel?: ReactNode
  children: ReactNode
}

/**
 * 登录、注册、找回密码、加入邀请共用的左右分栏（照稿谱早期产品原型）：
 * 左边标志 + 表单；右边墨谱蓝深色面板，上面一句话，中间一张循环点亮的生产任务卡。窄屏只留左边。
 */
export default function AuthLayout({ title, subtitle, panel, children }: AuthLayoutProps) {
  return (
    <div className="ws ws-auth v2">
      <div className="ws-auth-l">
        <Link to="/" className="ws-auth-logo"><Logo /></Link>
        <div className="ws-auth-main">
          <div className="ws-auth-form">
            <h1>{title}</h1>
            {subtitle && <div style={{ marginTop: 8, marginBottom: 28, color: 'var(--semi-color-text-2)', lineHeight: 1.7 }}>{subtitle}</div>}
            {children}
          </div>
        </div>
        <div className="ws-auth-legal" />
      </div>
      <div className="ws-auth-r ws-dark">
        <div className="ws-auth-top">
          {panel ?? (
            <>
              <h2>把内容生产，交给一套靠得住的流程</h2>
              <p className="dim">从搜集资料到交付，按应用的配方创作和检查。</p>
            </>
          )}
        </div>
        <div className="ws-auth-mid"><JobDemo /></div>
        <p className="dim" style={{ margin: 0, fontSize: 14, lineHeight: 1.75, maxWidth: 440 }}>
          行业简报可以只交付文字。图文笔记可以带上封面和插图，一起打包下载。
        </p>
      </div>
    </div>
  )
}

const DONE = CONTENT_STEPS.length

function JobDemo() {
  const [cur, setCur] = useState(REDUCE ? DONE : 0)
  useEffect(() => {
    if (REDUCE) return
    const t = setTimeout(() => setCur((c) => (c >= DONE ? 0 : c + 1)), cur >= DONE ? 2800 : cur === 1 ? 1400 : 950)
    return () => clearTimeout(t)
  }, [cur])
  const done = cur >= DONE
  const status = done ? '已交付 · 检查通过' : `正在${CONTENT_STEPS[cur]}`
  return (
    <div className="ws-job-demo" role="img" aria-label={`生产任务示例：港理工 27fall 新开 AI 硕士，${status}`}>
      <div className="hd"><span>试产一篇</span><span>港校专业资讯 · 小红书笔记</span></div>
      <div className="tt">港理工 27fall 新开 AI 硕士｜先看这 3 点</div>
      <div className="phases">
        {CONTENT_STEPS.map((s, i) => (
          <div key={s} className={done || i < cur ? 'on' : i === cur ? 'now' : ''}>
            <i />
            <span>{s}</span>
          </div>
        ))}
      </div>
      <div className="ft">
        <span className={'stt' + (done ? ' ok' : '')}><b />{status}</span>
        <span className="dim">{done ? '3 张配图 · 可一键复制' : '在配方页发起'}</span>
      </div>
    </div>
  )
}
