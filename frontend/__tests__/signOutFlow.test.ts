import { describe, expect, it, vi } from 'vitest'
import { confirmSignOut } from '../lib/signOutFlow'

describe('sign-out confirmation', () => {
  it('keeps the session when the initial prompt is cancelled', async () => {
    const guard = vi.fn(async () => true)
    const logout = vi.fn()
    expect(await confirmSignOut(async () => false, guard, logout)).toBe(false)
    expect(guard).not.toHaveBeenCalled()
    expect(logout).not.toHaveBeenCalled()
  })
  it('preserves the session and draft when the unsaved-work warning is cancelled', async () => {
    const logout = vi.fn()
    expect(await confirmSignOut(async () => true, async () => false, logout)).toBe(false)
    expect(logout).not.toHaveBeenCalled()
  })
  it('signs out once after both decisions succeed', async () => {
    const logout = vi.fn()
    expect(await confirmSignOut(async () => true, async () => true, logout)).toBe(true)
    expect(logout).toHaveBeenCalledTimes(1)
  })
})
