import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useFeedback } from '../../context/FeedbackContext'
import { useLanguage } from '../../context/LanguageContext'
export default function BackButton({ to, label, historyBack = false }: { to: string; label?: string; historyBack?: boolean }) {
  const navigate = useNavigate()
  const { confirmLeaveIfDirty } = useFeedback()
  const { lang } = useLanguage()
  return <button type="button" className="btn workspace-back" onClick={async () => { if (await confirmLeaveIfDirty()) { if (historyBack) navigate(-1); else navigate(to) } }}><ChevronLeft size={20} aria-hidden="true" />{label ?? (lang === 'th' ? 'ย้อนกลับ' : 'Back')}</button>
}
