/** @author Codex 平台管理 */
import { Tabs, Typography } from 'antd'
import './traces.css'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '@/session/SessionContext'

const TABS = [
  { key: '/admin', label: '概览' },
  { key: '/admin/spaces', label: '空间' },
  { key: '/admin/accounts', label: '用户' },
  { key: '/admin/plans', label: '套餐' },
  { key: '/admin/traces', label: '观测' },
  { key: '/admin/settings', label: '设置' },
  { key: '/admin/invite-codes', label: '邀请码' },
  { key: '/admin/audit-logs', label: '操作记录' },
]

/** 平台管理：只有平台管理员能进，普通账号当作页面不存在。看不到空间里的配方和成稿。 */
export default function AdminLayout() {
  const { isPlatformAdmin } = useSession()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  if (!isPlatformAdmin) return <Navigate to="/" replace />
  const active = TABS.filter((t) => pathname === t.key || pathname.startsWith(`${t.key}/`)).sort((a, b) => b.key.length - a.key.length)[0]?.key ?? '/admin'
  return (
    <div className={active === '/admin/traces' ? 'admin-traces' : undefined} style={{ padding: '20px 20px 0', maxWidth: active === '/admin/traces' ? 1600 : 1280, margin: '0 auto', width: '100%' }}>
      <Typography.Title level={3} style={{ margin: 0 }}>平台管理</Typography.Title>
      <Tabs activeKey={active} items={TABS} onChange={(k) => navigate(k)} />
      <Outlet />
    </div>
  )
}
