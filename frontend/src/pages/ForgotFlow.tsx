import { isEmail, MIN_PASSWORD_LENGTH } from '../lib/uiValidation'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Activity } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { resetPasswordByEmail } from '../services/api'
import { useLanguage } from '../context/LanguageContext'
import AuthTopbar from '../components/AuthTopbar'
import { useSignOut } from '../hooks/useSignOut'

const KEY = 'leg_swelling_reset_email'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="auth-page">
      <AuthTopbar />
      <div style={{ width: '100%', maxWidth: 460 }} className="page-enter forgot-shell">
        <h1 style={{ textAlign: 'center', fontSize: '1.5rem', marginBottom: 14 }}>{title}</h1>
        <div className="auth-card">{children}</div>
      </div>
    </div>
  )
}

// Figma "Forgot Password": email -> "mail sent" -> new password.
export function ForgotPage() {
  const { t, lang } = useLanguage()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!isEmail(email)) { setErr(t.register.invalidEmail); return }
    try { sessionStorage.setItem(KEY, email.trim()) } catch { setErr(lang === 'th' ? 'ไม่สามารถจัดเก็บข้อมูลการทดสอบได้' : 'Unable to store test data.'); return }
    navigate('/forgot/sent')
  }
  return (
    <Shell title={t.forgot.title}>
      <form className="form-stack" onSubmit={submit} noValidate>
        <p className="muted-sm" style={{ textAlign: 'center' }}>{t.forgot.prompt}</p>
        <label className="field">
          <span>{t.forgot.emailLabel}</span>
          <input aria-invalid={Boolean(err)} aria-describedby={err ? 'forgot-error' : undefined} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.login.emailPlaceholder} autoFocus />
        </label>
        <div id="forgot-error" role="alert" className={err ? "alert alert-err" : undefined}>{err}</div>
        <button type="submit" className="btn btn-primary btn-full">{t.forgot.send}</button>
      </form>
    </Shell>
  )
}

export function ForgotSentPage() {
  const { t } = useLanguage()
  return (
    <div className="auth-page">
      <AuthTopbar />
      <div className="forgot-sent-layout page-enter">
        <div className="forgot-sent-main">
          <h1>{t.forgot.title}</h1>
          <div className="auth-card forgot-sent-card">
            <p style={{ textAlign: 'center', margin: 0 }}>{t.forgot.sent}<br /><strong>Test mode / โหมดทดสอบ — no email is sent.</strong></p>
            <Link to="/login" className="btn btn-primary btn-full">{t.forgot.back}</Link>
          </div>
        </div>
        <Link to="/reset" className="btn btn-ghost forgot-sent-confirm">{t.forgot.mockConfirm}</Link>
      </div>
    </div>
  )
}

export function ResetPage() {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const signOut = useSignOut()
  const email = sessionStorage.getItem(KEY)
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  if (!email && !done) return <Navigate to="/forgot" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email) return
    if (pw.length < MIN_PASSWORD_LENGTH) return setErr(t.register.passwordShort)
    if (pw !== confirm) return setErr(t.register.passwordMismatch)
    try {
      await resetPasswordByEmail(email, pw)
      sessionStorage.removeItem(KEY)
      setDone(true)
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '')
    }
  }

  const title = user
    ? (lang === 'th' ? `แก้ไขรหัสผ่าน ${user.name}` : `Change password ${user.name}`)
    : t.forgot.title

  return (
    <div className={user ? 'canvas-backdrop' : 'auth-page'}>
      {user ? (
        <div className="app-frame app-frame--top">
          <header className="topbar reset-auth-topbar">
            <Link to={user.role === 'admin' ? '/admin' : '/patients'} className="brand" aria-label="Leg Swelling Monitor">
              <span className="brand-icon"><Activity size={20} strokeWidth={2.2} /></span>
            </Link>
            <div className="topbar-right">
              <span className="welcome">{lang === 'th' ? 'ยินดีต้อนรับ' : 'Welcome'} {user.name}</span>
              <Link to="/profile" className="btn btn-ghost btn-sm">{lang === 'th' ? 'ข้อมูลผู้ใช้' : 'User info'}</Link>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOut()}>
                {t.nav.logout}
              </button>
            </div>
          </header>
          <main className="main-workspace">
            <div className="reset-page page-enter">
              <div className="page-header"><h1>{title}</h1></div>
              <div className="reset-page-card">
                {done ? (
                  <div className="form-stack">
                    <div className="alert alert-ok">{t.forgot.done}</div>
                    <Link to="/login" className="btn btn-primary btn-full">{t.register.goSignIn}</Link>
                  </div>
                ) : (
                  <form className="form-stack" onSubmit={(e) => void submit(e)}>
                    <label className="field"><span>{t.forgot.newPw}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus /></label>
                    <label className="field"><span>{t.forgot.confirmPw}</span><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></label>
                    {err && <div className="alert alert-err" role="alert">{err}</div>}
                    <button type="submit" className="btn btn-primary" disabled={!pw || !confirm}>{t.forgot.save}</button>
                  </form>
                )}
              </div>
            </div>
          </main>
        </div>
      ) : (
        <>
          <AuthTopbar />
          <div className="reset-page page-enter">
            <div className="page-header"><h1>{title}</h1></div>
            <div className="reset-page-card">
              {done ? (
                <div className="form-stack">
                  <div className="alert alert-ok">{t.forgot.done}</div>
                  <Link to="/login" className="btn btn-primary btn-full">{t.register.goSignIn}</Link>
                </div>
              ) : (
                <form className="form-stack" onSubmit={(e) => void submit(e)}>
                  <label className="field"><span>{t.forgot.newPw}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus /></label>
                  <label className="field"><span>{t.forgot.confirmPw}</span><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></label>
                  {err && <div className="alert alert-err" role="alert">{err}</div>}
                  <button type="submit" className="btn btn-primary" disabled={!pw || !confirm}>{t.forgot.save}</button>
                </form>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
