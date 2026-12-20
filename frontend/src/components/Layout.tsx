import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import Sidebar from './layout/Sidebar'
import { workspaceSection, isClinicalRoute } from './layout/workspaceRoutes'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useFeedback } from '../context/FeedbackContext'
import BackButton from './navigation/BackButton'
import { parentRoute, isSafePreviousRoute } from './navigation/parentRoute'
import { localizeUser } from '../i18n/demoLocalize'
import { useSignOut } from '../hooks/useSignOut'

// Shared authenticated desktop shell. Clinical routes default to a compact rail.
export default function Layout() {
  const { user } = useAuth()
  const handleLogout = useSignOut()
  const { lang } = useLanguage()
  const { confirmLeaveIfDirty } = useFeedback()
  const navigate = useNavigate()
  const location = useLocation()
  const workspaceRef = useRef<HTMLElement>(null)
  const clinical = isClinicalRoute(location.pathname)
  const [collapsed, setCollapsed] = useState(clinical)
  useEffect(() => { setCollapsed(clinical) }, [clinical])

  const patientList = useRef('/patients')
  const navigationType = useNavigationType()
  const lastRoute = useRef<{ key: string; path: string } | null>(null)
  const [previous, setPrevious] = useState<{ currentKey: string; path: string } | null>(null)
  useEffect(() => {
    const prior = lastRoute.current
    if (prior?.key === location.key) return
    setPrevious(navigationType === 'PUSH' && prior ? { currentKey: location.key, path: prior.path } : null)
    lastRoute.current = { key: location.key, path: location.pathname }
  }, [location.key, location.pathname, navigationType])
  useEffect(() => {
    if (location.pathname === '/patients') patientList.current = location.pathname + location.search
    workspaceRef.current?.scrollTo({ top: 0, behavior: 'auto' })
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.search])

  if (!user) return null
  const displayUser = localizeUser(user, lang)
  const th = lang === 'th'
  const back = parentRoute(location.pathname, patientList.current)
  const historyBack = Boolean(previous?.currentKey === location.key && isSafePreviousRoute(location.pathname, previous.path, user.role))
  const guardedNavigate = async (to: string, e: React.MouseEvent) => {
    e.preventDefault()
    if (to === location.pathname + location.search) return
    if (await confirmLeaveIfDirty()) navigate(to)
  }

  const section = workspaceSection(location.pathname, user.role, th)
  return (
    <div className="canvas-backdrop v16-canvas">
      <div className={`app-frame v16-shell ${collapsed ? 'v16-shell--collapsed' : ''} ${clinical ? 'v16-shell--clinical' : ''}`}>
        <Sidebar user={user} collapsed={collapsed} patientList={patientList.current} path={location.pathname} onNavigate={guardedNavigate} onLogout={handleLogout} onToggle={() => setCollapsed(v => !v)} />
        <div className="v16-workspace">
          <header className="v16-toolbar topbar">
            <div className="v16-breadcrumb"><span>{th ? 'พื้นที่ทำงาน' : 'Workspace'}</span><span aria-hidden="true">/</span><strong>{section}</strong></div>
            <span className="v16-user-name">{displayUser.name}</span>
            <span className="v16-role">{user.role === 'admin' ? (th ? 'แอดมิน' : 'Administrator') : (th ? 'แพทย์' : 'Doctor')}</span>
          </header>
          <main className="main-workspace" ref={workspaceRef} id="main-workspace">
            {back && <div className="workspace-back-row"><BackButton to={back} historyBack={historyBack} label={th ? 'ย้อนกลับ' : 'Back'} /></div>}
            <div key={location.pathname} className="page-enter"><Outlet /></div>
          </main>
        </div>
      </div>
    </div>
  )
}
