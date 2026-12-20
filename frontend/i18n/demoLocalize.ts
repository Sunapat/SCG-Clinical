// Interface labels are translated elsewhere. Stored identities and clinical text must never be replaced by ID-based translations.
import type { AuditLog, ExamRecord, Patient, User } from '../types'
import type { Lang } from './translations'
export function localizeUser(user: User, _lang: Lang): User { return user }
export function localizePatient(patient: Patient, _lang: Lang): Patient { return patient }
export function localizeExam(exam: ExamRecord, _lang: Lang): ExamRecord { return exam }
export function localizeAuditLog(log: AuditLog, _lang: Lang): AuditLog { return log }
