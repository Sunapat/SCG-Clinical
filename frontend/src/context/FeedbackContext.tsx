import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, Check, Info, X, AlertTriangle } from 'lucide-react'
import { useLanguage } from './LanguageContext'

export type ToastKind = 'ok' | 'err' | 'info' | 'warn'

export interface ToastAction { label: string; run: () => Promise<void> }

interface ToastItem {
  id: number
  message: string
  kind: ToastKind
  action?: ToastAction
}

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void
}

interface FeedbackContextValue {
  toast: (message: string, kind?: ToastKind, action?: ToastAction) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
  setUnsavedGuard: (guard: (() => boolean) | null) => void
  confirmLeaveIfDirty: () => Promise<boolean>
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { t, lang } = useLanguage()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [modal, setModal] = useState<PendingConfirm | null>(null)
  const seqRef = useRef(1)
  const pendingRef = useRef<PendingConfirm | null>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const lastFocusRef = useRef<HTMLElement | null>(null)
  const unsavedGuardRef = useRef<(() => boolean) | null>(null)

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback(
    (message: string, kind: ToastKind = 'ok', action?: ToastAction) => {
      const id = seqRef.current++
      setToasts((prev) => [...prev.filter(item => item.message !== message || item.kind !== kind), { id, message, kind, action }])
      if (kind === 'ok' || kind === 'info') window.setTimeout(() => dismissToast(id), action ? 12000 : 4000)
    },
    [dismissToast],
  )

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      if (pendingRef.current) { resolve(false); return }
      const pending = { ...options, resolve }
      pendingRef.current = pending
      lastFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setModal(pending)
    })
  }, [])

  const setUnsavedGuard = useCallback((guard: (() => boolean) | null) => {
    unsavedGuardRef.current = guard
  }, [])

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    const isDirty = unsavedGuardRef.current?.() ?? false
    if (!isDirty) return true
    return confirm({
      title: lang === 'th' ? 'มีข้อมูลที่ยังไม่ได้บันทึก' : 'Unsaved changes',
      message: lang === 'th' ? 'ข้อมูลที่ยังไม่ได้บันทึกจะหายไปเมื่อออกจากหน้านี้' : 'Leaving this page will discard your unsaved work.',
      confirmLabel: t.exam.leaveAnyway,
      cancelLabel: t.exam.stayHere,
      destructive: true,
    })
  }, [confirm, lang, t.exam.leaveAnyway, t.exam.stayHere])

  const closeModal = useCallback((accepted: boolean) => {
    const pending = pendingRef.current
    if (!pending) return
    pendingRef.current = null
    setModal(null)
    if (!accepted) lastFocusRef.current?.focus()
    pending.resolve(accepted)
  }, [])

  useEffect(() => {
    if (!modal) return
    // Each confirmation, including a second unsaved-work warning, starts on Cancel.
    modalRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(false) }
      if (e.key === 'Tab') {
        const buttons = modalRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
        if (!buttons?.length) return
        const first = buttons[0], last = buttons[buttons.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal, closeModal])

  return (
    <FeedbackContext.Provider value={{ toast, confirm, setUnsavedGuard, confirmLeaveIfDirty }}>
      {children}

      <div className="toast-island-stack" aria-label={lang === 'th' ? 'การแจ้งเตือน' : 'Notifications'}>
        {toasts.map((item) => (
          <div key={item.id} className={`toast-island toast-${item.kind}`}>
            {item.kind === 'ok' && <Check size={28} className="toast-icon" />}
            {item.kind === 'err' && <AlertCircle size={26} className="toast-icon" />}
            {item.kind === 'info' && <Info size={26} className="toast-icon" />}
            {item.kind === 'warn' && <AlertTriangle size={26} className="toast-icon" />}
            <span className="toast-text" role={item.kind === 'err' || item.kind === 'warn' ? 'alert' : 'status'}>{item.message}</span>
            {item.action && <button type="button" className="toast-action" onClick={() => { dismissToast(item.id); void item.action?.run().catch(() => toast(lang === 'th' ? 'ดำเนินการไม่สำเร็จ' : 'Action failed', 'err')) }}>{item.action.label}</button>}
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(item.id)}
              aria-label={lang === 'th' ? 'ปิดการแจ้งเตือน' : 'Close notification'}
            >
              <X size={18} />
            </button>
          </div>
        ))}
      </div>

      {modal && (
        <div
          className="glass-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="glass-modal-title"
          aria-describedby="glass-modal-message"
          onClick={() => closeModal(false)}
        >
          <div ref={modalRef} className="glass-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 id="glass-modal-title" className="glass-modal-title">
              {modal.title}
            </h3>
            <p id="glass-modal-message" className="glass-modal-msg">{modal.message}</p>
            <div className="glass-modal-actions">
              <button type="button" className="btn btn-ghost btn-full" autoFocus onClick={() => closeModal(false)}>
                {modal.cancelLabel ?? t.common.cancel}
              </button>
              <button
                type="button"
                className={`btn btn-full ${modal.destructive ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => closeModal(true)}
              >
                {modal.confirmLabel ?? t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  )
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider')
  return ctx
}
