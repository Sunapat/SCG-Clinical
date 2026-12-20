import { describe, it, expect } from 'vitest'
import { adminMetrics, doctorMetrics, localDay } from '../features/dashboard/dashboardMetrics'
import { isClinicalRoute, workspaceSection } from '../components/layout/workspaceRoutes'
import type { Patient, User, ExamRecord } from '../types'
const doc = {id:'d',username:'doctor1',role:'doctor'} as User
const admin = {id:'a',username:'admin',role:'admin'} as User
const patients = [{id:'P1',doctor:'doctor1'},{id:'P2',doctor:'doctor1'},{id:'P3',doctor:'doctor2'},{id:'P4',doctor:'doctor1',archivedAt:'2026-12-01'},{id:'P5',doctor:null}] as Patient[]
const exams = [{id:'E1',patientId:'P1',visitNumber:1,date:'2026-12-06'},{id:'E2',patientId:'P1',visitNumber:1,date:'2026-12-06',supersedesExamId:'E1'},{id:'E3',patientId:'P3',visitNumber:1,date:'2026-12-06'},{id:'E4',patientId:'P4',visitNumber:1,date:'2026-12-06'}] as ExamRecord[]
describe('v16 dashboard',()=>{
  it('counts only assigned active patients and latest visits',()=>expect(doctorMetrics(doc,patients,exams,'2026-12-06')).toEqual({assigned:2,today:1,completed:1,noExams:1}))
  it('computes administrator counts and refuses non-admin',()=>{expect(adminMetrics(admin,patients,[doc,admin])).toEqual({active:4,unassigned:1,doctors:1,archived:1});expect(()=>adminMetrics(doc,patients,[])).toThrow()})
  it('uses Bangkok calendar day',()=>expect(localDay(new Date('2026-12-05T18:00:00Z'))).toBe('2026-12-06'))
  it('recognizes clinical paths and settings',()=>{expect(isClinicalRoute('/patients/P1/exams/E1/edit')).toBe(true);expect(isClinicalRoute('/patients/P1')).toBe(false);expect(workspaceSection('/settings','doctor',false)).toBe('Settings')})
})
