import { Link, useLocation } from 'react-router-dom'
import { Activity, Settings } from 'lucide-react'
import BackButton from './navigation/BackButton'
import { parentRoute } from './navigation/parentRoute'
import { useLanguage } from '../context/LanguageContext'

// Figma public header: compact brand mark at left; Sign In and Register at right.
export default function AuthTopbar() {
  const { t, lang } = useLanguage()
  const back = parentRoute(useLocation().pathname)
  return (
    <header className="auth-topbar">
      <Link to="/" className="brand" aria-label="Leg Swelling Monitor">
        <span className="brand-icon"><Activity size={20} strokeWidth={2.2} /></span>
      </Link>
      <span className="v15-brand-name">Leg Monitor</span>
      {back && <BackButton to={back} />}
      <div className="auth-topbar-right">
        <Link to="/preferences" className="btn btn-outline btn-sm"><Settings size={20} aria-hidden="true"/>{lang === 'th' ? 'การตั้งค่า' : 'Settings'}</Link>
        <Link to="/login" className="btn btn-ghost btn-sm">{t.login.tabSignIn}</Link>
        <Link to="/register" className="btn btn-primary btn-sm">{t.login.tabRegister}</Link>
      </div>
    </header>
  )
}
