import type { ExamRecord, Patient, User } from '../../types'
import { latestExams } from '../examinations/revisionHistory'
import { canAccessPatient, isArchived } from '../patients/patientPolicy'
export { localDay } from '../../lib/calendarDay'
export function doctorMetrics(user: User, patients: Patient[], exams: ExamRecord[], today: string) {
  const active = patients.filter(p=>!isArchived(p)&&canAccessPatient(user,p)&&user.role==='doctor')
  const visits = active.map(p=>latestExams(exams,p.id))
  return { assigned:active.length, today:visits.flat().filter(e=>e.date===today).length, completed:visits.flat().length, noExams:visits.filter(v=>v.length===0).length }
}
export function adminMetrics(user: User, patients: Patient[], doctors: User[]) {
  if(user.role!=='admin') throw new Error('Access denied')
  const active=patients.filter(p=>!isArchived(p))
  return { active:active.length, unassigned:active.filter(p=>!p.doctor).length, doctors:doctors.filter(u=>u.role==='doctor').length, archived:patients.filter(isArchived).length }
}
