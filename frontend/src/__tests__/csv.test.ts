import { describe, expect, it } from 'vitest'
import { parseVolumesCsv } from '../lib/csv'

describe('volumes.csv Parser (Stage 6 Contract)', () => {
  it('extracts linear_scale and confirms leg row is absent on --no-cut pass', () => {
    const noCutCsv = [
      'name,is_ref,volume,method,ext_x,ext_y,ext_z,bbox_vol,real_vol_cm3,real_vol_L,size_x_cm,size_y_cm,size_z_cm',
      'box.ply,True,0.004436,watertight,0.1643,0.1643,0.1643,0.004436,1000.00,1.00,10.00,10.00,10.00',
    ].join('\n')

    const parsed = parseVolumesCsv(noCutCsv)
    expect(parsed.refRow?.name).toBe('box.ply')
    expect(parsed.legRow).toBeNull()
    expect(parsed.linearScaleCmPerUnit).toBeCloseTo(10 / 0.1643, 3)
  })

  it('parses confirmed recut volumes.csv with both reference cube and cut leg', () => {
    const recutCsv = [
      'name,is_ref,volume,method,ext_x,ext_y,ext_z,bbox_vol,real_vol_cm3,real_vol_L,size_x_cm,size_y_cm,size_z_cm',
      'box.ply,True,0.008,watertight,0.2,0.2,0.2,0.008,1000.0,1.0,10.0,10.0,10.0',
      'leg_cut.ply,False,0.0184,watertight,0.24,0.68,0.22,0.0359,2300.0,2.3,12.0,34.0,11.0',
    ].join('\n')

    const parsed = parseVolumesCsv(recutCsv)
    expect(parsed.linearScaleCmPerUnit).toBeCloseTo(50, 5)
    expect(parsed.legRow?.name).toBe('leg_cut.ply')
    expect(parsed.legRow?.realVolCm3).toBeCloseTo(2300.0, 2)
    expect(parsed.legRow?.method).toBe('watertight')
  })

  it('handles empty or malformed CSV safely without throwing', () => {
    expect(parseVolumesCsv('')).toEqual({
      rows: [],
      linearScaleCmPerUnit: null,
      refRow: null,
      legRow: null,
    })
  })
})
