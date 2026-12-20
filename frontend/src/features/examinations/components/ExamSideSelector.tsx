import { CheckCircle2 } from 'lucide-react'
import { useLanguage } from '../../../context/LanguageContext'
import type { SingleSide } from '../../../types'

interface Props {
  requiredSides: SingleSide[]
  onToggle: (side: SingleSide) => void
}

export default function ExamSideSelector({ requiredSides, onToggle }: Props) {
  const { t } = useLanguage()
  const sides = ['left', 'right'] as const
  return (
    <section className="exam-form-section" aria-labelledby="exam-side-heading">
      <div className="exam-section-heading">
        <div>
          <span className="exam-section-kicker">01</span>
          <h2 id="exam-side-heading">{t.exam.sideLabel}</h2>
          <p>{t.exam.sideSelectionHint}</p>
        </div>
      </div>
      <div className="exam-side-options">
        {sides.map(side => (
          <label key={side} className={`exam-side-option ${requiredSides.includes(side) ? 'is-selected' : ''}`}>
            <input type="checkbox" checked={requiredSides.includes(side)} onChange={() => onToggle(side)} />
            <span className="exam-checkbox-mark" aria-hidden="true"><CheckCircle2 size={15} /></span>
            <span>{side === 'left' ? t.exam.leftLegTab : t.exam.rightLegTab}</span>
          </label>
        ))}
      </div>
    </section>
  )
}
