import { describe, expect, it } from 'vitest'
import { parentRoute, isSafePreviousRoute } from '../components/navigation/parentRoute'
import { isEmail, isLoginIdentifier, MIN_PASSWORD_LENGTH } from '../lib/uiValidation'
import { fitCameraDistance } from '../lib/cameraFit'

describe('v15 desktop experience', () => {
  it('allows username and email, rejects empty or malformed email', () => {
    for (const value of ['admin', 'doctor1', 'admin@hospital.demo']) expect(isLoginIdentifier(value)).toBe(true)
    for (const value of ['', '  ', 'admin@', '@hospital.demo']) expect(isLoginIdentifier(value)).toBe(false)
    expect(isEmail('admin')).toBe(false)
    expect(MIN_PASSWORD_LENGTH).toBe(8)
  })
  it('selects safe parent routes with remembered patient filters', () => {
    expect(parentRoute('/home')).toBeNull()
    expect(parentRoute('/patients/P001/view', '/patients?q=P001')).toBe('/patients?q=P001')
    expect(parentRoute('/patients/P001/exams/EX-1')).toBe('/patients/P001')
    expect(parentRoute('/patients/P001/exams/EX-1/edit')).toBe('/patients/P001/exams/EX-1')
    expect(parentRoute('/admin/members/new')).toBe('/admin')
    expect(parentRoute('/forgot/sent')).toBe('/forgot')
    expect(isSafePreviousRoute('/patients/P001/exam', '/patients/P001', 'doctor')).toBe(true)
    expect(isSafePreviousRoute('/patients/P001/exam', '/patients/P002', 'doctor')).toBe(false)
    expect(isSafePreviousRoute('/patients/P001', '/patients/P001/exam', 'doctor')).toBe(false)
    expect(isSafePreviousRoute('/home', '/admin', 'doctor')).toBe(false)
  })
  it('fits the model conservatively for wide and narrow aspect ratios', () => {
    const radius = 10
    const wide = fitCameraDistance(radius, 42, 1.8)
    const narrow = fitCameraDistance(radius, 42, 0.7)
    expect(wide).toBeGreaterThan(radius)
    expect(narrow).toBeGreaterThan(wide)
    expect(wide * Math.sin(21 * Math.PI / 180)).toBeGreaterThan(radius)
  })
})
