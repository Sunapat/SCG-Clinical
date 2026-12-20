import type { ParsedVolumesCsv, VolumeCsvRow } from '../types'

function num(raw: string | undefined): number {
  const text = (raw ?? '').trim()
  const v = text ? Number(text) : NaN
  return Number.isFinite(v) ? v : NaN
}

/**
 * Parses `06_volume/volumes.csv` produced by `compute/pipeline/stages/volume.py`.
 *
 * Implements the exact scale derivation priority from `cut_circumference.py`:
 *   1. `size_x_cm / ext_x` from the reference row (`is_ref == true`)
 *   2. `height_cm / obb_a` (legacy schema compatibility)
 *   3. `(real_vol_cm3 / volume) ** (1/3)` (always present on both schemas)
 */
export function parseVolumesCsv(csvText: string): ParsedVolumesCsv {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .trim()
    .split('\n')
    .filter((l) => l.trim().length > 0)

  if (lines.length < 2) {
    return { rows: [], linearScaleCmPerUnit: null, refRow: null, legRow: null }
  }

  const headers = lines[0].split(',').map((h) => h.trim())
  const idx = (key: string) => headers.indexOf(key)

  const rawRows: Record<string, string>[] = []
  const rows: VolumeCsvRow[] = []

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim())
    const rec: Record<string, string> = {}
    headers.forEach((h, j) => {
      rec[h] = cols[j] ?? ''
    })
    rawRows.push(rec)

    const name = rec['name'] ?? ''
    const isRef = (rec['is_ref'] ?? '').toLowerCase() === 'true' || /box/i.test(name)

    rows.push({
      name,
      isRef,
      volume: num(rec['volume']),
      method: rec['method'] ?? 'unknown',
      extX: num(rec['ext_x']),
      extY: num(rec['ext_y']),
      extZ: num(rec['ext_z']),
      bboxVol: num(rec['bbox_vol']),
      realVolCm3: num(rec['real_vol_cm3']),
      realVolL: num(rec['real_vol_L']),
      sizeXCm: num(rec['size_x_cm']),
      sizeYCm: num(rec['size_y_cm']),
      sizeZCm: num(rec['size_z_cm']),
    })
  }

  const refIdx = rows.filter(r => r.isRef).length === 1 ? rows.findIndex(r => r.isRef) : -1
  const refRow = refIdx >= 0 ? rows[refIdx] : null
  const legRows = rows.filter(r => !r.isRef && /leg/i.test(r.name))
  const legRow = legRows.length === 1 ? legRows[0] : null

  let linearScaleCmPerUnit: number | null = null
  if (refRow && refIdx >= 0) {
    const rawRef = rawRows[refIdx]
    if (refRow.sizeXCm > 0 && refRow.extX > 0) {
      linearScaleCmPerUnit = refRow.sizeXCm / refRow.extX
    } else if (idx('obb_a') >= 0 && idx('height_cm') >= 0 && num(rawRef['obb_a']) > 0 && num(rawRef['height_cm']) > 0) {
      linearScaleCmPerUnit = num(rawRef['height_cm']) / num(rawRef['obb_a'])
    } else if (refRow.realVolCm3 > 0 && refRow.volume > 0) {
      linearScaleCmPerUnit = Math.cbrt(refRow.realVolCm3 / refRow.volume)
    }
  }

  return { rows, linearScaleCmPerUnit: linearScaleCmPerUnit !== null && Number.isFinite(linearScaleCmPerUnit) && linearScaleCmPerUnit > 0 ? linearScaleCmPerUnit : null, refRow, legRow }
}
