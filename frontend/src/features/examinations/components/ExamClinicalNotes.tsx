import { ImagePlus } from 'lucide-react'
import { useLanguage } from '../../../context/LanguageContext'
import SupportingPhotos from '../../../components/SupportingPhotos'

interface Props {
  symptomSummary: string
  diagnosis: string
  bloodTestNotes: string
  notes: string
  extraFiles: File[]
  disabled: boolean
  onSymptomChange: (value: string) => void
  onDiagnosisChange: (value: string) => void
  onBloodTestChange: (value: string) => void
  onNotesChange: (value: string) => void
  onExtraPhotos: (files: FileList | null) => void
  onRemoveExtraPhoto: (index: number) => void
}

export default function ExamClinicalNotes({ symptomSummary, diagnosis, bloodTestNotes, notes, extraFiles, disabled, onSymptomChange, onDiagnosisChange, onBloodTestChange, onNotesChange, onExtraPhotos, onRemoveExtraPhoto }: Props) {
  const { lang, t } = useLanguage()
  return (
    <section className="exam-form-section exam-additional-section" aria-labelledby="exam-additional-heading">
      <div className="exam-section-heading">
        <div>
          <span className="exam-section-kicker">03</span>
          <h2 id="exam-additional-heading">{t.exam.additionalDataTitle}</h2>
        </div>
      </div>
      <label className="exam-notes-field">
        <span>{lang === 'th' ? 'อาการโดยสังเขปของการตรวจครั้งนี้' : 'Examination symptom summary'}</span>
        <textarea rows={2} value={symptomSummary} disabled={disabled} onChange={event => onSymptomChange(event.target.value)} />
      </label>
      <label className="exam-notes-field">
        <span>{lang === 'th' ? 'การวินิจฉัยที่แพทย์บันทึก (ถ้ามี)' : 'Clinician-entered diagnosis (optional)'}</span>
        <textarea rows={3} value={diagnosis} disabled={disabled} onChange={event => onDiagnosisChange(event.target.value)} />
      </label>
      <label className="exam-notes-field">
        <span>{lang === 'th' ? 'ข้อมูลผลตรวจเลือดที่แพทย์บันทึก (ถ้ามี)' : 'Clinician-entered blood test notes (optional)'}</span>
        <textarea rows={3} value={bloodTestNotes} disabled={disabled} onChange={event => onBloodTestChange(event.target.value)} />
        <small className="muted-sm">{lang === 'th' ? 'ระบุผลตามต้นฉบับพร้อมหน่วยเมื่อมี ระบบไม่แปลผลทางการแพทย์' : 'Record the original results and units if available. No automatic medical interpretation.'}</small>
      </label>
      <label className="exam-notes-field">
        <span>{t.exam.notesLabel}</span>
        <textarea
          rows={4}
          value={notes}
          disabled={disabled}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder={t.exam.notesPlaceholder}
        />
      </label>
      <div className="exam-extra-photos">
        <div>
          <strong>{t.exam.extraPhotosLabel}</strong>
          <p>{t.exam.extraPhotosHint}</p>
        </div>
        <label className="exam-extra-photos__picker">
          <ImagePlus size={17} />
          <span>{t.exam.browsePhotos}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            multiple
            disabled={disabled}
            onChange={(event) => {
              onExtraPhotos(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
        </label>
        {extraFiles.length > 0 && <SupportingPhotos files={extraFiles} disabled={disabled} lang={lang} onRemove={onRemoveExtraPhoto} />}
      </div>
    </section>
  )
}
