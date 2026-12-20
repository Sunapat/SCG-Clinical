import { isEmail, MIN_PASSWORD_LENGTH } from '../lib/uiValidation'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { registerDoctor } from '../services/api'
import { useLanguage } from '../context/LanguageContext'
import AuthTopbar from '../components/AuthTopbar'


// Figma "Register": Email, Password, Confirm password, terms checkbox, submit.
export default function RegisterPage() {
  const { t } = useLanguage()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isEmail(email)) return setErr(t.register.invalidEmail)
    if (password.length < MIN_PASSWORD_LENGTH) return setErr(t.register.passwordShort)
    if (password !== confirm) return setErr(t.register.passwordMismatch)
    if (!agree) return setErr(t.register.termsRequired)
    setErr('')
    setBusy(true)
    try {
      await registerDoctor({ email, password })
      setDone(true)
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : t.register.submit)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <AuthTopbar />
      <div className="auth-card auth-card--register page-enter">
        {done ? (
          <div className="form-stack">
            <div className="alert alert-ok">
              <strong>{t.register.successTitle}</strong>
              <div>{t.register.successBody}</div>
            </div>
            <Link to="/login" className="btn btn-primary btn-full">{t.register.goSignIn}</Link>
          </div>
        ) : (
          <form className="form-stack" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <label className="field">
              <span>{t.register.emailLabel}</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.login.emailPlaceholder} autoComplete="email" autoFocus />
            </label>
            <label className="field">
              <span>{t.register.passwordLabel}</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="new-password" />
            </label>
            <label className="field">
              <span>{t.register.confirmLabel}</span>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" autoComplete="new-password" />
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.86rem' }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
              <span>{t.register.termsText}</span>
            </label>
            <details className="muted-xs">
              <summary style={{ color: 'var(--danger, #d92d20)', cursor: 'pointer' }}>{t.register.termsLink}</summary>
              <p style={{ marginTop: 6 }}>{t.register.termsBody}</p>
            </details>
            {err && <div className="alert alert-err" role="alert">{err}</div>}
            <button type="submit" className="btn btn-primary btn-full" disabled={busy || !email || !password || !confirm}>
              {busy ? t.register.submitting : t.register.submit}
            </button>
            <Link to="/login" className="link-btn" style={{ textAlign: 'center' }}>{t.register.haveAccount}</Link>
          </form>
        )}
      </div>
    </div>
  )
}
