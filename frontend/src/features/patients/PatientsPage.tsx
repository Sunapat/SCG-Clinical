import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Menu, Search, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { archivePatient, listPatientExams, listPatients } from '../../services/api'
import { useFeedback } from '../../context/FeedbackContext'
import type { Patient } from '../../types'
import { localizePatient } from '../../i18n/demoLocalize'

interface Row extends Patient { visits: number }

// Figma "Doctor Landing Page/Table" and "Admin Page/Table". Search lives in the
// page title and filters through the ?q= parameter, matching Figma placement.
export default function PatientsPage() {
  const { user } = useAuth()
  const { lang, t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const { confirm, toast } = useFeedback()
  const archived = user?.role === 'admin' && params.get('status') === 'archived'
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rows, setRows] = useState<Row[] | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!user) return
    let alive = true
    setRows(null)
    setError('')
    void (async () => {
      const list = await listPatients(user, q, archived ? 'archived' : 'active')
      const withVisits = await Promise.all(
        list.map(async (p) => ({ ...p, visits: user.role === 'doctor' ? (await listPatientExams(user, p.id)).length : 0 })),
      )
      if (alive) setRows(withVisits)
    })().catch(e => { if (alive) { setRows([]); setError(e instanceof Error ? e.message : 'Unable to load records') } })
    return () => { alive = false }
  }, [user, q, archived, refresh])

  if (!user) return null
  const admin = user.role === 'admin'
  const tb = t.tbl
  const searchPlaceholder = admin ? t.nav.searchAdminPlaceholder : t.nav.searchPlaceholder
  const updateSearch = (value: string) => {
    const next = new URLSearchParams(params)
    if (value.trim()) next.set('q', value)
    else next.delete('q')
    setParams(next, { replace: true })
  }

  const L = (th: string, en: string) => lang === 'th' ? th : en
  const changeStatus = (value: boolean) => {
    const next = new URLSearchParams(params)
    if (value) next.set('status', 'archived')
    else next.delete('status')
    setRows(null)
    setParams(next, { replace: true })
  }
  const changeArchive = async (patient: Patient) => {
    if (busy || !admin) return
    const next = !patient.archivedAt
    setBusy(true)
    try {
      const ok = await confirm({
        title: next ? L('เก็บเข้าคลัง?', 'Archive patient?') : L('กู้คืนผู้ป่วย?', 'Restore patient?'),
        message: `${patient.name} (${patient.id}) — ${next ? L('เก็บประวัติและแบบจำลองทั้งหมดไว้ แพทย์จะไม่สามารถเปิดเคสนี้จนกว่าจะกู้คืน', 'All examinations and models are retained. Doctors cannot open this case until it is restored.') : L('ผู้ป่วยจะกลับสู่รายการที่ใช้งานอยู่', 'The patient will return to the active list.')}`,
        confirmLabel: next ? L('เก็บเข้าคลัง', 'Archive') : L('กู้คืน', 'Restore'),
      })
      if (!ok) return
      await archivePatient(user, patient.id, next)
      setRows(null)
      setRefresh(v => v + 1)
      toast(next ? L('เก็บเข้าคลังแล้ว', 'Patient archived') : L('กู้คืนแล้ว', 'Patient restored'))
    } catch (e) { toast(e instanceof Error ? e.message : L('ดำเนินการไม่สำเร็จ', 'Operation failed'), 'err') }
    finally { setBusy(false) }
  }

  return (
    <div className={`fig-page patient-list-page ${admin ? 'patient-list-page--admin' : 'patient-list-page--doctor'}`}>
      <div className="fig-head">
        <h1>{admin ? tb.adminTitle : tb.doctorTitle}</h1>
      </div>
      {admin && <div className="row-wrap patient-status-filter" role="group" aria-label={L('สถานะผู้ป่วย', 'Patient status')}>
        <button type="button" aria-pressed={!archived} className={`btn ${!archived ? 'btn-primary' : 'btn-outline'}`} onClick={() => changeStatus(false)}>{L('ใช้งานอยู่', 'Active')}</button>
        <button type="button" aria-pressed={archived} className={`btn ${archived ? 'btn-primary' : 'btn-outline'}`} onClick={() => changeStatus(true)}>{L('คลังผู้ป่วย', 'Archived')}</button>
      </div>}
      {archived && <p className="muted-sm">{L('ข้อมูลในคลังยังคงอยู่ กู้คืนก่อนแก้ไขหรือเริ่มการตรวจ', 'Archived records are retained. Restore a patient before editing or starting an examination.')}</p>}
      {error && <div role="alert" className="alert alert-err">{error}</div>}
      <div className="top-search-row">
        <form className="top-search page-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <Menu size={18} className="search-lead-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={q}
            onChange={(event) => updateSearch(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
          {q ? (
            <button type="button" className="search-clear-btn" onClick={() => updateSearch('')} aria-label={t.common.clear}>
              <X size={13} />
            </button>
          ) : null}
          <Search size={17} className="search-trail-icon" aria-hidden="true" />
        </form>
        {admin && !archived && <Link to="/patients/new" className="btn btn-primary patient-register-action">{tb.registerNew}</Link>}
      </div>
      <div className="table-wrap">
        <table className="clinical-table">
          <thead>
            <tr>
              <th>{admin ? tb.colAdminCode : tb.colCode}</th>
              <th>{tb.colName}</th>
              {admin && <th>{tb.colDoctor}</th>}
              {admin && <th>{tb.colRegDate}</th>}
              <th>{tb.colSymptom}</th>
              {!admin && <th>{tb.colMedHistory}</th>}
              <th className="text-right">{tb.colManage}</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={admin ? 6 : 5} className="muted-sm">{tb.loading}</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={admin ? 6 : 5} className="muted-sm">{tb.empty}</td></tr>}
            {rows?.map((raw) => {
              const p = localizePatient(raw, lang)
              return (
                <tr key={p.id}>
                  <td className="cell-nowrap num-tabular">{p.id}</td>
                  <td>{p.name}{p.archivedAt && <div className="muted-xs">{L('เก็บเข้าคลัง', 'Archived')} · {p.archivedAt.slice(0, 10)} · {p.archivedBy}</div>}</td>
                  {admin && <td className="cell-nowrap">{p.doctor ?? tb.unassigned}</td>}
                  {admin && <td className="cell-nowrap num-tabular">{p.registeredAt}</td>}
                  <td>{p.symptom}</td>
                  {!admin && (
                    <td>{raw.visits > 0 ? `${tb.visited} ${raw.visits} ${tb.visitedUnit}` : tb.notVisited}</td>
                  )}
                  <td className="text-right cell-nowrap">
                    <div className="row-end">
                      {admin ? (
                        <>
                          <Link to={`/patients/${p.id}/view`} className="btn btn-outline btn-sm">{tb.btnView}</Link>
                          {!p.archivedAt && <Link to={`/patients/${p.id}/edit`} className="btn btn-outline btn-sm">{tb.btnEdit}</Link>}
                          <button type="button" disabled={busy} className="btn btn-outline btn-sm" onClick={() => void changeArchive(raw)}>{p.archivedAt ? L('กู้คืน', 'Restore') : L('เก็บเข้าคลัง', 'Archive')}</button>
                        </>
                      ) : (
                        <>
                          <Link to={`/patients/${p.id}`} className="btn btn-primary btn-sm">{tb.btnLegHistory}</Link>
                          <Link to={`/patients/${p.id}/view`} className="btn btn-outline btn-sm">{tb.btnView}</Link>
                          {!p.archivedAt && <Link to={`/patients/${p.id}/edit`} className="btn btn-outline btn-sm">{tb.btnEdit}</Link>}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
