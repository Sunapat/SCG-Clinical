import { describe, expect, it } from 'vitest'
import {
  filterImageFiles,
  getNextVisitNumber,
  getRequiredSides,
  isPhotoCountValid,
  toggleSideSelection,
} from '../lib/examWorkflow'

describe('exam workflow helpers', () => {
  it('returns both sides in a stable order', () => {
    expect(getRequiredSides('both')).toEqual(['left', 'right'])
  })

  it('returns one side when only one side is selected', () => {
    expect(getRequiredSides('right')).toEqual(['right'])
  })

  it('toggles from one side to both sides', () => {
    expect(toggleSideSelection('left', 'right')).toBe('both')
  })

  it('toggles from both sides to the other side', () => {
    expect(toggleSideSelection('both', 'left')).toBe('right')
  })

  it('does not allow the last selected side to be unchecked', () => {
    expect(toggleSideSelection('left', 'left')).toBe('left')
    expect(toggleSideSelection('right', 'right')).toBe('right')
  })

  it('uses the highest existing visit number plus one', () => {
    expect(getNextVisitNumber([{ visitNumber: 1 }, { visitNumber: 4 }, { visitNumber: 2 }])).toBe(5)
  })

  it('starts the visit sequence at one for a new patient', () => {
    expect(getNextVisitNumber([])).toBe(1)
  })

  it('accepts a photo count only inside the configured range', () => {
    expect(isPhotoCountValid(6, 6, 12)).toBe(true)
    expect(isPhotoCountValid(12, 6, 12)).toBe(true)
    expect(isPhotoCountValid(5, 6, 12)).toBe(false)
    expect(isPhotoCountValid(13, 6, 12)).toBe(false)
    expect(isPhotoCountValid(6.5, 6, 12)).toBe(false)
  })

  it('filters non-image and oversized files from image uploads', () => {
    const valid = new File(['image'], 'leg.jpg', { type: 'image/jpeg' })
    const wrongType = new File(['text'], 'notes.txt', { type: 'text/plain' })
    const oversized = new File(['123456'], 'large.png', { type: 'image/png' })

    const result = filterImageFiles([valid, wrongType, oversized], 5)
    expect(result.accepted).toEqual([valid])
    expect(result.rejected).toEqual([wrongType, oversized])
  })
})
