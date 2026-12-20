import type { Patient, User } from '../../types'

export type PatientFilter = 'active' | 'archived' | 'all'
export const isArchived = (patient: Patient): boolean => Boolean(patient.archivedAt)

// UI/demo policy only; enforce independently on the future server.
export function canAccessPatient(user: User, patient: Patient): boolean {
  return user.role === 'admin' || (!isArchived(patient) && patient.doctor === user.username)
}

export function matchesPatientFilter(user: User, patient: Patient, filter: PatientFilter): boolean {
  if (!canAccessPatient(user, patient)) return false
  if (user.role !== 'admin') return !isArchived(patient) && filter !== 'archived'
  return filter === 'all' || (filter === 'archived' ? isArchived(patient) : !isArchived(patient))
}

export function setArchiveState(user: User, patient: Patient, archived: boolean, now: string): Patient {
  if (user.role !== 'admin') throw new Error('Access denied / ไม่มีสิทธิ์')
  if (archived === isArchived(patient)) return patient
  const { archivedAt: _at, archivedBy: _by, ...active } = patient
  return archived ? { ...active, archivedAt: now, archivedBy: user.username } : active
}
