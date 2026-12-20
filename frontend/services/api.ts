import { localDay } from '../lib/calendarDay'
import { measurementReady, isValidBirthDate } from '../lib/clinicalValidation'
/**
 * API Adapter Layer
 * - Default mode: LocalStorage-backed synthetic clinical database for instant Demo / GitHub Pages preview.
 * - VITE_API_URL is reserved for future integration; it does not activate REST calls.
 *
 * SECURITY NOTE: Role-based filtering inside MockLocalStorageAdapter exists purely for UI demo.
 * Production deployments MUST enforce JWT verification and RBAC/IDOR checks server-side.
 */
import type { AuditLog, ExamRecord, Patient, Role, User } from '../types'

import { SEED_DB, type DemoDatabase, type StoredAccount } from './demo/databaseSeed'
import { canAccessPatient, isArchived, matchesPatientFilter, setArchiveState, type PatientFilter } from '../features/patients/patientPolicy'
import { latestExams, examRevisions } from '../features/examinations/revisionHistory'

const STORAGE_KEY = 'leg_swelling_monitor_demo_db_v2'
export const API_URL: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

function isEnLocale(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en'
}


function loadDb(): DemoDatabase {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === null) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DB))
    return structuredClone(SEED_DB)
  }
  const parsed = JSON.parse(raw) as DemoDatabase
  if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.patients) || !Array.isArray(parsed.exams) || !Array.isArray(parsed.auditLogs)) throw new Error('Browser database invalid. Do not overwrite existing data. / ฐานข้อมูลทดสอบไม่ถูกต้อง')
  return parsed
}

function saveDb(db: DemoDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    throw new Error(isEnLocale() ? 'Unable to save to browser storage. No changes were confirmed.' : 'ไม่สามารถบันทึกข้อมูลในเบราว์เซอร์ได้ กรุณาลองอีกครั้ง')
  }
}

function appendLog(
  db: DemoDatabase,
  actor: string,
  action: AuditLog['action'],
  target: string,
  detail: string,
): void {
  const now = new Date()
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes(),
  ).padStart(2, '0')}`
  db.auditLogs.unshift({
    id: `LOG-${crypto.randomUUID()}`,
    timestamp: stamp,
    actor,
    action,
    target,
    detail,
  })
}

const stripPassword = ({ password: _p, ...u }: StoredAccount): User => u

export function resetDemoDatabase(): void {
  localStorage.removeItem(STORAGE_KEY)
  saveDb(structuredClone(SEED_DB))
}

export async function login(usernameOrEmail: string, password: string): Promise<User> {
  const db = loadDb()
  const q = usernameOrEmail.trim().toLowerCase()
  const match = db.users.find(
    (u) => (u.username.toLowerCase() === q || u.email.toLowerCase() === q) && u.password === password,
  )
  if (!match) {
    throw new Error(
      isEnLocale()
        ? 'Invalid username, email, or password'
        : 'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',
    )
  }
  return stripPassword(match)
}

export async function listDoctors(): Promise<User[]> {
  const db = loadDb()
  return db.users.filter((u) => u.role === 'doctor').map(stripPassword)
}

export async function listUsers(): Promise<User[]> {
  const db = loadDb()
  return db.users.map(stripPassword)
}

export async function createUser(
  actor: User,
  payload: { username: string; email: string; password: string; name: string; role: Role },
): Promise<User> {
  const db = loadDb()
  if (db.users.some((u) => u.username.toLowerCase() === payload.username.toLowerCase())) {
    throw new Error(isEnLocale() ? 'This username already exists' : 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว')
  }
  const nextId = `U${String(db.users.length + 1).padStart(3, '0')}`
  const created: StoredAccount = {
    id: nextId,
    username: payload.username.trim(),
    email: payload.email.trim(),
    password: payload.password,
    name: payload.name.trim(),
    role: payload.role,
    department:
      payload.role === 'doctor'
        ? isEnLocale()
          ? 'Internal Medicine Clinic'
          : 'คลินิกอายุรกรรม'
        : isEnLocale()
          ? 'Administration'
          : 'ผู้ดูแลระบบ',
  }
  db.users.push(created)
  appendLog(
    db,
    actor.username,
    'CREATE_USER',
    created.username,
    isEnLocale()
      ? `Added user account ${created.name} (${created.role})`
      : `เพิ่มบัญชีผู้ใช้ ${created.name} (${created.role})`,
  )
  saveDb(db)
  return stripPassword(created)
}

export async function registerDoctor(payload: { name?: string; email: string; password: string }): Promise<User> {
  const db = loadDb()
  const email = payload.email.trim().toLowerCase()
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error(isEnLocale() ? 'This email is already registered' : 'อีเมลนี้ลงทะเบียนไว้แล้ว')
  }
  const base = email.split('@')[0].replace(/[^a-z0-9._-]/g, '') || 'user'
  let username = base
  for (let n = 2; db.users.some((u) => u.username.toLowerCase() === username); n++) username = `${base}${n}`
  const created: StoredAccount = {
    id: `U${String(db.users.length + 1).padStart(3, '0')}`,
    username,
    email,
    password: payload.password,
    name: payload.name?.trim() || base,
    role: 'doctor', // self-registration never grants admin
    department: isEnLocale() ? 'Internal Medicine Clinic' : 'คลินิกอายุรกรรม',
  }
  db.users.push(created)
  appendLog(db, created.username, 'CREATE_USER', created.username, isEnLocale() ? `Self-registered ${created.name}` : `ลงทะเบียนด้วยตนเอง ${created.name}`)
  saveDb(db)
  return stripPassword(created)
}

export async function resetPasswordByEmail(email: string, newPassword: string): Promise<void> {
  const db = loadDb()
  const acct = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
  if (!acct) throw new Error(isEnLocale() ? 'No account uses this email' : 'ไม่พบบัญชีที่ใช้อีเมลนี้')
  acct.password = newPassword
  saveDb(db)
}

export async function deleteUser(actor: User, userId: string): Promise<void> {
  const db = loadDb()
  const target = db.users.find((u) => u.id === userId)
  if (!target) return
  if (target.id === actor.id) {
    throw new Error(
      isEnLocale()
        ? 'You cannot delete your own active account'
        : 'ไม่สามารถลบบัญชีของตัวเองที่กำลังใช้งานอยู่ได้',
    )
  }
  db.users = db.users.filter((u) => u.id !== userId)
  appendLog(
    db,
    actor.username,
    'DELETE_USER',
    target.username,
    isEnLocale() ? `Deleted user account ${target.name}` : `ลบบัญชีผู้ใช้ ${target.name}`,
  )
  saveDb(db)
}

export async function updateUserProfile(
  userId: string,
  updates: Partial<Pick<User, 'name' | 'email' | 'address' | 'notes' | 'department'>>,
): Promise<User> {
  const db = loadDb()
  const target = db.users.find((u) => u.id === userId)
  if (!target) throw new Error(isEnLocale() ? 'Account not found' : 'ไม่พบข้อมูลบัญชีผู้ใช้')
  Object.assign(target, updates)
  saveDb(db)
  return stripPassword(target)
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const db = loadDb()
  const target = db.users.find((u) => u.id === userId)
  if (!target) throw new Error(isEnLocale() ? 'Account not found' : 'ไม่พบข้อมูลบัญชีผู้ใช้')
  if (target.password !== currentPassword) {
    throw new Error(isEnLocale() ? 'Current password is incorrect' : 'รหัสผ่านเดิมไม่ถูกต้อง')
  }
  if (newPassword.length < 6) {
    throw new Error(
      isEnLocale()
        ? 'New password must be at least 6 characters'
        : 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร',
    )
  }
  target.password = newPassword
  saveDb(db)
}

export async function listPatients(user: User, query = '', filter: PatientFilter = 'active'): Promise<Patient[]> {
  const db = loadDb()
  const q = query.trim().toLowerCase()
  return db.patients
    .filter((p) => matchesPatientFilter(user, p, filter))
    .filter((p) => {
      if (!q) return true
      return [p.id, p.name, p.symptom, p.doctor ?? '', p.registeredAt, p.medicalHistory]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
}

export async function getPatientById(user: User, patientId: string): Promise<Patient | null> {
  const db = loadDb()
  const p = db.patients.find((x) => x.id === patientId)
  if (!p) return null
  if (!canAccessPatient(user, p)) {
    throw new Error(
      isEnLocale()
        ? 'You do not have permission to access this patient record (RBAC 403)'
        : 'คุณไม่มีสิทธิ์เข้าถึงข้อมูลผู้ป่วยรายนี้ (RBAC 403)',
    )
  }
  return p
}

export async function createPatient(
  actor: User,
  payload: Omit<Patient, 'id' | 'name' | 'registeredAt' | 'archivedAt' | 'archivedBy'>,
): Promise<Patient> {
  const db = loadDb()
  if (actor.role !== 'admin') throw new Error('Access denied / ไม่มีสิทธิ์')
  if (!isValidBirthDate(payload.dob)) throw new Error('Invalid birth date / วันเกิดไม่ถูกต้อง')
  const maxNum = db.patients.reduce((acc, p) => {
    const n = Number.parseInt(p.id.replace(/\D/g, ''), 10)
    return Number.isFinite(n) ? Math.max(acc, n) : acc
  }, 0)
  const id = `P${String(maxNum + 1).padStart(3, '0')}`
  const en = isEnLocale()
  const prefix = en ? (payload.gender === 'male' ? 'Mr. ' : 'Ms. ') : payload.gender === 'male' ? 'นาย' : 'นาง/น.ส.'
  const patient: Patient = {
    ...payload,
    id,
    name: `${prefix}${payload.firstName.trim()} ${payload.lastName.trim()}`,
    registeredAt: localDay(),
  }
  db.patients.unshift(patient)
  appendLog(
    db,
    actor.username,
    'CREATE_PATIENT',
    id,
    en
      ? `Registered patient ${patient.name} (Doctor: ${patient.doctor ?? 'Unassigned'})`
      : `ลงทะเบียนผู้ป่วย ${patient.name} (แพทย์ผู้รับผิดชอบ: ${patient.doctor ?? 'ยังไม่ระบุ'})`,
  )
  saveDb(db)
  return patient
}

export async function updatePatient(
  actor: User,
  patientId: string,
  updates: Partial<Pick<Patient, 'firstName' | 'lastName' | 'dob' | 'gender' | 'phone' | 'medicalHistory' | 'symptom' | 'doctor'>>,
): Promise<Patient> {
  const db = loadDb()
  const target = db.patients.find((p) => p.id === patientId)
  if (!target) throw new Error(isEnLocale() ? 'Patient not found' : 'ไม่พบข้อมูลผู้ป่วย')
  if (isArchived(target)) throw new Error('Restore this patient before editing / กรุณากู้คืนผู้ป่วยก่อนแก้ไข')
  if (actor.role !== 'admin' && (target.doctor !== actor.username || updates.doctor !== undefined)) throw new Error('Access denied / ไม่มีสิทธิ์')
  if (updates.dob !== undefined && !isValidBirthDate(updates.dob)) throw new Error('Invalid birth date / วันเกิดไม่ถูกต้อง')
  const prevDoctor = target.doctor
  const identityChanged = (updates.firstName !== undefined && updates.firstName.trim() !== target.firstName.trim()) ||
    (updates.lastName !== undefined && updates.lastName.trim() !== target.lastName.trim()) ||
    (updates.gender !== undefined && updates.gender !== target.gender)
  Object.assign(target, updates)
  const en = isEnLocale()
  if (identityChanged) {
    const prefix = en ? (target.gender === 'male' ? 'Mr. ' : 'Ms. ') : target.gender === 'male' ? 'นาย' : 'นาง/น.ส.'
    target.name = `${prefix}${target.firstName.trim()} ${target.lastName.trim()}`
  }
  const action: AuditLog['action'] =
    updates.doctor !== undefined && updates.doctor !== prevDoctor
      ? 'REASSIGN_DOCTOR'
      : 'UPDATE_PATIENT'
  const detail =
    action === 'REASSIGN_DOCTOR'
      ? en
        ? `Reassigned physician from ${prevDoctor ?? 'None'} to ${target.doctor ?? 'None'}`
        : `เปลี่ยนแพทย์ผู้รับผิดชอบจาก ${prevDoctor ?? 'ไม่มี'} เป็น ${target.doctor ?? 'ไม่มี'}`
      : en
        ? `Updated patient profile for ${target.name}`
        : `แก้ไขข้อมูลทั่วไปของผู้ป่วย ${target.name}`
  appendLog(db, actor.username, action, patientId, detail)
  saveDb(db)
  return target
}

export async function archivePatient(actor: User, patientId: string, archived: boolean): Promise<Patient> {
  const db = loadDb()
  if (actor.role !== 'admin') throw new Error('Access denied / ไม่มีสิทธิ์')
  const index = db.patients.findIndex(p => p.id === patientId)
  if (index < 0) throw new Error('Patient not found / ไม่พบข้อมูลผู้ป่วย')
  const target = db.patients[index]
  const next = setArchiveState(actor, target, archived, new Date().toISOString())
  if (next === target) return target
  db.patients[index] = next
  appendLog(db, actor.username, archived ? 'ARCHIVE_PATIENT' : 'RESTORE_PATIENT', patientId,
    archived ? 'Patient archived; examinations retained / เก็บผู้ป่วยเข้าคลังโดยคงประวัติการตรวจ' : 'Patient restored / กู้คืนผู้ป่วย')
  saveDb(db)
  return next
}

function requireExamAccess(db: DemoDatabase, actor: User, patientId: string): void {
  const patient = db.patients.find(p => p.id === patientId)
  if (actor.role !== 'doctor' || !patient || !canAccessPatient(actor, patient)) throw new Error('Access denied / ไม่มีสิทธิ์')
}

export async function listPatientExams(actor: User, patientId: string): Promise<ExamRecord[]> {
  const db = loadDb()
  requireExamAccess(db, actor, patientId)
  return latestExams(db.exams, patientId)
}

export async function getExamById(actor: User, patientId: string, examId: string): Promise<ExamRecord | null> {
  const db = loadDb()
  requireExamAccess(db, actor, patientId)
  return db.exams.find(e => e.patientId === patientId && e.id === examId) ?? null
}

export async function listExamRevisions(actor: User, patientId: string, examId: string): Promise<ExamRecord[]> {
  const db = loadDb()
  requireExamAccess(db, actor, patientId)
  return examRevisions(db.exams, patientId, examId)
}

export async function saveExamRecord(
  actor: User,
  payload: Omit<ExamRecord, 'id' | 'visitNumber' | 'date' | 'createdBy' | 'revision'>,
  examId: string,
): Promise<ExamRecord> {
  const db = loadDb()
  const patient = db.patients.find(p => p.id === payload.patientId)
  if (actor.role !== 'doctor' || !patient || !canAccessPatient(actor, patient)) throw new Error('Access denied / ไม่มีสิทธิ์')
  if ((payload.side !== 'right' && !measurementReady(payload.left, 'left')) || (payload.side !== 'left' && !measurementReady(payload.right, 'right')) || (payload.side === 'left' && payload.right) || (payload.side === 'right' && payload.left)) throw new Error('Invalid examination / ผลตรวจไม่ถูกต้อง')
  if (!['left', 'right', 'both'].includes(payload.side)) throw new Error('Invalid examination side')
  if (payload.left && payload.right && payload.left.source !== payload.right.source) throw new Error('Do not mix synthetic and compute results / ห้ามรวมผลจำลองกับผลประมวลผล')
  const existing = db.exams.filter((e) => e.patientId === payload.patientId)
  if (!examId || db.exams.some(e => e.id === examId)) throw new Error('Duplicate examination ID / รหัสผลตรวจซ้ำ')
  const original = payload.supersedesExamId ? existing.find(e => e.id === payload.supersedesExamId) : undefined
  if (payload.supersedesExamId && (!original || existing.some(e => e.supersedesExamId === original.id))) throw new Error('Original examination unavailable or already revised / ผลตรวจเดิมไม่พร้อมแก้ไข')
  if (original) {
    const source = original.left?.source ?? original.right?.source
    if (!source || (payload.left ?? payload.right)?.source !== source) throw new Error('Cannot change result source in a revision / ไม่สามารถเปลี่ยนประเภทผลตรวจในการแก้ไข')
  }
  const visitNumber = original?.visitNumber ?? existing.reduce((max, e) => Math.max(max, e.visitNumber), 0) + 1
  const record: ExamRecord = {
    ...payload,
    id: examId,
    visitNumber,
    revision: (original?.revision ?? 0) + 1,
    date: original?.date ?? localDay(),
    createdBy: actor.username,
  }
  db.exams.push(record)

  const en = isEnLocale()
  const summaryParts: string[] = []
  if (record.left?.volumeCm3) summaryParts.push(`${en ? 'Left' : 'ซ้าย'} ${record.left.volumeCm3} cm³`)
  if (record.right?.volumeCm3) summaryParts.push(`${en ? 'Right' : 'ขวา'} ${record.right.volumeCm3} cm³`)

  appendLog(
    db,
    actor.username,
    original ? 'REVISE_EXAM' : 'CREATE_EXAM',
    payload.patientId,
    en
      ? `Saved Visit #${visitNumber}, revision ${record.revision}, ID ${record.id}${original ? ` supersedes ${original.id}` : ''} (${summaryParts.join(', ') || record.side})`
      : `บันทึกผลตรวจครั้งที่ ${visitNumber} ฉบับ ${record.revision} รหัส ${record.id}${original ? ` แทน ${original.id}` : ''} (${summaryParts.join(', ') || record.side})`,
  )
  saveDb(db)
  return record
}

export async function deleteExamRecord(actor: User, examId: string): Promise<void> {
  const db = loadDb()
  const target = db.exams.find((e) => e.id === examId)
  if (!target) return
  if (target.supersedesExamId || db.exams.some(e => e.supersedesExamId === target.id)) throw new Error('Revision history cannot be deleted / ไม่สามารถลบประวัติที่มีการแก้ไข')
  requireExamAccess(db, actor, target.patientId)
  db.exams = db.exams.filter((e) => e.id !== examId)
  appendLog(
    db,
    actor.username,
    'DELETE_EXAM',
    target.patientId,
    isEnLocale()
      ? `Deleted Visit #${target.visitNumber} (${target.date})`
      : `ลบผลตรวจครั้งที่ ${target.visitNumber} (${target.date})`,
  )
  saveDb(db)
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  const db = loadDb()
  return db.auditLogs
}
