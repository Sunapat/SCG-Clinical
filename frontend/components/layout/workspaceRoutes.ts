import type { Role } from '../../types'
export function isClinicalRoute(path: string): boolean {
  return /^\/patients\/[^/]+\/(exam|exams\/[^/]+)(\/edit)?$/.test(path)
}
export function workspaceSection(path: string, role: Role, th: boolean): string {
  if (path.startsWith('/settings')) return th ? 'การตั้งค่า' : 'Settings'
  if (path.startsWith('/profile')) return th ? 'ข้อมูลผู้ใช้' : 'Profile'
  if (path.startsWith('/reports')) return th ? 'รายงาน' : 'Reports'
  if (path.startsWith('/admin')) return th ? 'จัดการสมาชิก' : 'Members'
  if (isClinicalRoute(path)) return th ? 'การตรวจขา' : 'Examination'
  if (path === '/patients/new') return th ? 'ลงทะเบียนผู้ป่วย' : 'Register patient'
  if (path.startsWith('/patients')) return role === 'admin' ? (th ? 'ผู้ป่วยทั้งหมด' : 'All patients') : (th ? 'ผู้ป่วยที่รับผิดชอบ' : 'My patients')
  return th ? 'ภาพรวม' : 'Overview'
}
