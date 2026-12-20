import { useUnsavedForm } from '../hooks/useUnsavedForm'
import { isEmail, MIN_PASSWORD_LENGTH } from '../lib/uiValidation'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useFeedback } from '../context/FeedbackContext'
import { createUser, deleteUser, listUsers } from '../services/api'
import type { User } from '../types'

// Figma "Admin Console": member list with delete, plus "Add member" (separate route).
export default function AdminPage() {
  const { user } = useAuth()
  const { lang } = useLanguage()
  const { toast, confirm } = useFeedback()
  const L = (th: string, en: string) => (lang === 'th' ? th : en)
  const [users, setUsers] = useState<User[]>([])
  const load = () => void listUsers().then(setUsers)
  useEffect(load, [])
  if (!user) return null

  const remove = async (u: User) => {
    const ok = await confirm({ title: L('ลบผู้ใช้งาน?', 'Delete this member?'), message: u.email, confirmLabel: L('ลบผู้ใช้งาน', 'Delete') })
    if (!ok) return
    try {
      await deleteUser(user, u.id)
      load()
    } catch (e) {
      toast(e instanceof Error ? e.message : '', 'err')
    }
  }

  return (
    <div className="fig-page admin-members-page">
      <div className="fig-head admin-members-heading">
        <h1>{L('รายชื่อสมาชิก', 'Members')}</h1>
      </div>
      <div className="admin-members-actions">
        <Link to="/admin/members/new" className="btn btn-primary">{L('เพิ่มสมาชิก', 'Add member')}</Link>
      </div>
      <div className="table-wrap">
        <table className="clinical-table">
          <thead><tr><th>{L('รหัสสมาชิก', 'ID')}</th><th>{L('อีเมลที่ใช้สมัคร', 'Email')}</th><th className="text-right">{L('จัดการสมาชิก', 'Actions')}</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="num-tabular">{u.id}</td>
                <td>{u.email}</td>
                <td className="text-right">
                  <button type="button" className="btn btn-sm" style={{ background: '#d92d20', color: '#fff' }} onClick={() => void remove(u)}>{L('ลบผู้ใช้งาน', 'Delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function MemberNewPage() {
  const { user } = useAuth()
  const { lang } = useLanguage()
  const { toast } = useFeedback()
  const { markDirty, clearDirty } = useUnsavedForm()
  const navigate = useNavigate()
  const L = (th: string, en: string) => (lang === 'th' ? th : en)
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [err, setErr] = useState('')
  if (!user) return null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isEmail(email)) return setErr(L('รูปแบบอีเมลไม่ถูกต้อง', 'Invalid email'))
    if (pw.length < MIN_PASSWORD_LENGTH) return setErr(L('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร', 'Password must be at least 8 characters'))
    if (pw !== confirmPw) return setErr(L('รหัสผ่านทั้งสองช่องไม่ตรงกัน', 'Passwords do not match'))
    const taken = new Set((await listUsers()).flatMap((u) => [u.username.toLowerCase(), u.email.toLowerCase()]))
    if (taken.has(email.trim().toLowerCase())) return setErr(L('อีเมลนี้มีในระบบแล้ว', 'This email already exists'))
    const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'user'
    let username = base
    for (let n = 2; taken.has(username); n++) username = `${base}${n}`
    try {
      await createUser(user, { username, email: email.trim(), password: pw, name: base, role: 'doctor' })
      toast(L('เพิ่มสมาชิกแล้ว', 'Member added'), 'ok')
      clearDirty()
      navigate('/admin')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '')
    }
  }

  return (
    <div className="fig-page member-new-page">
      <div className="fig-head"><h1>{L('สร้างสมาชิกใหม่', 'New member')}</h1></div>
      <form noValidate className="card form-stack" onChangeCapture={markDirty} onSubmit={(e) => void submit(e)}>
        <label className="field"><span>{L('อีเมล', 'Email')}</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>{L('รหัสผ่าน', 'Password')}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <label className="field"><span>{L('ยืนยันรหัสผ่าน', 'Confirm password')}</span><input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} /></label>
        {err && <div className="alert alert-err" role="alert">{err}</div>}
        <button type="submit" className="btn btn-primary btn-full">{L('เพิ่มสมาชิก', 'Add member')}</button>
      </form>
    </div>
  )
}
