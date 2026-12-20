import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { useUnsavedForm } from '../../hooks/useUnsavedForm'
import { useFeedback } from '../../context/FeedbackContext'
import { createPatient, getPatientById, listDoctors, listPatients, updatePatient } from '../../services/api'
import { isValidBirthDate } from '../../lib/clinicalValidation'
import type { Gender, User } from '../../types'

type Mode = 'new' | 'view' | 'edit'

// Figma "Patient Register / View / Edit": one form, three modes.
export default function PatientFormPage({ mode }: { mode: Mode }) {
  const { user } = useAuth()
  const { lang } = useLanguage()
  const { toast } = useFeedback()
  const navigate = useNavigate()
  const { patientId } = useParams()
  const L = (th: string, en: string) => (lang === 'th' ? th : en)
  const ro = mode === 'view'
  const { markDirty, clearDirty } = useUnsavedForm(!ro)
  const { confirmLeaveIfDirty } = useFeedback()

  const [f, setF] = useState({ first: '', last: '', dd: '', mm: '', yyyy: '', gender: 'male' as Gender, phone: '', history: '', symptom: '', doctor: '' as string })
  const [doctors, setDoctors] = useState<User[]>([])
  const [previewPatientId, setPreviewPatientId] = useState('')
  const [q, setQ] = useState('')
  const [title, setTitle] = useState('')
  const [err, setErr] = useState('')
  const [missing, setMissing] = useState(false)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [archived, setArchived] = useState(false)
  const set = (k: keyof typeof f, v: string) => { markDirty(); setF((s) => ({ ...s, [k]: v })) }

  useEffect(() => {
    if (!user) return
    let alive = true
    setMissing(false)
    setLoadedId(null)
    setArchived(false)
    void listDoctors().then(list => { if (alive) setDoctors(list) }).catch(() => { if (alive) setErr(L('โหลดรายชื่อแพทย์ไม่สำเร็จ', 'Unable to load doctors')) })
    if (mode === 'new') {
      void listPatients(user, '', 'all').then((list) => {
        if (!alive) return
        const maxNumber = list.reduce((max, patient) => {
          const number = Number.parseInt(patient.id.replace(/\D/g, ''), 10)
          return Number.isFinite(number) ? Math.max(max, number) : max
        }, 0)
        setPreviewPatientId(`P${String(maxNumber + 1).padStart(3, '0')}`)
      }).catch(() => { if (alive) setErr(L('โหลดข้อมูลไม่สำเร็จ', 'Unable to load records')) })
      return () => { alive = false }
    }
    if (!patientId) return
    void getPatientById(user, patientId).then((p) => {
      if (!alive) return
      if (!p) return setMissing(true)
      setArchived(Boolean(p.archivedAt))
      setLoadedId(p.id)
      const [yyyy = '', mm = '', dd = ''] = p.dob.split('-')
      setTitle(p.name)
      setF({ first: p.firstName, last: p.lastName, dd, mm, yyyy, gender: p.gender, phone: p.phone, history: p.medicalHistory, symptom: p.symptom, doctor: p.doctor ?? '' })
    }).catch(() => { if (alive) setMissing(true) })
    return () => { alive = false }
  }, [user, mode, patientId])

  if (!user) return null
  if (missing || (mode === 'new' && user.role !== 'admin')) return <Navigate to="/patients" replace />
  if (mode !== 'new' && loadedId !== patientId) return <div className="empty-box" role="status">{L('กำลังโหลด…', 'Loading…')}</div>
  if (archived && mode === 'edit') return <Navigate to={`/patients/${patientId}/view`} replace />
  const admin = user.role === 'admin'
  const doctorName = doctors.find((d) => d.username === f.doctor)?.name ?? ''

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.first.trim() || !f.last.trim() || !/^\d{1,2}$/.test(f.dd) || !/^\d{1,2}$/.test(f.mm) || !/^\d{4}$/.test(f.yyyy)) {
      return setErr(L('กรุณากรอกชื่อ นามสกุล และวันเกิดให้ครบ', 'Enter first name, last name and a full birth date'))
    }
    const base = {
      firstName: f.first.trim(), lastName: f.last.trim(), gender: f.gender, phone: f.phone.trim(),
      dob: `${f.yyyy}-${f.mm.padStart(2, '0')}-${f.dd.padStart(2, '0')}`,
      medicalHistory: f.history, symptom: f.symptom.trim(),
    }
    if (!isValidBirthDate(base.dob)) return setErr(L('วันเกิดไม่ถูกต้อง', 'Enter a valid birth date (YYYY-MM-DD, not in the future)'))
    try {
      if (mode === 'new') {
        const p = await createPatient(user, { ...base, doctor: f.doctor || null })
        toast(L(`ลงทะเบียนผู้ป่วย ${p.id} แล้ว`, `Registered patient ${p.id}`), 'ok')
      } else if (patientId) {
        await updatePatient(user, patientId, admin ? { ...base, doctor: f.doctor || null } : base)
        toast(L('บันทึกข้อมูลแล้ว', 'Saved'), 'ok')
      }
      clearDirty()
      navigate('/patients')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '')
    }
  }

  const heading = mode === 'new' ? L('ลงทะเบียนผู้ป่วย', 'Register patient') : mode === 'view' ? L('ข้อมูลผู้ป่วย', 'Patient information') : L('แก้ไขข้อมูลผู้ป่วย', 'Edit patient')
  const inp = (k: keyof typeof f, label: string, w?: number) => (
    <label className="field" style={w ? { width: w } : undefined}>
      <span>{label}</span>
      <input value={f[k]} disabled={ro} onChange={(e) => set(k, e.target.value)} />
    </label>
  )

  return (
    <div className={`fig-page patient-form-page patient-form-page--${mode}`}>
      <div className="fig-head"><h1>{heading}</h1></div>
      <div className="exam-patient-meta patient-context" aria-label={L('ข้อมูลระบุผู้ป่วย', 'Patient identity')}>
        <div className="exam-patient-id">
          <span>{L('รหัสผู้ป่วย', 'Patient ID')}</span>
          <strong className="num-tabular">{(patientId ?? previewPatientId) || L('(สร้างอัตโนมัติ)', '(auto)')}</strong>
          {mode !== 'new' && <span className="patient-context-name">{title}</span>}
        </div>
      </div>
      {archived && <p className="alert" role="status">{L('ผู้ป่วยอยู่ในคลัง — อ่านอย่างเดียว', 'Archived patient — read only')}</p>}
      <form className="card form-stack" onChangeCapture={markDirty} onSubmit={(e) => void submit(e)}>
        <div className="form-grid-3">
          {inp('first', L('ชื่อ', 'First name'))}
          {inp('last', L('นามสกุล', 'Last name'))}
          <div className="field">
            <span>{L('วัน/เดือน/ปี เกิด', 'Birth date (DD/MM/YYYY)')}</span>
            <div className="patient-birth-fields">
              {(['dd', 'mm', 'yyyy'] as const).map((k) => (
                <input key={k} value={f[k]} disabled={ro} placeholder={k.toUpperCase()} maxLength={k === 'yyyy' ? 4 : 2} onChange={(e) => set(k, e.target.value)} aria-label={k === 'dd' ? L('วันเกิด', 'Birth day') : k === 'mm' ? L('เดือนเกิด', 'Birth month') : L('ปีเกิด', 'Birth year')} />
              ))}
            </div>
          </div>
        </div>
        <div className="form-grid-3">
          <div className="field">
            <span>{L('เพศ', 'Gender')}</span>
            <div className="patient-gender-options">
              {(['male', 'female'] as const).map((g) => (
                <label key={g} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="radio" name="gender" checked={f.gender === g} disabled={ro} onChange={() => setF((s) => ({ ...s, gender: g }))} />
                  {g === 'male' ? L('ชาย', 'Male') : L('หญิง', 'Female')}
                </label>
              ))}
            </div>
          </div>
          {inp('phone', L('เบอร์โทรศัพท์', 'Phone'))}
        </div>
        {inp('symptom', L('อาการ/โรคโดยสังเขป', 'Symptom / condition summary'))}
        <label className="field">
          <span>{L('ประวัติการแพทย์', 'Medical history')}</span>
          <textarea rows={6} value={f.history} disabled={ro} onChange={(e) => set('history', e.target.value)} />
        </label>

        {admin ? (
          ro ? (
            <div className="patient-doctor-view-stack">
              <label className="field">
                <span>{L('ค้นหาแพทย์', 'Search doctor')}</span>
                <input value="" readOnly aria-label={L('ค้นหาแพทย์', 'Search doctor')} />
              </label>
              <label className="field patient-doctor-view-assigned">
                <span>{L('แพทย์ผู้รับผิดชอบ', 'Responsible doctor')}</span>
                <input value={doctorName || L('ไม่มี', 'None')} readOnly />
              </label>
            </div>
          ) : (
            <div className="form-grid-2 patient-doctor-assignment">
              <div className="field">
                <span>{L('ค้นหาแพทย์', 'Search doctor')}</span>
                <input value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="table-wrap patient-doctor-results">
                  <table className="clinical-table">
                    <thead><tr><th>{L('ชื่อนายแพทย์', 'Doctor')}</th><th>{L('เลือก', 'Select')}</th></tr></thead>
                    <tbody>
                      {doctors.filter((d) => d.name.toLowerCase().includes(q.toLowerCase())).map((d) => (
                        <tr key={d.id}>
                          <td>{d.name}</td>
                          <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => set('doctor', d.username)}>{L('เลือก', 'Select')}</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="field">
                <span>{L('แพทย์ผู้รับผิดชอบ', 'Responsible doctor')}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('doctor', '')}>{L('ไม่ระบุแพทย์', 'Unassign doctor')}</button>
                <input value={doctorName} readOnly placeholder={L('ยังไม่ได้เลือก (เว้นว่างได้)', 'Not selected (optional)')} />
                {!doctorName && <span className="muted-xs">{L('กรุณาเลือกแพทย์ผู้รับผิดชอบจากตารางด้านซ้ายมือ', 'Pick a doctor from the table on the left')}</span>}
              </div>
            </div>
          )
        ) : (
          <label className="field">
            <span>{L('แพทย์ผู้รับผิดชอบ', 'Responsible doctor')}</span>
            <input value={doctorName || L('ไม่มี', 'None')} readOnly />
          </label>
        )}

        {err && <div className="alert alert-err" role="alert">{err}</div>}
        {!ro && (
          <div className="row-end">
            <button type="button" className="btn btn-outline" onClick={async () => { if (await confirmLeaveIfDirty()) navigate('/patients') }}>{L('กลับ', 'Back')}</button>
            <button type="submit" className="btn btn-primary">{mode === 'new' ? L('ลงทะเบียนผู้ป่วย', 'Register patient') : L('แก้ไขข้อมูลผู้ป่วย', 'Save changes')}</button>
          </div>
        )}
      </form>
    </div>
  )
}
