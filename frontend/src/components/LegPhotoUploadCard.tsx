import { useRef, useState, type DragEvent } from 'react'
import { CheckCircle2, ImagePlus, Trash2, UploadCloud, X } from 'lucide-react'
import { MAX_PHOTOS, MIN_PHOTOS } from '../services/computeClient'
import type { SingleSide } from '../types'

interface LegPhotoUploadCardProps {
  side: SingleSide
  title: string
  description: string
  dropzoneLabel: string
  dropzoneActiveLabel: string
  selectedLabel: string
  clearLabel: string
  removePhotoLabel: string
  browseLabel: string
  requiredRangeLabel: string
  files: File[]
  thumbnails: string[]
  pipelineStatus?: string
  onFilesSelected: (files: File[]) => void
  onRemove: (index: number) => void
  onClear: () => void
}

export default function LegPhotoUploadCard({
  side,
  title,
  description,
  dropzoneLabel,
  dropzoneActiveLabel,
  selectedLabel,
  clearLabel,
  removePhotoLabel,
  browseLabel,
  requiredRangeLabel,
  files,
  thumbnails,
  pipelineStatus,
  onFilesSelected,
  onRemove,
  onClear,
}: LegPhotoUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const ready = files.length >= MIN_PHOTOS && files.length <= MAX_PHOTOS
  const sideId = `leg-photo-${side}`

  const acceptFiles = (incoming: FileList | File[]) => {
    onFilesSelected(Array.from(incoming))
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    if (event.dataTransfer.files.length > 0) acceptFiles(event.dataTransfer.files)
  }

  return (
    <section className="exam-leg-upload" aria-labelledby={`${sideId}-title`}>
      <div className="exam-leg-upload__header">
        <div className="exam-leg-upload__heading">
          <div>
            <h3 id={`${sideId}-title`}>{title}</h3>
            <p>{description}</p>
          </div>
        </div>
        <div className="exam-leg-upload__meta">
          {pipelineStatus ? <span className="exam-pipeline-chip">{pipelineStatus}</span> : null}
          <span className={`exam-count-chip ${ready ? 'is-ready' : files.length > 0 ? 'is-pending' : ''}`}>
            {ready ? <CheckCircle2 size={14} /> : null}
            <span>{files.length} / {MIN_PHOTOS}–{MAX_PHOTOS}</span>
          </span>
        </div>
      </div>

      <div
        className={`exam-upload-zone ${dragOver ? 'is-dragover' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false)
        }}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={sideId}
          className="visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          multiple
          onChange={(event) => {
            if (event.currentTarget.files) acceptFiles(event.currentTarget.files)
            event.currentTarget.value = ''
          }}
        />
        <div className="exam-upload-zone__copy">
          <strong>{dragOver ? dropzoneActiveLabel : dropzoneLabel}</strong>
          <span>{requiredRangeLabel}</span>
        </div>
        <div className="exam-upload-placeholders" aria-hidden="true">
          {files.length === 0 ? (
            <>
              <span><ImagePlus size={25} /></span>
              <span><ImagePlus size={25} /></span>
            </>
          ) : (
            <span className="exam-upload-placeholders__selected"><CheckCircle2 size={18} /> {files.length} {selectedLabel}</span>
          )}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => inputRef.current?.click()}>
          <UploadCloud size={15} />
          <span>{browseLabel}</span>
        </button>
      </div>

      {files.length > 0 ? (
        <div className="exam-photo-preview">
          <div className="exam-photo-preview__topline">
            <span className="muted-xs">{selectedLabel} {files.length} / {MAX_PHOTOS}</span>
            <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onClear}>
              <Trash2 size={13} /> {clearLabel}
            </button>
          </div>
          <div className="exam-photo-preview__grid">
            {thumbnails.map((url, index) => (
              <div className="exam-photo-thumb" key={`${side}-${url}`}>
                <img src={url} alt={`${title} ${index + 1}`} />
                <span>{index + 1}</span>
                <button type="button" onClick={() => onRemove(index)} aria-label={`${removePhotoLabel} ${index + 1}`}>
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
