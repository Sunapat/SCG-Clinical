import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archivePatient, getExamById, getPatientById, listAuditLogs, listExamRevisions, listPatientExams, listPatients, login, saveExamRecord, updatePatient, deleteExamRecord, createPatient } from '../services/api'
import type { ExamRecord, SideMeasurement, User } from '../types'

const measurement: SideMeasurement = { side: 'left', source: 'synthetic', jobId: 'test', artifactId: 'fixture-only', volumeCm3: 1000, circumferenceCm: 30, linearScaleCmPerUnit: 1, planes: [{ centroid: [0,0,0], normal: [0,1,0], npts: 10 }], meshName: 'test.ply', method: 'test', confirmedCut: true }
const payload: Omit<ExamRecord, 'id' | 'visitNumber' | 'date' | 'createdBy' | 'revision'> = { patientId: 'P001', side: 'left', symptomSummary: 'Synthetic', notes: '', left: measurement, extraPhotoCount: 0 }
let admin: User, doctor: User, other: User
let failWrites = false
beforeEach(async () => {
  const values = new Map<string, string>()
  failWrites = false
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { if (failWrites) throw Error('Quota'); values.set(k, v) }, removeItem: (k: string) => values.delete(k) })
  admin = await login('admin', 'demo1234')
  doctor = await login('doctor1', 'demo1234')
  other = await login('doctor2', 'demo1234')
})
afterEach(() => vi.unstubAllGlobals())

describe('Patient archive lifecycle and revision integrity (synthetic storage)', () => {
  it('archives and restores without losing any examinations', async () => {
    const original = await listPatientExams(doctor, 'P001')
    await archivePatient(admin, 'P001', true)
    expect((await listPatients(admin)).some(p => p.id === 'P001')).toBe(false)
    expect((await listPatients(admin, '', 'archived')).map(p => p.id)).toEqual(['P001'])
    expect((await getPatientById(admin, 'P001'))?.archivedBy).toBe('admin')
    expect((await listPatients(doctor)).some(p => p.id === 'P001')).toBe(false)
    await archivePatient(admin, 'P001', false)
    expect(await listPatientExams(doctor, 'P001')).toEqual(original)
    expect((await listAuditLogs()).slice(0,2).map(l => l.action)).toEqual(['RESTORE_PATIENT','ARCHIVE_PATIENT'])
  })
  it('blocks doctors from archived reads, writes and deletion, including stale links', async () => {
    await archivePatient(admin, 'P001', true)
    await expect(getPatientById(doctor, 'P001')).rejects.toThrow()
    await expect(listPatientExams(doctor, 'P001')).rejects.toThrow()
    await expect(getExamById(doctor, 'P001', 'EX-P001-1')).rejects.toThrow()
    await expect(listExamRevisions(doctor, 'P001', 'EX-P001-1')).rejects.toThrow()
    await expect(saveExamRecord(doctor, payload, 'TEST-1')).rejects.toThrow()
    await expect(deleteExamRecord(doctor, 'EX-P001-1')).rejects.toThrow()
    await expect(updatePatient(admin, 'P001', { phone: '000' })).rejects.toThrow()
  })
  it('blocks unauthorized archive/restore and cross-patient reads', async () => {
    await expect(archivePatient(doctor, 'P001', true)).rejects.toThrow()
    await expect(listPatientExams(other, 'P001')).rejects.toThrow()
    expect(await getExamById(doctor, 'P002', 'EX-P001-1')).toBeNull()
  })
  it('retains original revisions, shows latest by default and prevents revision forks', async () => {
    const first = await saveExamRecord(doctor, payload, 'TEST-1')
    const second = await saveExamRecord(doctor, { ...payload, supersedesExamId: first.id, notes: 'Revised' }, 'TEST-2')
    expect(second.visitNumber).toBe(first.visitNumber)
    expect(second.revision).toBe(2)
    expect(await getExamById(doctor, 'P001', first.id)).toEqual(first)
    expect((await listPatientExams(doctor, 'P001')).map(e => e.id)).not.toContain(first.id)
    expect((await listExamRevisions(doctor, 'P001', first.id)).map(e => e.id)).toEqual([second.id, first.id])
    await expect(saveExamRecord(doctor, { ...payload, supersedesExamId: first.id }, 'TEST-3')).rejects.toThrow()
    await expect(deleteExamRecord(doctor, second.id)).rejects.toThrow()
    await archivePatient(admin, 'P001', true)
    await archivePatient(admin, 'P001', false)
    expect((await listExamRevisions(doctor, 'P001', first.id)).map(e => e.id)).toEqual([second.id, first.id])
  })
  it('does not confirm archive when local persistence fails', async () => {
    failWrites = true
    await expect(archivePatient(admin, 'P001', true)).rejects.toThrow()
    expect((await getPatientById(admin, 'P001'))?.archivedAt).toBeUndefined()
    expect((await listAuditLogs()).some(l => l.action === 'ARCHIVE_PATIENT')).toBe(false)
  })
  it('does not reuse an archived patient ID', async () => {
    await archivePatient(admin, 'P004', true)
    const p = await createPatient(admin, { firstName: 'Test', lastName: 'Only', dob: '2000-01-01', gender: 'male', phone: '', medicalHistory: '', symptom: '', doctor: null })
    expect(p.id).toBe('P005')
  })
})
