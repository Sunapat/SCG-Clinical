import { useLanguage } from '../../../context/LanguageContext'
import LegPhotoUploadCard from '../../../components/LegPhotoUploadCard'
import type { SingleSide } from '../../../types'

interface Props {
  requiredSides: SingleSide[]
  filesBySide: Record<SingleSide, File[]>
  thumbnailsBySide: Record<SingleSide, string[]>
  statusForSide: (side: SingleSide) => string
  onAppend: (side: SingleSide, files: File[]) => void
  onReplace: (side: SingleSide, files: File[]) => void
}

export default function ExamPhotoSection({ requiredSides, filesBySide, thumbnailsBySide, statusForSide, onAppend, onReplace }: Props) {
  const { t } = useLanguage()
  const sides = ['left', 'right'] as const
  return (
    <section className="exam-form-section" aria-labelledby="exam-photos-heading">
      <div className="exam-section-heading">
        <div>
          <span className="exam-section-kicker">02</span>
          <h2 id="exam-photos-heading">{t.exam.photoSectionTitle}</h2>
          <p>{t.exam.uploadDesc}</p>
        </div>
      </div>
      <div className="exam-upload-stack">
        {sides.filter(side => requiredSides.includes(side)).map(side => (
          <LegPhotoUploadCard
            key={side}
            side={side}
            title={side === 'left' ? t.exam.uploadTitleLeft : t.exam.uploadTitleRight}
            description={side === 'left' ? t.exam.leftUploadHint : t.exam.rightUploadHint}
            dropzoneLabel={t.exam.photoUploadLabel}
            dropzoneActiveLabel={t.exam.dropzoneActive}
            selectedLabel={t.exam.selectedPrefix}
            clearLabel={t.exam.clearPhotos}
            removePhotoLabel={t.exam.removePhotoLabel}
            browseLabel={t.exam.browsePhotos}
            requiredRangeLabel={t.exam.requiredRangeLabel}
            files={filesBySide[side]}
            thumbnails={thumbnailsBySide[side]}
            pipelineStatus={statusForSide(side)}
            onFilesSelected={incoming => onAppend(side, incoming)}
            onRemove={index => onReplace(side, filesBySide[side].filter((_, i) => i !== index))}
            onClear={() => onReplace(side, [])}
          />
        ))}
      </div>
    </section>
  )
}
