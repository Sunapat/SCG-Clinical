import { isEmail, MIN_PASSWORD_LENGTH } from '../lib/uiValidation'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useUnsavedForm } from '../hooks/useUnsavedForm'
import { useFeedback } from '../context/FeedbackContext'
import { changeUserPassword, updateUserProfile } from '../services/api'

// Figma "User Info", "User Info edit" and "User Password Edit".
export default function ProfilePage({ mode }: { mode: 'view' | 'edit' | 'password' }) {
  const { user, refreshUser } = useAuth()
  const { lang } = useLanguage()
  const { toast } = useFeedback()
  const { markDirty, clearDirty } = useUnsavedForm(mode !== 'view')
  const navigate = useNavigate()
  const L = (th: string, en: string) => (lang === 'th' ? th : en)
  const [f, setF] = useState({ email: user?.email ?? '', name: user?.name ?? '', address: user?.address ?? '', notes: user?.notes ?? '' })
  const [pw, setPw] = useState({ cur: '', next: '', conf: '' })
  const [err, setErr] = useState('')
  if (!user) return null

  const saveInfo = async (e: FormEvent) => {
    e.preventDefault()
    if (!isEmail(f.email)) return setErr(L('รูปแบบอีเมลไม่ถูกต้อง', 'Invalid email'))
    try {
      refreshUser(await updateUserProfile(user.id, { ...f, email: f.email.trim(), name: f.name.trim() || user.name }))
      toast(L('บันทึกข้อมูลแล้ว', 'Saved'), 'ok')
      clearDirty()
      navigate('/profile')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '')
    }
  }
  const savePw = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.next.length < MIN_PASSWORD_LENGTH) return setErr(L('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร', 'New password must be at least 8 characters'))
    if (pw.next !== pw.conf) return setErr(L('รหัสผ่านทั้งสองช่องไม่ตรงกัน', 'Passwords do not match'))
    try {
      await changeUserPassword(user.id, pw.cur, pw.next)
      toast(L('เปลี่ยนรหัสผ่านแล้ว', 'Password changed'), 'ok')
      clearDirty()
      navigate('/profile')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '')
    }
  }
  const field = (k: keyof typeof f, label: string, ro: boolean) => (
    <label className="field"><span>{label}</span><input type={k === 'email' ? 'email' : 'text'} value={f[k]} disabled={ro} onChange={(e) => setF((s) => ({ ...s, [k]: e.target.value }))} /></label>
  )
  const view = mode === 'view'

  return (
    <div className={`fig-page profile-page profile-page--${mode}`}>
      <div className="fig-head">
        <h1>
          {mode === 'view' ? L('ข้อมูลผู้ใช้ของ', 'User info:') : mode === 'edit' ? L('แก้ไขข้อมูล', 'Edit info:') : L('แก้ไขรหัสผ่าน', 'Change password:')} {user.name}
        </h1>
      </div>
      {mode === 'password' ? (
        <form noValidate className="card form-stack" onChangeCapture={markDirty} onSubmit={(e) => void savePw(e)}>
          <label className="field"><span>{L('รหัสผ่านเดิม', 'Current password')}</span><input type="password" value={pw.cur} onChange={(e) => setPw((s) => ({ ...s, cur: e.target.value }))} /></label>
          <label className="field"><span>{L('รหัสผ่านใหม่', 'New password')}</span><input type="password" value={pw.next} onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))} /></label>
          <label className="field"><span>{L('ยืนยันรหัสผ่านใหม่', 'Confirm new password')}</span><input type="password" value={pw.conf} onChange={(e) => setPw((s) => ({ ...s, conf: e.target.value }))} /></label>
          {err && <div className="alert alert-err" role="alert">{err}</div>}
          <button type="submit" className="btn btn-primary" disabled={!pw.cur || !pw.next}>{L('บันทึกรหัสผ่านใหม่', 'Save new password')}</button>
        </form>
      ) : (
        <form noValidate className="card form-stack" onChangeCapture={markDirty} onSubmit={(e) => void saveInfo(e)}>
          <div className="form-grid-2">
            {field('email', L('อีเมล', 'Email'), view)}
            {field('name', L('ชื่อผู้ใช้', 'Display name'), view)}
            {field('address', L('ที่อยู่', 'Address'), view)}
            {field('notes', L('ข้อมูลอื่นๆ', 'Other info'), view)}
            {view && (
              <>
                <label className="field"><span>{L('ชื่อบัญชี', 'Username')}</span><input value={user.username} readOnly /></label>
                <label className="field"><span>{L('บทบาท', 'Role')}</span><input value={user.role === 'admin' ? L('แอดมิน', 'Administrator') : L('แพทย์', 'Doctor')} readOnly /></label>
              </>
            )}
          </div>
          {err && <div className="alert alert-err" role="alert">{err}</div>}
          <div className="row-end">
            {view ? (
              <>
                <Link to="/profile/edit" className="btn btn-primary">{L('แก้ไขข้อมูล', 'Edit info')}</Link>
                <Link to="/profile/password" className="btn btn-primary">{L('เปลี่ยนรหัสผ่าน', 'Change password')}</Link>
              </>
            ) : (
              <button type="submit" className="btn btn-primary">{L('ตกลงแก้ไขข้อมูล', 'Save changes')}</button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
