import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Box, FileText, PlusCircle, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { useFeedback } from '../../context/FeedbackContext'
import { deleteExamRecord, getPatientById, listPatientExams } from '../../services/api'
import type { ExamRecord, Patient } from '../../types'
import TrendChart from '../../components/TrendChart'
import { localizeExam, localizePatient, localizeUser } from '../../i18n/demoLocalize'

export default function PatientDetailPage() {
  const { patientId } = useParams<{ patientId: string }>()
  const { user } = useAuth()
  const { lang, t } = useLanguage()
  const { confirm, toast } = useFeedback()
  const navigate = useNavigate()

  const [patient, setPatient] = useState<Patient | null>(null)
  const [exams, setExams] = useState<ExamRecord[]>([])
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)

  const reload = async () => {
    if (!user || !patientId) return
    try {
      const p = await getPatientById(user, patientId)
      if (!p) {
        setErr(t.patientDetail.notFound)
      } else {
        setPatient(p)
        setExams(await listPatientExams(user, p.id))
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : t.patientDetail.notFound)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [user, patientId])

  const displayPatient = useMemo(
    () => (patient ? localizePatient(patient, lang) : null),
    [patient, lang],
  )

  const displayExams = useMemo(
    () => exams.map((e) => localizeExam(e, lang)),
    [exams, lang],
  )

  const handleDeleteExam = async (examId: string, visitNumber: number) => {
    if (!user) return
    const ok = await confirm({
      title: t.patientDetail.confirmDeleteTitle,
      message: `${t.patientDetail.confirmDelete} #${visitNumber}?`,
      confirmLabel: t.common.deleteConfirm,
      cancelLabel: t.common.cancel,
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteExamRecord(user, examId)
      toast(t.patientDetail.deletedToast, 'info')
      await reload()
    } catch (error) { toast(error instanceof Error ? error.message : 'Delete failed', 'err') }
  }

  if (loading) return <div className="empty-box">{t.patientDetail.loading}</div>
  if (err || !displayPatient || !user) {
    return (
      <div className="card">
        <div className="alert alert-err">{err || t.patientDetail.notFound}</div>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/patients')}>
          {t.patientDetail.back}
        </button>
      </div>
    )
  }

  const leftLabel = lang === 'en' ? 'L' : 'ซ้าย'
  const rightLabel = lang === 'en' ? 'R' : 'ขวา'

  return (
    <div className="page-stack patient-history-page">
      <div className="page-header patient-history-header">
        <div>
          <Link to="/patients" className="back-link">
            <ArrowLeft size={15} /> {t.patientDetail.back}
          </Link>
          <h1>{lang === 'th' ? 'ประวัติการตรวจขา' : 'Leg exam history'} {displayPatient.name}</h1>
        </div>
      </div>
      <div className="row-wrap patient-history-actions">
        <Link to={`/patients/${displayPatient.id}/exam`} className="btn btn-primary">
          <PlusCircle size={16} />
          <span>{lang === 'th' ? 'เพิ่มข้อมูลตรวจขาใหม่' : 'Add new leg exam'}</span>
        </Link>
        <Link to={`/reports?patient=${displayPatient.id}`} className="btn btn-primary">
          <FileText size={16} />
          <span>{lang === 'th' ? 'สร้างรายงานผลการตรวจขา' : 'Create exam report'}</span>
        </Link>
      </div>

      <details className="patient-history-extra">
        <summary>{lang === 'th' ? 'ข้อมูลผู้ป่วยและแนวโน้มเพิ่มเติม' : 'Additional patient details and trends'}</summary>
        <div className="patient-history-extra__content">
      <section className="card patient-summary-card">
        <h3>{t.patientDetail.infoTitle}</h3>
        <div className="info-grid">
          <div>
            <span className="muted-xs">{t.patientDetail.genderDob}</span>
            <div className="num-tabular">
              {displayPatient.gender === 'male' ? t.patientDetail.male : t.patientDetail.female} • {displayPatient.dob}
            </div>
          </div>
          <div>
            <span className="muted-xs">{t.patientDetail.phone}</span>
            <div className="num-tabular">{displayPatient.phone}</div>
          </div>
          <div>
            <span className="muted-xs">{t.patientDetail.doctor}</span>
            <div>{displayPatient.doctor ?? t.patients.unassigned}</div>
          </div>
          <div>
            <span className="muted-xs">{t.patientDetail.registeredAt}</span>
            <div className="num-tabular">{displayPatient.registeredAt}</div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="muted-xs">{t.patientDetail.medicalHistory}</span>
            <div>{displayPatient.medicalHistory || '-'}</div>
          </div>
        </div>
      </section>

      <section className="card patient-trend-card">
        <p className="muted-sm">{lang === 'th' ? 'แนวโน้มแยกตามขาและเฉพาะผลทดสอบจากระบบประมวลผล' : 'Trends by leg, for research-compute results only.'}</p>
        <TrendChart exams={displayExams.filter(ex => (ex.left ?? ex.right)?.source === 'research-compute')} />
      </section>
        </div>
      </details>

      <section className="card patient-history-table-card">
        {displayExams.length === 0 ? (
          <div className="empty-box">{t.patientDetail.noExams}</div>
        ) : (
          <div className="table-wrap">
            <table className="clinical-table">
              <thead>
                <tr>
                  <th className="cell-nowrap">{t.patientDetail.colVisit}</th>
                  <th className="cell-nowrap">{t.patientDetail.colDate}</th>
                  <th>{t.patientDetail.colNotes}</th>
                  <th className="cell-nowrap">{t.patientDetail.colCirc}</th>
                  <th className="cell-nowrap">{t.patientDetail.colVol}</th>
                  <th className="text-right cell-nowrap">{t.patientDetail.colManage}</th>
                </tr>
              </thead>
              <tbody>
                {(showAll ? displayExams : displayExams.slice(0, 10)).map((ex) => (
                  <tr key={ex.id}>
                    <td className="cell-nowrap num-tabular">
                      <strong>#{ex.visitNumber}</strong>
                      <div className="muted-xs">{(ex.left ?? ex.right)?.source === 'research-compute' ? (lang === 'th' ? 'ผลทดสอบ' : 'Research') : (lang === 'th' ? 'จำลอง/เก่า' : 'Synthetic/legacy')} · r{ex.revision ?? 1}</div>
                    </td>
                    <td className="cell-nowrap num-tabular muted-cell">{ex.date}</td>
                    <td className="cell-symptom">
                      <div className="patient-history-symptom">
                        <span>{ex.symptomSummary || '-'}</span>
                        <span className="tag">
                          {ex.side === 'both'
                            ? t.patientDetail.sideBoth
                            : ex.side === 'left'
                              ? t.patientDetail.sideLeft
                              : t.patientDetail.sideRight}
                        </span>
                      </div>
                      {ex.notes && <div className="muted-xs">{ex.notes}</div>}
                    </td>
                    <td className="cell-nowrap">
                      <div className="side-val-stack num-tabular">
                        {ex.left?.circumferenceCm && (
                          <span className="side-val-row">
                            <span className="side-tag side-tag-l">{leftLabel}</span>
                            <span>{ex.left.circumferenceCm.toFixed(1)} cm</span>
                          </span>
                        )}
                        {ex.right?.circumferenceCm && (
                          <span className="side-val-row">
                            <span className="side-tag side-tag-r">{rightLabel}</span>
                            <span>{ex.right.circumferenceCm.toFixed(1)} cm</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="cell-nowrap">
                      <div className="side-val-stack num-tabular">
                        {ex.left?.volumeCm3 && (
                          <span className="side-val-row">
                            <span className="side-tag side-tag-l">{leftLabel}</span>
                            <strong>{ex.left.volumeCm3.toFixed(1)} cm³</strong>
                          </span>
                        )}
                        {ex.right?.volumeCm3 && (
                          <span className="side-val-row">
                            <span className="side-tag side-tag-r">{rightLabel}</span>
                            <strong>{ex.right.volumeCm3.toFixed(1)} cm³</strong>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-right cell-nowrap">
                      <div className="row-end">
                        <Link to={`/patients/${displayPatient.id}/exams/${ex.id}`} className="btn btn-primary btn-sm">
                          <Box size={14} />
                          <span>{lang === 'en' ? 'View / edit result' : 'ดู/แก้ไขผลตรวจ'}</span>
                        </Link>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => void handleDeleteExam(ex.id, ex.visitNumber)}
                          title={t.patientDetail.deleteTitle}
                        >
                          <Trash2 size={14} />
                          <span>{lang === 'en' ? 'Delete result' : 'ลบผลตรวจ'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {displayExams.length > 10 && <button className="btn btn-outline" onClick={() => setShowAll(v => !v)}>{showAll ? (lang === 'th' ? 'แสดง 10 ล่าสุด' : 'Show latest 10') : (lang === 'th' ? 'แสดงทั้งหมด' : 'Show all visits')}</button>}
      </section>
    </div>
  )
}
