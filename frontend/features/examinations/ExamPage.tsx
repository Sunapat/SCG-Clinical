import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Save,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { useFeedback } from '../../context/FeedbackContext'
import { getExamById, getPatientById, listPatientExams, saveExamRecord } from '../../services/api'
import {
  computeEnabled,
  defaultComputeClient,
  MAX_PHOTOS,
  MIN_PHOTOS,
  simulateCalibrationPass,
  simulateFramingPass,
  simulateRecutPass,
} from '../../services/computeClient'
import { framingAccepted, reconstructionReady } from '../../lib/clinicalValidation'
import { storeArtifact, removeArtifact, readArtifact } from '../../services/examArtifacts'
import { loadMeshFile } from '../../lib/meshLoader'
import type {
  CuttingPlane,
  FramingReport,
  Patient,
  PipelinePhase,
  Reconstruction,
  Side,
  SideMeasurement,
  SingleSide,
  SliceMetrics,
} from '../../types'
import Viewer3D, { type Viewer3DHandle } from '../../components/Viewer3D'
import CuttingPlaneControls from '../../components/CuttingPlaneControls'
import FramingReviewPanel from '../../components/FramingReviewPanel'
import LiquidSegmented from '../../components/LiquidSegmented'
import { localizePatient } from '../../i18n/demoLocalize'
import ExamSideSelector from './components/ExamSideSelector'
import ExamPhotoSection from './components/ExamPhotoSection'
import ExamClinicalNotes from './components/ExamClinicalNotes'
import { filterImageFiles, getNextVisitNumber, getRequiredSides, isPhotoCountValid, toggleSideSelection } from '../../lib/examWorkflow'
import '../../styles/exam-register.css'

interface SideRunState {
  phase: PipelinePhase
  statusText: string
  jobId: string | null
  framing: FramingReport | null
  uncut: Reconstruction | null
  finalResult: Reconstruction | null
  planes: CuttingPlane[]
  slices: SliceMetrics[]
  snapshotDataUrl: string | null
  error: string
}

const MAX_PHOTO_SIZE_BYTES = 25 * 1024 * 1024

const emptySideState = (): SideRunState => ({
  phase: 'idle',
  statusText: '',
  jobId: null,
  framing: null,
  uncut: null,
  finalResult: null,
  planes: [],
  slices: [],
  snapshotDataUrl: null,
  error: '',
})

export default function ExamPage() {
  const { patientId, examId: originalExamId } = useParams<{ patientId: string; examId: string }>()
  const { user } = useAuth()
  const { lang, t } = useLanguage()
  const { toast, setUnsavedGuard, confirmLeaveIfDirty } = useFeedback()
  const navigate = useNavigate()

  const [patient, setPatient] = useState<Patient | null>(null)
  const [sideMode, setSideMode] = useState<Side>('both')
  const [visitNumber, setVisitNumber] = useState(1)
  const [revisionReady, setRevisionReady] = useState(!originalExamId)
  const [activeSide, setActiveSide] = useState<SingleSide>('left')

  const [leftFiles, setLeftFiles] = useState<File[]>([])
  const [rightFiles, setRightFiles] = useState<File[]>([])
  const [extraFiles, setExtraFiles] = useState<File[]>([])
  const [symptomSummary, setSymptomSummary] = useState('')
  const [notes, setNotes] = useState('')
  const [diagnosis, setDiagnosis] = useState('')
  const [bloodTestNotes, setBloodTestNotes] = useState('')

  const [runs, setRuns] = useState<Record<SingleSide, SideRunState>>({
    left: emptySideState(),
    right: emptySideState(),
  })

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const abortRef = useRef<AbortController | null>(null)
  const viewerRef = useRef<Viewer3DHandle>(null)
  const framingSectionRef = useRef<HTMLDivElement>(null)
  const viewerSectionRef = useRef<HTMLElement>(null)
  const hasSavedRef = useRef(false)
  const busyRef = useRef(false)
  const savingRef = useRef(false)

  useEffect(() => {
    if (!user || !patientId) return
    let cancelled = false
    void Promise.all([getPatientById(user, patientId), listPatientExams(user, patientId)])
      .then(async ([p, exams]) => {
        if (cancelled) return
        if (!p || p.doctor !== user.username) { setSaveError('Access denied / ไม่มีสิทธิ์'); return }
        setPatient(p)
        setSymptomSummary(p.symptom)
        setVisitNumber(getNextVisitNumber(exams))
        if (originalExamId) {
          const original = await getExamById(user, p.id, originalExamId)
          const source = original?.left?.source ?? original?.right?.source
          if (!original || original.patientId !== p.id || !exams.some(ex => ex.id === originalExamId) || source !== (computeEnabled ? 'research-compute' : 'synthetic')) throw new Error('Original examination cannot be revised in this mode / ไม่สามารถแก้ไขผลตรวจนี้ในโหมดปัจจุบัน')
          const sides = getRequiredSides(original.side)
          const artifacts = await Promise.all(sides.map(async side => {
            const id = original[side]?.artifactId
            if (!id) throw new Error('Original photos unavailable / ไม่พบภาพต้นฉบับ')
            return readArtifact(id, p.id, original.id, side)
          }))
          if (cancelled) { artifacts.forEach(a => a.geometry.dispose()); return }
          artifacts.forEach(a => { if (a.side === 'left') setLeftFiles(a.photos); else setRightFiles(a.photos); a.geometry.dispose() })
          setExtraFiles(artifacts[0]?.extraPhotos ?? [])
          setNotes(original.notes)
          setDiagnosis(original.diagnosis ?? '')
          setBloodTestNotes(original.bloodTestNotes ?? '')
          setSymptomSummary(original.symptomSummary)
          setSideMode(original.side)
          setActiveSide(sides[0])
          setVisitNumber(original.visitNumber)
          setRevisionReady(true)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSaveError(error instanceof Error ? error.message : (lang === 'en' ? 'Unable to load patient data.' : 'ไม่สามารถโหลดข้อมูลผู้ป่วยได้'))
        }
      })
    return () => { cancelled = true }
  }, [user, patientId, originalExamId])

  const displayPatient = useMemo(
    () => (patient ? localizePatient(patient, lang) : null),
    [patient, lang],
  )

  const isDirty =
    !hasSavedRef.current &&
    (leftFiles.length > 0 ||
      rightFiles.length > 0 ||
      extraFiles.length > 0 ||
      notes.trim().length > 0 ||
      diagnosis.trim().length > 0 ||
      bloodTestNotes.trim().length > 0 ||
      symptomSummary !== (patient?.symptom ?? '') ||
      runs.left.phase !== 'idle' ||
      runs.right.phase !== 'idle')

  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  // Tester #2: Register in-app unsaved guard + browser beforeunload protection
  useEffect(() => {
    setUnsavedGuard(() => isDirtyRef.current)
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      setUnsavedGuard(null)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [setUnsavedGuard])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (sideMode === 'left') setActiveSide('left')
    else if (sideMode === 'right') setActiveSide('right')
  }, [sideMode])

  const leftThumbs = useMemo(() => leftFiles.map((f) => URL.createObjectURL(f)), [leftFiles])
  const rightThumbs = useMemo(() => rightFiles.map((f) => URL.createObjectURL(f)), [rightFiles])
  useEffect(() => () => leftThumbs.forEach((u) => URL.revokeObjectURL(u)), [leftThumbs])
  useEffect(() => () => rightThumbs.forEach((u) => URL.revokeObjectURL(u)), [rightThumbs])

  const updateRun = useCallback((target: SingleSide, patch: Partial<SideRunState>) => {
    setRuns((prev) => ({ ...prev, [target]: { ...prev[target], ...patch } }))
  }, [])

  const currentRun = runs[activeSide]
  const requiredSides = getRequiredSides(sideMode)

  const handleToggleSide = (target: SingleSide) => {
    if (busyRef.current || savingRef.current) return
    const nextMode = toggleSideSelection(sideMode, target)
    setSideMode(nextMode)
    const nextSides = getRequiredSides(nextMode)
    if (!nextSides.includes(activeSide)) setActiveSide(nextSides[0])
  }

  const replacePhotos = (target: SingleSide, files: File[]) => {
    if (busyRef.current || savingRef.current) return
    if (target === 'left') setLeftFiles(files)
    else setRightFiles(files)
    updateRun(target, emptySideState())
  }

  const appendImageFiles = (target: SingleSide, incoming: File[]) => {
    if (busyRef.current || savingRef.current) return
    const { accepted, rejected } = filterImageFiles(incoming, MAX_PHOTO_SIZE_BYTES)
    if (rejected.length > 0) {
      toast(
        lang === 'en'
          ? 'Some files were skipped. Use image files up to 25 MB each.'
          : 'ข้ามไฟล์บางรายการ กรุณาใช้ไฟล์ภาพที่มีขนาดไม่เกิน 25 MB ต่อรูป',
        'err',
      )
    }
    const existing = target === 'left' ? leftFiles : rightFiles
    const combined = [...existing, ...accepted]
    if (combined.length > MAX_PHOTOS) {
      toast(
        lang === 'en'
          ? `Only the first ${MAX_PHOTOS} photos can be used for each leg.`
          : `แต่ละข้างใช้ภาพได้สูงสุด ${MAX_PHOTOS} รูป`,
        'info',
      )
    }
    const nextFiles = combined.slice(0, MAX_PHOTOS)
    if (accepted.length) replacePhotos(target, nextFiles)
  }

  useEffect(() => {
    if (currentRun.phase === 'awaiting-framing') {
      window.setTimeout(() => {
        framingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 120)
    } else if (currentRun.phase === 'awaiting-cut') {
      window.setTimeout(() => {
        viewerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 140)
    }
  }, [currentRun.phase])

  const handleBackClick = async () => {
    if (!displayPatient) return
    const ok = await confirmLeaveIfDirty()
    if (!ok) return
    navigate(`/patients/${displayPatient.id}`)
  }

  const handleStartPass1 = async (target: SingleSide, useDemo: boolean) => {
    if (busyRef.current || savingRef.current) return
    if (computeEnabled && useDemo) return
    if (!computeEnabled && !useDemo) {
      updateRun(target, { phase: 'error', error: lang === 'en' ? 'Compute is not configured. Use the explicit simulation button for synthetic testing only.' : 'ยังไม่ได้ตั้งค่าระบบประมวลผล กรุณาเลือกจำลองเพื่อทดสอบเท่านั้น' })
      return
    }
    const files = target === 'left' ? leftFiles : rightFiles
    if (!useDemo && !isPhotoCountValid(files.length, MIN_PHOTOS, MAX_PHOTOS)) {
      updateRun(target, {
        error:
          lang === 'en'
            ? `Upload ${MIN_PHOTOS}–${MAX_PHOTOS} photos for the ${target} leg. ${files.length} selected.`
            : `กรุณาอัปโหลดภาพขา${target === 'left' ? 'ซ้าย' : 'ขวา'}จำนวน ${MIN_PHOTOS}–${MAX_PHOTOS} รูป ขณะนี้เลือก ${files.length} รูป`,
      })
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    busyRef.current = true

    updateRun(target, {
      phase: 'uploading',
      statusText:
        lang === 'en'
          ? 'Uploading photos for the initial quality check…'
          : 'กำลังส่งภาพถ่ายเพื่อตรวจสอบคุณภาพเบื้องต้น…',
      error: '',
      framing: null,
      jobId: null,
      uncut: null,
      finalResult: null,
      planes: [],
      slices: [],
      snapshotDataUrl: null,
    })

    try {
      const res =
        computeEnabled && !useDemo
          ? await defaultComputeClient.submitForFraming(files, {
              signal: controller.signal,
              onProgress: (_s, msg) => updateRun(target, { phase: 'prep', statusText: msg }),
            })
          : await simulateFramingPass(files.length || 6, controller.signal, (_s, msg) =>
              updateRun(target, { phase: 'prep', statusText: msg }),
            )

      updateRun(target, {
        phase: 'awaiting-framing',
        jobId: res.jobId,
        framing: res.status.framing,
        statusText:
          lang === 'en'
            ? 'Initial photo review complete — review the results before 3D reconstruction.'
            : 'ตรวจสอบภาพถ่ายเบื้องต้นเสร็จแล้ว กรุณาตรวจสอบผลก่อนสร้างแบบจำลองสามมิติ',
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        updateRun(target, { phase: 'idle', statusText: lang === 'en' ? 'Processing cancelled' : 'ยกเลิกการประมวลผลแล้ว' })
        return
      }
      updateRun(target, {
        phase: 'error',
        error: e instanceof Error ? e.message : (lang === 'en' ? 'Initial image review failed.' : 'การตรวจสอบภาพเบื้องต้นไม่สำเร็จ'),
      })
    } finally { busyRef.current = false }
  }

  const handleRunCalibration = async (target: SingleSide, strict: boolean) => {
    const run = runs[target]
    if (busyRef.current || savingRef.current || !run.jobId || !strict || !framingAccepted(run.framing)) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    busyRef.current = true

    updateRun(target, {
      phase: 'calibrating',
      statusText:
        lang === 'en'
          ? 'Reconstructing the 3D model and calibrating its ArUco scale…'
          : 'กำลังสร้างแบบจำลองสามมิติและปรับเทียบสเกลจาก ArUco…',
      error: '',
    })

    try {
      const isLiveJob = !run.jobId.startsWith('demo_')
      if (isLiveJob && !computeEnabled) throw new Error('Compute unavailable')
      const swelling = target === 'left' ? 1.14 : 1.02

      const uncut = isLiveJob
        ? await defaultComputeClient.runCalibration(run.jobId, strict, target, {
            signal: controller.signal,
            onProgress: (_s, msg) => updateRun(target, { statusText: msg }),
          })
        : await simulateCalibrationPass(run.jobId, target, swelling, controller.signal, (_s, msg) =>
            updateRun(target, { statusText: msg }),
          )

      updateRun(target, {
        phase: 'awaiting-cut',
        uncut,
        planes: uncut.planes,
        statusText:
          lang === 'en'
            ? '3D model ready — adjust the cutting planes and confirm the measurement.'
            : 'สร้างแบบจำลองสามมิติแล้ว กรุณาตรวจสอบและปรับระนาบตัดก่อนยืนยันผล',
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        updateRun(target, { phase: 'awaiting-framing', statusText: lang === 'en' ? 'Calibration cancelled' : 'ยกเลิกการสร้างโมเดล' })
        return
      }
      updateRun(target, {
        phase: 'error',
        error: e instanceof Error ? e.message : (lang === 'en' ? '3D reconstruction failed.' : 'การสร้างแบบจำลองสามมิติไม่สำเร็จ'),
      })
    } finally { busyRef.current = false }
  }

  const handleConfirmRecut = async (target: SingleSide) => {
    const run = runs[target]
    if (busyRef.current || savingRef.current || !run.uncut) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    busyRef.current = true

    const snap = null

    updateRun(target, {
      phase: 'recutting',
      statusText:
        lang === 'en'
          ? 'Applying the confirmed cut planes and calculating leg volume…'
          : 'กำลังใช้ระนาบตัดที่ยืนยันแล้วเพื่อตัดแบบจำลองและคำนวณปริมาตร…',
      error: '',
      snapshotDataUrl: snap,
    })

    try {
      const isLiveJob = Boolean(run.jobId && !run.jobId.startsWith('demo_'))
      if (isLiveJob && !computeEnabled) throw new Error('Compute unavailable')
      const finalResult = isLiveJob
        ? await defaultComputeClient.confirmRecut(run.jobId!, run.planes, target, {
            signal: controller.signal,
            onProgress: (_s, msg) => updateRun(target, { statusText: msg }),
          })
        : await simulateRecutPass(run.uncut, run.planes, controller.signal, (_s, msg) =>
            updateRun(target, { statusText: msg }),
          )

      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
      if (!reconstructionReady(finalResult, target)) throw new Error('Invalid or incomplete measurement / ผลการวัดไม่สมบูรณ์')
      updateRun(target, {
        phase: 'done',
        finalResult,
        statusText:
          lang === 'en'
            ? 'Confirmed volume calculation is complete.'
            : 'คำนวณปริมาตรหลังยืนยันระนาบตัดเรียบร้อยแล้ว',
      })
      toast(target === 'left' ? t.exam.confirmedSideLeft : t.exam.confirmedSideRight, 'ok')
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        updateRun(target, { phase: 'awaiting-cut', statusText: lang === 'en' ? 'Recut cancelled' : 'ยกเลิกการคำนวณปริมาตร' })
        return
      }
      updateRun(target, {
        phase: 'awaiting-cut',
        error: e instanceof Error ? e.message : (lang === 'en' ? 'Volume calculation failed.' : 'การคำนวณปริมาตรไม่สำเร็จ'),
      })
    } finally { busyRef.current = false }
  }

  const handleLoadLocalMesh = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || computeEnabled || busyRef.current || savingRef.current) return
    busyRef.current = true
    try {
      const loaded = await loadMeshFile(file, { side: activeSide, confirmedCut: false })
      updateRun(activeSide, {
        phase: 'awaiting-cut',
        jobId: 'demo_local_mesh',
        uncut: loaded,
        finalResult: null,
        planes: loaded.planes,
        error: '',
        statusText:
          lang === 'en'
            ? `Loaded ${file.name} via Web Worker`
            : `โหลดไฟล์ ${file.name} เรียบร้อยแล้ว`,
      })
      toast(`${file.name}`, 'info')
    } catch (err) {
      updateRun(activeSide, {
        error: err instanceof Error ? err.message : (lang === 'en' ? 'Unable to load the 3D model file.' : 'ไม่สามารถโหลดไฟล์แบบจำลองสามมิติได้'),
      })
    } finally { busyRef.current = false }
  }

  const activeReconstruction = currentRun.finalResult ?? currentRun.uncut
  const canSave = requiredSides.every((s) => runs[s].phase === 'done' && reconstructionReady(runs[s].finalResult, s) && Boolean(runs[s].jobId?.startsWith('demo_')) === !computeEnabled)

  const handleSaveExam = async () => {
    if (!user || !displayPatient || !canSave || busyRef.current || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    const artifactIds: string[] = []
    try {
      const newExamId = `EX-${crypto.randomUUID()}`
      const buildSideMeasurement = async (s: SingleSide): Promise<SideMeasurement | undefined> => {
        if (!requiredSides.includes(s)) return undefined
        const r = runs[s]
        const fin = r.finalResult!
        const artifactId = await storeArtifact(displayPatient.id, newExamId, s, fin, s === 'left' ? leftFiles : rightFiles, extraFiles)
        artifactIds.push(artifactId)
        return {
          artifactId,
          source: computeEnabled ? 'research-compute' : 'synthetic',
          side: s,
          jobId: fin.jobId ?? r.jobId,
          volumeCm3: fin.volume,
          circumferenceCm: fin.circ,
          linearScaleCmPerUnit: fin.linearScaleCmPerUnit,
          planes: r.planes,
          meshName: fin.name,
          method: fin.method,
          confirmedCut: fin.confirmedCut,
        }
      }

      const created = await saveExamRecord(user, {
        patientId: displayPatient.id,
        side: sideMode,
        symptomSummary: symptomSummary.trim(),
        notes: notes.trim(),
        diagnosis: diagnosis.trim(),
        bloodTestNotes: bloodTestNotes.trim(),
        left: await buildSideMeasurement('left'),
        right: await buildSideMeasurement('right'),
        extraPhotoCount: extraFiles.length,
        supersedesExamId: originalExamId,
      }, newExamId)

      hasSavedRef.current = true
      setUnsavedGuard(null)
      toast(t.exam.savedToast, 'ok')
      navigate(`/patients/${displayPatient.id}/exams/${created.id}`)
    } catch (e) {
      if (!hasSavedRef.current) await Promise.allSettled(artifactIds.map(removeArtifact))
      setSaveError(e instanceof Error ? e.message : 'Failed to save exam')
      setSaving(false)
    } finally { savingRef.current = false }
  }

  if (!displayPatient || !user || displayPatient.id !== patientId || !revisionReady) return <div className="empty-box">{saveError || t.exam.preparing}</div>

  const stepIndex = (phase: PipelinePhase): number => {
    if (phase === 'idle' || phase === 'uploading' || phase === 'prep') return 0
    if (phase === 'awaiting-framing') return 1
    if (phase === 'calibrating') return 2
    if (phase === 'awaiting-cut') return 3
    if (phase === 'recutting') return 4
    if (phase === 'done') return 5
    return 0
  }

  const currentStep = stepIndex(currentRun.phase)
  const pipelineBusy = Object.values(runs).some(run => ['uploading', 'prep', 'calibrating', 'recutting'].includes(run.phase))
  const hasPipelineStarted = requiredSides.some((side) => runs[side].phase !== 'idle' || Boolean(runs[side].error))
  const currentSideDone = currentRun.phase === 'done'
  const canStartCurrentSide = currentRun.phase === 'idle' || currentRun.phase === 'error'

  const runStatusLabel = (side: SingleSide) => {
    const phase = runs[side].phase
    if (runs[side].error) return t.exam.needsAttention
    if (phase === 'idle') return ''
    if (phase === 'done') return t.exam.completedSide
    if (phase === 'error') return t.exam.needsAttention
    return t.exam.inProgress
  }

  const setExtraPhotos = (files: FileList | null) => {
    if (busyRef.current || savingRef.current) return
    if (!files) return
    const { accepted, rejected } = filterImageFiles(Array.from(files), MAX_PHOTO_SIZE_BYTES)
    if (rejected.length > 0) {
      toast(
        lang === 'en'
          ? 'Some additional files were skipped. Use image files up to 25 MB each.'
          : 'ข้ามไฟล์เพิ่มเติมบางรายการ กรุณาใช้ไฟล์ภาพขนาดไม่เกิน 25 MB ต่อรูป',
        'err',
      )
    }
    if (accepted.length) setExtraFiles(previous => [...previous, ...accepted])
  }

  return (
    <div className={`page-stack exam-register-page ${activeReconstruction ? 'exam-register-page--result' : ''}`}>
      {originalExamId && <div className="alert alert-info">{lang === 'th' ? 'แก้ไขผลตรวจเดิม: ต้องประมวลผลและยืนยันอีกครั้ง ระบบจะเก็บผลเดิมไว้' : 'Revision: rebuild and reconfirm all selected sides. The original record will be retained.'}</div>}
      <div className="exam-page-heading">
        <button type="button" className="back-link back-link-btn" onClick={() => void handleBackClick()}>
          <ArrowLeft size={15} /> {t.exam.back}
        </button>
        <div className="exam-page-heading__copy">
          <span className="exam-eyebrow">{t.exam.registerEyebrow}</span>
          <h1>{t.exam.registerTitle}</h1>
          <p>{t.exam.registerSubtitle}</p>
          <p className="muted-sm" role="note">{computeEnabled
            ? (lang === 'th' ? 'ตั้งค่าระบบประมวลผลเพื่อการวิจัยแล้ว — ห้ามใช้ข้อมูลผู้ป่วยจริงหรือใช้ผลทางคลินิก' : 'Research compute configured — no real patient data or clinical use')
            : (lang === 'th' ? 'โหมดจำลอง — ห้ามใช้ข้อมูลผู้ป่วยจริงหรือใช้ผลทางคลินิก' : 'Simulation mode — no real patient data or clinical use')}</p>
        </div>
      </div>

      <div className="exam-patient-meta">
        <div className="exam-patient-id">
          <span>{t.exam.patientIdLabel}</span>
          <strong className="num-tabular">{displayPatient.id}</strong>
          <span>{displayPatient.name}</span>
        </div>
        <div className="exam-visit-number">
          <span>{t.exam.visitLabel}</span>
          <strong className="num-tabular">{visitNumber}</strong>
        </div>
      </div>

      <section className="exam-register-card">
        <ExamSideSelector requiredSides={requiredSides} onToggle={handleToggleSide} />
        <ExamPhotoSection
          requiredSides={requiredSides}
          filesBySide={{ left: leftFiles, right: rightFiles }}
          thumbnailsBySide={{ left: leftThumbs, right: rightThumbs }}
          statusForSide={runStatusLabel}
          onAppend={appendImageFiles}
          onReplace={replacePhotos}
        />
        <ExamClinicalNotes
          symptomSummary={symptomSummary}
          diagnosis={diagnosis}
          bloodTestNotes={bloodTestNotes}
          notes={notes}
          extraFiles={extraFiles}
          disabled={pipelineBusy || saving}
          onSymptomChange={setSymptomSummary}
          onDiagnosisChange={setDiagnosis}
          onBloodTestChange={setBloodTestNotes}
          onNotesChange={setNotes}
          onExtraPhotos={setExtraPhotos}
          onRemoveExtraPhoto={index => {
            if (!busyRef.current && !savingRef.current) setExtraFiles(previous => previous.filter((_, i) => i !== index))
          }}
        />

        {saveError && !activeReconstruction && <div className="alert alert-err">{saveError}</div>}

        <div className="exam-register-footer">
          <button
            type="button"
            className="btn btn-primary exam-start-button"
            disabled={!canStartCurrentSide || pipelineBusy || !requiredSides.includes(activeSide)}
            onClick={() => void handleStartPass1(activeSide, !computeEnabled)}
          >
            <Sparkles size={17} />
            <span>
              {pipelineBusy
                ? t.exam.processingLabel
                : currentSideDone
                  ? t.exam.completedSide
                  : computeEnabled ? t.exam.startExamBtn : (lang === 'th' ? 'เริ่มจำลอง (ข้อมูลสังเคราะห์)' : 'Start simulation (synthetic)')}
            </span>
          </button>
          <p>{t.exam.startExamHint}</p>
        </div>
      </section>

      {hasPipelineStarted && (
        <div className="exam-pipeline-workspace page-enter">
          {activeReconstruction && (
            <div className="fig-head exam-result-heading">
              <div><h1>{lang === 'th' ? 'ผลแบบจำลองขาสามมิติ' : '3D model result'}</h1><p className="result-identity"><strong>{displayPatient.name}</strong> · {displayPatient.id} · #{visitNumber} · {activeSide === 'left' ? t.exam.leftLegTab : t.exam.rightLegTab}</p></div>
            </div>
          )}
          <section className="card exam-stage-card">
            <div className="row-between exam-stage-technical-header">
              <div>
                <h3>{activeSide === 'left' ? t.exam.uploadTitleLeft : t.exam.uploadTitleRight}</h3>
                <p className="muted-sm">{t.exam.stageIntro}</p>
              </div>
              <label className="btn btn-ghost btn-sm file-btn">
                <Upload size={14} />
                <span>{t.exam.loadLocalMesh}</span>
                <input type="file" accept=".ply,.stl" disabled={computeEnabled || pipelineBusy || saving} hidden onChange={(event) => void handleLoadLocalMesh(event)} />
              </label>
            </div>

            {currentRun.error && <div className="alert alert-err">{currentRun.error}</div>}
            {currentRun.statusText && !currentRun.error && (
              <div className="alert alert-info row-between">
                <span>{currentRun.statusText}</span>
                {pipelineBusy && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => abortRef.current?.abort()}>
                    <XCircle size={14} /> {t.exam.cancelBtn}
                  </button>
                )}
              </div>
            )}
            {currentRun.phase === 'error' && (
              <button type="button" className="btn btn-primary" onClick={() => void handleStartPass1(activeSide, !computeEnabled)}>
                <Upload size={15} /> {t.exam.retryStage0}
              </button>
            )}
            {currentRun.phase === 'idle' && !computeEnabled && (
              <button type="button" className="btn btn-outline" onClick={() => void handleStartPass1(activeSide, true)}>
                <Sparkles size={15} /> {t.exam.demoBtn}
              </button>
            )}
          </section>

          {currentRun.phase === 'awaiting-framing' && currentRun.framing && currentRun.jobId && (
            <div ref={framingSectionRef} className="page-enter">
              <FramingReviewPanel
                jobId={currentRun.jobId}
                framing={currentRun.framing}
                busy={false}
                onContinue={(strict) => void handleRunCalibration(activeSide, strict)}
                onRetake={() => { if (!busyRef.current && !savingRef.current) updateRun(activeSide, emptySideState()) }}
              />
            </div>
          )}

          {activeReconstruction && (
            <section ref={viewerSectionRef} className="card page-enter exam-stage-card">
              <div className="row-between">
                <div>
                  <h3>{lang === 'th' ? 'ผลแบบจำลองขาสามมิติ' : '3D reconstruction result'}</h3>
                  <p className="muted-sm" role="note">{computeEnabled
                    ? (lang === 'th' ? 'ผลทดสอบเพื่อการวิจัย — ยังไม่ยืนยันทางคลินิก' : 'Research result — not clinically validated')
                    : (lang === 'th' ? 'ผลจำลองหรือโมเดลทดสอบ — ห้ามใช้ทางคลินิก' : 'Simulation or local test model — not for clinical use')}</p>
                  <p className="muted-xs num-tabular">
                    {t.examResult.fileLabel}: {activeReconstruction.name} • {t.exam.scaleLabel}:{' '}
                    {activeReconstruction.linearScaleCmPerUnit.toFixed(4)} cm/unit • {t.exam.methodLabel}: {activeReconstruction.method}
                  </p>
                </div>
                <span className={`status-badge ${activeReconstruction.confirmedCut ? 'badge-ok' : 'badge-warn'}`}>
                  {activeReconstruction.confirmedCut ? t.exam.confirmedBadge : t.exam.pendingCutBadge}
                </span>
              </div>

              <div className="result-layout exam-result-layout">
                <div className="result-viewer-col">
                  <Viewer3D
                    ref={viewerRef}
                    geometry={activeReconstruction.geometry}
                    asPoints={activeReconstruction.asPoints}
                    planes={currentRun.planes}
                    linearScaleCmPerUnit={activeReconstruction.linearScaleCmPerUnit}
                    onSlicesComputed={(slices) => updateRun(activeSide, { slices })}
                  />
                </div>

                <div className="exam-measurement-tools">
                  {currentRun.uncut && (
                    <details className="exam-cutting-details" open>
                      <summary>{lang === 'th' ? 'ปรับระนาบตัดและยืนยันผลการวัด' : 'Adjust cutting plane and confirm measurements'}</summary>
                      <CuttingPlaneControls
                        geometry={currentRun.uncut.geometry}
                        asPoints={currentRun.uncut.asPoints}
                        planes={currentRun.planes}
                        slices={currentRun.slices}
                        linearScaleCmPerUnit={currentRun.uncut.linearScaleCmPerUnit}
                        confirmedCut={Boolean(currentRun.finalResult)}
                        busy={currentRun.phase === 'recutting'}
                        onChangePlanes={(planes) => { if (!busyRef.current && !savingRef.current) updateRun(activeSide, { planes, finalResult: null, phase: 'awaiting-cut' }) }}
                        onConfirmRecut={() => void handleConfirmRecut(activeSide)}
                      />
                    </details>
                  )}
                  <div className="result-measurements-col">
                    <div className="metric-card">
                      <span className="muted-xs">{t.exam.circLabel}</span>
                      <div className="metric-big num-tabular">
                        {currentRun.slices[currentRun.slices.length - 1]?.circumferenceCm
                          ? `${currentRun.slices[currentRun.slices.length - 1].circumferenceCm} cm`
                          : activeReconstruction.circ
                            ? `${activeReconstruction.circ} cm`
                            : '—'}
                      </div>
                    </div>
                    <div className="metric-card">
                      <span className="muted-xs">{t.exam.confirmedVolLabel}</span>
                      <div className="metric-big num-tabular">
                        {currentRun.finalResult?.volume !== null && currentRun.finalResult?.volume !== undefined
                          ? `${currentRun.finalResult.volume.toFixed(1)} cm³`
                          : t.exam.awaitingCutText}
                      </div>
                      {currentRun.finalResult?.volume && (
                        <div className="muted-xs num-tabular">
                          ({(currentRun.finalResult.volume / 1000).toFixed(3)} {t.exam.liters})
                        </div>
                      )}
                    </div>
                    <div className="metric-card">
                      <span className="muted-xs">{lang === 'th' ? 'ข้อมูลอื่น ๆ' : 'Other information'}</span>
                      <p className="exam-result-notes">{notes.trim() || symptomSummary || '—'}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="result-actions-col exam-result-actions">
                {currentRun.finalResult && (
                  <div className="alert alert-ok row-center">
                    <CheckCircle2 size={16} />
                    <span>{activeSide === 'left' ? t.exam.confirmedSideLeft : t.exam.confirmedSideRight}</span>
                  </div>
                )}
                {saveError && <div className="alert alert-err">{saveError}</div>}
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  disabled={!canSave || saving}
                  onClick={() => void handleSaveExam()}
                >
                  <Save size={16} />
                  <span>{canSave ? t.exam.saveAllBtn : sideMode === 'both' ? t.exam.needBothSides : t.exam.needRecut}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  disabled={pipelineBusy || !requiredSides.includes(activeSide) || !isPhotoCountValid(activeSide === 'left' ? leftFiles.length : rightFiles.length, MIN_PHOTOS, MAX_PHOTOS)}
                  onClick={() => void handleStartPass1(activeSide, !computeEnabled)}
                >
                  <Sparkles size={16} />
                  <span>{lang === 'th' ? 'สร้างผลตรวจใหม่อีกครั้ง' : 'Recreate the result'}</span>
                </button>
                {currentRun.finalResult && (
                  <details className="exam-extra-actions">
                    <summary>{lang === 'th' ? 'ตัวเลือกเพิ่มเติม' : 'More options'}</summary>
                    <div className="exam-extra-actions__content">
                      <label className="btn btn-outline btn-full file-btn">
                        <Upload size={15} />
                        <span>{t.exam.loadLocalMesh}</span>
                        <input type="file" accept=".ply,.stl" disabled={computeEnabled || pipelineBusy || saving} hidden onChange={(event) => void handleLoadLocalMesh(event)} />
                      </label>
                      <p className="muted-xs">{lang === 'th' ? 'บันทึกผลตรวจก่อนสร้างรายงาน' : 'Save the confirmed examination before exporting a report.'}</p>
                    </div>
                  </details>
                )}
                <button type="button" className="btn btn-ghost btn-full" onClick={() => void handleBackClick()}>
                  <ArrowLeft size={16} />
                  <span>{lang === 'th' ? 'ยกเลิกผลตรวจและกลับหน้าหลัก' : 'Cancel result and return home'}</span>
                </button>
              </div>

            </section>
          )}
          <details className="exam-workflow-options" open>
            <summary>{lang === 'th' ? 'ตัวเลือกขั้นตอนการตรวจ' : 'Examination workflow options'}</summary>
            {sideMode === 'both' && (
              <div className="exam-pipeline-side-switch">
                <span>{t.exam.processSideLabel}</span>
                <LiquidSegmented<SingleSide>
                  ariaLabel={t.exam.processSideLabel}
                  value={activeSide}
                  onChange={(side) => { if (!busyRef.current && !savingRef.current) setActiveSide(side) }}
                  options={(['left', 'right'] as SingleSide[]).map((side) => ({
                    value: side,
                    label: (
                      <span className="row-center">
                        <span>{side === 'left' ? t.exam.leftLegTab : t.exam.rightLegTab}</span>
                        <span className={`mini-dot ${runs[side].finalResult ? 'dot-done' : 'dot-pending'}`} />
                        <span className="num-tabular" style={{ opacity: 0.85, fontSize: '0.78rem' }}>
                          {runs[side].finalResult?.volume ? `${runs[side].finalResult.volume} cm³` : t.exam.pending}
                        </span>
                      </span>
                    ),
                  }))}
                />
              </div>
            )}
            <div className="stepper">
              {t.exam.steps.map((label, index) => (
                <div
                  key={label}
                  className={`step-chip ${currentStep > index ? 'done' : currentStep === index ? 'active' : ''}`}
                >
                  {label}
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
    </div>
  )
}
