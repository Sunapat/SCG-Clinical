import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Download } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { getPatientById, listPatientExams, listPatients } from '../../services/api'
import type { ExamRecord, Patient } from '../../types'
import { isPositiveFinite } from '../../lib/clinicalValidation'
import { openClinicalPdfReport, reserveReportPreview } from '../../utils/pdfReport'
import { downloadClinicalReport, type ReportFormat } from '../../utils/downloadReport'
import { localizeExam, localizePatient, localizeUser } from '../../i18n/demoLocalize'

export default function ReportsPage() {
  const { user } = useAuth()
  const { lang, t } = useLanguage()
  const [generating, setGenerating] = useState(false)
  const [format, setFormat] = useState<ReportFormat>('detailed')
  const generatingRef = useRef(false)
  const [error, setError] = useState('')
  const [patients, setPatients] = useState<Patient[]>([])
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)
  const [exams, setExams] = useState<ExamRecord[]>([])
  const [selectedExamIds, setSelectedExamIds] = useState<Set<string>>(new Set())
  const selectAllRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!user) return
    void listPatients(user).then((list) => {
      setPatients(list)
      if (list.length > 0) {
        const wanted = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('patient')
        setSelectedPatient(list.find((p) => p.id === wanted) ?? (wanted ? null : list[0]))
      } else setSelectedPatient(null)
    }).catch(e => { setPatients([]); setSelectedPatient(null); setError(e instanceof Error ? e.message : 'Unable to load patients') })
  }, [user])

  useEffect(() => {
    let cancelled = false
    setExams([])
    setSelectedExamIds(new Set())
    if (user && selectedPatient) void listPatientExams(user, selectedPatient.id).then(list => {
      if (cancelled) return
      const matching = list.filter(e => e.patientId === selectedPatient.id)
      setExams(matching)
      setSelectedExamIds(new Set())
    }).catch(() => { if (!cancelled) { setExams([]); setSelectedExamIds(new Set()); setError(lang === 'th' ? 'ไม่สามารถโหลดประวัติการตรวจ' : 'Unable to load examination history') } })
    return () => { cancelled = true }
  }, [user, selectedPatient])

  const allSelected = exams.length > 0 && selectedExamIds.size === exams.length
  const someSelected = selectedExamIds.size > 0 && selectedExamIds.size < exams.length

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected
    }
  }, [someSelected])

  const localizedPatients = useMemo(
    () => patients.map((p) => localizePatient(p, lang)),
    [patients, lang],
  )

  const localizedExams = useMemo(
    () => exams.filter(e => e.patientId === selectedPatient?.id).map((e) => localizeExam(e, lang)),
    [exams, lang, selectedPatient],
  )

  const choosePatient = (patient: Patient) => {
    if (generatingRef.current || patient.id === selectedPatient?.id) return
    setError('')
    setSelectedExamIds(new Set())
    setExams([])
    setSelectedPatient(patient)
  }

  const toggleExam = (id: string) => {
    if (generatingRef.current) return
    setSelectedExamIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (generatingRef.current) return
    if (allSelected) {
      setSelectedExamIds(new Set())
    } else {
      setSelectedExamIds(new Set(exams.map((e) => e.id)))
    }
  }

  const selectLatestThree = () => {
    if (generatingRef.current) return
    const latest = [...exams].sort((a, b) => b.visitNumber - a.visitNumber).slice(0, 3)
    setSelectedExamIds(new Set(latest.map((e) => e.id)))
  }

  const handleGenerate = async (print = false) => {
    if (!user || !selectedPatient || generatingRef.current) return
    const chosen = localizedExams.filter((e) => e.patientId === selectedPatient.id && selectedExamIds.has(e.id))
    if (!chosen.length || chosen.length !== selectedExamIds.size) return
    setError('')
    generatingRef.current = true
    setGenerating(true)
    let preview: Window | undefined
    try {
      if (print) preview = reserveReportPreview(lang)
      const [freshPatient, freshExams] = await Promise.all([getPatientById(user, selectedPatient.id), listPatientExams(user, selectedPatient.id)])
      const verified = freshExams.filter(e => selectedExamIds.has(e.id))
      if (!freshPatient || verified.length !== chosen.length) throw new Error('Selection changed. Reload the report page. / ข้อมูลเปลี่ยนแปลง กรุณาโหลดหน้าใหม่')
      const input = { patient: freshPatient, exams: verified, doctor: localizeUser(user, lang), lang, format }
      if (preview) openClinicalPdfReport(input, preview)
      else await downloadClinicalReport(input)
    } catch (e) { preview?.close(); setError(e instanceof Error ? e.message : 'Report unavailable') }
    finally { generatingRef.current = false; setGenerating(false) }
  }

  if (!user) return null

  const leftLabel = lang === 'en' ? 'L' : 'ซ้าย'
  const rightLabel = lang === 'en' ? 'R' : 'ขวา'

  return (
    <div className="page-stack reports-page">
      {error && <div className="alert alert-err" role="alert">{error}</div>}
      <div className="page-header">
        <div>
          <h1>{t.reports.title}</h1>
        </div>
      </div>

      <div className="reports-split reports-figma-frame">
        <section className="card reports-figma-section reports-figma-patients">
          <h3>{t.reports.step1}</h3>
          <div className="table-wrap">
            <table className="clinical-table">
              <thead>
                <tr>
                  <th>{t.reports.colId}</th>
                  <th>{t.reports.colName}</th>
                  <th>{lang === 'en' ? 'History' : 'ประวัติ'}</th>
                  <th className="text-center">{t.reports.colSelect}</th>
                </tr>
              </thead>
              <tbody>
                {localizedPatients.map((p) => (
                  <tr
                    key={p.id}
                    className={`clickable-row ${selectedPatient?.id === p.id ? 'row-selected' : ''}`}
                    onClick={() => choosePatient(p)}
                  >
                    <td className="cell-nowrap">
                      <code className="code-pill num-tabular">{p.id}</code>
                    </td>
                    <td>
                      <strong>{p.name}</strong>
                    </td>
                    <td className="cell-symptom">{p.medicalHistory || '—'}</td>
                    <td className="cell-center">
                      <input
                        type="radio"
                        disabled={generating}
                        name="report-patient"
                        aria-label={p.name}
                        className="clinical-check"
                        checked={selectedPatient?.id === p.id}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => choosePatient(p)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card reports-figma-section reports-figma-exams">
          <div className="reports-step-heading">
            <h3>{t.reports.step2}</h3>
          </div>

          {localizedExams.length === 0 ? (
            <div className="empty-box">{t.reports.noExams}</div>
          ) : (
            <div className="table-wrap">
              <table className="clinical-table">
                <thead>
                  <tr>
                    <th className="cell-nowrap">{t.reports.colVisit}</th>
                    <th className="cell-nowrap">{t.reports.colDate}</th>
                    <th>{t.reports.colSymptom}</th>
                    <th className="cell-nowrap">{t.reports.colCirc}</th>
                    <th className="cell-nowrap">{t.reports.colVol}</th>
                    <th className="cell-center">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        disabled={generating}
                        className="clinical-check"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label={t.reports.selectAll}
                        title={t.reports.selectAll}
                      />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {localizedExams.map((ex) => {
                    const checked = selectedExamIds.has(ex.id)
                    return (
                      <tr
                        key={ex.id}
                        className={`clickable-row ${checked ? 'row-selected-soft' : ''}`}
                        onClick={() => toggleExam(ex.id)}
                      >
                        <td className="cell-nowrap num-tabular">
                          <strong>#{ex.visitNumber}</strong>
                          <div className="muted-xs">{(ex.left ?? ex.right)?.source === 'research-compute' ? (lang === 'th' ? 'ทดสอบ' : 'Research') : (lang === 'th' ? 'จำลอง/เก่า' : 'Synthetic/legacy')} · r{ex.revision ?? 1}</div>
                        </td>
                        <td className="cell-nowrap num-tabular muted-cell">{ex.date}</td>
                        <td className="cell-symptom">{ex.symptomSummary || '—'}</td>
                        <td className="cell-nowrap">
                          <div className="side-val-stack num-tabular">
                            {isPositiveFinite(ex.left?.circumferenceCm) && (
                              <span className="side-val-row">
                                <span className="side-tag side-tag-l">{leftLabel}</span>
                                <span>{ex.left.circumferenceCm.toFixed(1)} cm</span>
                              </span>
                            )}
                            {isPositiveFinite(ex.right?.circumferenceCm) && (
                              <span className="side-val-row">
                                <span className="side-tag side-tag-r">{rightLabel}</span>
                                <span>{ex.right.circumferenceCm.toFixed(1)} cm</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="cell-nowrap">
                          <div className="side-val-stack num-tabular">
                            {isPositiveFinite(ex.left?.volumeCm3) && (
                              <span className="side-val-row">
                                <span className="side-tag side-tag-l">{leftLabel}</span>
                                <strong>{Math.round(ex.left.volumeCm3).toLocaleString()} cm³</strong>
                              </span>
                            )}
                            {isPositiveFinite(ex.right?.volumeCm3) && (
                              <span className="side-val-row">
                                <span className="side-tag side-tag-r">{rightLabel}</span>
                                <strong>{Math.round(ex.right.volumeCm3).toLocaleString()} cm³</strong>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="cell-center">
                          <input
                            type="checkbox"
                            disabled={generating}
                            className="clinical-check"
                            checked={checked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleExam(ex.id)}
                            aria-label={`${t.reports.selectAll} ${ex.visitNumber}`}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {localizedExams.length > 1 && (
            <details className="reports-extra-actions">
              <summary>{lang === 'th' ? 'ตัวเลือกเพิ่มเติม' : 'More selection options'}</summary>
              <button type="button" className="btn btn-ghost btn-sm" onClick={selectLatestThree}>
                {t.reports.latestThree}
              </button>
            </details>
          )}
        </section>
        <aside className="card reports-output-panel" aria-label={lang === 'th' ? 'รูปแบบและการดาวน์โหลดรายงาน' : 'Report format and download'}>
          <h3>{lang === 'th' ? '3. รูปแบบรายงาน' : '3. Report format'}</h3>
          <label className="report-format-field">
            <span>{lang === 'th' ? 'รูปแบบรายงาน PDF' : 'PDF report format'}</span>
            <select value={format} disabled={generating} onChange={e => setFormat(e.target.value === 'measurements' ? 'measurements' : 'detailed')}>
              <option value="detailed">{lang === 'th' ? 'รายงานฉบับละเอียด' : 'Detailed report'}</option>
              <option value="measurements">{lang === 'th' ? 'สรุปผลการวัด' : 'Measurement summary'}</option>
            </select>
            <small className="muted-sm">{lang === 'th' ? 'รายงานสำหรับทดสอบเท่านั้น · PDF ดาวน์โหลดโดยตรงเป็นภาพ ตัวอย่างพิมพ์ฉบับละเอียดสามารถเลือกข้อความได้' : 'Test report only · direct PDF is image-based; detailed print preview supports selectable text.'}</small>
          </label>
          <div className="row-end report-download-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-outline" disabled={generating || !selectedPatient || selectedExamIds.size === 0} onClick={() => void handleGenerate(true)}><FileText size={16} /> {lang === 'th' ? 'ตัวอย่างฉบับละเอียด / พิมพ์' : 'Detailed preview / print'}</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={generating || !selectedPatient || selectedExamIds.size === 0}
          onClick={() => void handleGenerate()}
        >
          <Download size={16} />
          <span className="num-tabular">
            {generating ? (lang === 'th' ? 'กำลังสร้างรายงาน…' : 'Preparing report…') : (lang === 'th' ? 'ดาวน์โหลด PDF' : 'Download PDF')} ({selectedExamIds.size} {t.reports.itemsUnit})
          </span>
        </button>
          </div>
        </aside>
      </div>
    </div>
  )
}
