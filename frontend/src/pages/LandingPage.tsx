import { Link } from 'react-router-dom'
import { useLanguage } from '../context/LanguageContext'
import AuthTopbar from '../components/AuthTopbar'

// Figma "Examples / Home Page": public landing page before authentication.
export default function LandingPage() {
  const { lang } = useLanguage()
  return (
    <div className="auth-page">
      <AuthTopbar />
      <div className="page-enter landing-hero">
        <h1 className="landing-hero__title">
          {lang === 'th' ? 'ระบบติดตามอาการขาบวม' : 'Leg Swelling Monitoring System'}
        </h1>
        <div className="landing-hero__actions">
          <Link to="/register" className="btn btn-ghost">{lang === 'th' ? 'สมัครสมาชิก' : 'Register'}</Link>
          <Link to="/login" className="btn btn-primary">{lang === 'th' ? 'ระบบติดตามขาบวม' : 'Open the monitor'}</Link>
        </div>
      </div>
    </div>
  )
}
