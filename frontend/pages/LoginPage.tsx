import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useFeedback } from '../context/FeedbackContext'
import { isLoginIdentifier } from '../lib/uiValidation'
import AuthTopbar from '../components/AuthTopbar'

// Figma "Login": Email, Password, Sign In, Forgot password? (separate page).
export default function LoginPage() {
  const { login } = useAuth()
  const { t, lang } = useLanguage()
  const { toast } = useFeedback()
  const identifierRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [invalidField, setInvalidField] = useState<'username' | 'password' | null>(null)
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const performLogin = async (u: string, p: string) => {
    setErr('')
    setBusy(true)
    try {
      await login(u.trim(), p)
      navigate('/home', { replace: true })
    } catch (e) {
      setErr(t.login.loginFailed)
      toast(t.login.loginFailed, 'err')
      setBusy(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setInvalidField(null)
    if (!isLoginIdentifier(username) || !password) {
      const field = !isLoginIdentifier(username) ? 'username' : 'password'
      const message = field === 'username' ? (lang === 'th' ? 'กรุณากรอกชื่อผู้ใช้หรืออีเมลที่ถูกต้อง' : 'Enter a valid username or email.') : (lang === 'th' ? 'กรุณากรอกรหัสผ่าน' : 'Enter your password.')
      setInvalidField(field); setErr(message); toast(message, 'err')
      ;(field === 'username' ? identifierRef : passwordRef).current?.focus()
      return
    }
    void performLogin(username, password)
  }

  return (
    <div className="auth-page">
      <AuthTopbar />
      <div className="auth-card auth-card--login page-enter">
        <h1 className="auth-title">{t.login.tabSignIn}</h1>
        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span>{lang === 'th' ? 'ชื่อผู้ใช้หรืออีเมล' : 'Username or email'}</span>
            <input ref={identifierRef} aria-invalid={invalidField === 'username'} aria-describedby={invalidField === 'username' ? 'login-error' : undefined} value={username} onChange={(e) => { setUsername(e.target.value); setInvalidField(null); setErr('') }} placeholder="admin / doctor@hospital.demo"
              type="text" autoComplete="username" autoFocus />
          </label>
          <label className="field">
            <span>{t.login.passwordLabel}</span>
            <input ref={passwordRef} aria-invalid={invalidField === 'password'} aria-describedby={invalidField === 'password' ? 'login-error' : undefined} type="password" value={password} onChange={(e) => { setPassword(e.target.value); setInvalidField(null); setErr('') }} placeholder="••••••••" autoComplete="current-password" />
          </label>
          {err && <div id="login-error" className="alert alert-err" role="alert">{err}</div>}
          <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
            {busy ? t.login.checking : t.login.loginBtn}
          </button>
        </form>
        <div style={{ marginTop: 14 }}>
          <Link to="/forgot" className="link-btn">{t.login.forgotLink}</Link>
        </div>
      </div>
    </div>
  )
}
