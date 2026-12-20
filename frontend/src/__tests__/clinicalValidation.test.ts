import { describe, expect, it } from 'vitest'
import { framingAccepted, isValidBirthDate, measurementReady, requireCalibration } from '../lib/clinicalValidation'
import { parseVolumesCsv } from '../lib/csv'
import type { SideMeasurement } from '../types'

const base: SideMeasurement = { side: 'left', jobId: 'test', source: 'research-compute', artifactId: 'artifact-test', volumeCm3: 1000, circumferenceCm: 30, linearScaleCmPerUnit: 2, planes: [{ centroid: [0,0,0], normal: [0,1,0], npts: 10 }], meshName: 'test.ply', method: 'test', confirmedCut: true }

describe('Research frontend safety guards', () => {
  it('rejects missing, non-finite, and nonpositive calibration', () => {
    for (const value of [null, NaN, Infinity, 0, -1]) expect(() => requireCalibration(value)).toThrow()
    expect(requireCalibration(2)).toBe(2)
  })
  it('does not silently parse malformed CSV measurements as zero', () => {
    const row = parseVolumesCsv('name,is_ref,volume,real_vol_cm3\nleg.ply,false,2,bad').legRow
    expect(Number.isNaN(row?.realVolCm3)).toBe(true)
  })
  it('rejects missing and ambiguous reference rows', () => {
    expect(parseVolumesCsv('name,is_ref,volume,real_vol_cm3\nleg.ply,false,2,1000').linearScaleCmPerUnit).toBeNull()
    expect(parseVolumesCsv('name,is_ref,volume,real_vol_cm3\nbox1.ply,true,2,1000\nbox2.ply,true,2,1000').linearScaleCmPerUnit).toBeNull()
  })
  it('blocks failed and inconsistent framing', () => {
    expect(framingAccepted(null)).toBe(false)
    expect(framingAccepted({ submitted: 6, accepted: 5, rejected: 1, usable: true })).toBe(false)
    expect(framingAccepted({ submitted: 6, accepted: 6, rejected: 0, usable: true })).toBe(true)
  })
  it('requires side, confirmed planes, valid numbers, artifact and source', () => {
    expect(measurementReady(base, 'left')).toBe(true)
    expect(measurementReady(base, 'right')).toBe(false)
    for (const invalid of [{ volumeCm3: 0 }, { circumferenceCm: NaN }, { linearScaleCmPerUnit: Infinity }, { confirmedCut: false }, { planes: [] }, { artifactId: undefined }, { source: undefined }]) {
      expect(measurementReady({ ...base, ...invalid }, 'left')).toBe(false)
    }
  })
  it('validates leap days, invalid dates and future dates', () => {
    expect(isValidBirthDate('2000-02-29')).toBe(true)
    expect(isValidBirthDate('2001-02-29')).toBe(false)
    expect(isValidBirthDate('2000-13-01')).toBe(false)
    expect(isValidBirthDate('9999-01-01')).toBe(false)
  })
})
