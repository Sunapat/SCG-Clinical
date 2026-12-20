import { useMemo, useState, type CSSProperties } from 'react'
import { AlertTriangle, Check, Play, RotateCcw, X } from 'lucide-react'
import type { FramingReport } from '../types'
import { computeEnabled, getPrepImageUrl } from '../services/computeClient'
import { framingAccepted } from '../lib/clinicalValidation'
import { useLanguage } from '../context/LanguageContext'
import LiquidSegmented from './LiquidSegmented'

interface FramingReviewPanelProps {
  jobId: string
  framing: FramingReport
  busy: boolean
  onContinue: (strict: boolean) => void
  onRetake: () => void
}

type FrameFilter = 'all' | 'issues'

export default function FramingReviewPanel({
  jobId,
  framing,
  busy,
  onContinue,
  onRetake,
}: FramingReviewPanelProps) {
  const { t } = useLanguage()
  const [filter, setFilter] = useState<FrameFilter>('all')

  const usable = framingAccepted(framing)
  const frames = framing.frames ?? []
  const warningsCount = framing.warnings ?? 0
  const rejectedCount = framing.rejected ?? 0
  const issueCount = warningsCount + rejectedCount

  const visibleFrames = useMemo(() => {
    if (filter === 'issues') {
      return frames.filter((fr) => fr.verdict !== 'PASS')
    }
    return frames
  }, [frames, filter])

  return (
    <div className="card framing-card">
      <div className="row-between">
        <div>
          <h3>{t.framing.title}</h3>
          <p className="muted-sm">{t.framing.desc}</p>
        </div>
        <span className={`status-badge ${usable ? 'badge-ok' : 'badge-warn'}`}>
          {usable ? t.framing.usable : t.framing.notUsable}
        </span>
      </div>

      {/* Unified Minimal Glass Summary Bar */}
      <div className="framing-summary-bar" role="group" aria-label={t.framing.title}>
        <div className="framing-stat">
          <div className="framing-stat-label">
            <span className="stat-dot stat-dot-neutral" />
            <span>{t.framing.submitted}</span>
          </div>
          <div className="framing-stat-num num-tabular">{framing.submitted}</div>
        </div>

        <div className="framing-stat">
          <div className="framing-stat-label">
            <span className="stat-dot stat-dot-good" />
            <span>{t.framing.accepted}</span>
          </div>
          <div className="framing-stat-num num-tabular">{framing.accepted}</div>
        </div>

        <div className="framing-stat">
          <div className="framing-stat-label">
            <span className="stat-dot stat-dot-warn" />
            <span>{t.framing.warnings}</span>
          </div>
          <div className={`framing-stat-num num-tabular ${warningsCount > 0 ? 'num-warn' : ''}`}>
            {warningsCount}
          </div>
        </div>

        <div className="framing-stat">
          <div className="framing-stat-label">
            <span className="stat-dot stat-dot-bad" />
            <span>{t.framing.rejected}</span>
          </div>
          <div className={`framing-stat-num num-tabular ${rejectedCount > 0 ? 'num-bad' : ''}`}>
            {rejectedCount}
          </div>
        </div>
      </div>

      {/* Optional Mini Filter Capsule when warnings or rejected frames exist */}
      {frames.length > 0 && issueCount > 0 && (
        <div className="row-between">
          <LiquidSegmented<FrameFilter>
            size="sm"
            ariaLabel="Filter frames"
            value={filter}
            onChange={setFilter}
            options={[
              {
                value: 'all',
                label: (
                  <span className="num-tabular">
                    {t.framing.filterAll} ({frames.length})
                  </span>
                ),
              },
              {
                value: 'issues',
                label: (
                  <span className="num-tabular">
                    {t.framing.filterIssues} ({issueCount})
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Option A: Minimal 3-Column Glass Grid (Symmetric for 6, 9, 12 photos) */}
      {visibleFrames.length > 0 && (
        <div className="framing-grid">
          {visibleFrames.map((fr, idx) => {
            const imgUrl = computeEnabled && fr.overlay ? getPrepImageUrl(jobId, fr.overlay) : ''
            const verdictLower = fr.verdict.toLowerCase()
            const isPass = fr.verdict === 'PASS'
            const indexLabel = String(fr.index).padStart(2, '0')

            return (
              <div
                key={fr.index}
                className={`frame-item frame-${verdictLower} stagger-item`}
                style={{ '--stagger': idx } as CSSProperties}
                title={fr.reason ?? fr.filename}
              >
                <div className="frame-head">
                  <div className="frame-title-group">
                    <span className="frame-idx num-tabular">{indexLabel}</span>
                    <span className="frame-filename">{fr.filename}</span>
                  </div>
                  <span className={`frame-status-circle status-${verdictLower}`} aria-label={fr.verdict}>
                    {fr.verdict === 'PASS' && <Check size={13} strokeWidth={2.6} />}
                    {fr.verdict === 'WARNING' && <AlertTriangle size={13} strokeWidth={2.4} />}
                    {fr.verdict === 'REJECTED' && <X size={13} strokeWidth={2.6} />}
                  </span>
                </div>

                {imgUrl && <img src={imgUrl} alt={fr.filename} className="frame-overlay-img" />}

                <div className={`frame-reason ${isPass ? 'frame-reason-calm' : 'frame-reason-alert'}`}>
                  {isPass ? t.framing.passCompact : fr.reason || fr.verdict}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="row-wrap">
        {usable ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => onContinue(true)}
          >
            <Play size={16} />
            <span>{t.framing.btnProceed}</span>
          </button>
        ) : null}

        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onRetake}>
          <RotateCcw size={16} />
          <span>{t.framing.btnRetake}</span>
        </button>
      </div>
    </div>
  )
}
