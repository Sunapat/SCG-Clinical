import { Link } from 'react-router-dom'
import { Activity, LayoutDashboard, Users, UserPlus, FileText, ShieldCheck, UserRound, LogOut, Settings, PanelLeft, PanelLeftClose } from 'lucide-react'
import type { User } from '../../types'
import { useLanguage } from '../../context/LanguageContext'
interface Props { user: User; collapsed: boolean; patientList: string; path: string; onNavigate: (to: string, e: React.MouseEvent) => Promise<void>; onLogout: () => Promise<void>; onToggle: () => void }
export default function Sidebar({ user, collapsed, patientList, path, onNavigate, onLogout, onToggle }: Props) {
  const { lang, t } = useLanguage()
  const th = lang === 'th'
  const toggleLabel = collapsed ? (th ? 'ขยายเมนู' : 'Expand sidebar') : (th ? 'ย่อเมนู' : 'Collapse sidebar')
  const admin = user.role === 'admin'
  const items = [
    { to:'/home', label:th?'ภาพรวม':'Overview', Icon:LayoutDashboard },
    { to:patientList, label:admin?(th?'ผู้ป่วยทั้งหมด':'All patients'):(th?'ผู้ป่วยที่รับผิดชอบ':'My patients'), Icon:Users },
    ...(admin ? [{to:'/patients/new',label:th?'ลงทะเบียนผู้ป่วย':'Register patient',Icon:UserPlus},{to:'/admin',label:th?'จัดการสมาชิก':'Members',Icon:ShieldCheck}] : [{to:'/reports',label:th?'รายงาน':'Reports',Icon:FileText}]),
  ]
  const account = [{to:'/profile',label:th?'ข้อมูลผู้ใช้':'My profile',Icon:UserRound},{to:'/settings',label:th?'การตั้งค่า':'Settings',Icon:Settings}]
  const renderLink = ({to,label,Icon}: typeof items[number]) => {
    const target=to.split('?')[0]
    const active=path===target || (target!=='/home' && path.startsWith(target+'/') && !(target==='/patients' && path==='/patients/new'))
    return <Link key={target} to={to} className={`v16-nav-item ${active?'is-current':''}`} aria-current={active?'page':undefined} title={label} aria-label={label} onClick={e=>void onNavigate(to,e)}><Icon size={20} strokeWidth={1.8} aria-hidden="true" />{!collapsed&&<span>{label}</span>}</Link>
  }
  return <aside id="workspace-sidebar" className="v16-sidebar">
    <div className="v16-sidebar-brand-row">
    <Link to="/home" className="v16-brand" aria-label="Leg Monitor" title="Leg Monitor" onClick={e=>void onNavigate('/home',e)}><span className="v16-brand-icon"><Activity size={25} strokeWidth={2.2}/></span>{!collapsed&&<span className="v16-brand-copy"><strong>Leg Monitor</strong><small>SCG × MUICT</small></span>}</Link>
    <button type="button" className="btn v16-collapse" onClick={onToggle} aria-expanded={!collapsed} aria-controls="workspace-sidebar" aria-label={toggleLabel} title={toggleLabel}>
      {collapsed ? <PanelLeft size={21} aria-hidden="true" /> : <PanelLeftClose size={21} aria-hidden="true" />}
    </button>
    </div>
    <nav aria-label={th?'เมนูหลัก':'Main navigation'} className="v16-nav">
      {!collapsed&&<p className="v16-nav-heading">{th?'พื้นที่ทำงาน':'Workspace'}</p>}{items.map(renderLink)}
      <div className="v16-nav-divider"/>{!collapsed&&<p className="v16-nav-heading">{th?'บัญชี':'Account'}</p>}{account.map(renderLink)}
      <button type="button" className="v16-nav-item" title={t.nav.logout} aria-label={t.nav.logout} onClick={()=>void onLogout()}><LogOut size={20} strokeWidth={1.8} aria-hidden="true"/>{!collapsed&&<span>{t.nav.logout}</span>}</button>
    </nav>
  </aside>
}
