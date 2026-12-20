import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Download } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { getExamById, getPatientById, listExamRevisions, listPatientExams } from '../../services/api'
import { readArtifact } from '../../services/examArtifacts'
import { measurementReady } from '../../lib/clinicalValidation'
import type { ExamRecord, Patient, SingleSide } from '../../types'
import type { BufferGeometry } from 'three'
import Viewer3D from '../../components/Viewer3D'
import LiquidSegmented from '../../components/LiquidSegmented'
import SupportingPhotos from '../../components/SupportingPhotos'
import { openClinicalPdfReport, reserveReportPreview } from '../../utils/pdfReport'
import { downloadClinicalReport } from '../../utils/downloadReport'

export default function ExamResultPage() {
  const { patientId, examId } = useParams<{ patientId: string; examId: string }>()
  const { user } = useAuth()
  const { lang, t } = useLanguage()
  const th = lang === 'th'
  const [record, setRecord] = useState<{ patient: Patient; exam: ExamRecord; revisions: ExamRecord[]; isLatest: boolean } | null>(null)
  const [selectedSide, setSelectedSide] = useState<SingleSide>('left')
  const [model, setModel] = useState<{ id: string; geometry: BufferGeometry; asPoints: boolean; extraPhotos: File[] } | null>(null)
  const [error, setError] = useState('')
  const [modelError, setModelError] = useState('')
  const [reportError, setReportError] = useState('')
  const [reportBusy, setReportBusy] = useState(false)

  useEffect(() => {
    setRecord(null)
    setError('')
    if (!user || !patientId || !examId) return
    let cancelled = false
    void getPatientById(user, patientId).then(async patient => {
      const exam = patient && user.role === 'doctor' ? await getExamById(user, patientId, examId) : null
      if (cancelled) return
      if (!patient || !exam || exam.patientId !== patient.id) {
        setError('Examination unavailable or access denied / ไม่พบผลตรวจหรือไม่มีสิทธิ์')
        return
      }
      const [revisions, latest] = await Promise.all([listExamRevisions(user, patient.id, exam.id), listPatientExams(user, patient.id)])
      if (cancelled) return
      setSelectedSide(exam.left ? 'left' : 'right')
      setRecord({ patient, exam, revisions, isLatest: latest.some(item => item.id === exam.id) })
    }).catch(() => { if (!cancelled) setError('Examination unavailable or access denied / ไม่พบผลตรวจหรือไม่มีสิทธิ์') })
    return () => { cancelled = true }
  }, [user, patientId, examId])

  const sideData = record?.exam[selectedSide]
  const artifactId = sideData?.artifactId
  useEffect(() => {
    setModel(null)
    setModelError('')
    if (!artifactId || !record || !measurementReady(sideData, selectedSide)) return
    let cancelled = false
    let geometry: BufferGeometry | undefined
    void readArtifact(artifactId, record.patient.id, record.exam.id, selectedSide).then(artifact => {
      geometry = artifact.geometry
      if (cancelled) { geometry.dispose(); return }
      setModel({ id: artifact.id, geometry, asPoints: artifact.asPoints, extraPhotos: artifact.extraPhotos ?? [] })
    }).catch(() => { if (!cancelled) setModelError('Saved model unavailable / ไม่พบแบบจำลองที่บันทึกไว้') })
    return () => { cancelled = true; geometry?.dispose() }
  }, [artifactId, record, sideData, selectedSide])

  if (error) return <div className="alert alert-err" role="alert">{error}</div>
  if (!record || !user || record.patient.id !== patientId || record.exam.id !== examId) return <div className="empty-box">{t.examResult.loading}</div>
  const { patient, exam } = record
  const validModel = model && model.id === artifactId && sideData && measurementReady(sideData, selectedSide)
  const label = sideData?.source === 'research-compute' ? (th ? 'ผลทดสอบจากระบบประมวลผล' : 'Research compute result') : (th ? 'ข้อมูลสังเคราะห์หรือข้อมูลเก่าที่ยังไม่ยืนยัน' : 'Synthetic or unverified legacy record')
  const previewReport = async (print = false) => {
    if (reportBusy) return
    setReportBusy(true)
    setReportError('')
    let preview: Window | undefined
    try {
      if (print) preview = reserveReportPreview(lang)
      const [freshPatient, freshExam] = await Promise.all([getPatientById(user, patient.id), getExamById(user, patient.id, exam.id)])
      if (!freshPatient || !freshExam) throw new Error('Report unavailable / ไม่พบข้อมูลรายงาน')
      const input = { patient: freshPatient, exams: [freshExam], doctor: user, lang, format: 'detailed' as const }
      if (preview) openClinicalPdfReport(input, preview)
      else await downloadClinicalReport(input)
    } catch (e) { preview?.close(); setReportError(e instanceof Error ? e.message : 'Report unavailable') }
    finally { setReportBusy(false) }
  }
  const fmt = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) && n > 0 ? n.toFixed(1) : '—'

  return <div className="page-stack result-page">
    <div className="page-header"><div>
      <Link className="back-link" to={`/patients/${patient.id}`}><ArrowLeft size={15} /> {t.examResult.back}</Link>
      <h1>{th ? 'ผลการตรวจขา' : 'Leg examination result'}</h1>
      <p><strong>{patient.name}</strong> · <code>{patient.id}</code> · #{exam.visitNumber} · {exam.date} · {th ? 'ฉบับ' : 'Revision'} {exam.revision ?? 1}</p>
      <p className="muted-sm">{label} · {th ? 'ห้ามใช้ทางคลินิก' : 'Not for clinical use'}</p>
    </div></div>
    {exam.left && exam.right && <LiquidSegmented<SingleSide> ariaLabel={th ? 'เลือกขา' : 'Choose leg'} value={selectedSide} onChange={setSelectedSide} options={[{ value: 'left', label: t.examResult.leftTab }, { value: 'right', label: t.examResult.rightTab }]} />}
    <section className="card result-page-card">
      <h2>{selectedSide === 'left' ? t.examResult.leftTab : t.examResult.rightTab}</h2>
      <div className="result-layout">
        <div className="result-viewer-col">
          {validModel && model && sideData ? <Viewer3D key={artifactId} geometry={model.geometry} asPoints={model.asPoints} planes={sideData.planes} linearScaleCmPerUnit={sideData.linearScaleCmPerUnit} /> : <div className="empty-box" role="status">{modelError || (artifactId && measurementReady(sideData, selectedSide) ? (th ? 'กำลังโหลดแบบจำลอง…' : 'Loading saved model…') : (th ? 'ไม่มีแบบจำลองต้นฉบับที่ตรวจสอบได้' : 'No verifiable original model is available.'))}</div>}
        </div>
        <div className="result-measurements-col">
          <div className="metric-card"><span className="muted-xs">{t.examResult.savedCirc}</span><div className="metric-big num-tabular">{fmt(sideData?.circumferenceCm)} cm</div></div>
          <div className="metric-card"><span className="muted-xs">{t.examResult.savedVol}</span><div className="metric-big num-tabular">{fmt(sideData?.volumeCm3)} cm³</div></div>
          <div className="metric-card"><span className="muted-xs">{t.examResult.notesTitle}</span><p>{exam.notes || t.examResult.noNotes}</p></div>
          <div className="metric-card clinical-text-record"><span className="muted-xs">{th ? 'การวินิจฉัยที่แพทย์บันทึก' : 'Clinician-entered diagnosis'}</span><p>{exam.diagnosis || (th ? 'ไม่ได้บันทึก' : 'Not recorded')}</p></div>
          <div className="metric-card clinical-text-record"><span className="muted-xs">{th ? 'ข้อมูลผลตรวจเลือดที่แพทย์บันทึก' : 'Clinician-entered blood test notes'}</span><p>{exam.bloodTestNotes || (th ? 'ไม่ได้บันทึก' : 'Not recorded')}</p></div>
        </div>
        <div className="result-actions-col">
          {reportError && <div className="alert alert-err" role="alert">{reportError}</div>}
          {record.revisions.length > 1 && <section aria-label={th ? 'ประวัติฉบับ' : 'Revision history'} className="revision-list">
            <strong>{th ? 'ประวัติฉบับ' : 'Revision history'}</strong>
            {!record.isLatest && <p className="muted-sm" role="status">{th ? 'ฉบับเก่า — อ่านอย่างเดียว' : 'Previous revision — read only'}</p>}
            {record.revisions.map(item => <Link key={item.id} aria-current={item.id === exam.id ? 'page' : undefined} className="btn btn-outline btn-full" to={`/patients/${patient.id}/exams/${item.id}`}>{th ? 'ฉบับ' : 'Revision'} {item.revision ?? 1}{item.id === exam.id ? (th ? ' (กำลังดู)' : ' (viewing)') : ''}</Link>)}
          </section>}
          {record.isLatest && (exam.left?.artifactId || exam.right?.artifactId) && <Link className="btn btn-outline btn-full" to={`/patients/${patient.id}/exams/${exam.id}/edit`}>{th ? 'แก้ไขและสร้างผลใหม่' : 'Revise and rebuild'}</Link>}
          <Link className="btn btn-primary btn-full" to={`/patients/${patient.id}/exam`}>{th ? 'สร้างการตรวจครั้งใหม่' : 'Start a new examination'}</Link>
          <button className="btn btn-outline btn-full" type="button" disabled={reportBusy} onClick={() => void previewReport()}><Download size={16} /> {th ? 'ดาวน์โหลด PDF ทดสอบ' : 'Download test PDF'}</button>
          <button className="btn btn-outline btn-full" type="button" disabled={reportBusy} onClick={() => void previewReport(true)}><FileText size={16} /> {th ? 'ตัวอย่างรายงานทดสอบ' : 'Test report preview'}</button>
        </div>
      </div>
      <section className="exam-form-section" aria-label={th ? 'รูปถ่ายเพิ่มเติมที่บันทึกไว้' : 'Saved supporting photos'}>
        <h2>{th ? 'รูปถ่ายเพิ่มเติมที่บันทึกไว้' : 'Saved supporting photos'}</h2>
        {validModel && model?.extraPhotos.length ? <SupportingPhotos files={model.extraPhotos} disabled lang={lang} /> : <p className="muted-sm">{exam.extraPhotoCount > 0 ? (th ? 'ไม่สามารถแสดงรูปที่บันทึกไว้' : 'Saved photographs unavailable') : (th ? 'ไม่มีรูปถ่ายเพิ่มเติม' : 'No supporting photos recorded')}</p>}
      </section>
    </section>
  </div>
}
