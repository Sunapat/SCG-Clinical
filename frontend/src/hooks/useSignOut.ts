import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useFeedback } from '../context/FeedbackContext'
import { useLanguage } from '../context/LanguageContext'
import { confirmSignOut } from '../lib/signOutFlow'

/** Shared by the sidebar and the authenticated password-reset screen. */
export function useSignOut() {
  const { logout } = useAuth()
  const { confirm, confirmLeaveIfDirty } = useFeedback()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const pending = useRef(false)

  return async () => {
    if (pending.current) return
    pending.current = true
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    try {
      const accepted = await confirmSignOut(
        () => confirm({
          title: t.nav.logoutConfirmTitle,
          message: t.nav.logoutConfirmDesc,
          confirmLabel: t.nav.logout,
          cancelLabel: t.common.cancel,
        }),
        confirmLeaveIfDirty,
        () => {
          logout()
          navigate('/login', { replace: true })
        },
      )
      if (!accepted && trigger?.isConnected) trigger.focus()
    } finally {
      pending.current = false
    }
  }
}
